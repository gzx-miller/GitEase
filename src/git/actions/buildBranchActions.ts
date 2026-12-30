import { gitCmd, formatCommand } from '../command';
import { findRemoteForShortName } from '../parsers';
import type {
  ActionRisk,
  ActionState,
  ActionType,
  BranchRef,
  RepoSnapshot,
  RiskLevel
} from '../types';
import type { PlannedCommand } from '../command';
import { getComparison } from './analysis';
import type { SelectionAnalysis } from './analysis';
import type { ActionsBuildResult, BuildContext } from './types';
import { baseState, protectedReason } from './types';

export interface PushPair {
  source?: BranchRef;
  dest?: BranchRef;
  remote?: string;
  destBranch?: string;
  explicit: boolean;
}

export function defaultRemote(snapshot: RepoSnapshot): string | undefined {
  if (snapshot.remotes.includes('origin')) {
    return 'origin';
  }
  return snapshot.remotes[0];
}

export function remoteByUpstream(
  snapshot: RepoSnapshot,
  upstream: string | undefined
): BranchRef | undefined {
  if (!upstream) {
    return undefined;
  }
  return snapshot.branches.find(
    (branch) => branch.kind === 'remote' && branch.name === upstream
  );
}

export function remoteNameFromUpstream(
  snapshot: RepoSnapshot,
  upstream: string | undefined
): string | undefined {
  if (!upstream) {
    return undefined;
  }
  const match = findRemoteForShortName(upstream, snapshot.remotes);
  return match?.remote;
}

function normalizeRefName(value: string): string {
  return value
    .trim()
    .replace(/^refs\/remotes\//, '')
    .replace(/^refs\/heads\//, '');
}

function targetsUpstreamRef(
  snapshot: RepoSnapshot,
  head: BranchRef,
  target: string
): boolean {
  const upstream = head.upstream?.trim();
  if (!upstream) {
    return false;
  }
  if (target === '@{upstream}' || target === '@{u}' || target === '@{U}') {
    return true;
  }
  if (normalizeRefName(target) === normalizeRefName(upstream)) {
    return true;
  }
  const upstreamBranch = snapshot.branches.find(
    (branch) =>
      branch.name === upstream ||
      branch.fullName === upstream ||
      normalizeRefName(branch.fullName) === normalizeRefName(upstream)
  );
  if (
    upstreamBranch &&
    (target === upstreamBranch.fullName || target === upstreamBranch.name)
  ) {
    return true;
  }
  const targetBranch = snapshot.branches.find(
    (branch) => branch.name === target || branch.fullName === target
  );
  const targetTag = snapshot.tags.find((tag) => tag.name === target);
  const targetSha = targetBranch?.sha ?? targetTag?.sha;
  return Boolean(
    targetSha && (targetSha === upstreamBranch?.sha || targetSha === head.sha)
  );
}

// 上游必须是同源远端上的同名分支；否则重置后拉取/合并的行为难以预料。
function describeUpstreamMismatch(
  snapshot: RepoSnapshot,
  branch: BranchRef
): ActionRisk['upstreamMismatch'] {
  const upstream = branch.upstream?.trim();
  if (!upstream) {
    return undefined;
  }
  const normalized = normalizeRefName(upstream);
  const upstreamBranch = snapshot.branches.find(
    (item) =>
      item.kind === 'remote' &&
      (item.name === upstream ||
        item.fullName === upstream ||
        normalizeRefName(item.fullName) === normalized)
  );
  const upstreamRemote =
    upstreamBranch?.remote ?? findRemoteForShortName(upstream, snapshot.remotes)?.remote;
  const upstreamShortName =
    upstreamBranch?.remoteBranch ?? normalized.split('/').slice(1).join('/');
  const preferredRemote = defaultRemote(snapshot);
  const sameName = upstreamShortName === branch.name;
  const sameRemote = Boolean(upstreamRemote) && upstreamRemote === preferredRemote;
  if (sameName && sameRemote) {
    return undefined;
  }
  return { branch: branch.name, upstream };
}

export function resolvePushPair(
  analysis: SelectionAnalysis,
  snapshot: RepoSnapshot
): PushPair {
  const a = analysis.a;
  const b = analysis.b;

  if (a && b) {
    if (a.kind === 'local' && b.kind === 'remote') {
      return {
        source: a,
        dest: b,
        remote: b.remote,
        destBranch: b.remoteBranch,
        explicit: true
      };
    }
    if (b.kind === 'local' && a.kind === 'remote') {
      return {
        source: b,
        dest: a,
        remote: a.remote,
        destBranch: a.remoteBranch,
        explicit: true
      };
    }
    if (a.kind === 'local' && b.kind === 'local') {
      const dest = remoteByUpstream(snapshot, a.upstream);
      return {
        source: a,
        dest,
        remote: dest?.remote ?? remoteNameFromUpstream(snapshot, a.upstream),
        destBranch: dest?.remoteBranch,
        explicit: false
      };
    }
    return { explicit: false };
  }

  if (a && a.kind === 'local') {
    const dest = remoteByUpstream(snapshot, a.upstream);
    return {
      source: a,
      dest,
      remote: dest?.remote ?? remoteNameFromUpstream(snapshot, a.upstream),
      destBranch: dest?.remoteBranch,
      explicit: false
    };
  }

  return { explicit: false };
}

function makeRisk(
  level: RiskLevel,
  reasons: string[],
  extra: Partial<ActionRisk> = {}
): ActionRisk {
  return {
    level,
    reasons,
    requiresAcknowledge: level === 'destructive',
    ...extra
  };
}

const LEVEL_ORDER: RiskLevel[] = ['none', 'info', 'warning', 'destructive'];

function escalate(level: RiskLevel, to: RiskLevel): RiskLevel {
  return LEVEL_ORDER.indexOf(to) > LEVEL_ORDER.indexOf(level) ? to : level;
}

function trackingCounts(
  analysis: SelectionAnalysis,
  local: BranchRef
): { incoming: number; outgoing: number } {
  const tracking = analysis.tracking;
  if (tracking && tracking.local.fullName === local.fullName) {
    const compare = getComparison(analysis, local.sha, tracking.remote.sha);
    if (compare) {
      return { incoming: compare.rightOnly, outgoing: compare.leftOnly };
    }
  }
  return { incoming: local.behind, outgoing: local.ahead };
}

function commandDisplays(commands: PlannedCommand[]): string[] {
  return commands.map((command) => command.display);
}

export function buildBranchActionStates(ctx: BuildContext): ActionsBuildResult {
  const { analysis, snapshot, t, options, config } = ctx;
  const a = analysis.a;
  const b = analysis.b;
  const head = snapshot.branches.find(
    (branch) => branch.kind === 'local' && branch.head
  );
  const blocked = analysis.operationInProgress
    ? t('Finish or abort the current operation first')
    : null;
  const direction =
    a && b && a.kind !== b.kind
      ? a.kind === 'remote'
        ? 'remoteToLocal'
        : 'localToRemote'
      : undefined;

  const states: ActionState[] = [];
  const commands: Partial<Record<ActionType, PlannedCommand[]>> = {};

  const pushState = (
    state: ActionState,
    type: ActionType,
    planned: PlannedCommand[]
  ): void => {
    state.commands = commandDisplays(planned);
    state.warnings = state.risk.reasons;
    state.detail = state.detail || state.summary;
    commands[type] = planned;
    states.push(state);
  };

  // ---- Create branch ----
  {
    const explicitBase = (options.target ?? '').trim();
    const base = explicitBase || a?.name;
    const name = options.name && options.name.trim() ? options.name.trim() : '<name>';
    const planned = base ? [gitCmd('switch', '-c', name, base)] : [];
    const state = baseState(
      'createBranch',
      'common',
      t('Create branch'),
      Boolean(base),
      base ? t('Create from {0}', base) : t('Select a branch first')
    );
    state.dialog = 'create';
    state.risk = makeRisk('none', []);
    pushState(state, 'createBranch', planned);
  }

  // ---- Checkout ----
  {
    let target: BranchRef | undefined;
    if (b && b.kind === 'local') {
      target = b;
    } else if (a && a.kind === 'local') {
      target = a;
    }

    let enabled = false;
    let summary: string;
    if (!target) {
      summary =
        a || b
          ? t('Remote branches cannot be checked out directly. Create a local branch instead.')
          : t('Select a branch first');
    } else if (target.head) {
      summary = t('Already on this branch');
    } else if (blocked) {
      summary = blocked;
    } else {
      enabled = true;
      summary = t('Switch to {0}', target.name);
    }

    const planned = target && !target.head ? [gitCmd('switch', target.name)] : [];
    const state = baseState('checkout', 'common', t('Checkout'), enabled, summary);
    if (analysis.dirty) {
      // 切换分支不会丢弃未提交更改（git switch 会拒绝覆盖），仅作提示。
      state.risk = makeRisk('info', [t('Working tree has uncommitted changes')], {
        dirtyFiles: analysis.dirtyFiles
      });
    }
    pushState(state, 'checkout', planned);
  }

  // ---- Pull ----
  {
    const local = analysis.tracking?.local;
    const remote = analysis.tracking?.remote;
    const counts = local ? trackingCounts(analysis, local) : { incoming: 0, outgoing: 0 };
    let enabled = false;
    let summary: string;
    if (direction === 'localToRemote') {
      summary = t('Switch the arrow to remote → local');
    } else if (!local) {
      summary = t('No upstream branch');
    } else if (blocked) {
      summary = blocked;
    } else if (counts.incoming <= 0) {
      summary = t('Already up to date');
    } else {
      enabled = true;
      summary = t('Pull {0} commits', counts.incoming);
    }

    const planned = local
      ? [
          ...(!head || head.fullName !== local.fullName
            ? [gitCmd('switch', local.name)]
            : []),
          gitCmd('pull', '--no-rebase')
        ]
      : [];

    const reasons: string[] = [];
    let level: RiskLevel = 'none';
    if (enabled && local && (!head || head.fullName !== local.fullName)) {
      level = escalate(level, 'info');
      reasons.push(t('Switches to {0} first', local.name));
    }
    if (enabled && counts.outgoing > 0) {
      level = escalate(level, 'info');
      reasons.push(t('This will create a merge commit'));
    }
    if (remote?.remoteRisk) {
      level = escalate(level, 'warning');
      reasons.push(t('Remote branch was rewound; pulling may create an unexpected merge'));
    }
    if (analysis.dirty) {
      level = escalate(level, 'info');
      reasons.push(t('Working tree has uncommitted changes'));
    }

    const state = baseState('pull', 'common', t('Pull'), enabled, summary);
    state.risk = makeRisk(level, reasons, {
      dirtyFiles: analysis.dirty ? analysis.dirtyFiles : undefined,
      remoteRisk: remote?.remoteRisk
    });
    pushState(state, 'pull', planned);
  }

  // ---- Push ----
  {
    const pair = resolvePushPair(analysis, snapshot);
    const source = pair.source;
    const dest = pair.dest;
    const remote = pair.remote ?? (options.remote ?? defaultRemote(snapshot));
    const destBranch = pair.destBranch ?? dest?.remoteBranch;
    const compare = source && dest ? getComparison(analysis, source.sha, dest.sha) : undefined;
    const outgoing = compare ? compare.leftOnly : source?.ahead ?? 0;
    const incoming = compare ? compare.rightOnly : source?.behind ?? 0;

    let enabled = false;
    let summary: string;
    let planned: PlannedCommand[] = [];
    let level: RiskLevel = 'info';
    const reasons: string[] = [];
    let acknowledgeText: string | undefined;
    let restored: ActionRisk['restoredCommits'];

    if (direction === 'remoteToLocal') {
      summary = t('Switch the arrow to local → remote');
    } else if (!source) {
      summary = t('Push needs a local source branch');
    } else if (!remote) {
      summary = t('No remote configured');
    } else if (blocked) {
      summary = blocked;
    } else if (!dest) {
      if (snapshot.hasCommits) {
        enabled = true;
        summary = t('Push {0} to {1} and set upstream', source.name, remote);
        planned = [gitCmd('push', '-u', remote, source.name)];
      } else {
        summary = t('Nothing to push');
      }
    } else if (outgoing <= 0) {
      summary = t('Nothing to push');
    } else if (incoming > 0) {
      summary = t('Remote has new commits. Pull first.');
    } else {
      enabled = true;
      summary = t('Push {0} commits', outgoing);
      planned = [
        gitCmd(
          'push',
          remote,
          `refs/heads/${source.name}:refs/heads/${destBranch}`
        )
      ];
    }

    if (enabled && source && destBranch && source.name !== destBranch) {
      level = escalate(level, 'warning');
      reasons.push(
        t(
          'Pushing {0} to {1}: the branch names differ, so another remote branch is updated.',
          source.name,
          destBranch
        )
      );
    }
    if (dest?.remoteRisk) {
      if (dest.remoteRisk.localContainsRemoved && outgoing > 0) {
        level = 'destructive';
        reasons.push(t('Remote branch was rewound; pushing will restore removed commits.'));
        restored = {
          count: dest.remoteRisk.localRemovedCount,
          samples: compare?.leftOnlySamples ?? []
        };
        acknowledgeText = t(
          "I understand: this will restore {0} commits that were removed on the remote and may undo someone else's rollback.",
          dest.remoteRisk.localRemovedCount
        );
      } else {
        level = escalate(level, 'warning');
        reasons.push(
          dest.remoteRisk.kind === 'rewound'
            ? t('Remote branch was rewound; pushing may write the removed commits back.')
            : t('Remote history was rewritten; pushing may overwrite someone else\'s work.')
        );
      }
    }
    if (destBranch && protectedReason(destBranch, config, t)) {
      level = escalate(level, 'warning');
      reasons.push(protectedReason(destBranch, config, t)!);
    }
    if (analysis.dirty) {
      reasons.push(t('Working tree has uncommitted changes'));
    }

    const state = baseState('push', 'common', t('Push'), enabled, summary);
    state.risk = makeRisk(level, reasons, {
      remoteRisk: dest?.remoteRisk,
      restoredCommits: restored,
      requiresAcknowledge: level === 'destructive',
      acknowledgeText
    });
    if (remote) {
      state.commands = [
        formatCommand(['fetch', remote, '--prune']),
        ...commandDisplays(planned)
      ];
      state.warnings = reasons;
      commands.push = planned;
      states.push(state);
    } else {
      pushState(state, 'push', planned);
    }
  }

  // ---- Publish ----
  {
    const local =
      [a, b].find(
        (item): item is BranchRef => Boolean(item) && item!.kind === 'local'
      ) ?? head;
    const remote = options.remote ?? defaultRemote(snapshot);
    const counterpart =
      remote && local
        ? snapshot.branches.find(
            (branch) =>
              branch.kind === 'remote' &&
              branch.remote === remote &&
              branch.remoteBranch === local.name
          )
        : undefined;

    let enabled = false;
    let summary: string;
    let planned: PlannedCommand[] = [];
    if (!local) {
      summary = t('Select a branch first');
    } else if (!remote) {
      summary = t('No remote configured');
    } else if (blocked) {
      summary = blocked;
    } else if (counterpart) {
      summary = t('Branch already exists on {0}', remote);
    } else if (!snapshot.hasCommits) {
      summary = t('Nothing to push');
    } else {
      enabled = true;
      summary = t('Publish {0} to {1} and set upstream', local.name, remote);
      planned = [gitCmd('push', '-u', remote, local.name)];
    }

    const reasons: string[] = [];
    let level: RiskLevel = 'info';
    if (
      local &&
      remote &&
      local.upstream &&
      local.upstream !== `${remote}/${local.name}`
    ) {
      level = escalate(level, 'warning');
      reasons.push(
        t(
          'This will change the upstream of {0} from {1} to {2}',
          local.name,
          local.upstream,
          `${remote}/${local.name}`
        )
      );
    }

    const state = baseState(
      'publishBranch',
      'common',
      t('Publish'),
      enabled,
      summary
    );
    state.risk = makeRisk(level, reasons);
    if (remote) {
      state.commands = [
        formatCommand(['fetch', remote, '--prune']),
        ...commandDisplays(planned)
      ];
      state.warnings = reasons;
      commands.publishBranch = planned;
      states.push(state);
    } else {
      pushState(state, 'publishBranch', planned);
    }
  }

  // ---- Sync ----
  {
    const local = analysis.tracking?.local;
    const remote = analysis.tracking?.remote;
    const counts = local ? trackingCounts(analysis, local) : { incoming: 0, outgoing: 0 };
    let enabled = false;
    let summary: string;
    if (!local || !remote) {
      summary = t('No upstream branch');
    } else if (blocked) {
      summary = blocked;
    } else if (counts.incoming + counts.outgoing <= 0) {
      summary = t('Already in sync');
    } else {
      enabled = true;
      summary = t('↓{0} ↑{1} · pull then push', counts.incoming, counts.outgoing);
    }

    const planned =
      local && remote
        ? [
            ...(!head || head.fullName !== local.fullName
              ? [gitCmd('switch', local.name)]
              : []),
            gitCmd('fetch', remote.remote ?? defaultRemote(snapshot) ?? 'origin', '--prune'),
            gitCmd('merge', remote.name),
            gitCmd(
              'push',
              remote.remote ?? defaultRemote(snapshot) ?? 'origin',
              `refs/heads/${local.name}:refs/heads/${remote.remoteBranch ?? local.name}`
            )
          ]
        : [];

    const reasons: string[] = [];
    let level: RiskLevel = 'none';
    let acknowledgeText: string | undefined;
    let restored: ActionRisk['restoredCommits'];
    if (enabled && local && (!head || head.fullName !== local.fullName)) {
      level = escalate(level, 'info');
      reasons.push(t('Switches to {0} first', local.name));
    }
    if (enabled && counts.incoming > 0 && counts.outgoing > 0) {
      level = escalate(level, 'info');
      reasons.push(t('This will create a merge commit'));
    }
    if (remote?.remoteRisk) {
      if (remote.remoteRisk.localContainsRemoved && counts.outgoing > 0) {
        level = 'destructive';
        reasons.push(t('Remote branch was rewound; syncing will restore removed commits.'));
        restored = {
          count: remote.remoteRisk.localRemovedCount,
          samples: getComparison(analysis, local!.sha, remote.sha)?.leftOnlySamples ?? []
        };
        acknowledgeText = t(
          "I understand: this will restore {0} commits that were removed on the remote and may undo someone else's rollback.",
          remote.remoteRisk.localRemovedCount
        );
      } else {
        level = escalate(level, 'warning');
        reasons.push(
          remote.remoteRisk.kind === 'rewound'
            ? t('Remote branch was rewound; syncing may write the removed commits back.')
            : t('Remote history was rewritten; syncing may overwrite someone else\'s work.')
        );
      }
    }
    if (analysis.dirty) {
      level = escalate(level, 'info');
      reasons.push(t('Working tree has uncommitted changes'));
    }

    const state = baseState('sync', 'common', t('Sync'), enabled, summary);
    state.risk = makeRisk(level, reasons, {
      remoteRisk: remote?.remoteRisk,
      restoredCommits: restored,
      requiresAcknowledge: level === 'destructive',
      acknowledgeText
    });
    if (local && remote) {
      state.commands = commandDisplays(planned);
      state.warnings = reasons;
      commands.sync = planned;
      states.push(state);
    } else {
      pushState(state, 'sync', planned);
    }
  }

  // ---- Merge ----
  {
    const source = a;
    let target: BranchRef | undefined;
    if (b) {
      target = b.kind === 'local' ? b : undefined;
    } else {
      target = head;
    }

    const compare =
      source && target ? getComparison(analysis, source.sha, target.sha) : undefined;
    const ahead = compare?.leftOnly ?? 0;
    const fastForward = compare?.rightIsAncestorOfLeft ?? false;

    let enabled = false;
    let summary: string;
    if (!source) {
      summary = t('Select a branch first');
    } else if (!target) {
      summary = b && b.kind === 'remote' ? t('Cannot merge into a remote branch') : t('No current branch');
    } else if (blocked) {
      summary = blocked;
    } else if (source.fullName === target.fullName) {
      summary = t('Both branches are identical');
    } else if (ahead <= 0) {
      summary = t('Target already contains all commits from source');
    } else {
      enabled = true;
      summary = fastForward
        ? t('Merge {0} commits · fast-forward', ahead)
        : t('Merge {0} commits · merge commit', ahead);
    }

    const planned =
      source && target
        ? [
            ...(!head || head.fullName !== target.fullName
              ? [gitCmd('switch', target.name)]
              : []),
            gitCmd('merge', source.name)
          ]
        : [];

    const reasons: string[] = [];
    let level: RiskLevel = 'none';
    if (enabled && target && (!head || head.fullName !== target.fullName)) {
      level = escalate(level, 'info');
      reasons.push(t('Switches to {0} first', target.name));
    }
    if (enabled && !fastForward) {
      level = escalate(level, 'info');
      reasons.push(t('This will create a merge commit'));
    }
    if (target && protectedReason(target.name, config, t)) {
      level = escalate(level, 'info');
      reasons.push(protectedReason(target.name, config, t)!);
    }
    if (analysis.dirty) {
      level = escalate(level, 'info');
      reasons.push(t('Working tree has uncommitted changes'));
    }
    if (enabled) {
      reasons.push(t('Conflicts may need to be resolved manually'));
    }

    const state = baseState('merge', 'change', t('Merge'), enabled, summary);
    state.risk = makeRisk(level, reasons, {
      dirtyFiles: analysis.dirty ? analysis.dirtyFiles : undefined
    });
    pushState(state, 'merge', planned);
  }

  // ---- Reset ----
  {
    const point = a;
    let target: BranchRef | undefined;
    if (b) {
      target = b.kind === 'local' ? b : undefined;
    } else {
      target = head;
    }
    const explicitTarget = (options.target ?? '').trim();
    const localSelected = [a, b].find((item) => item?.kind === 'local');
    const remoteSelected = [a, b].find((item) => item?.kind === 'remote');
    const mode = options.resetMode ?? 'mixed';

    let enabled = false;
    let summary: string;
    let planned: PlannedCommand[] = [];

    const reasons: string[] = [];
    let level: RiskLevel = 'none';
    let acknowledgeText: string | undefined;
    let lostSet: ActionRisk['lostCommits'];
    let upstreamMismatch: ActionRisk['upstreamMismatch'];

    if (explicitTarget) {
      // 显式目标：把当前分支重置到任意引用（tag / hash / HEAD~N / HEAD@{N}）
      if (!head) {
        summary = t('No current branch');
      } else if (blocked) {
        summary = blocked;
      } else {
        enabled = true;
        summary = t('Reset {0} to {1}', head.name, explicitTarget);
        planned = [gitCmd('reset', `--${mode}`, explicitTarget)];
      }
      if (mode === 'hard') {
        level = 'destructive';
        acknowledgeText = t('I understand: uncommitted changes and commits will be lost.');
        reasons.push(t('Hard reset discards uncommitted changes'));
      }
      if (analysis.dirty && mode !== 'hard') {
        level = escalate(level, 'warning');
        reasons.push(t('Working tree has uncommitted changes'));
      }
      if (head) {
        upstreamMismatch = describeUpstreamMismatch(snapshot, head);
        const protectedWarning = protectedReason(head.name, config, t);
        if (protectedWarning) {
          level = escalate(level, 'warning');
          reasons.push(protectedWarning);
        }
        if (enabled && explicitTarget && !targetsUpstreamRef(snapshot, head, explicitTarget)) {
          level = escalate(level, 'warning');
          reasons.push(
            head.upstream
              ? t(
                  'The reset target is not the upstream of {0}. Resetting to another ref may cause unexpected changes.',
                  head.name
                )
              : t(
                  '{0} has no upstream branch. Resetting to another ref may cause unexpected changes.',
                  head.name
                )
          );
        }
      }
    } else {
      const compare =
        point && target ? getComparison(analysis, point.sha, target.sha) : undefined;
      const movingBackward = compare?.leftIsAncestorOfRight ?? false;
      const lost = movingBackward ? compare?.rightOnly ?? 0 : 0;

      if (!point) {
        summary = t('Select a branch first');
      } else if (!target) {
        summary = b && b.kind === 'remote' ? t('Cannot reset to a remote branch') : t('No current branch');
      } else if (blocked) {
        summary = blocked;
      } else if (!localSelected?.head) {
        summary = t('Reset is only available for the current branch');
      } else if (
        !remoteSelected ||
        !head?.upstream ||
        head.upstream !== remoteSelected.name
      ) {
        summary = t('Reset is only available for its upstream branch');
      } else if (point.fullName === target.fullName) {
        summary = t('Both branches are identical');
      } else {
        enabled = true;
        summary = movingBackward
          ? t('Reset {0} back {1} commits', target.name, lost)
          : t('Move {0} forward to {1}', target.name, point.name);
      }

      planned =
        point && target
          ? [
              ...(head && head.fullName !== target.fullName
                ? [gitCmd('switch', target.name)]
                : []),
              gitCmd('reset', `--${mode}`, point.name)
            ]
          : [];

      if (enabled && lost > 0) {
        lostSet = { count: lost, samples: compare?.rightOnlySamples ?? [] };
        reasons.push(t('{0} commits will no longer be reachable from {1}', lost, target!.name));
      }
      if (mode === 'hard') {
        level = 'destructive';
        acknowledgeText = t('I understand: uncommitted changes and commits will be lost.');
        reasons.push(t('Hard reset discards uncommitted changes'));
      } else if (enabled && lost > 0) {
        level = escalate(level, 'warning');
      }
      if (analysis.dirty && mode !== 'hard') {
        level = escalate(level, 'warning');
        reasons.push(t('Working tree has uncommitted changes'));
      }
      if (target) {
        const protectedWarning = protectedReason(target.name, config, t);
        if (protectedWarning) {
          level = escalate(level, 'warning');
          reasons.push(protectedWarning);
        }
        if (enabled && target.head) {
          upstreamMismatch = describeUpstreamMismatch(snapshot, target);
        }
      }
    }

    const state = baseState('reset', 'change', t('Reset'), enabled, summary);
    state.dialog = 'reset';
    state.risk = makeRisk(level, reasons, {
      lostCommits: lostSet,
      dirtyFiles: analysis.dirty ? analysis.dirtyFiles : undefined,
      upstreamMismatch,
      requiresAcknowledge: level === 'destructive',
      acknowledgeText
    });
    pushState(state, 'reset', planned);
  }

  // ---- Force push ----
  {
    const pair = resolvePushPair(analysis, snapshot);
    const source = pair.source;
    const dest = pair.dest;
    const remote = pair.remote;
    const destBranch = pair.destBranch ?? dest?.remoteBranch;
    const compare = source && dest ? getComparison(analysis, source.sha, dest.sha) : undefined;
    const lost = compare?.rightOnly ?? 0;

    let enabled = false;
    let summary: string;
    if (direction === 'remoteToLocal') {
      summary = t('Switch the arrow to local → remote');
    } else if (!source) {
      summary = t('Push needs a local source branch');
    } else if (!dest || !remote) {
      summary = dest ? t('No remote configured') : t('Remote branch does not exist. Use Push instead.');
    } else if (blocked) {
      summary = blocked;
    } else if (source.sha === dest.sha) {
      summary = t('Local and remote are identical');
    } else {
      enabled = true;
      summary = t('Overwrite remote, discard {0} commits', lost);
    }

    const planned =
      source && dest && remote
        ? [
            gitCmd(
              'push',
              `--force-with-lease=refs/heads/${destBranch}:${dest.sha}`,
              remote,
              `refs/heads/${source.name}:refs/heads/${destBranch}`
            )
          ]
        : [];

    const reasons: string[] = [];
    if (enabled && source && destBranch && source.name !== destBranch) {
      reasons.push(
        t(
          'Pushing {0} to {1}: the branch names differ, so another remote branch is updated.',
          source.name,
          destBranch
        )
      );
    }
    if (dest) {
      reasons.push(t('Force push replaces the remote history with your local branch'));
      if (lost > 0) {
        reasons.push(t('{0} remote commits will be discarded', lost));
      }
      if (dest.remoteRisk) {
        reasons.push(t('Remote history was already rewritten once; check with your team first'));
      }
      const protectedWarning = destBranch
        ? protectedReason(destBranch, config, t)
        : null;
      if (protectedWarning) {
        reasons.push(protectedWarning);
      }
    }

    const state = baseState('forcePush', 'change', t('Force push'), enabled, summary);
    state.risk = makeRisk('destructive', reasons, {
      lostCommits:
        lost > 0 ? { count: lost, samples: compare?.rightOnlySamples ?? [] } : undefined,
      remoteRisk: dest?.remoteRisk,
      requiresAcknowledge: true,
      acknowledgeText: t(
        "I understand: force push overwrites the remote and may discard other people's commits."
      )
    });
    if (remote) {
      state.commands = [
        formatCommand(['fetch', remote, '--prune']),
        ...commandDisplays(planned)
      ];
      state.warnings = reasons;
      commands.forcePush = planned;
      states.push(state);
    } else {
      pushState(state, 'forcePush', planned);
    }
  }

  // ---- Delete branch ----
  {
    const localCandidates = [b, a].filter(
      (item): item is BranchRef => Boolean(item) && item!.kind === 'local'
    );
    const remoteCandidates = [b, a].filter(
      (item): item is BranchRef =>
        Boolean(item) && item!.kind === 'remote' && Boolean(item!.remote)
    );
    const target = localCandidates[0] ?? remoteCandidates[0] ?? b ?? a;

    let enabled = false;
    let summary: string;
    let planned: PlannedCommand[] = [];
    let level: RiskLevel = 'info';
    const reasons: string[] = [];
    let acknowledgeText: string | undefined;
    let lostSet: ActionRisk['lostCommits'];

    if (!target) {
      summary = t('Select a branch first');
    } else if (target.head) {
      const remoteTarget = remoteCandidates[0];
      if (remoteTarget) {
        enabled = true;
        const remote = remoteTarget.remote!;
        summary = t('Delete {0} from {1} (remote)', remoteTarget.name, remote);
        planned = [
          gitCmd('push', remote, '--delete', remoteTarget.remoteBranch ?? remoteTarget.name)
        ];
        level = 'destructive';
        acknowledgeText = t('I understand: other collaborators will lose this branch.');
        reasons.push(t('Cannot delete the current branch'));
        reasons.push(t('Other collaborators will lose this branch'));
        const protectedWarning = protectedReason(
          remoteTarget.remoteBranch ?? remoteTarget.name,
          config,
          t
        );
        if (protectedWarning) {
          reasons.push(protectedWarning);
        }
      } else {
        summary = t('Cannot delete the current branch');
      }
    } else if (target.kind === 'remote' && !target.remote) {
      summary = t('No remote configured');
    } else if (target.kind === 'local') {
      enabled = true;
      const merged =
        analysis.mergeStatus[target.fullName]?.mergedIntoHead ?? false;
      const ahead = analysis.mergeStatus[target.fullName]?.aheadOfHead ?? 0;
      if (options.forceDelete) {
        summary = t('Force delete local branch {0}', target.name);
        planned = [gitCmd('branch', '-D', target.name)];
        level = 'destructive';
        acknowledgeText = t('I understand: the unmerged branch will be force deleted.');
        reasons.push(t('Force delete discards {0} unmerged commits', ahead));
        if (ahead > 0) {
          lostSet = {
            count: ahead,
            samples: getComparison(analysis, target.sha, head?.sha ?? target.sha)
              ?.leftOnlySamples ?? []
          };
        }
      } else {
        summary = merged
          ? t('Delete local branch {0}', target.name)
          : t('Not merged · force delete required');
        planned = [gitCmd('branch', '-d', target.name)];
        if (!merged) {
          level = 'warning';
          reasons.push(t('{0} commits are not merged into the current branch', ahead));
          lostSet = {
            count: ahead,
            samples: getComparison(analysis, target.sha, head?.sha ?? target.sha)
              ?.leftOnlySamples ?? []
          };
        } else {
          reasons.push(t('Branch is merged, safe to delete'));
        }
      }
      const protectedWarning = protectedReason(target.name, config, t);
      if (protectedWarning) {
        level = escalate(level, 'warning');
        reasons.push(protectedWarning);
      }
    } else {
      enabled = true;
      const remote = target.remote!;
      summary = t('Delete {0} from {1} (remote)', target.name, remote);
      planned = [gitCmd('push', remote, '--delete', target.remoteBranch ?? target.name)];
      level = 'destructive';
      acknowledgeText = t('I understand: other collaborators will lose this branch.');
      reasons.push(t('Other collaborators will lose this branch'));
      const protectedWarning = protectedReason(target.remoteBranch ?? target.name, config, t);
      if (protectedWarning) {
        reasons.push(protectedWarning);
      }
    }

    const state = baseState('deleteBranch', 'manage', t('Delete branch'), enabled, summary);
    state.dialog = 'delete';
    state.risk = makeRisk(level, reasons, {
      lostCommits: lostSet,
      requiresAcknowledge: level === 'destructive',
      acknowledgeText
    });
    pushState(state, 'deleteBranch', planned);
  }

  // ---- Rename branch ----
  {
    const localCandidates = [b, a].filter(
      (item): item is BranchRef => Boolean(item) && item!.kind === 'local'
    );
    const target = localCandidates[0] ?? a;
    const name = options.name && options.name.trim() ? options.name.trim() : '<new-name>';
    let enabled = false;
    let summary: string;
    if (!target) {
      summary = t('Select a branch first');
    } else if (target.kind !== 'local') {
      summary = t('Remote branches cannot be renamed. Create a local branch instead.');
    } else if (blocked) {
      summary = blocked;
    } else {
      enabled = true;
      summary = t('Rename {0} to {1}', target.name, name);
    }

    const planned = target && target.kind === 'local' ? [gitCmd('branch', '-m', target.name, name)] : [];
    const reasons: string[] = [];
    let level: RiskLevel = 'info';
    if (enabled && target?.head) {
      level = 'warning';
      reasons.push(t('Renaming the current branch; the remote branch name does not change'));
    }

    const state = baseState('renameBranch', 'manage', t('Rename'), enabled, summary);
    state.dialog = 'rename';
    state.risk = makeRisk(level, reasons);
    pushState(state, 'renameBranch', planned);
  }

  // ---- Merge request ----
  {
    const local = [a, b].find(
      (item): item is BranchRef => Boolean(item) && item!.kind === 'local'
    );
    const remote = [a, b].find(
      (item): item is BranchRef => Boolean(item) && item!.kind === 'remote'
    );
    const source = local?.name;
    const target = remote
      ? remote.remoteBranch ?? remote.name.replace(/^[^/]+\//, '')
      : local?.upstream?.replace(/^[^/]+\//, '');

    let enabled = false;
    let summary: string;
    if (!source || !target) {
      summary = t('Select a local branch and a target branch first');
    } else if (source === target) {
      summary = t('The source and target branches must be different');
    } else if (blocked) {
      summary = blocked;
    } else {
      enabled = true;
      summary = t('Merge {0} into {1}', source, target);
    }

    const state = baseState('mergeRequest', 'manage', t('Merge request'), enabled, summary);
    state.dialog = 'mergeRequest';
    state.risk = makeRisk('none', []);
    pushState(state, 'mergeRequest', []);
  }

  // ---- Create tag ----
  {
    const target = a;
    const name = options.name && options.name.trim() ? options.name.trim() : '<tag>';
    let enabled = false;
    let summary: string;
    if (!target) {
      summary = t('Select a branch first');
    } else if (snapshot.tags.some((tag) => tag.name === (options.name ?? ''))) {
      summary = t('Tag already exists');
    } else if (blocked) {
      summary = blocked;
    } else {
      enabled = true;
      summary = t('Create tag on {0}', target.name);
    }

    const planned = target
      ? [
          options.annotated
            ? gitCmd('tag', '-a', name, '-m', options.tagMessage ?? name, target.name)
            : gitCmd('tag', name, target.name)
        ]
      : [];

    const state = baseState('createTag', 'manage', t('Create tag'), enabled, summary);
    state.dialog = 'tag';
    state.risk = makeRisk('none', []);
    pushState(state, 'createTag', planned);
  }

  return { states, commands };
}

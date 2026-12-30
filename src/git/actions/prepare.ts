import { randomUUID } from 'node:crypto';
import type { GitService } from '../gitService';
import { analyzeSelection } from './analysis';
import { buildActionStates } from './buildActionStates';
import { actionTitle } from './titles';
import { extractFailure } from '../failure';
import type { Translate } from '../../i18n';
import type {
  ActionOptions,
  ActionType,
  BranchRef,
  Config,
  PreparedAction,
  RepoSnapshot,
  Selection,
  TagRemoteStatus
} from '../types';

export class PrepareError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PrepareError';
  }
}

export interface PreparedInternal {
  action: PreparedAction;
  argv: string[][];
}

export interface PrepareDeps {
  service: GitService;
  snapshot: RepoSnapshot;
  selection: Selection;
  actionType: ActionType;
  options: ActionOptions;
  t: Translate;
  config: Config;
  tagRemoteStatus?: TagRemoteStatus;
}

const NAME_ACTIONS: ActionType[] = ['createBranch', 'renameBranch'];

async function validateOptions(deps: PrepareDeps): Promise<void> {
  const { service, snapshot, selection, actionType, options, t } = deps;
  const name = (options.name ?? '').trim();

  if (NAME_ACTIONS.includes(actionType)) {
    if (!name) {
      throw new PrepareError(t('Name is empty'));
    }
    const check = await service.run(['check-ref-format', '--branch', name]);
    if (check.exitCode !== 0) {
      throw new PrepareError(t('Invalid branch name'));
    }
    const existing = snapshot.branches.find(
      (branch) => branch.kind === 'local' && branch.name === name
    );
    if (actionType === 'renameBranch') {
      const target = selection.kind === 'branches'
        ? selection.refs
            .map((fullName) => snapshot.branches.find((branch) => branch.fullName === fullName))
            .find((branch) => branch?.kind === 'local')
        : undefined;
      if (target && target.name === name) {
        throw new PrepareError(t('The new name is the same as the current name'));
      }
    }
    if (existing) {
      throw new PrepareError(t('Branch already exists'));
    }
  }

  if (actionType === 'createTag') {
    if (!name) {
      throw new PrepareError(t('Name is empty'));
    }
    const check = await service.run(['check-ref-format', `refs/tags/${name}`]);
    if (check.exitCode !== 0) {
      throw new PrepareError(t('Invalid tag name'));
    }
    if (snapshot.tags.some((tag) => tag.name === name)) {
      throw new PrepareError(t('Tag already exists'));
    }
  }

  if (actionType === 'reset') {
    const mode = options.resetMode ?? 'mixed';
    if (mode !== 'soft' && mode !== 'mixed' && mode !== 'hard') {
      throw new PrepareError(t('Invalid reset mode'));
    }
  }

  // git branch -d 会拒绝删除未合并的分支，提前给出明确提示而不是执行必然失败的命令。
  if (
    actionType === 'deleteBranch' &&
    !options.forceDelete &&
    selection.kind === 'branches'
  ) {
    const candidates = selection.refs
      .map((fullName) =>
        snapshot.branches.find((branch) => branch.fullName === fullName)
      )
      .filter((branch): branch is BranchRef => Boolean(branch));
    const target = candidates.find((branch) => branch.kind === 'local');
    const head = snapshot.branches.find(
      (branch) => branch.kind === 'local' && branch.head
    );
    if (target && !target.head && head && target.sha !== head.sha) {
      const ancestor = await service.run([
        'merge-base',
        '--is-ancestor',
        target.sha,
        head.sha
      ]);
      if (ancestor.exitCode !== 0) {
        throw new PrepareError(t('Not merged · force delete required'));
      }
    }
  }

  const target = (options.target ?? '').trim();
  if (
    target &&
    (actionType === 'createBranch' || actionType === 'reset')
  ) {
    if (target.startsWith('-')) {
      throw new PrepareError(t('Cannot resolve the target revision'));
    }
    const resolved = await service.run([
      'rev-parse',
      '--verify',
      '--quiet',
      `${target}^{commit}`
    ]);
    if (resolved.exitCode !== 0 || !resolved.stdout.trim()) {
      throw new PrepareError(t('Cannot resolve the target revision'));
    }
  }
}

export async function buildFingerprint(
  service: GitService,
  selectedRefs: string[]
): Promise<{ refs: Record<string, string>; head?: string }> {
  const refs: Record<string, string> = {};
  for (const ref of new Set(selectedRefs)) {
    const result = await service.run(['rev-parse', '--verify', ref]);
    if (result.exitCode !== 0) {
      throw new PrepareError('Repository state changed. Please try again.');
    }
    refs[ref] = result.stdout.trim();
  }
  const head = await service.run(['rev-parse', '--verify', 'HEAD']);
  return {
    refs,
    head: head.exitCode === 0 ? head.stdout.trim() : undefined
  };
}

export async function verifyFingerprint(
  service: GitService,
  fingerprint: PreparedAction['fingerprint']
): Promise<boolean> {
  for (const [ref, sha] of Object.entries(fingerprint.refs)) {
    const result = await service.run(['rev-parse', '--verify', ref]);
    if (result.exitCode !== 0 || result.stdout.trim() !== sha) {
      return false;
    }
  }
  if (fingerprint.head) {
    const head = await service.run(['rev-parse', '--verify', 'HEAD']);
    if (head.exitCode !== 0 || head.stdout.trim() !== fingerprint.head) {
      return false;
    }
  }
  return true;
}

export async function prepareAction(deps: PrepareDeps): Promise<PreparedInternal> {
  const { service, snapshot, selection, actionType, options, t, config } = deps;

  await validateOptions(deps);

  const analysis = await analyzeSelection(service, snapshot, selection, {
    tagRemoteStatus: deps.tagRemoteStatus
  });
  const build = buildActionStates({
    analysis,
    snapshot,
    t,
    options,
    config
  });
  const state = build.states.find((item) => item.type === actionType);
  if (!state) {
    throw new PrepareError(t('This action is not available.'));
  }
  if (!state.enabled) {
    throw new PrepareError(state.summary);
  }

  const planned = (build.commands[actionType] ?? []).filter(
    (command) => command.argv[0] !== 'fetch'
  );
  if (planned.length === 0) {
    throw new PrepareError(t('This action is not available.'));
  }

  const refsToCheck: string[] = [];
  for (const branch of analysis.selected) {
    refsToCheck.push(branch.fullName);
  }
  if (analysis.tracking) {
    refsToCheck.push(analysis.tracking.local.fullName, analysis.tracking.remote.fullName);
  }
  if (analysis.tag) {
    refsToCheck.push(`refs/tags/${analysis.tag.name}`);
  }
  if (analysis.stash) {
    refsToCheck.push(analysis.stash.ref);
  }
  for (const sha of analysis.commitShas) {
    refsToCheck.push(sha);
  }
  const explicitTarget = (options.target ?? '').trim();
  if (explicitTarget) {
    refsToCheck.push(explicitTarget);
  }

  const fingerprint = await buildFingerprint(service, refsToCheck);
  const title = actionTitle({ analysis, snapshot, actionType, options, t });

  const action: PreparedAction = {
    planId: randomUUID(),
    type: actionType,
    kind: selection.kind,
    title,
    summary: state.summary,
    commands: planned.map((command) => command.display),
    risk: state.risk,
    fingerprint,
    expiresAt: Date.now() + 120_000
  };

  return {
    action,
    argv: planned.map((command) => command.argv)
  };
}

export interface RunCommandsResult {
  success: boolean;
  error?: string;
  command?: string;
  detail?: string;
}

export async function runCommands(
  service: GitService,
  argv: string[][],
  onCommand: (log: {
    command: string;
    stdout: string;
    stderr: string;
    exitCode: number;
    durationMs: number;
  }) => void
): Promise<RunCommandsResult> {
  for (const args of argv) {
    const result = await service.run(args, { timeoutMs: 5 * 60_000 });
    onCommand({
      command: result.command,
      stdout: result.stdout.slice(0, 200_000),
      stderr: result.stderr.slice(0, 200_000),
      exitCode: result.exitCode,
      durationMs: result.durationMs
    });
    if (result.exitCode !== 0) {
      const failure = extractFailure(
        result.stdout,
        result.stderr,
        result.exitCode
      );
      return {
        success: false,
        error: failure.message,
        command: result.command,
        detail: failure.detail
      };
    }
  }
  return { success: true };
}

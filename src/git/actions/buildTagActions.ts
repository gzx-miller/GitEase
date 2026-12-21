import { gitCmd } from '../command';
import type { ActionRisk, ActionState, ActionType, RiskLevel } from '../types';
import type { PlannedCommand } from '../command';
import { baseState } from './types';
import type { ActionsBuildResult, BuildContext } from './types';

function makeRisk(
  level: RiskLevel,
  reasons: string[],
  extra: Partial<ActionRisk> = {}
): ActionRisk {
  return { level, reasons, requiresAcknowledge: level === 'destructive', ...extra };
}

export function buildTagActionStates(ctx: BuildContext): ActionsBuildResult {
  const { analysis, snapshot, t, options } = ctx;
  const tag = analysis.tag;
  const status = analysis.tagRemoteStatus;
  const remotes = snapshot.remotes;

  const pickRemote = (preferred?: string): string | undefined => {
    if (preferred && remotes.includes(preferred)) {
      return preferred;
    }
    if (remotes.includes('origin')) {
      return 'origin';
    }
    return remotes[0];
  };

  const states: ActionState[] = [];
  const commands: Partial<Record<ActionType, PlannedCommand[]>> = {};

  const push = (
    type: ActionType,
    label: string,
    enabled: boolean,
    summary: string,
    planned: PlannedCommand[],
    risk: ActionRisk
  ): void => {
    const state = baseState(type, 'tag', label, enabled, summary);
    state.commands = planned.map((command) => command.display);
    state.risk = risk;
    state.warnings = risk.reasons;
    commands[type] = planned;
    states.push(state);
  };

  // Push tag
  {
    const remote = pickRemote(options.remote);
    const info = remote && status ? status[remote] : undefined;
    let enabled = false;
    let summary: string;
    const reasons: string[] = [];
    let level: RiskLevel = 'info';

    if (!tag) {
      summary = t('Select a tag first');
    } else if (!remote) {
      summary = t('No remote configured');
    } else if (!info || info.unknown) {
      enabled = true;
      summary = t('Push tag {0} to {1}', tag.name, remote);
      level = 'warning';
      reasons.push(t('Remote tag status is unknown; the push may fail'));
    } else if (info.exists && info.sha === tag.sha) {
      summary = t('Tag is already up to date on {0}', remote);
    } else if (info.exists) {
      summary = t('Remote tag points to a different commit');
    } else {
      enabled = true;
      summary = t('Push tag {0} to {1}', tag.name, remote);
    }

    const planned =
      tag && remote
        ? [gitCmd('push', remote, `refs/tags/${tag.name}:refs/tags/${tag.name}`)]
        : [];
    push(
      'pushTag',
      t('Push tag'),
      enabled,
      summary,
      planned,
      makeRisk(level, reasons)
    );
  }

  // Delete local tag
  {
    let enabled = false;
    let summary: string;
    if (!tag) {
      summary = t('Select a tag first');
    } else {
      enabled = true;
      summary = t('Delete local tag {0}', tag.name);
    }
    const planned = tag ? [gitCmd('tag', '-d', tag.name)] : [];
    push(
      'deleteTag',
      t('Delete local tag'),
      enabled,
      summary,
      planned,
      makeRisk('warning', [t('The local tag will be deleted; the remote tag is not affected')])
    );
  }

  // Delete remote tag
  {
    let remote = options.remote && status && status[options.remote]?.exists ? options.remote : undefined;
    if (!remote && status) {
      remote = Object.keys(status).find((name) => status[name]?.exists);
    }
    if (!remote) {
      remote = pickRemote();
    }
    const info = remote && status ? status[remote] : undefined;
    let enabled = false;
    let summary: string;
    if (!tag) {
      summary = t('Select a tag first');
    } else if (!status || Object.keys(status).length === 0) {
      summary = t('No remote configured');
    } else if (!info || info.unknown) {
      summary = t('Remote tag status is unknown. Refresh and try again.');
    } else if (!info.exists) {
      summary = t('Tag does not exist on {0}', remote ?? '');
    } else {
      enabled = true;
      summary = t('Delete tag {0} from {1} (remote)', tag.name, remote ?? '');
    }

    const planned =
      tag && remote && enabled
        ? [gitCmd('push', remote, `:refs/tags/${tag.name}`)]
        : [];
    push(
      'deleteRemoteTag',
      t('Delete remote tag'),
      enabled,
      summary,
      planned,
      makeRisk('destructive', [t('Other collaborators will lose this tag')], {
        requiresAcknowledge: true,
        acknowledgeText: t('I understand: the remote tag will be deleted for everyone.')
      })
    );
  }

  return { states, commands };
}

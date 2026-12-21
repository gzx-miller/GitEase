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

export function buildStashActionStates(ctx: BuildContext): ActionsBuildResult {
  const { analysis, snapshot, t } = ctx;
  const stash = analysis.stash;
  const head = snapshot.branches.find(
    (branch) => branch.kind === 'local' && branch.head
  );
  const blocked = analysis.operationInProgress
    ? t('Finish or abort the current operation first')
    : null;

  const states: ActionState[] = [];
  const commands: Partial<Record<ActionType, PlannedCommand[]>> = {};

  const push = (
    type: ActionType,
    label: string,
    enabled: boolean,
    summary: string,
    planned: PlannedCommand[],
    risk: ActionRisk,
    dialog: ActionState['dialog'] = null
  ): void => {
    const state = baseState(type, 'stash', label, enabled, summary);
    state.commands = planned.map((command) => command.display);
    state.risk = risk;
    state.warnings = risk.reasons;
    state.dialog = dialog;
    commands[type] = planned;
    states.push(state);
  };

  // Apply
  {
    let enabled = false;
    let summary: string;
    if (!stash) {
      summary = t('Select a stash first');
    } else if (!head) {
      summary = t('No current branch');
    } else if (blocked) {
      summary = blocked;
    } else {
      enabled = true;
      summary = t('Apply {0} to the current branch', stash.ref);
    }
    const planned = stash ? [gitCmd('stash', 'apply', stash.ref)] : [];
    const reasons: string[] = [];
    let level: RiskLevel = 'none';
    if (enabled && analysis.dirty) {
      level = 'warning';
      reasons.push(t('Working tree has uncommitted changes; applying may conflict'));
    }
    push(
      'stashApply',
      t('Apply stash'),
      enabled,
      summary,
      planned,
      makeRisk(level, reasons)
    );
  }

  // Pop
  {
    let enabled = false;
    let summary: string;
    if (!stash) {
      summary = t('Select a stash first');
    } else if (!head) {
      summary = t('No current branch');
    } else if (blocked) {
      summary = blocked;
    } else {
      enabled = true;
      summary = t('Apply and delete {0}', stash.ref);
    }
    const planned = stash ? [gitCmd('stash', 'pop', stash.ref)] : [];
    const reasons: string[] = [t('The stash is kept if the operation conflicts')];
    let level: RiskLevel = 'warning';
    if (analysis.dirty) {
      reasons.push(t('Working tree has uncommitted changes; applying may conflict'));
    }
    push(
      'stashPop',
      t('Pop stash'),
      enabled,
      summary,
      planned,
      makeRisk(enabled ? level : 'none', enabled ? reasons : [])
    );
  }

  // Drop
  {
    let enabled = false;
    let summary: string;
    if (!stash) {
      summary = t('Select a stash first');
    } else {
      enabled = true;
      summary = t('Permanently delete {0}', stash.ref);
    }
    const planned = stash ? [gitCmd('stash', 'drop', stash.ref)] : [];
    push(
      'stashDrop',
      t('Delete stash'),
      enabled,
      summary,
      planned,
      makeRisk('destructive', [t('The stash will be permanently deleted')], {
        requiresAcknowledge: true,
        acknowledgeText: t('I understand: the stash will be permanently deleted.')
      })
    );
  }

  return { states, commands };
}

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

export function buildCommitActionStates(ctx: BuildContext): ActionsBuildResult {
  const { analysis, snapshot, t, options } = ctx;
  const head = snapshot.branches.find(
    (branch) => branch.kind === 'local' && branch.head
  );
  const blocked = analysis.operationInProgress
    ? t('Finish or abort the current operation first')
    : null;
  const shas = analysis.commitShas;

  const states: ActionState[] = [];
  const commands: Partial<Record<ActionType, PlannedCommand[]>> = {};

  // Cherry-pick
  {
    let enabled = false;
    let summary: string;
    if (shas.length === 0) {
      summary = t('Select one or more commits');
    } else if (!head) {
      summary = t('No current branch');
    } else if (blocked) {
      summary = blocked;
    } else {
      enabled = true;
      summary = t('Cherry-pick {0} commits to {1}', shas.length, head.name);
    }
    const planned = shas.length > 0 ? [gitCmd('cherry-pick', ...shas)] : [];
    const reasons: string[] = [];
    let level: RiskLevel = 'warning';
    reasons.push(t('Conflicts may need to be resolved manually'));
    if (analysis.dirty) {
      reasons.push(t('Working tree has uncommitted changes; cherry-pick may fail'));
    }
    const state = baseState('cherryPick', 'commit', t('Cherry-pick to current branch'), enabled, summary);
    state.commands = planned.map((command) => command.display);
    state.risk = makeRisk(enabled ? level : 'none', enabled ? reasons : []);
    state.warnings = state.risk.reasons;
    commands.cherryPick = planned;
    states.push(state);
  }

  // Create tag on a single commit
  {
    const sha = shas.length === 1 ? shas[0] : undefined;
    const name = options.name && options.name.trim() ? options.name.trim() : '<tag>';
    let enabled = false;
    let summary: string;
    if (!sha) {
      summary = t('Select exactly one commit');
    } else if (snapshot.tags.some((tag) => tag.name === (options.name ?? ''))) {
      summary = t('Tag already exists');
    } else {
      enabled = true;
      summary = t('Create tag on {0}', sha.slice(0, 7));
    }
    const planned = sha
      ? [
          options.annotated
            ? gitCmd('tag', '-a', name, '-m', options.tagMessage ?? name, sha)
            : gitCmd('tag', name, sha)
        ]
      : [];
    const state = baseState('createTag', 'commit', t('Create tag'), enabled, summary);
    state.commands = planned.map((command) => command.display);
    state.risk = makeRisk('none', []);
    state.dialog = 'tag';
    commands.createTag = planned;
    states.push(state);
  }

  return { states, commands };
}

import type { Translate } from '../../i18n';
import type { PlannedCommand } from '../command';
import type {
  ActionOptions,
  ActionState,
  ActionType,
  Config,
  RepoSnapshot
} from '../types';
import type { SelectionAnalysis } from './analysis';

export interface BuildContext {
  analysis: SelectionAnalysis;
  snapshot: RepoSnapshot;
  t: Translate;
  options: ActionOptions;
  config: Config;
}

export interface ActionsBuildResult {
  states: ActionState[];
  commands: Partial<Record<ActionType, PlannedCommand[]>>;
}

export function isProtected(name: string, config: Config): boolean {
  return config.protectedBranches.includes(name);
}

export function protectedReason(
  branchName: string,
  config: Config,
  t: Translate
): string | null {
  return isProtected(branchName, config)
    ? t('Protected branch: {0}', branchName)
    : null;
}

export function baseState(
  type: ActionType,
  group: ActionState['group'],
  label: string,
  enabled: boolean,
  summary: string
): ActionState {
  return {
    type,
    group,
    label,
    enabled,
    summary,
    detail: summary,
    warnings: [],
    commands: [],
    risk: { level: 'none', reasons: [], requiresAcknowledge: false },
    dialog: null
  };
}

export function emptyResult(): ActionsBuildResult {
  return { states: [], commands: {} };
}

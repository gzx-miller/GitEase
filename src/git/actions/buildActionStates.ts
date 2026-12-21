import { buildBranchActionStates } from './buildBranchActions';
import { buildCommitActionStates } from './buildCommitActions';
import { buildStashActionStates } from './buildStashActions';
import { buildTagActionStates } from './buildTagActions';
import type { ActionsBuildResult, BuildContext } from './types';

export function buildActionStates(ctx: BuildContext): ActionsBuildResult {
  switch (ctx.analysis.selection.kind) {
    case 'branches':
      return buildBranchActionStates(ctx);
    case 'stash':
      return buildStashActionStates(ctx);
    case 'commits':
      return buildCommitActionStates(ctx);
    case 'tag':
      return buildTagActionStates(ctx);
    default:
      return { states: [], commands: {} };
  }
}

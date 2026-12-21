import type { Translate } from '../../i18n';
import type { ActionOptions, ActionType, BranchRef, RepoSnapshot } from '../types';
import type { SelectionAnalysis } from './analysis';
import { resolvePushPair } from './buildBranchActions';

export interface TitleContext {
  analysis: SelectionAnalysis;
  snapshot: RepoSnapshot;
  actionType: ActionType;
  options: ActionOptions;
  t: Translate;
}

function firstLocal(
  refs: Array<BranchRef | undefined>
): BranchRef | undefined {
  return refs.find((ref): ref is BranchRef => Boolean(ref) && ref!.kind === 'local');
}

export function actionTitle(ctx: TitleContext): string {
  const { analysis, snapshot, actionType, options, t } = ctx;
  const a = analysis.a;
  const b = analysis.b;
  const head = snapshot.branches.find(
    (branch) => branch.kind === 'local' && branch.head
  );

  switch (actionType) {
    case 'createBranch':
      return t('Create branch · {0}', options.name ?? '<name>');
    case 'checkout': {
      const target = b?.kind === 'local' ? b : a?.kind === 'local' ? a : head;
      return t('Switch · {0}', target?.name ?? '');
    }
    case 'pull':
      return t('Pull · {0}', analysis.tracking?.local.name ?? '');
    case 'push': {
      const pair = resolvePushPair(analysis, snapshot);
      if (!pair.dest) {
        return t('Push · {0}', pair.source?.name ?? '');
      }
      return t('Push · {0} → {1}', pair.source?.name ?? '', pair.dest.name);
    }
    case 'publishBranch': {
      const target = firstLocal([b, a]) ?? head;
      return t('Publish · {0}', target?.name ?? '');
    }
    case 'sync':
      return t(
        'Sync · {0} ↔ {1}',
        analysis.tracking?.local.name ?? '',
        analysis.tracking?.remote.name ?? ''
      );
    case 'merge': {
      const target = b ? (b.kind === 'local' ? b : undefined) : head;
      return t('Merge · {0} → {1}', a?.name ?? '', target?.name ?? '');
    }
    case 'reset': {
      const explicitTarget = (options.target ?? '').trim();
      if (explicitTarget) {
        return t('Reset · {0} → {1}', analysis.headRef?.name ?? 'HEAD', explicitTarget);
      }
      const target = b ? (b.kind === 'local' ? b : undefined) : head;
      return t('Reset · {0} → {1}', target?.name ?? '', a?.name ?? '');
    }
    case 'forcePush': {
      const pair = resolvePushPair(analysis, snapshot);
      return t('Force push · {0} → {1}', pair.source?.name ?? '', pair.dest?.name ?? '');
    }
    case 'deleteBranch': {
      const target = firstLocal([b, a]) ?? b ?? a;
      return t('Delete branch · {0}', target?.name ?? '');
    }
    case 'renameBranch': {
      const target = firstLocal([b, a]) ?? a;
      return t('Rename branch · {0} → {1}', target?.name ?? '', options.name ?? '<new-name>');
    }
    case 'createTag':
      return t('Create tag · {0}', options.name ?? '<tag>');
    case 'stashApply':
      return t('Apply stash · {0}', analysis.stash?.ref ?? '');
    case 'stashPop':
      return t('Pop stash · {0}', analysis.stash?.ref ?? '');
    case 'stashDrop':
      return t('Delete stash · {0}', analysis.stash?.ref ?? '');
    case 'cherryPick':
      return t('Cherry-pick · {0} → {1}', analysis.commitShas.length, head?.name ?? '');
    case 'pushTag':
      return t('Push tag · {0}', analysis.tag?.name ?? '');
    case 'deleteTag':
      return t('Delete tag · {0}', analysis.tag?.name ?? '');
    case 'deleteRemoteTag':
      return t('Delete remote tag · {0}', analysis.tag?.name ?? '');
    default:
      return '';
  }
}

import type { OperationKind } from '../../../src/git/types';
import type { T } from '../i18n';

interface Props {
  kind: OperationKind;
  files: number;
  t: T;
  onOpenScm: () => void;
  onAbort: (kind: OperationKind) => void;
}

export function ConflictBanner({ kind, files, t, onOpenScm, onAbort }: Props) {
  if (kind === 'none') {
    return null;
  }
  const text =
    kind === 'merge'
      ? t('Merge in progress · {0} conflicted files', files)
      : kind === 'rebase'
        ? t('Rebase in progress · {0} conflicted files', files)
        : t('Cherry-pick in progress · {0} conflicted files', files);

  return (
    <div className="conflict-banner" role="alert">
      <span className="conflict-icon" aria-hidden="true">
        !
      </span>
      <span className="conflict-text">{text}</span>
      <div className="conflict-actions">
        <button type="button" className="secondary-button" onClick={onOpenScm}>
          {t('Resolve in Source Control')}
        </button>
        <button type="button" className="ghost-button" onClick={() => onAbort(kind)}>
          {kind === 'merge'
            ? t('Abort merge')
            : kind === 'rebase'
              ? t('Abort rebase')
              : t('Abort cherry-pick')}
        </button>
      </div>
    </div>
  );
}

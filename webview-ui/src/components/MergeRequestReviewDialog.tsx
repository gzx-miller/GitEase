import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CLOSE_ICON } from '../actionIcons';
import type {
  MergeRequestMergeOptions,
  MergeRequestSummary
} from '../../../src/git/types';
import type { T } from '../i18n';

interface Props {
  item: MergeRequestSummary;
  t: T;
  approving: boolean;
  merging: boolean;
  onClose: () => void;
  onApprove: () => void;
  onMerge: (options: MergeRequestMergeOptions) => void;
}

export function MergeRequestReviewDialog({
  item,
  t,
  approving,
  merging,
  onClose,
  onApprove,
  onMerge
}: Props) {
  const [deleteSourceBranch, setDeleteSourceBranch] = useState(false);
  const [squash, setSquash] = useState(false);
  const busy = approving || merging;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  return createPortal(
    <div
      className="dialog-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onClose();
        }
      }}
    >
      <div
        className="dialog merge-request-review-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={t('Merge request approval')}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="dialog-head">
          <h2>{t('Merge request approval')}</h2>
          <button
            type="button"
            className="icon-button dialog-close"
            aria-label={t('Cancel')}
            disabled={busy}
            onClick={onClose}
          >
            {CLOSE_ICON}
          </button>
        </div>

        <div className="dialog-body">
          <div className="review-target">
            <span className="review-title">
              <span className="mr-id">#{item.id}</span>
              {item.title}
            </span>
            <span className="review-branches">
              {item.source} → {item.target}
            </span>
          </div>

          <label className="check-line">
            <input
              type="checkbox"
              checked={deleteSourceBranch}
              disabled={busy}
              onChange={(event) => setDeleteSourceBranch(event.target.checked)}
            />
            <span>
              {t('Delete source branch when merge request is accepted.')}
            </span>
          </label>
          <label className="check-line">
            <input
              type="checkbox"
              checked={squash}
              disabled={busy}
              onChange={(event) => setSquash(event.target.checked)}
            />
            <span>{t('Squash commits when merge request is accepted.')}</span>
          </label>
        </div>

        <div className="dialog-actions">
          <button
            type="button"
            className="secondary-button"
            disabled={busy}
            onClick={onClose}
          >
            {t('Cancel')}
          </button>
          <button
            type="button"
            className="secondary-button"
            disabled={busy}
            onClick={onApprove}
          >
            {approving ? t('Approving…') : t('Approve')}
          </button>
          <button
            type="button"
            className="primary-button"
            disabled={busy}
            onClick={() => onMerge({ deleteSourceBranch, squash })}
          >
            {merging ? t('Merging…') : t('Merge')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

import { CHEVRON_RIGHT_ICON } from '../actionIcons';
import type { MouseEvent } from 'react';
import type { CommitFile, StashRef } from '../../../src/git/types';
import { formatAbsolute, formatRelative, shortSha, type T } from '../i18n';
import { FileTypeIcon } from '../fileIcons';
import type { CommitFilesState } from '../state';
import { useHoverDetail } from '../hooks/useHoverDetail';
import { HoverCard } from './HoverCard';

interface Props {
  stash: StashRef;
  selected: boolean;
  selectable: boolean;
  checked: boolean;
  expanded: boolean;
  files?: CommitFilesState;
  t: T;
  locale: string;
  onClick: (stash: StashRef) => void;
  onToggleCheck: (stash: StashRef, checked: boolean) => void;
  onToggleFiles: (stash: StashRef) => void;
  onOpenFile: (hash: string, file: CommitFile) => void;
  onContextMenu: (event: MouseEvent<HTMLDivElement>) => void;
}

export function StashCard({
  stash,
  selected,
  selectable,
  checked,
  expanded,
  files,
  t,
  locale,
  onClick,
  onToggleCheck,
  onToggleFiles,
  onOpenFile,
  onContextMenu
}: Props) {
  const basedOn = stash.linkedBranch
    ? t('Based on {0}', stash.linkedBranch)
    : t('Based on {0}', stash.baseSha.slice(0, 7));
  const hover = useHoverDetail<StashRef>();
  return (
    <div className="stash-item" data-stash-ref={stash.ref}>
      <div
        className={`stash-row ${selected ? 'is-selected' : ''} ${
          checked ? 'is-checked' : ''
        }`}
        onContextMenu={onContextMenu}
      >
        {selectable && (
          <input
            type="checkbox"
            className="stash-check"
            checked={checked}
            aria-label={checked ? t('Deselect stash') : t('Select stash')}
            title={checked ? t('Deselect stash') : t('Select stash')}
            onChange={(event) => onToggleCheck(stash, event.target.checked)}
          />
        )}
        <button
          type="button"
          className={`commit-expand stash-expand ${expanded ? 'is-open' : ''}`}
          aria-expanded={expanded}
          aria-label={
            expanded ? t('Collapse stash files') : t('Expand stash files')
          }
          title={
            expanded ? t('Collapse stash files') : t('Expand stash files')
          }
          onClick={() => onToggleFiles(stash)}
        >
          {CHEVRON_RIGHT_ICON}
        </button>
        <button
          type="button"
          className="stash-select"
          aria-pressed={selected}
          onMouseEnter={(event) =>
            hover.show(stash.ref, stash, event.currentTarget)
          }
          onMouseLeave={hover.hide}
          onClick={() => onClick(stash)}
        >
          <span className="stash-main">
            <span className="stash-message">{stash.message}</span>
            <span className="stash-branch">{basedOn}</span>
          </span>
          <span className="stash-meta">
            {stash.stat && stash.stat.files > 0 && (
              <span className="stash-stat">
                {t('{0} files', stash.stat.files)} ·{' '}
                <span className="stat-add">+{stash.stat.insertions}</span>{' '}
                <span className="stat-del">−{stash.stat.deletions}</span>
              </span>
            )}
            <span className="stash-time">
              {formatRelative(stash.date, locale)}
            </span>
          </span>
        </button>
      </div>
      {hover.active && (
        <HoverCard
          className="stash-hover-card"
          rect={hover.active.rect}
          onMouseEnter={hover.stay}
          onMouseLeave={hover.hide}
        >
          <div className="hover-card-title">
            <span className="hover-card-name">{stash.ref}</span>
          </div>
          <div className="hover-card-subject" title={stash.rawSubject}>
            {stash.message}
          </div>
          <div className="hover-card-facts">
            <code>{shortSha(stash.sha)}</code>
            <span>{basedOn}</span>
            {stash.stat && (
              <>
                <span>{t('{0} files', stash.stat.files)}</span>
                <span className="hover-card-add">
                  +{stash.stat.insertions}
                </span>
                <span className="hover-card-del">
                  −{stash.stat.deletions}
                </span>
              </>
            )}
          </div>
          <div className="hover-card-muted">
            {formatRelative(stash.date, locale)} ·{' '}
            {formatAbsolute(stash.date, locale)}
          </div>
        </HoverCard>
      )}
      {expanded && (
        <div className="commit-files stash-files">
          {files?.loading && (
            <div className="commit-file-hint">{t('Loading…')}</div>
          )}
          {files?.error && (
            <div className="commit-file-hint error">{files.error}</div>
          )}
          {files &&
            !files.loading &&
            !files.error &&
            files.items.length === 0 && (
              <div className="commit-file-hint">{t('No files')}</div>
            )}
          {files?.items.map((file) => {
            const status = (file.status[0] ?? 'M').toUpperCase();
            return (
              <button
                key={`${file.oldPath ?? ''}|${file.path}|${file.status}`}
                type="button"
                className="commit-file"
                title={
                  file.oldPath
                    ? `${file.oldPath} → ${file.path}`
                    : file.path
                }
                onClick={() => onOpenFile(stash.sha, file)}
              >
                <span
                  className={`commit-file-status status-${status.toLowerCase()}`}
                >
                  {status}
                </span>
                <span className="file-type-icon" aria-hidden="true">
                  <FileTypeIcon path={file.path} />
                </span>
                <span className="commit-file-path">
                  {file.oldPath
                    ? `${file.oldPath} → ${file.path}`
                    : file.path}
                </span>
                {file.additions !== undefined && (
                  <span className="commit-file-stat">
                    {file.binary ? (
                      <span className="stat-muted">{t('Binary')}</span>
                    ) : (
                      <>
                        <span className="stat-add">+{file.additions}</span>
                        <span className="stat-del">−{file.deletions ?? 0}</span>
                      </>
                    )}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

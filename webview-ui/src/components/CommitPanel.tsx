import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import {
  CHEVRON_RIGHT_ICON,
  CLOCK_ICON,
  CLOSE_ICON,
  COPY_ICON,
  TAG_ICON,
  USER_ICON
} from '../actionIcons';
import type {
  BranchRef,
  CommitFile,
  CommitInfo,
  TagRef
} from '../../../src/git/types';
import { formatAbsolute, formatRelative, type T } from '../i18n';
import { FileTypeIcon } from '../fileIcons';
import {
  branchDisplayName,
  currentHead,
  resolveWatchBranches,
  sortForPicker
} from '../selection';
import type { AppState } from '../state';
import { useHoverDetail } from '../hooks/useHoverDetail';
import { useMenuKeyboard } from '../hooks/useMenuKeyboard';
import { useDismissOnBlur } from '../hooks/useDismissOnBlur';
import { FilterSelect } from './FilterSelect';
import { HoverCard } from './HoverCard';

interface Props {
  app: AppState;
  t: T;
  branch: string;
  branches: BranchRef[];
  onBranchChange: (branch: string) => void;
  onToggleMine: () => void;
  onQueryChange: (query: string) => void;
  onLoadMore: () => void;
  onToggleCommitFiles: (commit: CommitInfo) => void;
  onOpenCommitFile: (hash: string, file: CommitFile) => void;
  onRequestCommitSummary: (hash: string) => void;
  onRequestCommitContainment: (hash: string, refs: string[]) => void;
  onSelectTag: (tag: TagRef) => void;
  onCopy: (text: string) => void;
  onContextAction: (
    sha: string,
    action: 'cherryPick' | 'createTag' | 'reset'
  ) => void;
  onRevertCommit: (sha: string) => void;
  onRevertCommitFile: (sha: string, file: CommitFile) => void;
}

type CommitMenu =
  | { kind: 'commit'; sha: string; subject: string; x: number; y: number }
  | { kind: 'file'; sha: string; file: CommitFile; x: number; y: number };

const DOT_COLORS = ['#4f9cf9', '#3fb950', '#d29922', '#a371f7', '#f778ba', '#39c5cf'];

function colorFor(value: string): string {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) % 997;
  }
  return DOT_COLORS[Math.abs(hash) % DOT_COLORS.length];
}

export function CommitPanel({
  app,
  t,
  branch,
  branches,
  onBranchChange,
  onToggleMine,
  onQueryChange,
  onLoadMore,
  onToggleCommitFiles,
  onOpenCommitFile,
  onRequestCommitSummary,
  onRequestCommitContainment,
  onSelectTag,
  onCopy,
  onContextAction,
  onRevertCommit,
  onRevertCommitFile
}: Props) {
  const { commits, snapshot, locale } = app;
  const expandedFiles = new Set(commits.expanded);
  const head = currentHead(snapshot);
  const watchedBranches = resolveWatchBranches(
    snapshot?.branches ?? [],
    app.config.watchBranches
  ).filter((branch) => branch.fullName !== head?.fullName);
  const watchedRefs = [
    ...(head ? [head.fullName] : []),
    ...watchedBranches.slice(0, 2).map((branch) => branch.fullName)
  ];
  const orderedBranches = sortForPicker(
    branches,
    resolveWatchBranches(branches, app.config.watchBranches).map(
      (branch) => branch.fullName
    )
  );
  const tagsBySha = new Map<string, TagRef[]>();
  for (const tag of snapshot?.tags ?? []) {
    const list = tagsBySha.get(tag.sha) ?? [];
    list.push(tag);
    tagsBySha.set(tag.sha, list);
  }

  const canFilter = Boolean(snapshot?.userEmail);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [selectedSha, setSelectedSha] = useState<string | null>(null);
  const [keyword, setKeyword] = useState(app.commits.query);
  const queryTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    setKeyword(app.commits.query);
  }, [app.commits.query]);
  useEffect(() => () => window.clearTimeout(queryTimer.current), []);
  const applyQuery = (value: string, immediate = false): void => {
    setKeyword(value);
    window.clearTimeout(queryTimer.current);
    if (immediate) {
      onQueryChange(value.trim());
      return;
    }
    queryTimer.current = window.setTimeout(
      () => onQueryChange(value.trim()),
      300
    );
  };
  const [menu, setMenu] = useState<CommitMenu | null>(null);
  const menuRef = useMenuKeyboard(Boolean(menu), () => setMenu(null));
  useDismissOnBlur(Boolean(menu), () => setMenu(null));
  const hover = useHoverDetail<CommitInfo>();

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const target = event.target as HTMLElement;
    if (target.closest('input, textarea, select, .tag-chip')) {
      return;
    }
    if (
      target.closest('.commit-files') &&
      event.key !== 'ArrowUp' &&
      event.key !== 'ArrowDown'
    ) {
      return;
    }
    const sha =
      target.closest('.commit-item')?.getAttribute('data-commit-sha') ??
      selectedSha;
    const commit = commits.items.find((item) => item.sha === sha);
    if (!commit) {
      return;
    }
    const isExpanded = expandedFiles.has(commit.sha);
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      const rows = Array.from(
        listRef.current?.querySelectorAll<HTMLElement>(
          '.commit-row, .commit-files .commit-file'
        ) ?? []
      );
      if (rows.length === 0) {
        return;
      }
      let index = rows.findIndex(
        (row) => row === target || row.contains(target)
      );
      if (index < 0 && selectedSha) {
        index = rows.findIndex(
          (row) =>
            row.classList.contains('commit-row') &&
            row.closest('.commit-item')?.getAttribute('data-commit-sha') ===
              selectedSha
        );
      }
      const nextIndex =
        event.key === 'ArrowDown'
          ? index < 0
            ? 0
            : index + 1
          : index < 0
            ? rows.length - 1
            : index - 1;
      const next = rows[nextIndex];
      if (!next) {
        return;
      }
      const nextSha = next
        .closest('.commit-item')
        ?.getAttribute('data-commit-sha');
      if (nextSha) {
        setSelectedSha(nextSha);
      }
      next.focus();
      return;
    }
    if (
      event.key === 'Enter' ||
      event.key === 'ArrowLeft' ||
      event.key === 'ArrowRight'
    ) {
      event.preventDefault();
      setSelectedSha(commit.sha);
      if (
        event.key === 'Enter' ||
        (event.key === 'ArrowRight' && !isExpanded) ||
        (event.key === 'ArrowLeft' && isExpanded)
      ) {
        onToggleCommitFiles(commit);
      }
    }
  };

  useEffect(() => {
    if (!menu) {
      return;
    }
    const close = () => setMenu(null);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenu(null);
      }
    };
    window.addEventListener('click', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  useEffect(() => {
    if (!commits.hasMore) {
      return;
    }
    const node = sentinelRef.current;
    if (!node) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          onLoadMore();
        }
      },
      { rootMargin: '120px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [commits.hasMore, commits.loading, onLoadMore]);

  return (
    <div className="commit-panel">
      <div className="commit-head">
        {branches.length > 0 && (
          <FilterSelect
            className="commit-branch-control"
            value={branch}
            options={orderedBranches.map((item) => ({
              value: item.name,
              label: item.name
            }))}
            placeholder={t('Select branch')}
            ariaLabel={t('Commits')}
            t={t}
            onChange={onBranchChange}
          />
        )}
        <div className="commit-head-side">
          {commits.loading && <span className="spinner-dot" />}
          <label
            className={`check-line filter-line ${!canFilter ? 'is-disabled' : ''}`}
            title={canFilter ? undefined : t('No email configured for the current Git user')}
          >
            <input
              type="checkbox"
              checked={commits.onlyMine}
              disabled={!canFilter}
              onChange={onToggleMine}
            />
            <span>{t('Only my commits')}</span>
          </label>
        </div>
      </div>

      <div className="commit-filter">
        <input
          type="text"
          className="commit-search-input"
          value={keyword}
          placeholder={t('Filter commits by message')}
          aria-label={t('Filter commits by message')}
          onChange={(event) => applyQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              applyQuery(keyword, true);
            } else if (event.key === 'Escape' && keyword) {
              event.stopPropagation();
              applyQuery('', true);
            }
          }}
        />
        {keyword && (
          <button
            type="button"
            className="icon-button commit-search-clear"
            title={t('Clear')}
            aria-label={t('Clear')}
            onClick={() => applyQuery('', true)}
          >
            {CLOSE_ICON}
          </button>
        )}
      </div>

      <div className="commit-list" ref={listRef} onKeyDown={handleKeyDown}>
        {commits.items.length === 0 && !commits.loading && (
          <div className="empty-state small">
            {commits.query.trim()
              ? t('No matching commits')
              : snapshot && !snapshot.hasCommits
                ? t('This repository has no commits yet')
                : t('No commits')}
          </div>
        )}
        {commits.items.map((commit) => {
          const tags = tagsBySha.get(commit.sha) ?? [];
          const isExpanded = expandedFiles.has(commit.sha);
          const filesState = commits.files[commit.sha];
          return (
            <div
              key={commit.sha}
              className="commit-item"
              data-commit-sha={commit.sha}
            >
              <div
                className={`commit-row ${selectedSha === commit.sha ? 'is-selected' : ''}`}
                tabIndex={-1}
                onMouseEnter={(event) => {
                  hover.show(commit.sha, commit, event.currentTarget);
                  onRequestCommitSummary(commit.sha);
                  onRequestCommitContainment(commit.sha, watchedRefs);
                }}
                onMouseLeave={hover.hide}
                onFocus={() => setSelectedSha(commit.sha)}
                onClick={() => setSelectedSha(commit.sha)}
                onContextMenu={(event) => {
                  event.preventDefault();
                  setSelectedSha(commit.sha);
                  setMenu({
                    kind: 'commit',
                    sha: commit.sha,
                    subject: commit.subject,
                    x: Math.min(event.clientX, window.innerWidth - 150),
                    y: Math.min(event.clientY, window.innerHeight - 160)
                  });
                }}
              >
                <button
                  type="button"
                  className={`commit-expand ${isExpanded ? 'is-open' : ''}`}
                  aria-expanded={isExpanded}
                  aria-label={
                    isExpanded
                      ? t('Collapse commit files')
                      : t('Expand commit files')
                  }
                  title={
                    isExpanded
                      ? t('Collapse commit files')
                      : t('Expand commit files')
                  }
                  onClick={(event) => {
                    event.stopPropagation();
                    setSelectedSha(commit.sha);
                    onToggleCommitFiles(commit);
                  }}
                >
                  {CHEVRON_RIGHT_ICON}
                </button>
              <span
                className="author-dot"
                style={{ background: colorFor(commit.author) }}
                aria-hidden="true"
              >
                {commit.author.slice(0, 1).toUpperCase()}
              </span>
              <div className="commit-main">
                <div className="commit-subject" title={commit.subject}>
                  {commit.subject}
                </div>
                <div className="commit-meta">
                  <span style={{ color: colorFor(commit.author) }}>
                    {commit.author}
                  </span>
                  <span>·</span>
                  <span>{formatRelative(commit.date, locale)}</span>
                  <span>·</span>
                  <code>{commit.shortSha}</code>
                </div>
              </div>
              {tags.length > 0 && (
                <div className="commit-tags">
                  {tags.slice(0, 2).map((tag) => (
                    <button
                      key={tag.name}
                      type="button"
                      className={`tag-chip ${tag.annotated ? 'annotated' : ''}`}
                      title={tag.subject || tag.name}
                      onClick={(event) => {
                        event.stopPropagation();
                        onSelectTag(tag);
                      }}
                    >
                      {tag.name}
                    </button>
                  ))}
                  {tags.length > 2 && (
                    <span className="tag-more" title={tags.map((tag) => tag.name).join(', ')}>
                      +{tags.length - 2}
                    </span>
                  )}
                </div>
              )}
              </div>
              {isExpanded && (
                <div className="commit-files">
                  {filesState?.loading && (
                    <div className="commit-file-hint">{t('Loading…')}</div>
                  )}
                  {filesState?.error && (
                    <div className="commit-file-hint error">
                      {filesState.error}
                    </div>
                  )}
                  {filesState &&
                    !filesState.loading &&
                    !filesState.error &&
                    filesState.items.length === 0 && (
                      <div className="commit-file-hint">{t('No files')}</div>
                    )}
                  {filesState?.items.map((file) => {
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
                        onClick={() => {
                          setSelectedSha(commit.sha);
                          onOpenCommitFile(commit.sha, file);
                        }}
                        onContextMenu={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          setSelectedSha(commit.sha);
                          setMenu({
                            kind: 'file',
                            sha: commit.sha,
                            file,
                            x: Math.min(event.clientX, window.innerWidth - 170),
                            y: Math.min(event.clientY, window.innerHeight - 140)
                          });
                        }}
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
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
        {commits.loading && commits.items.length === 0 && (
          <div className="commit-loading">{t('Loading…')}</div>
        )}
        {commits.hasMore && (
          <div ref={sentinelRef} className="commit-sentinel" aria-hidden="true" />
        )}
      </div>

      <div className="commit-foot">
        <span className="commit-count-text">
          {commits.items.length}/{commits.total}
        </span>
      </div>

      {menu && menu.kind === 'commit' && (
        <div
          className="context-menu"
          role="menu"
          ref={menuRef}
          style={{ left: menu.x, top: menu.y }}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onRevertCommit(menu.sha);
              setMenu(null);
            }}
          >
            {t('Revert commit')}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onContextAction(menu.sha, 'cherryPick');
              setMenu(null);
            }}
          >
            {t('Cherry-pick')}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onContextAction(menu.sha, 'reset');
              setMenu(null);
            }}
          >
            {t('Reset')}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onContextAction(menu.sha, 'createTag');
              setMenu(null);
            }}
          >
            {t('Create tag')}
          </button>
          <div className="context-menu-separator" role="separator" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onCopy(menu.sha);
              setMenu(null);
            }}
          >
            {t('Copy hash')}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onCopy(menu.subject);
              setMenu(null);
            }}
          >
            {t('Copy message')}
          </button>
        </div>
      )}

      {menu && menu.kind === 'file' && (
        <div
          className="context-menu"
          role="menu"
          ref={menuRef}
          style={{ left: menu.x, top: menu.y }}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onOpenCommitFile(menu.sha, menu.file);
              setMenu(null);
            }}
          >
            {t('Open changes')}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onRevertCommitFile(menu.sha, menu.file);
              setMenu(null);
            }}
          >
            {t('Revert file changes')}
          </button>
          <div className="context-menu-separator" role="separator" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onCopy(menu.file.path);
              setMenu(null);
            }}
          >
            {t('Copy path')}
          </button>
        </div>
      )}

      {hover.active && (
        <HoverCard
          rect={hover.active.rect}
          onMouseEnter={hover.stay}
          onMouseLeave={hover.hide}
        >
          {(() => {
            const commit = hover.active.item;
            const summary = commits.summaries[hover.active.key]?.summary;
            return (
              <>
                <div className="commit-hover-head">
                  <span className="commit-hover-icon user">{USER_ICON}</span>
                  <span
                    className="commit-hover-author"
                    style={{ color: colorFor(commit.author) }}
                  >
                    {commit.author}
                  </span>
                  <span className="commit-hover-icon">{CLOCK_ICON}</span>
                  <span>{formatRelative(commit.date, locale)}</span>
                  <span className="commit-hover-date">
                    ({formatAbsolute(commit.date, locale)})
                  </span>
                </div>
                <div className="commit-hover-subject">{commit.subject}</div>
                <div className="commit-hover-stats">
                  {summary ? (
                    <>
                      <span>{t('Changed {0} files', summary.filesChanged)}</span>
                      <span className="commit-hover-add">
                        +{summary.additions}
                      </span>
                      <span className="commit-hover-del">
                        −{summary.deletions}
                      </span>
                    </>
                  ) : (
                    t('Loading…')
                  )}
                </div>
                {summary && summary.refs.length > 0 && (
                  <div className="commit-hover-refs">
                    {summary.refs.slice(0, 5).map((ref) => (
                      <span
                        key={`${ref.kind}:${ref.name}`}
                        className={`commit-hover-ref ${ref.kind}`}
                        title={ref.name}
                      >
                        {ref.kind === 'tag' && (
                          <span className="commit-hover-ref-icon">
                            {TAG_ICON}
                          </span>
                        )}
                        {ref.name}
                      </span>
                    ))}
                  </div>
                )}
                {watchedRefs.length > 0 && (
                  <div className="commit-hover-contains">
                    {watchedRefs.map((ref) => {
                      const entry =
                        commits.containment[
                          `${commit.sha}|${watchedRefs.join(',')}`
                        ];
                      const known =
                        entry && !entry.loading
                          ? Boolean(entry.contained?.includes(ref))
                          : null;
                      const branch = snapshot?.branches.find(
                        (item) => item.fullName === ref
                      );
                      const isCurrent = head?.fullName === ref;
                      return (
                        <span
                          key={ref}
                          className={`commit-hover-contains-chip ${
                            known === null
                              ? 'is-pending'
                              : known
                                ? 'is-yes'
                                : 'is-no'
                          } ${isCurrent ? 'is-current' : ''}`}
                          title={
                            isCurrent ? t('Current branch') : t('Watched branch')
                          }
                        >
                          <span className="commit-hover-contains-mark">
                            {known === null ? '…' : known ? '✓' : '✗'}
                          </span>
                          <span className="commit-hover-contains-name">
                            {branch && snapshot
                              ? branchDisplayName(branch, snapshot)
                              : branch?.name ?? ref}
                          </span>
                        </span>
                      );
                    })}
                  </div>
                )}
                <div className="commit-hover-sha">
                  <span>{commit.shortSha}</span>
                  <button
                    type="button"
                    className="icon-button"
                    title={t('Copy hash')}
                    aria-label={t('Copy hash')}
                    onClick={() => onCopy(commit.sha)}
                  >
                    {COPY_ICON}
                  </button>
                </div>
              </>
            );
          })()}
        </HoverCard>
      )}
    </div>
  );
}

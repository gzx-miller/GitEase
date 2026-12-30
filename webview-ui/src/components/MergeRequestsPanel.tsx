import { useEffect, useMemo, useState } from 'react';
import {
  CHEVRON_RIGHT_ICON,
  COPY_ICON,
  EXTERNAL_LINK_ICON,
  EYE_ICON
} from '../actionIcons';
import type {
  CommitFile,
  MergeRequestMergeOptions,
  MergeRequestSummary
} from '../../../src/git/types';
import type { T } from '../i18n';
import type { MergeRequestFilter, MergeRequestsState } from '../state';
import { CommitDiffList } from './CommitDiffList';
import { FilterSelect } from './FilterSelect';
import { MergeRequestReviewDialog } from './MergeRequestReviewDialog';

interface Props {
  state: MergeRequestsState;
  currentBranch: string | null;
  locale: string;
  t: T;
  pinnedSources: string[];
  watchBranches: string[];
  onFilter: (filter: MergeRequestFilter) => void;
  onTogglePinSource: (source: string) => void;
  onToggleMine: (value: boolean) => void;
  onToggleDiff: (item: MergeRequestSummary) => void;
  onReview: (item: MergeRequestSummary) => void;
  onApprove: (item: MergeRequestSummary) => void;
  onMerge: (
    item: MergeRequestSummary,
    options: MergeRequestMergeOptions
  ) => void;
  onCloseReview: () => void;
  onLoadMore: () => void;
  onOpenCommitFile: (hash: string, file: CommitFile) => void;
  onOpenExternal: (url: string) => void;
  onCopy: (text: string) => void;
}

const FILTERS: Array<{ key: MergeRequestFilter; label: string }> = [
  { key: 'open', label: 'Open' },
  { key: 'merged', label: 'Merged' },
  { key: 'closed', label: 'Closed' },
  { key: 'all', label: 'All' }
];

function stateLabel(item: MergeRequestSummary): string {
  const label = item.state.toLowerCase();
  return label === 'opened' ? 'open' : label;
}

export function MergeRequestsPanel({
  state,
  currentBranch,
  locale,
  t,
  pinnedSources,
  watchBranches,
  onFilter,
  onTogglePinSource,
  onToggleMine,
  onToggleDiff,
  onReview,
  onApprove,
  onMerge,
  onCloseReview,
  onLoadMore,
  onOpenCommitFile,
  onOpenExternal,
  onCopy
}: Props) {
  const [source, setSource] = useState(currentBranch ?? '');

  useEffect(() => {
    setSource(currentBranch ?? '');
  }, [currentBranch]);

  const sourceOptions = useMemo(() => {
    const items = new Set<string>();
    for (const item of state.items) {
      if (item.source) {
        items.add(item.source);
      }
    }
    if (currentBranch) {
      items.add(currentBranch);
    }
    if (source) {
      items.add(source);
    }
    return [...items]
      .sort((left, right) => left.localeCompare(right))
      .map((value) => ({ value, label: value }));
  }, [state.items, currentBranch, source]);

  const bySource = useMemo(
    () =>
      source
        ? state.items.filter((item) => item.source === source)
        : state.items,
    [state.items, source]
  );

  const scoped = useMemo(() => {
    if (!state.onlyMine || !state.viewer) {
      return bySource;
    }
    const viewer = state.viewer;
    return bySource.filter(
      (item) =>
        item.author === viewer || Boolean(item.reviewers?.includes(viewer))
    );
  }, [bySource, state.onlyMine, state.viewer]);

  const counts = useMemo(() => {
    const next: Record<MergeRequestFilter, number> = {
      open: 0,
      merged: 0,
      closed: 0,
      all: scoped.length
    };
    for (const item of scoped) {
      const label = stateLabel(item);
      if (label === 'open' || label === 'draft') {
        next.open += 1;
      } else if (label === 'merged') {
        next.merged += 1;
      } else if (label === 'closed') {
        next.closed += 1;
      }
    }
    return next;
  }, [scoped]);

  const visible = useMemo(
    () =>
      scoped.filter((item) => {
        if (state.filter === 'all') {
          return true;
        }
        const label = stateLabel(item);
        if (state.filter === 'open') {
          return label === 'open' || label === 'draft';
        }
        return label === state.filter;
      }),
    [scoped, state.filter]
  );

  const reviewItem = state.reviewing
    ? state.items.find((item) => item.id === state.reviewing)
    : undefined;

  if (state.loading && state.items.length === 0) {
    return <p className="panel-hint">{t('Loading…')}</p>;
  }
  if (state.error && state.items.length === 0) {
    return <p className="panel-hint error">{state.error}</p>;
  }
  if (state.items.length === 0) {
    return <p className="panel-hint">{t('No merge requests')}</p>;
  }

  return (
    <div className="mr-panel">
      <div className="mr-toolbar">
        <FilterSelect
          className="mr-source-control"
          value={source}
          options={sourceOptions}
          placeholder={t('All source branches')}
          ariaLabel={t('Source branch')}
          t={t}
          allLabel={t('All source branches')}
          clearable
          pinned={Array.from(new Set([...watchBranches, ...pinnedSources]))}
          onTogglePin={onTogglePinSource}
          onChange={setSource}
        />
        <label
          className={`mr-only-mine ${state.viewer ? '' : 'is-disabled'}`}
          title={
            state.viewer ? undefined : t('Unable to detect the current user')
          }
        >
          <input
            type="checkbox"
            checked={state.onlyMine}
            disabled={!state.viewer}
            onChange={(event) => onToggleMine(event.target.checked)}
          />
          <span>{t('Only mine')}</span>
        </label>
      </div>
      <div
        className="mr-filters"
        role="group"
        aria-label={t('Merge requests')}
      >
        {FILTERS.map((filter) => (
          <button
            key={filter.key}
            type="button"
            className={`mr-filter${
              state.filter === filter.key ? ' active' : ''
            }`}
            aria-pressed={state.filter === filter.key}
            onClick={() => onFilter(filter.key)}
          >
            {t(filter.label)}
            <span className="mr-filter-count">{counts[filter.key]}</span>
          </button>
        ))}
      </div>
      <div className="mr-list">
        {bySource.length === 0 ? (
          <p className="panel-hint">{t('No merge requests for this branch')}</p>
        ) : visible.length === 0 ? (
          <p className="panel-hint">{t('No merge requests')}</p>
        ) : (
          visible.map((item) => {
          const label = stateLabel(item);
          const expandable = true;
          const expanded = expandable && state.expanded.includes(item.id);
          const diff = state.diffs[item.id];
          const approving = state.approving === item.id;
          const merging = state.merging === item.id;
          const titleContent = (
            <span className="mr-title">
              <span className="mr-id">#{item.id}</span>
              {item.title}
            </span>
          );
          return (
            <div
              key={`${item.id}-${item.url}`}
              className={`mr-item ${expanded ? 'is-open' : ''}`}
            >
              <div
                className={`mr-item-head ${expandable ? 'is-expandable' : ''}`}
              >
                {expandable ? (
                  <button
                    type="button"
                    className="mr-item-main"
                    aria-expanded={expanded}
                    onClick={() => onToggleDiff(item)}
                    onKeyDown={(event) => {
                      if (event.key === 'ArrowRight' && !expanded) {
                        event.preventDefault();
                        onToggleDiff(item);
                      } else if (event.key === 'ArrowLeft' && expanded) {
                        event.preventDefault();
                        onToggleDiff(item);
                      }
                    }}
                  >
                    <span
                      className={`commit-expand ${expanded ? 'is-open' : ''}`}
                      aria-hidden="true"
                    >
                      {CHEVRON_RIGHT_ICON}
                    </span>
                    {titleContent}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="mr-item-main is-link"
                    onClick={() => onOpenExternal(item.url)}
                  >
                    {titleContent}
                  </button>
                )}
                <div className="mr-meta mr-item-meta-row">
                  <span className={`mr-state ${label}`}>
                    {t(label.charAt(0).toUpperCase() + label.slice(1))}
                  </span>
                  <span className="mr-branches">
                    {item.source} → {item.target}
                  </span>
                  <span className="mr-item-actions">
                    {label === 'open' && (
                      <button
                        type="button"
                        className="icon-button mr-action"
                        title={t('Review')}
                        aria-label={t('Review')}
                        disabled={approving || merging}
                        onClick={() => onReview(item)}
                      >
                        {EYE_ICON}
                      </button>
                    )}
                    <button
                      type="button"
                      className="icon-button mr-action"
                      title={t('Copy link')}
                      aria-label={t('Copy link')}
                      onClick={() => onCopy(item.url)}
                    >
                      {COPY_ICON}
                    </button>
                    <button
                      type="button"
                      className="icon-button mr-open"
                      title={t('Open merge request page')}
                      aria-label={t('Open merge request page')}
                      onClick={() => onOpenExternal(item.url)}
                    >
                      {EXTERNAL_LINK_ICON}
                    </button>
                  </span>
                </div>
              </div>
              {expanded && (
                <div className="mr-diff">
                  {!diff || diff.loading ? (
                    <div className="merge-preview-status">
                      <span className="spinner-dot" />
                      <span>{t('Loading…')}</span>
                    </div>
                  ) : diff.error ? (
                    <div className="merge-preview-status is-error">
                      {diff.error}
                    </div>
                  ) : (
                    <>
                      <div className="mr-diff-head">
                        <span className="mr-diff-count">
                          {t(
                            '{0} commits · {1} files',
                            diff.commits.length,
                            diff.commits.reduce(
                              (sum, commit) => sum + commit.files.length,
                              0
                            )
                          )}
                        </span>
                        {diff.conflict === 'conflict' && (
                          <span className="merge-conflict-chip conflict">
                            {t('Has conflicts')}
                          </span>
                        )}
                      </div>
                      {diff.commits.length === 0 ? (
                        <div className="merge-preview-empty">
                          {t('No commits to merge')}
                        </div>
                      ) : (
                        <CommitDiffList
                          commits={diff.commits}
                          locale={locale}
                          t={t}
                          onOpenFile={onOpenCommitFile}
                        />
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          );
          })
        )}
        {state.hasMore && (
          <button
            type="button"
            className="ghost-button mr-load-more"
            disabled={state.loading}
            onClick={onLoadMore}
          >
            {state.loading ? t('Loading…') : t('Load more')}
          </button>
        )}
      </div>
      {reviewItem && (
        <MergeRequestReviewDialog
          item={reviewItem}
          t={t}
          approving={state.approving === reviewItem.id}
          merging={state.merging === reviewItem.id}
          onClose={onCloseReview}
          onApprove={() => onApprove(reviewItem)}
          onMerge={(options) => onMerge(reviewItem, options)}
        />
      )}
    </div>
  );
}

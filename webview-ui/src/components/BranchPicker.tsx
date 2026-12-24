import {
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import { createPortal } from 'react-dom';
import { CLOSE_ICON, PIN_ICON } from '../actionIcons';
import type { BranchRef, RepoSnapshot } from '../../../src/git/types';
import { formatRelative, type T } from '../i18n';
import { branchDisplayName, resolveWatchBranches, sortForPicker } from '../selection';
import { useAnchoredPopover } from '../hooks/useAnchoredPopover';
import { useDismissOnBlur } from '../hooks/useDismissOnBlur';

type Role = 'local' | 'remote';

interface Props {
  role: Role;
  label: string;
  branches: BranchRef[];
  snapshot: RepoSnapshot;
  locale: string;
  selected?: string;
  headName?: string;
  upstreamName?: string;
  busy?: boolean;
  checkoutBranch?: string | null;
  checkoutActive?: boolean;
  pinnedBranches: string[];
  watchBranches: string[];
  t: T;
  onSelect: (fullName: string | null) => void;
  onCheckout?: (fullName: string) => void;
  onTogglePin: (fullName: string) => void;
}

const FILTER_THRESHOLD = 12;

export function BranchPicker({
  role,
  label,
  branches,
  snapshot,
  locale,
  selected,
  headName,
  upstreamName,
  busy,
  checkoutBranch,
  checkoutActive,
  pinnedBranches,
  watchBranches,
  t,
  onSelect,
  onCheckout,
  onTogglePin
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const anchor = useAnchoredPopover(expanded, rootRef);
  useDismissOnBlur(expanded, () => {
    setExpanded(false);
    setQuery('');
  });

  useEffect(() => {
    setExpanded(false);
    setQuery('');
  }, [snapshot.root]);

  useEffect(() => {
    if (!expanded) {
      return;
    }
    const onMouseDown = (event: MouseEvent): void => {
      const target = event.target as Node;
      if (
        rootRef.current &&
        !rootRef.current.contains(target) &&
        popoverRef.current &&
        !popoverRef.current.contains(target)
      ) {
        setExpanded(false);
        setQuery('');
      }
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setExpanded(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', onMouseDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [expanded]);

  const sortPriority = useMemo(() => {
    const values = [
      ...resolveWatchBranches(branches, watchBranches).map(
        (branch) => branch.fullName
      ),
      ...pinnedBranches
    ];
    const fallback = role === 'local' ? [selected, headName] : [selected, upstreamName];
    for (const value of fallback) {
      if (value && !values.includes(value)) {
        values.push(value);
      }
    }
    return values;
  }, [pinnedBranches, watchBranches, branches, role, selected, headName, upstreamName]);

  const sorted = useMemo(
    () => sortForPicker(branches, sortPriority),
    [branches, sortPriority]
  );
  const visible = query.trim()
    ? sorted.filter((branch) =>
        branchDisplayName(branch, snapshot)
          .toLowerCase()
          .includes(query.trim().toLowerCase())
      )
    : sorted;

  const selectedBranch = selected
    ? branches.find((branch) => branch.fullName === selected)
    : undefined;
  const fallback = role === 'local' ? headName : upstreamName;
  const fallbackBranch = fallback
    ? branches.find((branch) => branch.fullName === fallback)
    : undefined;
  const isDefaultSelection = Boolean(
    selectedBranch &&
      (role === 'local'
        ? selectedBranch.head
        : selectedBranch.fullName === upstreamName)
  );
  // 与默认值相同的显式选择视为未选择，不展示可清除的选中态
  const explicitBranch = isDefaultSelection ? undefined : selectedBranch;
  const effective = selectedBranch ?? fallbackBranch;
  const canCheckout = Boolean(
    role === 'local' && selectedBranch && !selectedBranch.head && onCheckout
  );
  const checkoutPending = Boolean(checkoutBranch);
  const checkingSelection = Boolean(
    checkoutActive && selectedBranch && checkoutBranch === selectedBranch.fullName
  );
  const localChecking = role === 'local' && Boolean(checkoutActive);

  const choose = (fullName: string | null): void => {
    const branch = fullName
      ? branches.find((item) => item.fullName === fullName)
      : undefined;
    const isDefault =
      branch &&
      (role === 'local' ? branch.head : branch.fullName === upstreamName);
    onSelect(isDefault ? null : fullName);
    setExpanded(false);
    setQuery('');
  };

  return (
    <div ref={rootRef} className={`picker ${expanded ? 'is-open' : ''}`}>
      <div className="picker-head">
        {localChecking && (
          <span
            className="picker-progress"
            role="progressbar"
            aria-label={t('Checking out…')}
          />
        )}
        <button
          type="button"
          className="picker-main"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
          onKeyDown={(event) => {
            if (
              !expanded &&
              (event.key === 'ArrowDown' || event.key === 'ArrowUp')
            ) {
              event.preventDefault();
              setExpanded(true);
            }
          }}
        >
          <span className="picker-caret" aria-hidden="true">
            {expanded ? '▾' : '▸'}
          </span>
          <span className="picker-label">{label}</span>
          <span
            className={`picker-value ${effective ? '' : 'is-empty'} ${
              explicitBranch ? 'is-picked' : effective ? 'is-fallback' : ''
            }`}
          >
            {effective ? branchDisplayName(effective, snapshot) : t('No selection')}
          </span>
          {!explicitBranch && effective && (
            <span className="pill picker-default-pill">
              {role === 'local' ? t('Current') : t('Upstream')}
            </span>
          )}
        </button>
        {canCheckout && selectedBranch && (
          <button
            type="button"
            className="ghost-button picker-checkout"
            disabled={busy || checkoutPending}
            onClick={() => onCheckout?.(selectedBranch.fullName)}
          >
            {checkingSelection && (
              <span className="mini-spinner" aria-hidden="true" />
            )}
            {checkingSelection ? t('Checking out…') : t('Checkout')}
          </button>
        )}
        {explicitBranch && (
          <button
            type="button"
            className="icon-button picker-clear"
            title={t('Clear')}
            aria-label={t('Clear')}
            onClick={() => choose(null)}
          >
            {CLOSE_ICON}
          </button>
        )}
      </div>

      {expanded &&
        anchor &&
        createPortal(
          <div
            ref={popoverRef}
            className="picker-popover"
            style={{
              top: anchor.top,
              left: anchor.left,
              width: anchor.width,
              maxHeight: anchor.maxHeight
            }}
          >
            {sorted.length > FILTER_THRESHOLD && (
              <input
                type="search"
                className="picker-filter"
                placeholder={t('Filter branches')}
                aria-label={t('Filter branches')}
                autoFocus
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            )}
            <div className="picker-list">
              {visible.length === 0 && (
                <div className="picker-empty">
                  {sorted.length === 0
                    ? t('No branches')
                    : t('No matching branches')}
                </div>
              )}
              {visible.map((branch) => {
                const isHead = branch.fullName === headName;
                const isUpstream = branch.fullName === upstreamName;
                const isSelected = branch.fullName === explicitBranch?.fullName;
                const isPinned = pinnedBranches.includes(branch.fullName);
                const remoteLocalName =
                  branch.remoteBranch ?? branch.name.replace(/^[^/]+\//, '');
                const isRemoteHead =
                  role === 'remote' &&
                  snapshot.branches.some(
                    (item) =>
                      item.kind === 'local' &&
                      item.head &&
                      item.name === remoteLocalName
                  );
                const canCheckoutBranch =
                  Boolean(onCheckout) &&
                  (role === 'local' ? !isHead : !isRemoteHead);
                const checkingRow = Boolean(
                  checkoutActive && checkoutBranch === branch.fullName
                );
                return (
                  <div
                    key={branch.fullName}
                    className={`picker-row-wrap ${
                      canCheckoutBranch ? 'has-checkout' : ''
                    }`}
                  >
                    <button
                      type="button"
                      className={`picker-row ${isSelected ? 'is-selected' : ''} ${
                        isHead ? 'is-head' : ''
                      } ${isUpstream ? 'is-upstream' : ''}`}
                      aria-pressed={isSelected}
                      onClick={() => choose(isSelected ? null : branch.fullName)}
                    >
                      <span className="picker-row-name">
                        {branchDisplayName(branch, snapshot)}
                      </span>
                      <span className="picker-row-badges">
                        {isHead && <span className="pill current-pill">{t('Current')}</span>}
                        {isUpstream && <span className="pill upstream-pill">{t('Upstream')}</span>}
                        {isSelected && <span className="pill selected-pill">{t('Selected')}</span>}
                        {branch.kind === 'local' && (branch.ahead > 0 || branch.behind > 0) && (
                          <span className="count-badge">
                            {branch.ahead > 0 && (
                              <span className="ahead">↑{branch.ahead}</span>
                            )}
                            {branch.behind > 0 && (
                              <span className="behind">↓{branch.behind}</span>
                            )}
                          </span>
                        )}
                        <span className="picker-row-time">
                          {formatRelative(branch.commitDate, locale)}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className={`picker-pin ${isPinned ? 'is-pinned' : ''}`}
                      title={isPinned ? t('Unpin branch') : t('Pin branch')}
                      aria-label={isPinned ? t('Unpin branch') : t('Pin branch')}
                      aria-pressed={isPinned}
                      onClick={() => onTogglePin(branch.fullName)}
                    >
                      {PIN_ICON}
                    </button>
                    {canCheckoutBranch && (
                      <button
                        type="button"
                        className="picker-row-checkout"
                        disabled={busy || checkoutPending}
                        title={checkingRow ? t('Checking out…') : t('Checkout')}
                        onClick={(event) => {
                          event.stopPropagation();
                          onCheckout?.(branch.fullName);
                          setExpanded(false);
                          setQuery('');
                        }}
                      >
                        {checkingRow && (
                          <span className="mini-spinner" aria-hidden="true" />
                        )}
                        {checkingRow ? t('Checking out…') : t('Checkout')}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

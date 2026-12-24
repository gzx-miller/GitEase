import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent } from 'react';
import {
  CHEVRON_RIGHT_ICON,
  FILE_ICON,
  MINUS_ICON,
  PLUS_ICON,
  SPARKLE_ICON,
  UNDO_ICON
} from '../actionIcons';
import type { GitChange, RepoSnapshot } from '../../../src/git/types';
import type { T } from '../i18n';
import { useHoverDetail } from '../hooks/useHoverDetail';
import { useMenuKeyboard } from '../hooks/useMenuKeyboard';
import { useDismissOnBlur } from '../hooks/useDismissOnBlur';
import { HoverCard } from './HoverCard';

interface Props {
  snapshot: RepoSnapshot;
  t: T;
  busy: boolean;
  message: string;
  recentMessages: string[];
  generatingMessage: boolean;
  onMessageChange: (value: string) => void;
  onGenerateMessage: () => void;
  onOpen: (change: GitChange, staged: boolean) => void;
  onOpenFile: (changes: GitChange[]) => void;
  onStage: (paths: string[]) => void;
  onUnstage: (paths: string[]) => void;
  onDiscard: (paths: string[], untracked: boolean) => void;
  onStash: (paths: string[]) => void;
  onIgnore: (path: string, directory: boolean) => void;
  onCommit: (message: string) => void;
  onCopy: (text: string) => void;
}

interface ChangeGroup {
  key: string;
  label: string;
  items: GitChange[];
  staged: boolean;
}

interface ChangeSelection {
  groupKey: string;
  anchor: number;
  paths: string[];
}

function splitPath(relativePath: string): { name: string; dir: string } {
  const normalized = relativePath.replace(/\\/g, '/');
  const index = normalized.lastIndexOf('/');
  if (index === -1) {
    return { name: normalized, dir: '' };
  }
  return { name: normalized.slice(index + 1), dir: normalized.slice(0, index) };
}

function isConflicted(change: GitChange): boolean {
  if (change.untracked) {
    return false;
  }
  const pair = `${change.indexStatus}${change.workTreeStatus}`;
  return (
    change.indexStatus === 'U' ||
    change.workTreeStatus === 'U' ||
    pair === 'AA' ||
    pair === 'DD'
  );
}

function statusOf(change: GitChange, staged: boolean): string {
  if (change.untracked) {
    return 'U';
  }
  if (isConflicted(change)) {
    return '!';
  }
  const raw = staged ? change.indexStatus : change.workTreeStatus;
  return raw && raw !== ' ' && raw !== '!' ? raw : 'M';
}

function toneOf(status: string): string {
  if (status === '!') {
    return 'conflict';
  }
  if (status === 'D') {
    return 'deleted';
  }
  if (status === 'A' || status === '?') {
    return 'added';
  }
  if (status === 'R' || status === 'C') {
    return 'renamed';
  }
  if (status === 'U') {
    return 'untracked';
  }
  return 'modified';
}

export function ChangesList({
  snapshot,
  t,
  busy,
  message,
  recentMessages,
  generatingMessage,
  onMessageChange,
  onGenerateMessage,
  onOpen,
  onOpenFile,
  onStage,
  onUnstage,
  onDiscard,
  onStash,
  onIgnore,
  onCommit,
  onCopy
}: Props) {
  const [selection, setSelection] = useState<ChangeSelection | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [menu, setMenu] = useState<{
    group: ChangeGroup;
    change: GitChange;
    x: number;
    y: number;
  } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const menuRef = useMenuKeyboard(Boolean(menu), () => setMenu(null));
  useDismissOnBlur(Boolean(menu), () => setMenu(null));
  const hover = useHoverDetail<{ change: GitChange; group: ChangeGroup }>();
  const historyIndex = useRef(-1);
  const historyDraft = useRef('');
  const changes = snapshot.changes ?? [];
  const groups = useMemo<ChangeGroup[]>(() => {
    const conflicted = changes.filter((change) => isConflicted(change));
    const staged = changes.filter(
      (change) => !isConflicted(change) && change.staged
    );
    const pending = changes.filter(
      (change) =>
        !isConflicted(change) &&
        (change.untracked ||
          change.workTreeStatus !== ' ' ||
          !change.staged)
    );
    return [
      { key: 'conflicted', label: t('Merge Changes'), items: conflicted, staged: false },
      { key: 'staged', label: t('Staged changes'), items: staged, staged: true },
      { key: 'changes', label: t('Changes'), items: pending, staged: false }
    ].filter((group) => group.items.length > 0);
  }, [changes, t]);

  const visibleRows = useMemo(
    () =>
      groups
        .filter((group) => !collapsed[group.key])
        .flatMap((group) =>
          group.items.map((item) => ({ group, item }))
        ),
    [groups, collapsed]
  );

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
    window.addEventListener('contextmenu', close, true);
    window.addEventListener('scroll', close, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('contextmenu', close, true);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  if (groups.length === 0) {
    return <div className="empty-state small">{t('No changes')}</div>;
  }

  const stagedCount = groups.find((group) => group.key === 'staged')?.items.length ?? 0;
  const canCommit = Boolean(message.trim()) && stagedCount > 0 && !busy;
  const commitTip =
    stagedCount === 0
      ? t('Stage changes before committing')
      : !message.trim()
        ? t('Enter a commit message')
        : undefined;

  const handleRowClick = (
    event: MouseEvent<HTMLButtonElement>,
    group: ChangeGroup,
    change: GitChange,
    index: number
  ): void => {
    if (event.shiftKey && selection && selection.groupKey === group.key) {
      const start = Math.min(selection.anchor, index);
      const end = Math.max(selection.anchor, index);
      setSelection({
        groupKey: group.key,
        anchor: selection.anchor,
        paths: group.items
          .slice(start, end + 1)
          .map((item) => item.relativePath)
      });
    } else {
      setSelection({
        groupKey: group.key,
        anchor: index,
        paths: [change.relativePath]
      });
    }
    onOpen(change, group.staged);
  };

  const handleRowKeyDown = (
    event: ReactKeyboardEvent<HTMLDivElement>,
    group: ChangeGroup,
    change: GitChange
  ): void => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') {
      return;
    }
    const target = event.target as HTMLElement;
    if (target.closest('input, textarea, select')) {
      return;
    }
    event.preventDefault();
    const index = visibleRows.findIndex(
      (row) =>
        row.group.key === group.key && row.item.relativePath === change.relativePath
    );
    const nextIndex = event.key === 'ArrowDown' ? index + 1 : index - 1;
    const next = visibleRows[nextIndex];
    if (!next) {
      return;
    }
    setSelection({
      groupKey: next.group.key,
      anchor: next.group.items.indexOf(next.item),
      paths: [next.item.relativePath]
    });
    onOpen(next.item, next.group.staged);
    const key = `${next.group.key}:${next.item.relativePath}`;
    requestAnimationFrame(() => {
      const rows = listRef.current?.querySelectorAll<HTMLElement>('.change-row');
      const row = rows
        ? Array.from(rows).find((node) => node.dataset.rowKey === key)
        : undefined;
      row?.querySelector<HTMLButtonElement>('.change-main')?.focus();
    });
  };

  const itemsFor = (group: ChangeGroup, change: GitChange): GitChange[] => {
    if (
      selection?.groupKey === group.key &&
      selection.paths.includes(change.relativePath)
    ) {
      const items = group.items.filter((item) =>
        selection.paths.includes(item.relativePath)
      );
      if (items.length > 0) {
        return items;
      }
    }
    return [change];
  };

  const pathsFor = (group: ChangeGroup, change: GitChange): string[] =>
    itemsFor(group, change).map((item) => item.relativePath);

  const openTargets = (
    group: ChangeGroup,
    change: GitChange
  ): GitChange[] =>
    itemsFor(group, change).filter(
      (item) => statusOf(item, group.staged) !== 'D'
    );

  const toggleGroup = (key: string): void => {
    setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const discard = (group: ChangeGroup, change: GitChange): void => {
    const items = itemsFor(group, change);
    const tracked = items
      .filter((item) => !item.untracked)
      .map((item) => item.relativePath);
    const untracked = items
      .filter((item) => item.untracked)
      .map((item) => item.relativePath);
    if (tracked.length > 0) {
      onDiscard(tracked, false);
    }
    if (untracked.length > 0) {
      onDiscard(untracked, true);
    }
  };

  const openMenu = (
    event: MouseEvent<HTMLDivElement>,
    group: ChangeGroup,
    change: GitChange
  ): void => {
    event.preventDefault();
    if (
      selection?.groupKey !== group.key ||
      !selection.paths.includes(change.relativePath)
    ) {
      setSelection({
        groupKey: group.key,
        anchor: group.items.indexOf(change),
        paths: [change.relativePath]
      });
    }
    setMenu({
      group,
      change,
      x: Math.min(event.clientX, window.innerWidth - 180),
      y: Math.min(event.clientY, window.innerHeight - 240)
    });
  };

  const copyPaths = (
    group: ChangeGroup,
    change: GitChange,
    relative: boolean
  ): string =>
    itemsFor(group, change)
      .map((item) => (relative ? item.relativePath : item.path))
      .join('\n');

  return (
    <div className="changes-list" ref={listRef}>
      <div className="commit-box">
        <input
          type="text"
          className="commit-input"
          placeholder={t('Commit message')}
          value={message}
          onChange={(event) => {
            historyIndex.current = -1;
            historyDraft.current = '';
            onMessageChange(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
              const history = recentMessages
                .map((subject) => subject.trim())
                .filter(
                  (subject, index, all) =>
                    subject.length > 0 && all.indexOf(subject) === index
                );
              if (history.length === 0) {
                return;
              }
              event.preventDefault();
              if (event.key === 'ArrowUp') {
                if (historyIndex.current === -1) {
                  historyDraft.current = message;
                  historyIndex.current = 0;
                } else {
                  historyIndex.current = Math.min(
                    historyIndex.current + 1,
                    history.length - 1
                  );
                }
                onMessageChange(history[historyIndex.current]);
              } else if (historyIndex.current !== -1) {
                if (historyIndex.current === 0) {
                  historyIndex.current = -1;
                  onMessageChange(historyDraft.current);
                } else {
                  historyIndex.current -= 1;
                  onMessageChange(history[historyIndex.current]);
                }
              }
              return;
            }
            if (event.key === 'Enter' && canCommit) {
              onCommit(message.trim());
            }
          }}
        />
        <button
          type="button"
          className="icon-button commit-generate"
          title={
            generatingMessage
              ? t('Generating…')
              : t('Generate commit message')
          }
          aria-label={
            generatingMessage
              ? t('Generating…')
              : t('Generate commit message')
          }
          disabled={busy || stagedCount === 0 || generatingMessage}
          onClick={onGenerateMessage}
        >
          {SPARKLE_ICON}
        </button>
        <span
          className={`commit-submit-wrap ${canCommit ? '' : 'is-disabled'}`}
          title={canCommit ? undefined : commitTip}
        >
          <button
            type="button"
            className="primary-button commit-submit"
            disabled={!canCommit}
            onClick={() => onCommit(message.trim())}
          >
            {t('Commit')}
          </button>
        </span>
      </div>
      {groups.map((group) => {
        const isCollapsed = Boolean(collapsed[group.key]);
        return (
          <div className="change-group" key={group.key}>
            <div
              className={`change-group-head ${isCollapsed ? 'is-collapsed' : ''}`}
            >
              <button
                type="button"
                className="change-group-toggle"
                aria-expanded={!isCollapsed}
                onClick={() => toggleGroup(group.key)}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowLeft' && !isCollapsed) {
                    event.preventDefault();
                    toggleGroup(group.key);
                  } else if (event.key === 'ArrowRight' && isCollapsed) {
                    event.preventDefault();
                    toggleGroup(group.key);
                  }
                }}
              >
                <span className="change-group-chevron">
                  {CHEVRON_RIGHT_ICON}
                </span>
                <span>{group.label}</span>
                <span className="count-chip">{group.items.length}</span>
              </button>
              <div className="change-group-actions">
                {group.key === 'staged' && (
                  <button
                    type="button"
                    className="icon-button change-group-action"
                    title={t('Unstage all')}
                    aria-label={t('Unstage all')}
                    disabled={busy}
                    onClick={() =>
                      onUnstage(group.items.map((item) => item.relativePath))
                    }
                  >
                    {MINUS_ICON}
                  </button>
                )}
                {group.key === 'changes' && (
                  <button
                    type="button"
                    className="icon-button change-group-action"
                    title={t('Stage all')}
                    aria-label={t('Stage all')}
                    disabled={busy}
                    onClick={() =>
                      onStage(group.items.map((item) => item.relativePath))
                    }
                  >
                    {PLUS_ICON}
                  </button>
                )}
              </div>
            </div>
            {!isCollapsed &&
              group.items.map((change, index) => {
            const { name, dir } = splitPath(change.relativePath);
            const status = statusOf(change, group.staged);
            const selected =
              selection?.groupKey === group.key &&
              selection.paths.includes(change.relativePath);
            return (
              <div
                key={`${group.key}:${change.relativePath}`}
                data-row-key={`${group.key}:${change.relativePath}`}
                className={`change-row ${selected ? 'is-selected' : ''} ${
                  status === 'D' ? 'is-deleted' : ''
                }`}
                onContextMenu={(event) => openMenu(event, group, change)}
                onKeyDown={(event) => handleRowKeyDown(event, group, change)}
              >
                <button
                  type="button"
                  className="change-main"
                  onMouseEnter={(event) =>
                    hover.show(
                      `${group.key}:${change.relativePath}`,
                      { change, group },
                      event.currentTarget
                    )
                  }
                  onMouseLeave={hover.hide}
                  onClick={(event) =>
                    handleRowClick(event, group, change, index)
                  }
                >
                  <span className="change-file-icon" aria-hidden="true">
                    {FILE_ICON}
                  </span>
                  <span className="change-name">{name}</span>
                  {dir && <span className="change-dir">{dir}</span>}
                  <span className={`change-status ${toneOf(status)}`}>
                    {status}
                  </span>
                </button>
                <div className="change-actions">
                  {group.staged ? (
                    <button
                      type="button"
                      className="icon-button change-action"
                      title={t('Unstage')}
                      aria-label={t('Unstage')}
                      disabled={busy}
                      onClick={() => onUnstage(pathsFor(group, change))}
                    >
                      {MINUS_ICON}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="icon-button change-action"
                      title={t('Stage')}
                      aria-label={t('Stage')}
                      disabled={busy}
                      onClick={() => onStage(pathsFor(group, change))}
                    >
                      {PLUS_ICON}
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-button change-action danger"
                    title={t('Discard changes')}
                    aria-label={t('Discard changes')}
                    disabled={busy}
                    onClick={() => discard(group, change)}
                  >
                    {UNDO_ICON}
                  </button>
                </div>
                {hover.active?.key === `${group.key}:${change.relativePath}` && (
                  <HoverCard
                    rect={hover.active.rect}
                    onMouseEnter={hover.stay}
                    onMouseLeave={hover.hide}
                  >
                    <div className="hover-card-title">
                      <span className={`change-badge ${toneOf(status)}`}>
                        {status}
                      </span>
                      <span>{group.label}</span>
                      {change.untracked && (
                        <span className="pill">{t('Untracked')}</span>
                      )}
                      {isConflicted(change) && (
                        <span className="pill">{t('Conflict')}</span>
                      )}
                    </div>
                    <div className="hover-card-path">{change.relativePath}</div>
                    {change.oldPath && (
                      <div className="hover-card-subject">
                        {t('Renamed from {0}', change.oldPath)}
                      </div>
                    )}
                    <div className="hover-card-facts">
                      <span>{change.staged ? t('Staged') : t('Unstaged')}</span>
                      <span>
                        {t('Index status')}: {change.indexStatus.trim() || '—'}
                      </span>
                      <span>
                        {t('Work tree status')}:{' '}
                        {change.workTreeStatus.trim() || '—'}
                      </span>
                    </div>
                  </HoverCard>
                )}
              </div>
            );
          })}
          </div>
        );
      })}
      {menu && (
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
              for (const item of itemsFor(menu.group, menu.change)) {
                onOpen(item, menu.group.staged);
              }
              setMenu(null);
            }}
          >
            {t('Open changes')}
          </button>
          {statusOf(menu.change, menu.group.staged) !== 'D' && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onOpenFile(openTargets(menu.group, menu.change));
                setMenu(null);
              }}
            >
              {t('Open file')}
            </button>
          )}
          <div className="context-menu-separator" role="separator" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              if (menu.group.staged) {
                onUnstage(pathsFor(menu.group, menu.change));
              } else {
                onStage(pathsFor(menu.group, menu.change));
              }
              setMenu(null);
            }}
          >
            {menu.group.staged ? t('Unstage') : t('Stage')}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onStash(pathsFor(menu.group, menu.change));
              setMenu(null);
            }}
          >
            {t('Stash')}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              discard(menu.group, menu.change);
              setMenu(null);
            }}
          >
            {t('Discard changes')}
          </button>
          {menu.change.untracked && (
            <>
              <div className="context-menu-separator" role="separator" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onIgnore(menu.change.relativePath, false);
                  setMenu(null);
                }}
              >
                {t('Ignore this file')}
              </button>
              {splitPath(menu.change.relativePath).dir && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onIgnore(splitPath(menu.change.relativePath).dir, true);
                    setMenu(null);
                  }}
                >
                  {t('Ignore this directory')}
                </button>
              )}
            </>
          )}
          <div className="context-menu-separator" role="separator" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onCopy(copyPaths(menu.group, menu.change, false));
              setMenu(null);
            }}
          >
            {t('Copy path')}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onCopy(copyPaths(menu.group, menu.change, true));
              setMenu(null);
            }}
          >
            {t('Copy relative path')}
          </button>
        </div>
      )}
    </div>
  );
}

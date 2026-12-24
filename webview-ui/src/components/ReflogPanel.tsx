import {
  useEffect,
  useState,
  type MouseEvent as ReactMouseEvent
} from 'react';
import type { ReflogEntry } from '../../../src/git/types';
import { formatAbsolute, formatRelative, shortSha, type T } from '../i18n';
import { useDismissOnBlur } from '../hooks/useDismissOnBlur';
import { useHoverDetail } from '../hooks/useHoverDetail';
import { useMenuKeyboard } from '../hooks/useMenuKeyboard';
import { HoverCard } from './HoverCard';

interface Props {
  entries: ReflogEntry[];
  locale: string;
  t: T;
  canAct: boolean;
  onAction: (
    entry: ReflogEntry,
    action: 'createBranch' | 'reset' | 'cherryPick'
  ) => void;
  onCopy: (text: string) => void;
}

export function ReflogPanel({
  entries,
  locale,
  t,
  canAct,
  onAction,
  onCopy
}: Props) {
  const [selected, setSelected] = useState<string | null>(null);
  const [menu, setMenu] = useState<{
    entry: ReflogEntry;
    x: number;
    y: number;
  } | null>(null);
  const menuRef = useMenuKeyboard(Boolean(menu), () => setMenu(null));
  useDismissOnBlur(Boolean(menu), () => setMenu(null));
  const hover = useHoverDetail<ReflogEntry>();

  useEffect(() => {
    if (!menu) {
      return undefined;
    }
    const close = (): void => setMenu(null);
    const onMouseDown = (event: MouseEvent): void => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenu(null);
      }
    };
    document.addEventListener('mousedown', onMouseDown, true);
    window.addEventListener('contextmenu', close, true);
    return () => {
      document.removeEventListener('mousedown', onMouseDown, true);
      window.removeEventListener('contextmenu', close, true);
    };
  }, [menu]);

  const openMenu = (
    event: ReactMouseEvent<HTMLDivElement>,
    entry: ReflogEntry
  ): void => {
    event.preventDefault();
    setSelected(entry.selector);
    setMenu({
      entry,
      x: Math.min(event.clientX, window.innerWidth - 180),
      y: Math.min(event.clientY, window.innerHeight - 200)
    });
  };

  if (entries.length === 0) {
    return <p className="panel-hint">{t('No reflog entries')}</p>;
  }

  return (
    <div className="reflog-list">
      {entries.map((entry) => {
        const isSelected = selected === entry.selector;
        const text = entry.message
          ? `${entry.action}: ${entry.message}`
          : entry.action;
        return (
          <div
            key={entry.selector}
            className={`reflog-item ${isSelected ? 'is-selected' : ''}`}
            onContextMenu={(event) => openMenu(event, entry)}
          >
            <button
              type="button"
              className="reflog-row"
              aria-pressed={isSelected}
              onMouseEnter={(event) =>
                hover.show(entry.selector, entry, event.currentTarget)
              }
              onMouseLeave={hover.hide}
              onClick={() =>
                setSelected(isSelected ? null : entry.selector)
              }
            >
              <span className="reflog-selector">{entry.selector}</span>
              <span className="reflog-message">{text}</span>
              <span className="reflog-meta">
                <code>{shortSha(entry.sha)}</code>
                <span>{formatRelative(entry.date, locale)}</span>
              </span>
            </button>
            {isSelected && (
              <div className="reflog-actions">
                <button
                  type="button"
                  className="ghost-button"
                  disabled={!canAct}
                  onClick={() => onAction(entry, 'createBranch')}
                >
                  {t('Create branch')}
                </button>
                <button
                  type="button"
                  className="ghost-button"
                  disabled={!canAct}
                  onClick={() => onAction(entry, 'reset')}
                >
                  {t('Reset')}
                </button>
              </div>
            )}
            {hover.active?.key === entry.selector && (
              <HoverCard
                rect={hover.active.rect}
                onMouseEnter={hover.stay}
                onMouseLeave={hover.hide}
              >
                <div className="hover-card-title">
                  <span className="hover-card-name">{entry.selector}</span>
                  <code>{shortSha(entry.sha)}</code>
                </div>
                <div className="hover-card-subject">{text}</div>
                <div className="hover-card-muted">
                  {formatRelative(entry.date, locale)} ·{' '}
                  {formatAbsolute(entry.date, locale)}
                </div>
              </HoverCard>
            )}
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
            disabled={!canAct}
            onClick={() => {
              onAction(menu.entry, 'createBranch');
              setMenu(null);
            }}
          >
            {t('Create branch')}
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!canAct}
            onClick={() => {
              onAction(menu.entry, 'reset');
              setMenu(null);
            }}
          >
            {t('Reset to here…')}
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!canAct}
            onClick={() => {
              onAction(menu.entry, 'cherryPick');
              setMenu(null);
            }}
          >
            {t('Cherry-pick')}
          </button>
          <div className="context-menu-separator" role="separator" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onCopy(menu.entry.sha);
              setMenu(null);
            }}
          >
            {t('Copy hash')}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onCopy(menu.entry.selector);
              setMenu(null);
            }}
          >
            {t('Copy selector')}
          </button>
        </div>
      )}
    </div>
  );
}

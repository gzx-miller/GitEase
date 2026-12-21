import { useState } from 'react';
import type { ReflogEntry } from '../../../src/git/types';
import { formatAbsolute, formatRelative, shortSha, type T } from '../i18n';
import { useHoverDetail } from '../hooks/useHoverDetail';
import { HoverCard } from './HoverCard';

interface Props {
  entries: ReflogEntry[];
  locale: string;
  t: T;
  canAct: boolean;
  onAction: (entry: ReflogEntry, action: 'createBranch' | 'reset') => void;
}

export function ReflogPanel({ entries, locale, t, canAct, onAction }: Props) {
  const [selected, setSelected] = useState<string | null>(null);
  const hover = useHoverDetail<ReflogEntry>();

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
    </div>
  );
}

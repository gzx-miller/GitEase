import {
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import { createPortal } from 'react-dom';
import { CHEVRON_RIGHT_ICON, CLOSE_ICON, PIN_ICON } from '../actionIcons';
import type { T } from '../i18n';
import { useAnchoredPopover } from '../hooks/useAnchoredPopover';
import { useDismissOnBlur } from '../hooks/useDismissOnBlur';

export interface FilterOption {
  value: string;
  label: string;
}

interface Props {
  value: string;
  options: FilterOption[];
  placeholder: string;
  ariaLabel: string;
  t: T;
  onChange: (value: string) => void;
  allLabel?: string;
  clearable?: boolean;
  pinned?: string[];
  onTogglePin?: (value: string) => void;
  className?: string;
}

export function FilterSelect({
  value,
  options,
  placeholder,
  ariaLabel,
  t,
  onChange,
  allLabel,
  clearable,
  pinned,
  onTogglePin,
  className
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const controlRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const anchor = useAnchoredPopover(open, controlRef);

  const selected = options.find((option) => option.value === value);

  const ordered = useMemo(() => {
    if (!pinned || pinned.length === 0) {
      return options;
    }
    const rank = new Map(pinned.map((item, index) => [item, index]));
    return [...options].sort((left, right) => {
      const leftRank = rank.get(left.value) ?? Number.MAX_SAFE_INTEGER;
      const rightRank = rank.get(right.value) ?? Number.MAX_SAFE_INTEGER;
      return leftRank - rightRank;
    });
  }, [options, pinned]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) {
      return ordered;
    }
    return ordered.filter((option) =>
      option.label.toLowerCase().includes(needle)
    );
  }, [ordered, query]);

  const close = (): void => {
    setOpen(false);
    setQuery('');
  };

  useDismissOnBlur(open, close);

  useEffect(() => {
    if (!open) {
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
        close();
      }
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    };
    document.addEventListener('mousedown', onMouseDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const choose = (next: string): void => {
    onChange(next);
    close();
  };

  return (
    <div
      ref={rootRef}
      className={`filter-select ${open ? 'is-open' : ''} ${
        className ?? ''
      }`}
    >
      <div className="filter-select-control" ref={controlRef}>
        <input
          type="text"
          className="filter-select-input"
          aria-label={ariaLabel}
          placeholder={placeholder}
          value={query || selected?.label || ''}
          onFocus={(event) => {
            setOpen(true);
            event.currentTarget.select();
          }}
          onClick={() => setOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
        />
        {clearable && value && (
          <button
            type="button"
            className="filter-select-clear"
            title={t('Clear')}
            aria-label={t('Clear')}
            onClick={() => {
              onChange('');
              close();
            }}
          >
            {CLOSE_ICON}
          </button>
        )}
        <button
          type="button"
          className={`filter-select-toggle ${open ? 'is-open' : ''}`}
          title={open ? t('Collapse options') : t('Expand options')}
          aria-label={open ? t('Collapse options') : t('Expand options')}
          aria-expanded={open}
          onClick={() => {
            if (open) {
              close();
            } else {
              setQuery('');
              setOpen(true);
            }
          }}
        >
          {CHEVRON_RIGHT_ICON}
        </button>
      </div>

      {open &&
        anchor &&
        createPortal(
          <div
            ref={popoverRef}
            className="picker-popover filter-select-popover"
            style={{
              top: anchor.top,
              left: anchor.left,
              width: anchor.width,
              maxHeight: anchor.maxHeight
            }}
          >
            <div className="picker-list">
              {allLabel && !query.trim() && (
                <button
                  type="button"
                  className={`picker-row ${
                    value === '' ? 'is-selected' : ''
                  }`}
                  onClick={() => choose('')}
                >
                  <span className="picker-row-name">{allLabel}</span>
                  {value === '' && (
                    <span className="picker-row-badges">
                      <span className="pill selected-pill">
                        {t('Selected')}
                      </span>
                    </span>
                  )}
                </button>
              )}
              {filtered.length === 0 && (
                <div className="picker-empty">
                  {options.length === 0
                    ? t('No branches')
                    : t('No matching branches')}
                </div>
              )}
              {filtered.map((option) => {
                const isSelected = option.value === value;
                const isPinned = Boolean(pinned?.includes(option.value));
                return (
                  <div key={option.value} className="picker-row-wrap">
                    <button
                      type="button"
                      className={`picker-row ${
                        isSelected ? 'is-selected' : ''
                      }`}
                      aria-pressed={isSelected}
                      onClick={() => choose(option.value)}
                    >
                      <span className="picker-row-name">{option.label}</span>
                      {isSelected && (
                        <span className="picker-row-badges">
                          <span className="pill selected-pill">
                            {t('Selected')}
                          </span>
                        </span>
                      )}
                    </button>
                    {onTogglePin && (
                      <button
                        type="button"
                        className={`picker-pin ${
                          isPinned ? 'is-pinned' : ''
                        }`}
                        title={
                          isPinned ? t('Unpin branch') : t('Pin branch')
                        }
                        aria-label={
                          isPinned ? t('Unpin branch') : t('Pin branch')
                        }
                        aria-pressed={isPinned}
                        onClick={() => onTogglePin(option.value)}
                      >
                        {PIN_ICON}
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

import { useRef, useState } from 'react';
import type {
  FocusEvent as ReactFocusEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode
} from 'react';

export interface SectionHeight {
  size: number;
  min: number;
}

interface Props {
  id: string;
  label: string;
  open: boolean;
  onToggle: () => void;
  badge?: number;
  action?: ReactNode;
  inline?: ReactNode;
  actionAlign?: 'start' | 'end';
  progress?: boolean;
  progressLabel?: string;
  height?: SectionHeight;
  onHeightChange?: (id: string, height: SectionHeight) => void;
  onFocusEnter?: () => void;
  resizable?: boolean;
  children: ReactNode;
}

const MIN_VISIBLE_ROWS = 5.5;
const FALLBACK_ROW_HEIGHT = 24;

const ROW_SELECTORS = [
  '.change-row',
  '.commit-row',
  '.stash-row',
  '.mr-item-head',
  '.run-head'
].join(', ');

function minimumHeight(section: HTMLElement): number {
  const head = section.querySelector('.accordion-head');
  const body = section.querySelector('.accordion-body');
  const row = body?.querySelector(ROW_SELECTORS);
  const headHeight = head?.getBoundingClientRect().height ?? 36;
  const rowHeight =
    row instanceof HTMLElement && row.getBoundingClientRect().height > 0
      ? row.getBoundingClientRect().height
      : FALLBACK_ROW_HEIGHT;
  return Math.round(headHeight + MIN_VISIBLE_ROWS * rowHeight);
}

interface ResizeTarget {
  el: HTMLElement;
  start: number;
  min: number;
}

function collectOpenSiblings(
  section: HTMLElement,
  direction: 'up' | 'down'
): ResizeTarget[] {
  const targets: ResizeTarget[] = [];
  let node =
    direction === 'up'
      ? section.previousElementSibling
      : section.nextElementSibling;
  while (node) {
    if (
      node instanceof HTMLElement &&
      node.classList.contains('accordion') &&
      node.classList.contains('open')
    ) {
      const start = node.getBoundingClientRect().height;
      targets.push({
        el: node,
        start,
        min: Math.min(start, minimumHeight(node))
      });
    }
    node =
      direction === 'up'
        ? node.previousElementSibling
        : node.nextElementSibling;
  }
  return targets;
}

export function Accordion({
  id,
  label,
  open,
  onToggle,
  badge,
  action,
  inline,
  actionAlign = 'end',
  progress,
  progressLabel,
  height,
  onHeightChange,
  onFocusEnter,
  resizable = true,
  children
}: Props) {
  const sectionRef = useRef<HTMLElement>(null);
  const [resizing, setResizing] = useState(false);

  const handleResizeStart = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const section = sectionRef.current;
    const parent = section?.parentElement;
    if (!section || !parent) {
      return;
    }
    event.preventDefault();
    const startY = event.clientY;
    const startHeight = section.getBoundingClientRect().height;
    // 上方相邻项优先吸收高度变化；到最小高度后继续向上寻找可压缩的空间
    const above = collectOpenSiblings(section, 'up');
    const below = collectOpenSiblings(section, 'down');
    const minSelf = Math.min(startHeight, minimumHeight(section));
    const shrinkable = above.reduce(
      (sum, target) => sum + Math.max(0, target.start - target.min),
      0
    );
    const occupied = Array.from(parent.children).reduce(
      (sum, node) => sum + (node as HTMLElement).getBoundingClientRect().height,
      0
    );
    const free = Math.max(0, parent.clientHeight - occupied);
    const maxSelf = startHeight + shrinkable + free;

    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    setResizing(true);
    document.body.classList.add('is-resizing');

    const onMove = (move: PointerEvent) => {
      const next = Math.round(
        Math.min(maxSelf, Math.max(minSelf, startHeight - (move.clientY - startY)))
      );
      const growth = next - startHeight;
      onHeightChange?.(id, { size: next, min: minSelf });
      if (growth > 0) {
        let remaining = growth;
        for (const target of above) {
          if (remaining <= 0) {
            break;
          }
          const room = Math.max(0, target.start - target.min);
          if (room <= 0) {
            continue;
          }
          const take = Math.min(room, remaining);
          onHeightChange?.(target.el.id, {
            size: Math.round(target.start - take),
            min: target.min
          });
          remaining -= take;
        }
      } else if (growth < 0) {
        const absorber = above[0] ?? below[0];
        if (absorber) {
          onHeightChange?.(absorber.el.id, {
            size: Math.round(absorber.start - growth),
            min: absorber.min
          });
        }
      }
    };
    const onEnd = () => {
      setResizing(false);
      document.body.classList.remove('is-resizing');
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerup', onEnd);
      target.removeEventListener('pointercancel', onEnd);
    };
    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerup', onEnd);
    target.addEventListener('pointercancel', onEnd);
  };

  const handleFocus = (event: ReactFocusEvent<HTMLElement>): void => {
    if (!onFocusEnter) {
      return;
    }
    const next = event.relatedTarget;
    if (next instanceof Node && sectionRef.current?.contains(next)) {
      return;
    }
    onFocusEnter();
  };

  return (
    <section
      ref={sectionRef}
      id={id}
      className={`accordion ${open ? 'open' : ''}`}
      style={
        open && height !== undefined
          ? { flex: `0 0 ${height.size}px`, minHeight: height.min }
          : undefined
      }
      onFocus={handleFocus}
    >
      {open && resizable && (
        <div
          className={`accordion-resize ${resizing ? 'is-resizing' : ''}`}
          role="separator"
          aria-orientation="horizontal"
          onPointerDown={handleResizeStart}
        />
      )}
      <div
        className={`accordion-head${
          actionAlign === 'start' ? ' action-start' : ''
        }`}
        onClick={(event) => {
          const target = event.target as HTMLElement;
          if (target.closest('button, a, input, select, textarea')) {
            return;
          }
          onToggle();
        }}
      >
        <div className="accordion-head-left">
          <button
            type="button"
            className="accordion-toggle"
            aria-expanded={open}
            onClick={onToggle}
            onKeyDown={(event) => {
              if (event.key === 'ArrowLeft' && open) {
                event.preventDefault();
                onToggle();
              } else if (event.key === 'ArrowRight' && !open) {
                event.preventDefault();
                onToggle();
              }
            }}
          >
            <span className="accordion-caret" aria-hidden="true">
              {open ? '▾' : '▸'}
            </span>
            <span className="accordion-label">{label}</span>
            {badge !== undefined && <span className="count-chip">{badge}</span>}
          </button>
          {inline && <div className="accordion-inline">{inline}</div>}
        </div>
        {action && <div className="accordion-action">{action}</div>}
      </div>
      {progress && (
        <div
          className="accordion-progress"
          role="progressbar"
          aria-label={progressLabel}
        >
          <span />
        </div>
      )}
      {open && <div className="accordion-body">{children}</div>}
    </section>
  );
}

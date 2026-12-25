import { useEffect, useRef, useState } from 'react';
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent
} from 'react';
import type {
  ActionType,
  CommitFile,
  RepoSnapshot,
  Selection,
  StashRef
} from '../../../src/git/types';
import type { StashesState } from '../state';
import type { T } from '../i18n';
import { TRASH_ICON } from '../actionIcons';
import { useMenuKeyboard } from '../hooks/useMenuKeyboard';
import { useDismissOnBlur } from '../hooks/useDismissOnBlur';
import { isPrimaryModifier } from '../shortcuts';
import { StashCard } from './StashCard';

interface Props {
  snapshot: RepoSnapshot;
  selection: Selection;
  stashes: StashesState;
  t: T;
  locale: string;
  onSelectStash: (stash: StashRef) => void;
  onStashCreate: () => void;
  onToggleFiles: (stash: StashRef) => void;
  onOpenFile: (hash: string, file: CommitFile) => void;
  onAction: (stash: StashRef, type: ActionType) => void;
  onDeleteStashes: (refs: string[]) => void;
}

export function StashList({
  snapshot,
  selection,
  stashes,
  t,
  locale,
  onSelectStash,
  onStashCreate,
  onToggleFiles,
  onOpenFile,
  onAction,
  onDeleteStashes
}: Props) {
  const selectedStash = selection.kind === 'stash' ? selection.stashRef : undefined;
  const listRef = useRef<HTMLDivElement>(null);
  const [checkedShas, setCheckedShas] = useState<Set<string>>(new Set());
  const [multiMode, setMultiMode] = useState(false);
  const [marquee, setMarquee] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const suppressClick = useRef(false);
  const checkedStashes = snapshot.stashes.filter((stash) =>
    checkedShas.has(stash.sha)
  );
  const allChecked =
    snapshot.stashes.length > 0 &&
    checkedStashes.length === snapshot.stashes.length;

  useEffect(() => {
    setCheckedShas((previous) => {
      if (previous.size === 0) {
        return previous;
      }
      const alive = new Set(snapshot.stashes.map((stash) => stash.sha));
      const next = new Set(
        Array.from(previous).filter((sha) => alive.has(sha))
      );
      return next.size === previous.size ? previous : next;
    });
  }, [snapshot.stashes]);

  useEffect(() => {
    if (snapshot.stashes.length === 0 && multiMode) {
      setMultiMode(false);
    }
  }, [snapshot.stashes.length, multiMode]);

  useEffect(() => {
    if (!multiMode) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMultiMode(false);
        setCheckedShas(new Set());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [multiMode]);

  const toggleCheck = (stash: StashRef, value: boolean): void => {
    setCheckedShas((previous) => {
      const next = new Set(previous);
      if (value) {
        next.add(stash.sha);
      } else {
        next.delete(stash.sha);
      }
      return next;
    });
  };

  const exitMulti = (): void => {
    setMultiMode(false);
    setCheckedShas(new Set());
  };

  const toggleAll = (): void => {
    setCheckedShas(
      allChecked
        ? new Set()
        : new Set(snapshot.stashes.map((stash) => stash.sha))
    );
  };

  const handleStashClick = (stash: StashRef): void => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    if (multiMode) {
      toggleCheck(stash, !checkedShas.has(stash.sha));
      return;
    }
    onSelectStash(stash);
  };

  const handleToggleFiles = (stash: StashRef): void => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    onToggleFiles(stash);
  };

  const handleOpenFile = (hash: string, file: CommitFile): void => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    onOpenFile(hash, file);
  };

  const pickRows = (
    left: number,
    top: number,
    right: number,
    bottom: number
  ): string[] => {
    const rows =
      listRef.current?.querySelectorAll<HTMLElement>('.stash-item') ?? [];
    const picked: string[] = [];
    rows.forEach((row) => {
      const rect = row.getBoundingClientRect();
      if (
        rect.right > left &&
        rect.left < right &&
        rect.bottom > top &&
        rect.top < bottom
      ) {
        const ref = row.getAttribute('data-stash-ref');
        const stash = snapshot.stashes.find((item) => item.ref === ref);
        if (stash) {
          picked.push(stash.sha);
        }
      }
    });
    return picked;
  };

  const handleMarqueeStart = (
    event: ReactPointerEvent<HTMLDivElement>
  ): void => {
    if (event.button !== 0) {
      return;
    }
    const target = event.target as HTMLElement;
    if (target.closest('input, textarea, .stash-bulk-bar')) {
      return;
    }
    const startX = event.clientX;
    const startY = event.clientY;
    let moved = false;
    const onMove = (move: PointerEvent): void => {
      const dx = move.clientX - startX;
      const dy = move.clientY - startY;
      if (!moved && Math.abs(dx) < 3 && Math.abs(dy) < 3) {
        return;
      }
      moved = true;
      const left = Math.min(startX, move.clientX);
      const right = Math.max(startX, move.clientX);
      const top = Math.min(startY, move.clientY);
      const bottom = Math.max(startY, move.clientY);
      setMarquee({ left, top, width: right - left, height: bottom - top });
      // 拖拽过程中实时高亮交叉到的储藏，松开时再进入多选态
      setCheckedShas(new Set(pickRows(left, top, right, bottom)));
    };
    const cleanup = (): void => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('blur', cleanup);
      setMarquee(null);
    };
    const onUp = (up: PointerEvent): void => {
      cleanup();
      if (!moved) {
        return;
      }
      // 框选结束后浏览器仍会派发 click，需要吞掉一次避免误选储藏
      suppressClick.current = true;
      window.setTimeout(() => {
        suppressClick.current = false;
      }, 0);
      const picked = pickRows(
        Math.min(startX, up.clientX),
        Math.min(startY, up.clientY),
        Math.max(startX, up.clientX),
        Math.max(startY, up.clientY)
      );
      if (picked.length > 0) {
        setCheckedShas(new Set(picked));
        setMultiMode(true);
        return;
      }
      if (multiMode) {
        setCheckedShas(new Set());
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    // 拖拽中窗口失焦（例如松开发生在 webview 之外）时清理框选状态
    window.addEventListener('blur', cleanup);
  };
  const [menu, setMenu] = useState<{
    stash: StashRef;
    x: number;
    y: number;
  } | null>(null);
  const menuRef = useMenuKeyboard(Boolean(menu), () => setMenu(null));
  useDismissOnBlur(Boolean(menu), () => setMenu(null));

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

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const target = event.target as HTMLElement;
    if (target.closest('input[type="text"], textarea, select, [contenteditable="true"]')) {
      return;
    }
    if (
      multiMode &&
      !event.altKey &&
      isPrimaryModifier(event) &&
      event.key.toLowerCase() === 'a'
    ) {
      event.preventDefault();
      setCheckedShas(new Set(snapshot.stashes.map((stash) => stash.sha)));
      return;
    }
    if (target.closest('input, textarea, select')) {
      return;
    }
    if (
      target.closest('.stash-files') &&
      event.key !== 'ArrowUp' &&
      event.key !== 'ArrowDown'
    ) {
      return;
    }
    const focusedRef = target
      .closest('.stash-item')
      ?.getAttribute('data-stash-ref');
    const current = focusedRef
      ? snapshot.stashes.find((stash) => stash.ref === focusedRef)
      : selectedStash
        ? snapshot.stashes.find((stash) => stash.ref === selectedStash)
        : undefined;

    if (
      event.key === 'Enter' ||
      event.key === 'ArrowLeft' ||
      event.key === 'ArrowRight'
    ) {
      if (!current) {
        return;
      }
      if (event.key === 'Enter' && target.closest('.stash-expand')) {
        return;
      }
      event.preventDefault();
      if (selectedStash !== current.ref) {
        onSelectStash(current);
      }
      const expanded = stashes.expanded.includes(current.sha);
      if (
        event.key === 'Enter' ||
        (event.key === 'ArrowRight' && !expanded) ||
        (event.key === 'ArrowLeft' && expanded)
      ) {
        onToggleFiles(current);
      }
      return;
    }

    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') {
      return;
    }
    event.preventDefault();
    const rows = Array.from(
      listRef.current?.querySelectorAll<HTMLButtonElement>(
        '.stash-select, .stash-files .commit-file'
      ) ?? []
    );
    if (rows.length === 0) {
      return;
    }
    let index = rows.findIndex(
      (row) => row === target || row.contains(target)
    );
    if (index < 0) {
      const ref =
        target.closest('.stash-item')?.getAttribute('data-stash-ref') ??
        selectedStash;
      if (ref) {
        index = rows.findIndex(
          (row) =>
            row.classList.contains('stash-select') &&
            row.closest('.stash-item')?.getAttribute('data-stash-ref') === ref
        );
      }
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
    const nextRef = next
      .closest('.stash-item')
      ?.getAttribute('data-stash-ref');
    const nextStash = snapshot.stashes.find(
      (stash) => stash.ref === nextRef
    );
    if (nextStash && selectedStash !== nextStash.ref) {
      onSelectStash(nextStash);
    }
    next.focus();
  };

  if (snapshot.stashes.length === 0) {
    return (
      <div className="stash-empty inline">
        <span>{t('No stashes')}</span>
        <button
          type="button"
          className="link-button"
          disabled={snapshot.changes.length === 0}
          title={
            snapshot.changes.length > 0
              ? t('Stash current changes')
              : t('No changes')
          }
          onClick={onStashCreate}
        >
          {t('Stash current changes')}
        </button>
      </div>
    );
  }
  return (
    <>
      <div className="stash-area" onPointerDown={handleMarqueeStart}>
        {multiMode && (
          <div className="stash-bulk-bar">
            <span className="stash-bulk-count">
              {t('{0} selected', checkedStashes.length)}
            </span>
            <button type="button" className="link-button" onClick={toggleAll}>
              {allChecked ? t('Deselect all') : t('Select all')}
            </button>
            <span className="stash-bulk-spacer" />
            {checkedStashes.length > 0 ? (
              <button
                type="button"
                className="icon-button danger"
                title={t('Delete selected')}
                aria-label={t('Delete selected')}
                onClick={() =>
                  onDeleteStashes(checkedStashes.map((stash) => stash.ref))
                }
              >
                {TRASH_ICON}
              </button>
            ) : (
              <button type="button" className="ghost-button" onClick={exitMulti}>
                {t('Cancel')}
              </button>
            )}
          </div>
        )}
        <div className="stash-list" ref={listRef} onKeyDown={handleKeyDown}>
          {snapshot.stashes.map((stash) => (
            <StashCard
              key={stash.ref}
              stash={stash}
              selected={selectedStash === stash.ref}
              selectable={multiMode}
              checked={checkedShas.has(stash.sha)}
              onToggleCheck={toggleCheck}
              expanded={stashes.expanded.includes(stash.sha)}
              files={stashes.files[stash.sha]}
              t={t}
              locale={locale}
              onClick={handleStashClick}
              onToggleFiles={handleToggleFiles}
              onOpenFile={handleOpenFile}
              onContextMenu={(event) => {
                event.preventDefault();
                setMenu({
                  stash,
                  x: Math.min(event.clientX, window.innerWidth - 150),
                  y: Math.min(event.clientY, window.innerHeight - 100)
                });
              }}
            />
          ))}
        </div>
      </div>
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
              onAction(menu.stash, 'stashApply');
              setMenu(null);
            }}
          >
            {t('Apply stash')}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onAction(menu.stash, 'stashPop');
              setMenu(null);
            }}
          >
            {t('Pop stash')}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onAction(menu.stash, 'stashDrop');
              setMenu(null);
            }}
          >
            {t('Delete stash')}
          </button>
          <div className="context-menu-separator" role="separator" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setCheckedShas(new Set([menu.stash.sha]));
              setMultiMode(true);
              setMenu(null);
            }}
          >
            {t('Multi-select')}
          </button>
        </div>
      )}
      {marquee && (
        <div
          className="stash-marquee"
          style={{
            left: marquee.left,
            top: marquee.top,
            width: marquee.width,
            height: marquee.height
          }}
        />
      )}
    </>
  );
}

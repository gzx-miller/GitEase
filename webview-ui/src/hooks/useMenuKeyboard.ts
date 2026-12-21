import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

export function useMenuKeyboard(
  open: boolean,
  onClose: () => void
): RefObject<HTMLDivElement> {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const restoreRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    restoreRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const items = (): HTMLElement[] =>
      Array.from(
        ref.current?.querySelectorAll<HTMLElement>(
          '[role="menuitem"]:not([disabled])'
        ) ?? []
      );
    items()[0]?.focus();
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (
        event.key !== 'ArrowDown' &&
        event.key !== 'ArrowUp' &&
        event.key !== 'Home' &&
        event.key !== 'End'
      ) {
        return;
      }
      const list = items();
      if (list.length === 0) {
        return;
      }
      event.preventDefault();
      const index = list.indexOf(document.activeElement as HTMLElement);
      let next = 0;
      if (event.key === 'ArrowDown') {
        next = index < 0 ? 0 : (index + 1) % list.length;
      } else if (event.key === 'ArrowUp') {
        next = index < 0 ? list.length - 1 : (index - 1 + list.length) % list.length;
      } else if (event.key === 'End') {
        next = list.length - 1;
      }
      list[next]?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      const restore = restoreRef.current;
      if (restore && document.contains(restore)) {
        restore.focus();
      }
    };
  }, [open]);

  return ref;
}

import { useCallback, useEffect, useRef, useState } from 'react';

export interface HoverTarget<T> {
  key: string;
  item: T;
  rect: DOMRect;
}

export function useHoverDetail<T>(delay = 250): {
  active: HoverTarget<T> | null;
  show: (key: string, item: T, element: HTMLElement) => void;
  hide: () => void;
  stay: () => void;
} {
  const [active, setActive] = useState<HoverTarget<T> | null>(null);
  const showTimer = useRef<number | undefined>(undefined);
  const hideTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    return () => {
      window.clearTimeout(showTimer.current);
      window.clearTimeout(hideTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!active) {
      return;
    }
    const dismiss = (): void => setActive(null);
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => {
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [active]);

  const show = useCallback(
    (key: string, item: T, element: HTMLElement) => {
      window.clearTimeout(showTimer.current);
      window.clearTimeout(hideTimer.current);
      showTimer.current = window.setTimeout(() => {
        setActive({ key, item, rect: element.getBoundingClientRect() });
      }, delay);
    },
    [delay]
  );

  const hide = useCallback(() => {
    window.clearTimeout(showTimer.current);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setActive(null), 120);
  }, []);

  const stay = useCallback(() => {
    window.clearTimeout(hideTimer.current);
  }, []);

  return { active, show, hide, stay };
}

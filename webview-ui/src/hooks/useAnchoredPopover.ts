import { useLayoutEffect, useState, type RefObject } from 'react';

export interface PopoverAnchor {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
}

export function useAnchoredPopover(
  open: boolean,
  anchorRef: RefObject<HTMLElement | null>
): PopoverAnchor | null {
  const [anchor, setAnchor] = useState<PopoverAnchor | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      setAnchor(null);
      return;
    }
    const update = (): void => {
      const rect = anchorRef.current?.getBoundingClientRect();
      if (!rect) {
        return;
      }
      const gap = 4;
      const margin = 8;
      const spaceBelow = window.innerHeight - rect.bottom - gap - margin;
      const spaceAbove = rect.top - gap - margin;
      const placeAbove = spaceBelow < 180 && spaceAbove > spaceBelow;
      const maxHeight = Math.max(
        96,
        Math.min(320, placeAbove ? spaceAbove : spaceBelow)
      );
      const width = Math.min(rect.width, window.innerWidth - margin * 2);
      setAnchor({
        top: placeAbove
          ? Math.max(margin, rect.top - maxHeight - gap)
          : rect.bottom + gap,
        left: Math.max(
          margin,
          Math.min(rect.left, window.innerWidth - width - margin)
        ),
        width,
        maxHeight
      });
    };
    update();
    let frame = 0;
    const schedule = (): void => {
      if (frame) {
        return;
      }
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        update();
      });
    };
    window.addEventListener('resize', schedule);
    document.addEventListener('scroll', schedule, true);
    return () => {
      if (frame) {
        window.cancelAnimationFrame(frame);
      }
      window.removeEventListener('resize', schedule);
      document.removeEventListener('scroll', schedule, true);
    };
  }, [open, anchorRef]);

  return anchor;
}

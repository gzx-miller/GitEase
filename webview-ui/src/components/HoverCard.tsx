import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface Props {
  rect: DOMRect;
  width?: number;
  className?: string;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  children: ReactNode;
}

export function HoverCard({
  rect,
  width = 310,
  className,
  onMouseEnter,
  onMouseLeave,
  children
}: Props) {
  const cardWidth = Math.min(width, window.innerWidth - 16);
  let placement: 'right' | 'below' | 'above' = 'right';
  let left = rect.right + 10;
  let top = rect.top;
  let maxHeight = window.innerHeight - rect.top - 8;
  if (left + cardWidth > window.innerWidth - 8) {
    // 右侧空间不足：靠右并放到行下方/上方，用 transform 锚定避免高度估算误差
    left = Math.max(8, window.innerWidth - cardWidth - 8);
    const belowSpace = window.innerHeight - rect.bottom - 14;
    const aboveSpace = rect.top - 14;
    if (belowSpace >= 140 || belowSpace >= aboveSpace) {
      placement = 'below';
      top = rect.bottom + 6;
      maxHeight = Math.max(80, belowSpace);
    } else {
      placement = 'above';
      top = rect.top - 6;
      maxHeight = Math.max(80, aboveSpace);
    }
  }
  return createPortal(
    <div
      className={`hover-card${className ? ` ${className}` : ''}`}
      style={{
        top,
        left,
        width: cardWidth,
        maxHeight,
        transform: placement === 'above' ? 'translateY(-100%)' : undefined
      }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      {children}
    </div>,
    document.body
  );
}

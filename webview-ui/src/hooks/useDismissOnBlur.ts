import { useEffect, useRef } from 'react';

/**
 * 浮层展开时，只要 webview 失焦（点击编辑器、VS Code 菜单/终端或其他应用）
 * 或页面被隐藏，就关闭浮层。
 */
export function useDismissOnBlur(open: boolean, onClose: () => void): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) {
      return;
    }
    const close = (): void => closeRef.current();
    const onVisibility = (): void => {
      if (document.visibilityState === 'hidden') {
        closeRef.current();
      }
    };
    window.addEventListener('blur', close);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', close);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [open]);
}

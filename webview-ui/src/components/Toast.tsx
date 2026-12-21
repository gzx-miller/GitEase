import { useEffect } from 'react';
import { CLOSE_ICON } from '../actionIcons';
import type { NotificationState } from '../state';

interface Props {
  notification: NotificationState | null;
  onDismiss: (id: number) => void;
  onViewLog?: () => void;
  viewLogLabel?: string;
  onOpenLink?: (url: string) => void;
}

export function Toast({
  notification,
  onDismiss,
  onViewLog,
  viewLogLabel,
  onOpenLink
}: Props) {
  useEffect(() => {
    if (!notification) {
      return;
    }
    const duration = notification.url ? 15000 : 6000;
    const timer = window.setTimeout(() => onDismiss(notification.id), duration);
    return () => window.clearTimeout(timer);
  }, [notification?.id]);

  if (!notification) {
    return null;
  }

  return (
    <div className={`toast ${notification.level}`} role="status">
      <span className="toast-message">{notification.message}</span>
      {notification.url && onOpenLink && (
        <button
          type="button"
          className="ghost-button"
          onClick={() => onOpenLink(notification.url!)}
        >
          {notification.linkLabel ?? 'Open'}
        </button>
      )}
      {onViewLog && (
        <button type="button" className="ghost-button" onClick={onViewLog}>
          {viewLogLabel ?? 'View log'}
        </button>
      )}
      <button
        type="button"
        className="icon-button"
        aria-label="Close"
        onClick={() => onDismiss(notification.id)}
      >
        {CLOSE_ICON}
      </button>
    </div>
  );
}

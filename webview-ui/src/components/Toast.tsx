import { useEffect } from 'react';
import { CLOSE_ICON } from '../actionIcons';
import type { NotificationState } from '../state';
import type { T } from '../i18n';

interface Props {
  notification: NotificationState | null;
  t: T;
  onDismiss: (id: number) => void;
  onViewLog?: () => void;
  viewLogLabel?: string;
  onOpenLink?: (url: string) => void;
}

export function Toast({
  notification,
  t,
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

  const title =
    notification.title ??
    (notification.level === 'error'
      ? t('Operation failed')
      : notification.level === 'warn'
        ? t('Warning')
        : t('Done'));

  return (
    <div className={`toast ${notification.level}`} role="status">
      <div className="toast-head">
        <span className="toast-title" title={title}>
          {title}
        </span>
        <button
          type="button"
          className="icon-button"
          aria-label={t('Dismiss')}
          title={t('Dismiss')}
          onClick={() => onDismiss(notification.id)}
        >
          {CLOSE_ICON}
        </button>
      </div>
      <div className="toast-message">{notification.message}</div>
      {(notification.url || onViewLog) && (
        <div className="toast-actions">
          {notification.url && onOpenLink && (
            <button
              type="button"
              className="secondary-button"
              onClick={() => onOpenLink(notification.url!)}
            >
              {notification.linkLabel ?? t('Open')}
            </button>
          )}
          {onViewLog && (
            <button
              type="button"
              className="secondary-button"
              onClick={onViewLog}
            >
              {viewLogLabel ?? t('View log')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

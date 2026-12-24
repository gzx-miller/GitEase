import { CLOSE_ICON, FLAG_ICON } from '../actionIcons';
import type { FailureState } from '../state';
import type { T } from '../i18n';

interface Props {
  failure: FailureState;
  t: T;
  onViewLog: () => void;
  onDismiss: () => void;
}

export function FailureBanner({ failure, t, onViewLog, onDismiss }: Props) {
  return (
    <div className="failure-banner" role="alert">
      <div className="failure-head">
        <span className="failure-icon" aria-hidden="true">
          {FLAG_ICON}
        </span>
        <span className="failure-title" title={failure.title}>
          {failure.title}
        </span>
        <button
          type="button"
          className="icon-button"
          aria-label={t('Dismiss')}
          title={t('Dismiss')}
          onClick={onDismiss}
        >
          {CLOSE_ICON}
        </button>
      </div>
      <div className="failure-body">
        {failure.error && <div className="failure-message">{failure.error}</div>}
        {failure.command && (
          <div className="failure-command">
            <span className="failure-command-label">{t('Failed command')}</span>
            <code>{failure.command}</code>
          </div>
        )}
        {failure.detail && (
          <details className="failure-detail">
            <summary>{t('Show details')}</summary>
            <pre>{failure.detail}</pre>
          </details>
        )}
      </div>
      <div className="failure-actions">
        <button type="button" className="secondary-button" onClick={onViewLog}>
          {t('View log')}
        </button>
      </div>
    </div>
  );
}

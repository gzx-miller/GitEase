import { REFRESH_ICON, SETTINGS_ICON, SYNC_ICON } from '../actionIcons';
import type { T } from '../i18n';
import { currentHead } from '../selection';
import type { AppState } from '../state';

interface Props {
  app: AppState;
  t: T;
  onRefresh: () => void;
  onOpenSettings: () => void;
  onSync: () => void;
}

export function Header({ app, t, onRefresh, onOpenSettings, onSync }: Props) {
  const snapshot = app.snapshot;
  const head = currentHead(snapshot);
  const syncAhead = head?.ahead ?? 0;
  const syncBehind = head?.behind ?? 0;
  const canSync = Boolean(head?.upstream) && syncAhead + syncBehind > 0;
  const current = snapshot?.currentBranch
    ? snapshot.currentBranch
    : snapshot?.detachedSha
      ? t('Detached at {0}', snapshot.detachedSha)
      : '—';
  return (
    <header className="app-header">
      <span className={`current-pill ${snapshot?.currentBranch ? '' : 'detached'}`} title={t('Current')}>
        {current}
      </span>
      {head?.upstream && (
        <span className="header-upstream" title={t('Upstream')}>
          {head.upstream}
        </span>
      )}
      <div className="header-actions">
        <button
          type="button"
          className="icon-button"
          title={t('Refresh')}
          aria-label={t('Refresh')}
          onClick={onRefresh}
        >
          {REFRESH_ICON}
        </button>
        {canSync && (
          <button
            type="button"
            className="sync-button"
            title={
              app.operationState.kind !== 'none'
                ? t('Finish or abort the current operation first')
                : t('↓{0} ↑{1} · pull then push', syncBehind, syncAhead)
            }
            aria-label={t('↓{0} ↑{1} · pull then push', syncBehind, syncAhead)}
            disabled={app.busy || app.operationState.kind !== 'none'}
            onClick={onSync}
          >
            <span className="sync-icon" aria-hidden="true">
              {SYNC_ICON}
            </span>
            {syncBehind > 0 && (
              <span className="sync-behind">↓{syncBehind}</span>
            )}
            {syncAhead > 0 && <span className="sync-ahead">↑{syncAhead}</span>}
          </button>
        )}
        <button
          type="button"
          className="icon-button"
          title={t('Open settings')}
          aria-label={t('Open settings')}
          onClick={onOpenSettings}
        >
          {SETTINGS_ICON}
        </button>
      </div>
    </header>
  );
}

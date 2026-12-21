import { REFRESH_ICON, SETTINGS_ICON } from '../actionIcons';
import type { T } from '../i18n';
import type { AppState } from '../state';

interface Props {
  app: AppState;
  t: T;
  onRefresh: () => void;
  onOpenSettings: () => void;
}

export function Header({ app, t, onRefresh, onOpenSettings }: Props) {
  const snapshot = app.snapshot;
  const head = snapshot?.branches.find(
    (branch) => branch.kind === 'local' && branch.head
  );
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

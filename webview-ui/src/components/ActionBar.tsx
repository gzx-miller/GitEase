import type { ActionState } from '../../../src/git/types';
import { ACTION_ICONS } from '../actionIcons';
import type { T } from '../i18n';
import type { AppState } from '../state';

interface Props {
  app: AppState;
  states: ActionState[];
  t: T;
  onAction: (state: ActionState) => void;
}

const GROUPS: Array<{ key: ActionState['group']; label: string }> = [
  { key: 'common', label: 'Common' },
  { key: 'change', label: 'Change' },
  { key: 'manage', label: 'Manage & tags' },
  { key: 'stash', label: 'Stash actions' },
  { key: 'commit', label: 'Commit actions' },
  { key: 'tag', label: 'Tag actions' }
];

export function ActionBar({ app, states, t, onAction }: Props) {
  const groups = GROUPS.filter((group) =>
    states.some((state) => state.group === group.key)
  );

  return (
    <section className="action-bar">
      <div className="action-groups">
        {groups.map((group) => (
          <div className="action-group" key={group.key}>
            <div className="group-label">{t(group.label)}</div>
            <div className="action-grid">
              {states
                .filter((state) => state.group === group.key)
                .map((state) => {
                  const destructive = state.risk.level === 'destructive';
                  const disabled = !state.enabled || app.busy;
                  return (
                    <div className="action-cell" key={state.type}>
                      <button
                        type="button"
                        className={`action-button ${destructive ? 'destructive' : ''}`}
                        disabled={disabled}
                        aria-disabled={disabled}
                        onClick={() => onAction(state)}
                      >
                        <span className="action-icon" aria-hidden="true">
                          {ACTION_ICONS[state.type]}
                        </span>
                        <span className="action-name">{state.label}</span>
                      </button>
                    </div>
                  );
                })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

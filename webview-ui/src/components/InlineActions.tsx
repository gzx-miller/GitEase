import type { ReactNode } from 'react';
import type { ActionState, ActionType } from '../../../src/git/types';

interface ExpectedAction {
  type: ActionType;
  label: string;
  icon: ReactNode;
}

interface Props {
  expected: ExpectedAction[];
  states: ActionState[];
  onAction: (state: ActionState) => void;
}

export function InlineActions({ expected, states, onAction }: Props) {
  return (
    <div className="inline-actions">
      {expected.map((item) => {
        const state = states.find((candidate) => candidate.type === item.type);
        const enabled = Boolean(state?.enabled);
        return (
          <button
            key={item.type}
            type="button"
            className={`inline-action ${item.type.startsWith('delete') || item.type === 'stashDrop' ? 'is-danger' : ''}`}
            disabled={!enabled}
            onClick={() => {
              if (state && enabled) {
                onAction(state);
              }
            }}
          >
            <span className="inline-action-icon" aria-hidden="true">
              {item.icon}
            </span>
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

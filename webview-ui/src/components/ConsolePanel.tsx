import { useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { COPY_ICON } from '../actionIcons';
import type { OperationKind } from '../../../src/git/types';
import type { T } from '../i18n';
import type { AppState } from '../state';

interface Props {
  app: AppState;
  t: T;
  onOpenScm: () => void;
  onAbort: (kind: OperationKind) => void;
}

export function ConsolePanel({ app, t, onOpenScm, onAbort }: Props) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [selectedRun, setSelectedRun] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const toggleRun = (runId: string): void => {
    setExpanded((current) => ({ ...current, [runId]: !current[runId] }));
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const target = event.target as HTMLElement;
    if (target.closest('input, textarea, select, .run-commands')) {
      return;
    }
    const head = target.closest('.run-head');
    const runId =
      head?.closest('.run')?.getAttribute('data-run-id') ?? selectedRun;
    const index = app.runs.findIndex((run) => run.runId === runId);
    if (index < 0) {
      return;
    }
    const run = app.runs[index];
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      const nextIndex = event.key === 'ArrowDown' ? index + 1 : index - 1;
      const next = app.runs[nextIndex];
      if (!next) {
        return;
      }
      setSelectedRun(next.runId);
      requestAnimationFrame(() => {
        listRef.current
          ?.querySelector<HTMLElement>(
            `[data-run-id="${next.runId}"] .run-head`
          )
          ?.focus();
      });
      return;
    }
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      setSelectedRun(run.runId);
      const isOpen = expanded[run.runId] ?? run.status === 'failed';
      if (
        (event.key === 'ArrowRight' && !isOpen) ||
        (event.key === 'ArrowLeft' && isOpen)
      ) {
        toggleRun(run.runId);
      }
    }
  };

  return (
    <div className="console-body" ref={listRef} onKeyDown={handleKeyDown}>
      {app.runs.length === 0 && (
        <div className="empty-state small">{t('No commands yet')}</div>
      )}
      {app.runs.map((run) => {
        const isOpen = expanded[run.runId] ?? run.status === 'failed';
        return (
          <div
            className={`run ${run.status} ${selectedRun === run.runId ? 'is-selected' : ''}`}
            key={run.runId}
            data-run-id={run.runId}
          >
            <button
              type="button"
              className="run-head"
              aria-expanded={isOpen}
              onFocus={() => setSelectedRun(run.runId)}
              onClick={() => {
                setSelectedRun(run.runId);
                toggleRun(run.runId);
              }}
            >
              <span className={`status-dot ${run.status}`} />
              <span className="run-title">{run.title}</span>
              <span className="run-state">
                {run.status === 'running'
                  ? t('Running…')
                  : run.status === 'failed'
                    ? t('Failed')
                    : t('Success')}
              </span>
            </button>
            {isOpen && (
              <div className="run-commands">
                {run.commands.map((command, index) => (
                  <div className="log-command" key={index}>
                    <div className="log-command-head">
                      <code>$ {command.command}</code>
                      <button
                        type="button"
                        className="icon-button"
                        title={t('Copy')}
                        aria-label={t('Copy')}
                        onClick={() => {
                          void navigator.clipboard?.writeText(command.command);
                        }}
                      >
                        {COPY_ICON}
                      </button>
                    </div>
                    <div className="log-meta">
                      <span>{t('{0} ms', command.durationMs)}</span>
                      <span className="log-sep">·</span>
                      <span
                        className={`log-exit ${
                          command.exitCode === 0 ? 'ok' : 'bad'
                        }`}
                      >
                        {t('Exit code: {0}', command.exitCode)}
                      </span>
                    </div>
                    {(command.stdout.trim() || command.stderr.trim()) && (
                      <pre className="log-output">
                        {command.stdout}
                        {command.stderr}
                      </pre>
                    )}
                  </div>
                ))}
                {run.status === 'failed' && app.operationState.kind !== 'none' && (
                  <div className="run-recovery">
                    <button type="button" className="secondary-button" onClick={onOpenScm}>
                      {t('Resolve in Source Control')}
                    </button>
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => onAbort(app.operationState.kind)}
                    >
                      {app.operationState.kind === 'merge'
                        ? t('Abort merge')
                        : app.operationState.kind === 'rebase'
                          ? t('Abort rebase')
                          : t('Abort cherry-pick')}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

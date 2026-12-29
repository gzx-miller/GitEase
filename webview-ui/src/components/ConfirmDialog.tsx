import { useEffect, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { CLOSE_ICON } from '../actionIcons';
import type { BranchRef, ResetMode } from '../../../src/git/types';
import { formatRelative, shortSha, type T } from '../i18n';
import { FileTypeIcon } from '../fileIcons';
import { isPrimaryModifier } from '../shortcuts';
import type { AppState, DialogState } from '../state';
import { FilterSelect } from './FilterSelect';

type TargetMode = 'ref' | 'tag' | 'back' | 'reflog';

interface Props {
  dialog: DialogState;
  app: AppState;
  t: T;
  onClose: () => void;
  onSubmitOptions: (options: {
    name?: string;
    resetMode?: ResetMode;
    forceDelete?: boolean;
    annotated?: boolean;
    tagMessage?: string;
    deleteTarget?: 'local' | 'remote';
    target?: string;
  }) => void;
  onConfirm: (planId: string) => void;
  onCancelPrepared: (planId: string) => void;
  onDontShowAgain: () => void;
  onStashCreate: (message: string, includeUntracked: boolean, paths: string[]) => void;
  onRequestRevision: (ref: string) => void;
}

export function ConfirmDialog({
  dialog,
  app,
  t,
  onClose,
  onSubmitOptions,
  onConfirm,
  onCancelPrepared,
  onDontShowAgain,
  onStashCreate,
  onRequestRevision
}: Props) {
  const [name, setName] = useState(dialog.options.name ?? '');
  const [mode, setMode] = useState<ResetMode>(
    dialog.options.resetMode ?? 'mixed'
  );
  const [forceDelete, setForceDelete] = useState(Boolean(dialog.options.forceDelete));
  const [annotated, setAnnotated] = useState(Boolean(dialog.options.annotated));
  const [tagMessage, setTagMessage] = useState(dialog.options.tagMessage ?? '');
  const [deleteTarget, setDeleteTarget] = useState<'local' | 'remote'>('local');
  const [deleteBranchName, setDeleteBranchName] = useState('');
  const [stashMessage, setStashMessage] = useState('');
  const [stashPaths, setStashPaths] = useState<string[]>([]);
  const [targetMode, setTargetMode] = useState<TargetMode>('ref');
  const [refText, setRefText] = useState('');
  const [tagName, setTagName] = useState('');
  const [backCount, setBackCount] = useState(1);
  const [reflogStep, setReflogStep] = useState(0);
  const [ack, setAck] = useState(false);
  const [dontShowAgain, setDontShowAgain] = useState(false);

  const explicitTarget =
    targetMode === 'ref'
      ? refText.trim()
      : targetMode === 'tag'
        ? tagName
        : targetMode === 'back'
          ? backCount > 0
            ? `HEAD~${backCount}`
            : ''
          : `HEAD@{${reflogStep}}`;
  const revision = explicitTarget
    ? app.revisionInfo[explicitTarget]
    : undefined;
  const revisionError = revision?.error ?? '';
  const previewSubject =
    !revisionError && revision && !revision.loading
      ? revision.subject ?? ''
      : '';

  useEffect(() => {
    setName(dialog.options.name ?? '');
    setMode(dialog.options.resetMode ?? 'mixed');
    setForceDelete(Boolean(dialog.options.forceDelete));
    setAnnotated(Boolean(dialog.options.annotated));
    setTagMessage(dialog.options.tagMessage ?? '');
    setDeleteTarget('local');
    setDeleteBranchName('');
    const initialTarget = dialog.options.target ?? '';
    const tags = (app.snapshot?.tags ?? []).map((tag) => tag.name);
    const isTag = tags.includes(initialTarget);
    setTargetMode(isTag ? 'tag' : 'ref');
    setRefText(isTag ? '' : initialTarget);
    setTagName(isTag ? initialTarget : '');
    setBackCount(1);
    setReflogStep(0);
    setStashPaths(
      dialog.kind === 'stashCreate'
        ? dialog.options.paths && dialog.options.paths.length > 0
          ? dialog.options.paths
          : (app.snapshot?.changes ?? []).map((change) => change.relativePath)
        : []
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dialog.kind, dialog.actionType, dialog.options.target]);

  useEffect(() => {
    setAck(false);
  }, [dialog.prepared?.planId]);

  useEffect(() => {
    if (!explicitTarget) {
      return;
    }
    const timer = window.setTimeout(
      () => onRequestRevision(explicitTarget),
      250
    );
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [explicitTarget]);

  const trimmed = name.trim();
  const selectedBranches =
    app.selection.kind === 'branches'
      ? app.selection.refs
          .map((ref) =>
            app.snapshot?.branches.find((branch) => branch.fullName === ref)
          )
          .filter((branch): branch is BranchRef => Boolean(branch))
      : [];
  const localBranch = selectedBranches.find((branch) => branch.kind === 'local');
  let nameError = '';
  if (
    ['create', 'rename', 'tag'].includes(dialog.kind) &&
    trimmed.length === 0
  ) {
    nameError = t('Name is empty');
  }
  const duplicateLocal =
    trimmed.length > 0 &&
    Boolean(
      app.snapshot?.branches.some(
        (branch) => branch.kind === 'local' && branch.name === trimmed
      )
    );
  if (dialog.kind === 'create' && duplicateLocal) {
    nameError = t('Branch already exists');
  }
  if (
    dialog.kind === 'rename' &&
    duplicateLocal &&
    localBranch?.name !== trimmed
  ) {
    nameError = t('Branch already exists');
  }
  if (
    dialog.kind === 'tag' &&
    trimmed &&
    app.snapshot?.tags.some((tag) => tag.name === trimmed)
  ) {
    nameError = t('Tag already exists');
  }

  const submitting = app.preparing;
  const targetError = explicitTarget.startsWith('-')
    ? t('Cannot resolve the target revision')
    : '';
  const startHint =
    selectedBranches[0]?.name ?? app.snapshot?.currentBranch ?? '';
  const tagOptions = (app.snapshot?.tags ?? []).map((tag) => tag.name);
  const title =
    dialog.kind === 'confirm'
      ? dialog.prepared?.title ?? t('Confirm')
      : dialog.kind === 'create'
        ? t('Create branch')
        : dialog.kind === 'rename'
          ? t('Rename')
          : dialog.kind === 'reset'
            ? t('Reset')
            : dialog.kind === 'delete'
              ? t('Delete branch')
              : dialog.kind === 'tag'
                ? t('Create tag')
                : t('Stash current changes');

  const destructive = dialog.prepared?.risk.level === 'destructive';
  const stashChanges =
    dialog.kind === 'stashCreate' ? app.snapshot?.changes ?? [] : [];
  const stashPathSet = new Set(stashPaths);
  const selectedStashPaths = stashChanges
    .filter((change) => stashPathSet.has(change.relativePath))
    .map((change) => change.relativePath);
  const allStashSelected =
    stashChanges.length > 0 &&
    selectedStashPaths.length === stashChanges.length;
  const deleteBranch = (app.snapshot?.branches ?? []).find(
    (branch) => branch.fullName === deleteBranchName
  );
  const deleteBranchOptions = (app.snapshot?.branches ?? [])
    .filter((branch) =>
      deleteTarget === 'local'
        ? branch.kind === 'local' && !branch.head
        : branch.kind === 'remote' && Boolean(branch.remote)
    )
    .map((branch) => ({ value: branch.fullName, label: branch.name }));
  const deleteRemoteName = deleteBranch
    ? deleteBranch.remoteBranch ?? deleteBranch.name.replace(/^[^/]+\//, '')
    : '';
  const canSubmit =
    nameError.length === 0 &&
    targetError.length === 0 &&
    revisionError.length === 0 &&
    !submitting &&
    (dialog.kind !== 'delete' || Boolean(deleteBranch)) &&
    (dialog.kind !== 'stashCreate' || selectedStashPaths.length > 0);
  const actionState =
    app.states.find((item) => item.type === dialog.actionType) ??
    app.branchStates.find((item) => item.type === dialog.actionType);
  const fillPlaceholders = (text: string): string =>
    text
      .replace(/<name>/g, trimmed || '<name>')
      .replace(/<new-name>/g, trimmed || '<new-name>')
      .replace(/<tag>/g, trimmed || '<tag>');
  const targetSummary =
    dialog.kind === 'delete'
      ? deleteBranch
        ? deleteBranch.kind === 'local'
          ? t('Delete local branch {0}', deleteBranch.name)
          : t(
              'Delete {0} from {1} (remote)',
              deleteBranch.name,
              deleteBranch.remote ?? 'origin'
            )
        : t('Select a branch to delete')
      : actionState
        ? fillPlaceholders(actionState.summary)
        : undefined;
  const previewCommands =
    dialog.kind === 'delete'
      ? deleteBranch
        ? deleteBranch.kind === 'local'
          ? [`git branch -${forceDelete ? 'D' : 'd'} ${deleteBranch.name}`]
          : [
              `git push ${deleteBranch.remote ?? 'origin'} --delete ${deleteRemoteName}`
            ]
        : []
      : dialog.kind === 'create' && explicitTarget
        ? [`git switch -c ${trimmed || '<name>'} ${explicitTarget}`]
        : dialog.kind === 'reset' && explicitTarget
          ? [`git reset --${mode} ${explicitTarget}`]
          : (actionState?.commands ?? []).map((command) => {
              let next = fillPlaceholders(command);
              if (dialog.kind === 'reset') {
                next = next.replace(/--(soft|mixed|hard)/, `--${mode}`);
              }
              return next;
            });

  const close = (): void => {
    if (dialog.kind === 'confirm' && dialog.prepared) {
      onCancelPrepared(dialog.prepared.planId);
    }
    onClose();
  };

  const toggleStashPath = (relativePath: string, checked: boolean): void => {
    setStashPaths((previous) =>
      checked
        ? previous.includes(relativePath)
          ? previous
          : [...previous, relativePath]
        : previous.filter((item) => item !== relativePath)
    );
  };

  const toggleAllStashPaths = (): void => {
    setStashPaths(
      allStashSelected
        ? []
        : stashChanges.map((change) => change.relativePath)
    );
  };

  const handleStashFilesKeyDown = (
    event: ReactKeyboardEvent<HTMLDivElement>
  ): void => {
    if (
      event.altKey ||
      !isPrimaryModifier(event) ||
      event.key.toLowerCase() !== 'a' ||
      stashChanges.length === 0
    ) {
      return;
    }
    event.preventDefault();
    setStashPaths(stashChanges.map((change) => change.relativePath));
  };

  const submit = (): void => {
    if (!canSubmit) {
      return;
    }
    if (dialog.kind === 'stashCreate') {
      const includeUntracked = stashChanges.some(
        (change) => change.untracked && stashPathSet.has(change.relativePath)
      );
      onStashCreate(stashMessage, includeUntracked, selectedStashPaths);
      onClose();
      return;
    }
    if (dialog.kind === 'reset') {
      onSubmitOptions({
        resetMode: mode,
        target: explicitTarget || undefined
      });
      return;
    }
    if (dialog.kind === 'delete') {
      onSubmitOptions({
        forceDelete,
        deleteTarget,
        name: deleteBranchName
      });
      return;
    }
    if (dialog.kind === 'tag') {
      onSubmitOptions({
        name: trimmed,
        annotated,
        tagMessage: annotated ? tagMessage : undefined
      });
      return;
    }
    onSubmitOptions({
      name: trimmed,
      target: dialog.kind === 'create' ? explicitTarget || undefined : undefined
    });
  };

  return (
    <div
      className="dialog-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          close();
        }
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          close();
        }
      }}
      role="presentation"
    >
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="dialog-head">
          <h2>{title}</h2>
          {destructive && <span className="risk-chip destructive">{t('High risk')}</span>}
          <button
            type="button"
            className="icon-button dialog-close"
            aria-label={t('Cancel')}
            onClick={close}
          >
            {CLOSE_ICON}
          </button>
        </div>

        {dialog.kind === 'confirm' && dialog.prepared ? (
          <div className="dialog-body">
            {dialog.prepared.risk.remoteRisk &&
              (dialog.prepared.type === 'push' ||
                dialog.prepared.type === 'sync' ||
                dialog.prepared.type === 'publishBranch' ||
                dialog.prepared.type === 'forcePush') && (
                <div className="risk-banner destructive">
                  <ul>
                    <li>
                      {dialog.prepared.risk.remoteRisk.kind === 'rewound'
                        ? t(
                            'Remote {0} was rewound from {1} to {2}, removing {3} commits; {4} of them are still in your local branch. Continuing writes them back and undoes the rollback.',
                            dialog.prepared.risk.remoteRisk.remoteRef,
                            shortSha(dialog.prepared.risk.remoteRisk.previousTip),
                            shortSha(dialog.prepared.risk.remoteRisk.currentTip),
                            dialog.prepared.risk.remoteRisk.removedCount,
                            dialog.prepared.risk.remoteRisk.localRemovedCount
                          )
                        : t(
                            'Remote {0} was rewritten from {1} to {2}, removing {3} commits. Continuing may overwrite the new remote history.',
                            dialog.prepared.risk.remoteRisk.remoteRef,
                            shortSha(dialog.prepared.risk.remoteRisk.previousTip),
                            shortSha(dialog.prepared.risk.remoteRisk.currentTip),
                            dialog.prepared.risk.remoteRisk.removedCount
                          )}
                    </li>
                  </ul>
                </div>
              )}
            {dialog.prepared.risk.upstreamMismatch && (
              <div className="risk-banner destructive">
                <ul>
                  <li>
                    {t(
                      '{0} tracks {1}, which is not the same-named branch on the same remote. Resetting here may cause unexpected merges.',
                      dialog.prepared.risk.upstreamMismatch.branch,
                      dialog.prepared.risk.upstreamMismatch.upstream
                    )}
                  </li>
                </ul>
              </div>
            )}
            {dialog.prepared.risk.reasons.length > 0 && (
              <div className={`risk-banner ${dialog.prepared.risk.level}`}>
                <ul>
                  {dialog.prepared.risk.reasons.map((reason, index) => (
                    <li key={index}>{reason}</li>
                  ))}
                </ul>
              </div>
            )}
            {dialog.prepared.risk.lostCommits &&
              dialog.prepared.risk.lostCommits.count > 0 && (
                <div className="risk-evidence">
                  <div className="evidence-title">
                    {t('Affected commits')}: {dialog.prepared.risk.lostCommits.count}
                  </div>
                  <ul>
                    {dialog.prepared.risk.lostCommits.samples.map((sample) => (
                      <li key={sample.sha}>
                        <code>{sample.sha}</code> {sample.subject}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            {dialog.prepared.risk.restoredCommits &&
              dialog.prepared.risk.restoredCommits.count > 0 && (
                <div className="risk-evidence">
                  <div className="evidence-title">
                    {t('Affected commits')}: {dialog.prepared.risk.restoredCommits.count}
                  </div>
                  <ul>
                    {dialog.prepared.risk.restoredCommits.samples.map((sample) => (
                      <li key={sample.sha}>
                        <code>{sample.sha}</code> {sample.subject}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            <div className="dialog-commands">
              <div className="dialog-subtitle">{t('Commands')}</div>
              <div className="command-lines">
                {dialog.prepared.commands.map((command, index) => (
                  <code key={index} className="command-line">
                    {command}
                  </code>
                ))}
              </div>
            </div>
            {dialog.prepared.risk.requiresAcknowledge &&
              dialog.prepared.risk.acknowledgeText && (
                <label className="ack-line">
                  <input
                    type="checkbox"
                    checked={ack}
                    onChange={(event) => setAck(event.target.checked)}
                    autoFocus
                  />
                  <span>{dialog.prepared.risk.acknowledgeText}</span>
                </label>
              )}
            <div className="dialog-actions">
              {!destructive && (
                <label className="check-line dialog-dont-show">
                  <input
                    type="checkbox"
                    checked={dontShowAgain}
                    onChange={(event) => setDontShowAgain(event.target.checked)}
                  />
                  <span>{t('Don\'t show this confirmation again')}</span>
                </label>
              )}
              <button type="button" className="secondary-button" onClick={close}>
                {t('Cancel')}
              </button>
              <button
                type="button"
                className={`primary-button ${destructive ? 'danger' : ''}`}
                disabled={
                  app.busy ||
                  (dialog.prepared.risk.requiresAcknowledge && !ack) ||
                  submitting
                }
                onClick={() => {
                  if (dontShowAgain) {
                    onDontShowAgain();
                  }
                  onConfirm(dialog.prepared!.planId);
                }}
              >
                {destructive ? t('Run') : t('Confirm')}
              </button>
            </div>
            {submitting && (
              <div className="dialog-progress">
                {app.preparingPhase === 'fetch' ? t('Fetching remote…') : t('Preparing…')}
              </div>
            )}
          </div>
        ) : (
          <div className="dialog-body">
            {targetSummary && (
              <p className="dialog-summary">{targetSummary}</p>
            )}
            {['create', 'rename'].includes(dialog.kind) && (
              <label className="field">
                <span>
                  {dialog.kind === 'rename' ? t('New name') : t('Branch name')}
                </span>
                <input
                  type="text"
                  value={name}
                  autoFocus
                  onChange={(event) => setName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      submit();
                    }
                  }}
                />
                {nameError && <span className="field-error">{nameError}</span>}
              </label>
            )}

            {(dialog.kind === 'create' || dialog.kind === 'reset') && (
              <div className="field target-field">
                <span>
                  {dialog.kind === 'create' ? t('Start point') : t('Reset to')}
                </span>
                <div
                  className="target-modes"
                  role="radiogroup"
                  aria-label={
                    dialog.kind === 'create' ? t('Start point') : t('Reset to')
                  }
                >
                  {(
                    [
                      ['ref', t('Reference')],
                      ['tag', 'Tag'],
                      ['back', 'HEAD~N'],
                      ['reflog', 'HEAD@{M}']
                    ] as [TargetMode, string][]
                  ).map(([value, label]) => (
                    <label
                      key={value}
                      className={`target-mode ${
                        targetMode === value ? 'is-active' : ''
                      }`}
                    >
                      <input
                        type="radio"
                        name="target-mode"
                        checked={targetMode === value}
                        onChange={() => setTargetMode(value)}
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
                <div className="target-control">
                  {targetMode === 'ref' && (
                    <input
                      type="text"
                      value={refText}
                      placeholder={
                        dialog.kind === 'create' && startHint
                          ? startHint
                          : t('Tag, hash, HEAD~3 or HEAD@{2}')
                      }
                      onChange={(event) => setRefText(event.target.value)}
                    />
                  )}
                  {targetMode === 'tag' && (
                    <select
                      className="target-tag"
                      value={tagName}
                      disabled={tagOptions.length === 0}
                      onChange={(event) => setTagName(event.target.value)}
                    >
                      {tagOptions.length === 0 ? (
                        <option value="">{t('No tags')}</option>
                      ) : (
                        <>
                          <option value="">{t('Pick a tag')}</option>
                          {tagOptions.map((name) => (
                            <option key={name} value={name}>
                              {name}
                            </option>
                          ))}
                        </>
                      )}
                    </select>
                  )}
                  {targetMode === 'back' && (
                    <label className="target-number">
                      <span>HEAD~</span>
                      <input
                        type="number"
                        min={1}
                        value={backCount}
                        onChange={(event) => {
                          const value = Number.parseInt(event.target.value, 10);
                          if (Number.isFinite(value) && value > 0) {
                            setBackCount(value);
                          }
                        }}
                      />
                    </label>
                  )}
                  {targetMode === 'reflog' && (
                    <label className="target-number">
                      <span>{'HEAD@{'}</span>
                      <input
                        type="number"
                        min={0}
                        value={reflogStep}
                        onChange={(event) => {
                          const value = Number.parseInt(event.target.value, 10);
                          if (Number.isFinite(value) && value >= 0) {
                            setReflogStep(value);
                          }
                        }}
                      />
                      <span>{'}'}</span>
                    </label>
                  )}
                </div>
                <div
                  className={`target-preview ${
                    targetError || revisionError ? 'is-error' : ''
                  }`}
                >
                  {targetError ? (
                    <div className="target-preview-head is-error">
                      {targetError}
                    </div>
                  ) : !explicitTarget ? (
                    <div className="target-preview-head">
                      {dialog.kind === 'create'
                        ? t('Defaults to {0}', startHint || 'HEAD')
                        : t('Leave empty to use the selected branches')}
                    </div>
                  ) : revision?.loading || !revision ? (
                    <div className="target-preview-head">{t('Loading…')}</div>
                  ) : revisionError ? (
                    <div className="target-preview-head is-error">
                      {revisionError}
                    </div>
                  ) : (
                    <div className="target-preview-head">
                      <code>{shortSha(revision.sha ?? '')}</code>
                      <span>{revision.author}</span>
                      <span>
                        {formatRelative(revision.date ?? 0, app.locale)}
                      </span>
                    </div>
                  )}
                  <div
                    className={`target-preview-subject ${
                      previewSubject ? '' : 'is-empty'
                    }`}
                    title={previewSubject || undefined}
                  >
                    {previewSubject || '—'}
                  </div>
                </div>
              </div>
            )}

            {dialog.kind === 'tag' && (
              <>
                <label className="field">
                  <span>{t('Tag name')}</span>
                  <input
                    type="text"
                    value={name}
                    autoFocus
                    onChange={(event) => setName(event.target.value)}
                  />
                  {nameError && <span className="field-error">{nameError}</span>}
                </label>
                <label className="check-line">
                  <input
                    type="checkbox"
                    checked={annotated}
                    onChange={(event) => setAnnotated(event.target.checked)}
                  />
                  <span>{t('Annotated tag')}</span>
                </label>
                {annotated && (
                  <label className="field">
                    <span>{t('Message')}</span>
                    <input
                      type="text"
                      value={tagMessage}
                      onChange={(event) => setTagMessage(event.target.value)}
                    />
                  </label>
                )}
              </>
            )}

            {dialog.kind === 'reset' && (
              <div className="field">
                <span>{t('Reset mode')}</span>
                {(['soft', 'mixed', 'hard'] as ResetMode[]).map((option) => (
                  <label className="radio-line" key={option}>
                    <input
                      type="radio"
                      name="reset-mode"
                      checked={mode === option}
                      onChange={() => setMode(option)}
                    />
                    <span>
                      {option === 'soft'
                        ? t('Soft · keep changes staged')
                        : option === 'mixed'
                          ? t('Mixed · keep changes unstaged')
                          : t('Hard · discard all changes')}
                    </span>
                  </label>
                ))}
              </div>
            )}

            {dialog.kind === 'delete' && (
              <>
                <div className="field">
                  <span>{t('Target')}</span>
                  <div className="radio-row">
                    <label className="radio-line">
                      <input
                        type="radio"
                        name="delete-target"
                        checked={deleteTarget === 'local'}
                        onChange={() => {
                          setDeleteTarget('local');
                          setDeleteBranchName('');
                        }}
                      />
                      <span>{t('Local branch')}</span>
                    </label>
                    <label className="radio-line">
                      <input
                        type="radio"
                        name="delete-target"
                        checked={deleteTarget === 'remote'}
                        onChange={() => {
                          setDeleteTarget('remote');
                          setDeleteBranchName('');
                        }}
                      />
                      <span>{t('Remote branch')}</span>
                    </label>
                  </div>
                </div>
                <div className="field">
                  <span>{t('Branch')}</span>
                  <FilterSelect
                    value={deleteBranchName}
                    options={deleteBranchOptions}
                    placeholder={t('Select branch')}
                    ariaLabel={t('Select branch')}
                    t={t}
                    onChange={setDeleteBranchName}
                  />
                </div>
                {deleteTarget === 'local' && (
                  <label className="check-line">
                    <input
                      type="checkbox"
                      checked={forceDelete}
                      onChange={(event) => setForceDelete(event.target.checked)}
                    />
                    <span>{t('Force delete unmerged branch (-D)')}</span>
                  </label>
                )}
              </>
            )}

            {dialog.kind === 'stashCreate' && (
              <>
                <label className="field">
                  <span>{t('Message (optional)')}</span>
                  <input
                    type="text"
                    value={stashMessage}
                    autoFocus
                    onChange={(event) => setStashMessage(event.target.value)}
                  />
                </label>
                <div className="stash-files-head">
                  <span className="dialog-subtitle">
                    {t('Files to stash ({0})', selectedStashPaths.length)}
                  </span>
                  <button
                    type="button"
                    className="link-button"
                    onClick={toggleAllStashPaths}
                  >
                    {allStashSelected ? t('Deselect all') : t('Select all')}
                  </button>
                </div>
                <div
                  className="stash-file-picker"
                  onKeyDown={handleStashFilesKeyDown}
                >
                  {stashChanges.length === 0 && (
                    <div className="commit-file-hint">{t('No changes')}</div>
                  )}
                  {stashChanges.map((change) => (
                    <label
                      key={change.relativePath}
                      className="stash-file-row"
                      title={change.relativePath}
                    >
                      <input
                        type="checkbox"
                        checked={stashPathSet.has(change.relativePath)}
                        onChange={(event) =>
                          toggleStashPath(
                            change.relativePath,
                            event.target.checked
                          )
                        }
                      />
                      <span className="file-type-icon" aria-hidden="true">
                        <FileTypeIcon path={change.relativePath} />
                      </span>
                      <span className="stash-file-name">
                        {change.relativePath}
                      </span>
                      {change.untracked && (
                        <span className="pill">{t('Untracked')}</span>
                      )}
                    </label>
                  ))}
                </div>
              </>
            )}

            {previewCommands.length > 0 && (
              <div className="dialog-commands">
                <div className="dialog-subtitle">{t('Commands')}</div>
                <div className="command-lines">
                  {previewCommands.map((command, index) => (
                    <code key={index} className="command-line">
                      {command}
                    </code>
                  ))}
                </div>
              </div>
            )}

            <div className="dialog-actions">
              <button type="button" className="secondary-button" onClick={close}>
                {t('Cancel')}
              </button>
              <button
                type="button"
                className={`primary-button ${
                  dialog.kind === 'delete' &&
                  (forceDelete || deleteTarget === 'remote')
                    ? 'danger'
                    : ''
                }`}
                disabled={!canSubmit}
                onClick={submit}
              >
                {submitting
                  ? app.preparingPhase === 'fetch'
                    ? t('Fetching remote…')
                    : t('Preparing…')
                  : dialog.kind === 'create'
                    ? t('Create and switch')
                    : dialog.kind === 'rename'
                      ? t('Rename')
                      : dialog.kind === 'reset'
                        ? t('Reset')
                        : dialog.kind === 'delete'
                          ? t('Delete')
                          : dialog.kind === 'tag'
                            ? t('Create tag')
                            : t('Run')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

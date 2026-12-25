import { useEffect, useId, useRef, useState } from 'react';
import { CHEVRON_RIGHT_ICON, CLOSE_ICON } from '../actionIcons';
import type {
  BranchRef,
  MergePreviewFile,
  MergeRequestDraft,
  ProjectMember
} from '../../../src/git/types';
import type { T } from '../i18n';
import { FileTypeIcon } from '../fileIcons';
import type { AppState, ProjectMembersState } from '../state';
import { useDismissOnBlur } from '../hooks/useDismissOnBlur';
import { CommitDiffList } from './CommitDiffList';

interface Props {
  app: AppState;
  t: T;
  sending: boolean;
  members: ProjectMembersState;
  onTogglePin: (username: string) => void;
  onOpenCommitFile: (hash: string, file: MergePreviewFile) => void;
  onClose: () => void;
  onSubmit: (draft: MergeRequestDraft) => void;
}

interface MemberFieldProps {
  label: string;
  value: string;
  t: T;
  members: ProjectMembersState;
  onChange: (value: string) => void;
  onTogglePin: (username: string) => void;
}

function ChevronIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m4 6 4 4 4-4" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 2.5h4" />
      <path d="M7 2.5v3L5.5 7.5h5L9 5.5v-3" />
      <path d="M8 7.5v6" />
    </svg>
  );
}

function MemberField({
  label,
  value,
  t,
  members,
  onChange,
  onTogglePin
}: MemberFieldProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  useDismissOnBlur(open, () => setOpen(false));

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const onMouseDown = (event: MouseEvent): void => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onMouseDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  const pinned = new Set(members.pinned);
  const byUsername = new Map(
    members.items.map((member) => [member.username, member])
  );
  const ordered: ProjectMember[] = [];
  const seen = new Set<string>();
  for (const username of members.pinned) {
    if (seen.has(username)) {
      continue;
    }
    seen.add(username);
    ordered.push(byUsername.get(username) ?? { username });
  }
  for (const member of [...members.items].sort((a, b) =>
    a.username.localeCompare(b.username)
  )) {
    if (seen.has(member.username)) {
      continue;
    }
    seen.add(member.username);
    ordered.push(member);
  }

  const query = value.trim().toLowerCase();
  const matchRank = (member: ProjectMember): number => {
    if (!query) {
      return 0;
    }
    const username = member.username.toLowerCase();
    const name = (member.name ?? '').toLowerCase();
    if (username.startsWith(query) || name.startsWith(query)) {
      return 0;
    }
    if (username.includes(query) || name.includes(query)) {
      return 1;
    }
    return 2;
  };
  const options = query
    ? ordered
        .map((member, index) => ({ member, index, rank: matchRank(member) }))
        .sort((a, b) => a.rank - b.rank || a.index - b.index)
        .map((entry) => entry.member)
    : ordered;

  const choose = (username: string): void => {
    onChange(username);
    setOpen(false);
  };

  const emptyText =
    ordered.length === 0
      ? members.error ?? t('No project members found')
      : t('No project members found');

  return (
    <div className="field member-field" ref={rootRef}>
      <span>{label}</span>
      <div className={`member-control ${value ? 'has-clear' : ''}`}>
        <input
          type="text"
          value={value}
          placeholder={t('Username')}
          role="combobox"
          aria-label={label}
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="off"
          onClick={() => setOpen(true)}
          onChange={(event) => {
            onChange(event.target.value);
            setOpen(true);
          }}
        />
        {value && (
          <button
            type="button"
            className="member-clear"
            aria-label={t('Clear')}
            title={t('Clear')}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              onChange('');
              setOpen(true);
            }}
          >
            {CLOSE_ICON}
          </button>
        )}
        <button
          type="button"
          className="member-toggle"
          aria-label={t('Toggle member list')}
          aria-expanded={open}
          onClick={() => setOpen((current) => !current)}
        >
          <ChevronIcon />
        </button>
      </div>
      {open && (
        <div className="member-menu" role="listbox" id={listId} aria-label={label}>
          {members.loading ? (
            <p className="member-empty">{t('Loading project members…')}</p>
          ) : options.length === 0 ? (
            <p className="member-empty">{emptyText}</p>
          ) : (
            options.map((member) => {
              const isPinned = pinned.has(member.username);
              return (
                <div
                  key={member.username}
                  role="option"
                  aria-selected={value === member.username}
                  className={`member-option${
                    value === member.username ? ' selected' : ''
                  }`}
                  onClick={() => choose(member.username)}
                >
                  <span className="member-username">{member.username}</span>
                  {member.name && member.name !== member.username ? (
                    <span className="member-fullname">{member.name}</span>
                  ) : null}
                  <button
                    type="button"
                    className={`member-pin${isPinned ? ' pinned' : ''}`}
                    aria-label={isPinned ? t('Unpin') : t('Pin to top')}
                    aria-pressed={isPinned}
                    title={isPinned ? t('Unpin') : t('Pin to top')}
                    onClick={(event) => {
                      event.stopPropagation();
                      onTogglePin(member.username);
                    }}
                  >
                    <PinIcon />
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

export function MergeRequestDialog({
  app,
  t,
  sending,
  members,
  onTogglePin,
  onOpenCommitFile,
  onClose,
  onSubmit
}: Props) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assignee, setAssignee] = useState('');
  const [reviewer, setReviewer] = useState('');
  const [showPreview, setShowPreview] = useState(true);
  const preview = app.mergePreview;

  const branches =
    app.selection.kind === 'branches'
      ? app.selection.refs
          .map((ref) =>
            app.snapshot?.branches.find((branch) => branch.fullName === ref)
          )
          .filter((branch): branch is BranchRef => Boolean(branch))
      : [];
  const local = branches.find((branch) => branch.kind === 'local');
  const remote = branches.find((branch) => branch.kind === 'remote');
  const source = local?.name ?? '';
  const target = remote
    ? remote.remoteBranch ?? remote.name.replace(/^[^/]+\//, '')
    : local?.upstream?.replace(/^[^/]+\//, '') ?? '';

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !sending) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sending, onClose]);

  const canSubmit =
    !sending && Boolean(source) && Boolean(target) && title.trim().length > 0;
  const changedFiles = preview.commits.reduce(
    (sum, commit) => sum + commit.files.length,
    0
  );

  const submit = (): void => {
    if (!canSubmit) {
      return;
    }
    onSubmit({
      title: title.trim(),
      description: description.trim(),
      assignee: assignee.trim() || undefined,
      reviewer: reviewer.trim() || undefined
    });
  };

  return (
    <div
      className="dialog-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !sending) {
          onClose();
        }
      }}
      role="presentation"
    >
      <div
        className="dialog merge-request-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={t('Merge request')}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="dialog-head">
          <h2>{t('Merge request')}</h2>
          <button
            type="button"
            className="icon-button dialog-close"
            aria-label={t('Cancel')}
            disabled={sending}
            onClick={onClose}
          >
            {CLOSE_ICON}
          </button>
        </div>

        <div className="dialog-body">
          <div className="merge-target">
            <span className="merge-branch">{source || '—'}</span>
            <span className="merge-arrow" aria-hidden="true">
              →
            </span>
            <span className="merge-branch">{target || '—'}</span>
          </div>

          <div className="merge-preview-head">
            <span className="merge-preview-title">
              {t('Commits to merge')}
            </span>
            {preview.conflict === 'conflict' && (
              <span
                className="merge-conflict-chip conflict"
                title={t(
                  'Predicted with git merge-tree. No changes are made.'
                )}
              >
                {t('Has conflicts')}
              </span>
            )}
          </div>
          <button
            type="button"
            className="merge-commits-toggle"
            aria-expanded={showPreview}
            onClick={() => setShowPreview((value) => !value)}
          >
            <span
              className={`commit-expand ${showPreview ? 'is-open' : ''}`}
              aria-hidden="true"
            >
              {CHEVRON_RIGHT_ICON}
            </span>
            <span className="merge-commits-summary">
              {preview.loading
                ? t('Loading…')
                : preview.error
                  ? t('Failed')
                  : t(
                      '{0} commits · {1} files',
                      preview.commits.length,
                      changedFiles
                    )}
            </span>
          </button>

          {showPreview && (
            <div className="merge-preview">
              {preview.loading ? (
                <div className="merge-preview-status">
                  <span className="spinner-dot" />
                  <span>{t('Analyzing merge changes…')}</span>
                </div>
              ) : preview.error ? (
                <div className="merge-preview-status is-error">
                  {t('Could not analyze changes: {0}', preview.error)}
                </div>
              ) : (
                <>
                  {preview.conflict === 'conflict' &&
                    preview.conflictFiles.length > 0 && (
                      <div className="merge-conflict-files">
                        {preview.conflictFiles.map((file) => (
                          <span className="merge-conflict-file" key={file}>
                            <span className="file-type-icon" aria-hidden="true">
                              <FileTypeIcon path={file} />
                            </span>
                            <code>{file}</code>
                          </span>
                        ))}
                      </div>
                    )}
                  {preview.commits.length === 0 ? (
                    <div className="merge-preview-empty">
                      {t('No commits to merge')}
                    </div>
                  ) : (
                    <CommitDiffList
                      commits={preview.commits}
                      locale={app.locale}
                      t={t}
                      onOpenFile={onOpenCommitFile}
                      defaultExpandAll
                    />
                  )}
                </>
              )}
            </div>
          )}

          <label className="field">
            <span>{t('Title')}</span>
            <input
              type="text"
              value={title}
              autoFocus
              placeholder={t('Merge {0} into {1}', source, target)}
              onChange={(event) => setTitle(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  submit();
                }
              }}
            />
          </label>

          <label className="field">
            <span>{t('Description')}</span>
            <textarea
              className="merge-description"
              rows={1}
              value={description}
              placeholder={t('Describe the change')}
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>

          <div className="merge-people">
            <MemberField
              label={t('Assignee')}
              value={assignee}
              t={t}
              members={members}
              onChange={setAssignee}
              onTogglePin={onTogglePin}
            />
            <MemberField
              label={t('Reviewer')}
              value={reviewer}
              t={t}
              members={members}
              onChange={setReviewer}
              onTogglePin={onTogglePin}
            />
          </div>
        </div>

        <div className="dialog-actions">
          <button
            type="button"
            className="secondary-button"
            disabled={sending}
            onClick={onClose}
          >
            {t('Cancel')}
          </button>
          <button
            type="button"
            className="primary-button"
            disabled={!canSubmit}
            onClick={submit}
          >
            {sending ? t('Creating…') : t('Create merge request')}
          </button>
        </div>
      </div>
    </div>
  );
}

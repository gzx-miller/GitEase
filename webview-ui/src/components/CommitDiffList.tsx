import { useState } from 'react';
import { CHEVRON_RIGHT_ICON } from '../actionIcons';
import type {
  MergePreviewCommit,
  MergePreviewFile
} from '../../../src/git/types';
import { formatRelative, type T } from '../i18n';
import { FileTypeIcon } from '../fileIcons';

interface Props {
  commits: MergePreviewCommit[];
  locale: string;
  t: T;
  onOpenFile: (hash: string, file: MergePreviewFile) => void;
  defaultExpandAll?: boolean;
}

export function CommitDiffList({
  commits,
  locale,
  t,
  onOpenFile,
  defaultExpandAll
}: Props) {
  const [expanded, setExpanded] = useState<string[]>(() =>
    defaultExpandAll ? commits.map((commit) => commit.sha) : []
  );

  const toggle = (sha: string): void => {
    setExpanded((items) =>
      items.includes(sha)
        ? items.filter((item) => item !== sha)
        : [...items, sha]
    );
  };

  return (
    <div className="merge-commit-list">
      {commits.map((commit) => {
        const opened = expanded.includes(commit.sha);
        const additions = commit.files.reduce(
          (sum, file) => sum + file.additions,
          0
        );
        const deletions = commit.files.reduce(
          (sum, file) => sum + file.deletions,
          0
        );
        return (
          <div className="merge-commit" key={commit.sha}>
            <button
              type="button"
              className="merge-commit-row"
              aria-expanded={opened}
              onClick={() => toggle(commit.sha)}
              onKeyDown={(event) => {
                if (event.key === 'ArrowRight' && !opened) {
                  event.preventDefault();
                  toggle(commit.sha);
                } else if (event.key === 'ArrowLeft' && opened) {
                  event.preventDefault();
                  toggle(commit.sha);
                }
              }}
            >
              <span
                className={`commit-expand ${opened ? 'is-open' : ''}`}
                aria-hidden="true"
              >
                {CHEVRON_RIGHT_ICON}
              </span>
              <span className="merge-commit-main">
                <span
                  className="merge-commit-subject"
                  title={commit.subject}
                >
                  {commit.subject}
                </span>
                <span className="merge-commit-meta">
                  <span className="merge-commit-sha">{commit.shortSha}</span>
                  <span className="merge-commit-time">
                    {formatRelative(commit.date, locale)}
                  </span>
                  <span className="merge-commit-files">
                    {t('{0} files', commit.files.length)}
                  </span>
                  <span className="merge-commit-stat">
                    <span className="stat-add">+{additions}</span>
                    <span className="stat-del">−{deletions}</span>
                  </span>
                </span>
              </span>
            </button>
            {opened && (
              <div className="merge-file-list">
                {commit.files.length === 0 && (
                  <div className="commit-file-hint">{t('No files')}</div>
                )}
                {commit.files.map((file) => {
                  const status = (file.status[0] ?? 'M').toUpperCase();
                  return (
                    <button
                      key={`${file.oldPath ?? ''}|${file.path}|${file.status}`}
                      type="button"
                      className="commit-file merge-file"
                      title={
                        file.oldPath
                          ? `${file.oldPath} → ${file.path}`
                          : file.path
                      }
                      onClick={() => onOpenFile(commit.sha, file)}
                    >
                      <span
                        className={`commit-file-status status-${status.toLowerCase()}`}
                      >
                        {status}
                      </span>
                      <span className="file-type-icon" aria-hidden="true">
                        <FileTypeIcon path={file.path} />
                      </span>
                      <span className="commit-file-path">
                        {file.oldPath
                          ? `${file.oldPath} → ${file.path}`
                          : file.path}
                      </span>
                      <span className="merge-file-stat">
                        {file.binary ? (
                          <span className="stat-muted">{t('Binary')}</span>
                        ) : (
                          <>
                            <span className="stat-add">
                              +{file.additions}
                            </span>
                            <span className="stat-del">
                              −{file.deletions}
                            </span>
                          </>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

import type { Translate } from '../i18n';

export interface GitFailure {
  message: string;
  detail?: string;
}

const MAX_DETAIL_LINES = 8;
const MAX_DETAIL_LENGTH = 4000;

function lines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

/**
 * Extracts a human-readable error line and a short raw tail from a failed
 * Git command. Git writes most errors to stderr, but some operations (such as
 * `stash pop`) print the important context to stdout, so both streams are
 * considered.
 */
export function extractFailure(
  stdout: string,
  stderr: string,
  exitCode: number
): GitFailure {
  const stderrLines = lines(stderr);
  const stdoutLines = lines(stdout);
  const combined = [...stderrLines, ...stdoutLines];
  const message =
    combined.find((line) => /^(error|fatal):/i.test(line)) ??
    combined.find((line) => /^CONFLICT\b/.test(line)) ??
    stderrLines[0] ??
    stdoutLines[stdoutLines.length - 1] ??
    `exit code ${exitCode}`;
  const stderrTail = stderrLines.slice(-MAX_DETAIL_LINES / 2);
  const stdoutTail = stdoutLines.slice(-MAX_DETAIL_LINES / 2);
  const detail = [
    ...new Set([message, ...stderrTail, ...stdoutTail])
  ]
    .join('\n')
    .slice(0, MAX_DETAIL_LENGTH);
  const hasOutput = Boolean(stdout.trim() || stderr.trim());
  return {
    message,
    detail: hasOutput ? detail : undefined
  };
}

/**
 * Detects transient ref-lock conflicts caused by another Git process (for
 * example VS Code's built-in auto fetch) touching the same repository.
 */
export function isRefLockError(text: string): boolean {
  return /cannot lock ref|could not delete references|unable to create .*\.lock|\.lock.*file exists/i.test(
    text
  );
}

/**
 * True when Git stopped because the merge, rebase, cherry-pick or stash
 * operation produced conflicts that need manual resolution.
 */
export function isConflictFailure(text: string): boolean {
  return /^CONFLICT\b/mi.test(text) || /automatic merge failed/i.test(text);
}

/**
 * Maps well-known Git failure text to an actionable, localized hint. Returns
 * undefined when no specific guidance is known, in which case the raw error
 * message is shown instead.
 */
export function describeGitFailure(
  text: string,
  t: Translate
): string | undefined {
  const value = text.toLowerCase();

  if (isRefLockError(value)) {
    return t(
      'Another Git process is using this repository. Wait for it to finish, then try again.'
    );
  }
  if (
    /would be overwritten by|please commit your changes or stash them|please stash your changes/.test(
      value
    )
  ) {
    return t(
      'Your local changes would be overwritten by this operation. Commit or stash them first, then try again.'
    );
  }
  if (isConflictFailure(value)) {
    return t(
      'The operation stopped on conflicts. Resolve them in Source Control, then continue.'
    );
  }
  if (/the stash entry is kept/.test(value)) {
    return t(
      'The stash entry was kept, so you can apply or pop it again after resolving the conflict.'
    );
  }
  if (/no changes added to commit|nothing to commit/.test(value)) {
    return t('Nothing was staged, so no commit was created.');
  }
  if (/non-fast-forward|failed to push some refs|\[rejected\]|updates were rejected/.test(value)) {
    return t('The remote has new commits. Pull first, then push again.');
  }
  if (/no upstream branch|has no upstream branch/.test(value)) {
    return t('This branch has no upstream. Push it first to create one.');
  }
  if (
    /authentication failed|could not read username|permission denied|could not read password/.test(
      value
    )
  ) {
    return t('Authentication failed. Check your Git credentials and the remote URL.');
  }
  if (/not fully merged/.test(value)) {
    return t('The branch is not fully merged. Use force delete only if you are sure.');
  }
  if (/not possible to fast-forward|your branch is behind/.test(value)) {
    return t('Fast-forward is not possible. Pull or merge first.');
  }
  return undefined;
}

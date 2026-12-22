import { describe, expect, it } from 'vitest';
import {
  describeGitFailure,
  extractFailure,
  isConflictFailure,
  isRefLockError
} from '../src/git/failure';
import { t } from './helpers';

const stashPopStdout = `On branch feat/gzx/maintainer
Your branch is up to date with 'origin/feat/gzx/maintainer'.

Changes not staged for commit:
  (use "git add <file>..." to update what will be committed)
  (use "git restore <file>..." to discard changes in working directory)
	modified:   src/main/java/com/lingshi/cloud/crmsys/app/component/cache/RedisCache.java

no changes added to commit (use "git add" and/or "git commit -a")
The stash entry is kept in case you need it again.`;

const stashPopStderr = `error: Your local changes to the following files would be overwritten by merge:
	src/main/java/com/lingshi/cloud/crmsys/app/component/cache/RedisCache.java
Please commit your changes or stash them before you merge.
Aborting`;

const stashPopConflict = `${stashPopStdout}\n${stashPopStderr}`;

describe('extractFailure', () => {
  it('keeps the git error line and the raw context of a stash pop failure', () => {
    const failure = extractFailure(stashPopStdout, stashPopStderr, 1);

    expect(failure.message).toBe(
      'error: Your local changes to the following files would be overwritten by merge:'
    );
    expect(failure.detail).toContain('The stash entry is kept');
    expect(failure.detail).toContain('Please commit your changes or stash them');
    expect(failure.detail).toContain('Aborting');
  });

  it('keeps the error line in the detail even when stdout is longer', () => {
    const stdout = Array.from(
      { length: 12 },
      (_, index) => `stdout line ${index}`
    ).join('\n');
    const failure = extractFailure(
      stdout,
      'error: boom\nPlease commit your changes',
      1
    );

    expect(failure.message).toBe('error: boom');
    expect(failure.detail?.split('\n')[0]).toBe('error: boom');
    expect(failure.detail).toContain('Please commit your changes');
  });

  it('prefers error lines, then CONFLICT, then stderr, then stdout', () => {
    expect(
      extractFailure('CONFLICT (content): Merge conflict in a.txt', 'error: boom', 1)
        .message
    ).toBe('error: boom');
    expect(
      extractFailure('', 'CONFLICT (content): Merge conflict in a.txt', 1).message
    ).toBe('CONFLICT (content): Merge conflict in a.txt');
    expect(extractFailure('', 'fatal: bad revision\nmore', 128).message).toBe(
      'fatal: bad revision'
    );
    expect(extractFailure('last stdout line\n', '', 1).message).toBe(
      'last stdout line'
    );
    expect(extractFailure('', '', 1).message).toBe('exit code 1');
  });
});

describe('isConflictFailure', () => {
  it('detects conflict output from merge, rebase and stash operations', () => {
    expect(
      isConflictFailure('CONFLICT (content): Merge conflict in a.txt')
    ).toBe(true);
    expect(
      isConflictFailure(
        'Automatic merge failed; fix conflicts and then commit the result.'
      )
    ).toBe(true);
    expect(isConflictFailure('error: Your local changes would be overwritten')).toBe(
      false
    );
  });
});

describe('describeGitFailure', () => {
  it('explains local changes that would be overwritten', () => {
    expect(describeGitFailure(stashPopConflict, t)).toBe(
      t(
        'Your local changes would be overwritten by this operation. Commit or stash them first, then try again.'
      )
    );
  });

  it('explains conflicts, kept stashes, push rejection and missing upstream', () => {
    expect(
      describeGitFailure(
        'CONFLICT (content): Merge conflict in a.txt\nAutomatic merge failed; fix conflicts and then commit the result.',
        t
      )
    ).toBe(
      t(
        'The operation stopped on conflicts. Resolve them in Source Control, then continue.'
      )
    );
    expect(
      describeGitFailure('The stash entry is kept in case you need it again.', t)
    ).toBe(
      t(
        'The stash entry was kept, so you can apply or pop it again after resolving the conflict.'
      )
    );
    expect(
      describeGitFailure(
        '! [rejected] feat -> feat (non-fast-forward)\nerror: failed to push some refs',
        t
      )
    ).toBe(t('The remote has new commits. Pull first, then push again.'));
    expect(
      describeGitFailure(
        'fatal: The current branch feat has no upstream branch',
        t
      )
    ).toBe(t('This branch has no upstream. Push it first to create one.'));
  });

  it('explains empty commits and authentication failures', () => {
    expect(
      describeGitFailure('nothing to commit, working tree clean', t)
    ).toBe(t('Nothing was staged, so no commit was created.'));
    expect(
      describeGitFailure('fatal: Authentication failed for repository', t)
    ).toBe(
      t('Authentication failed. Check your Git credentials and the remote URL.')
    );
  });

  it('explains transient ref lock conflicts', () => {
    const message =
      "error: could not delete references: cannot lock ref 'refs/remotes/origin/feat/topic': Unable to create 'D:/repo/.git/refs/remotes/origin/feat/topic.lock': File exists.";
    expect(isRefLockError(message)).toBe(true);
    expect(isRefLockError('error: something unexpected')).toBe(false);
    expect(describeGitFailure(message, t)).toBe(
      t(
        'Another Git process is using this repository. Wait for it to finish, then try again.'
      )
    );
  });

  it('returns undefined for unknown failures', () => {
    expect(describeGitFailure('error: something unexpected', t)).toBeUndefined();
  });
});

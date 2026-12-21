import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  countPorcelainChanges,
  findRemoteForShortName,
  parseBranches,
  parseConflictedFiles,
  parseLog,
  parseLsRemoteTags,
  parseNameStatus,
  parsePorcelainChanges,
  parseRefFields,
  parseReflog,
  parseRevListCount,
  parseStashList,
  parseStashSubject,
  parseTags,
  parseUpstreamTrack,
  splitRecords,
  toStashRef
} from '../src/git/parsers';

function record(...fields: string[]): string {
  return fields.join('\u0000');
}

describe('parseUpstreamTrack', () => {
  it('reads ahead and behind counts', () => {
    expect(parseUpstreamTrack('[ahead 2, behind 3]')).toEqual({
      ahead: 2,
      behind: 3,
      gone: false
    });
    expect(parseUpstreamTrack('[behind 1]')).toEqual({
      ahead: 0,
      behind: 1,
      gone: false
    });
    expect(parseUpstreamTrack('[ahead 4]')).toEqual({
      ahead: 4,
      behind: 0,
      gone: false
    });
  });

  it('marks gone upstreams and empty tracks', () => {
    expect(parseUpstreamTrack('[gone]').gone).toBe(true);
    expect(parseUpstreamTrack('')).toEqual({ ahead: 0, behind: 0, gone: false });
  });
});

describe('parseRefFields', () => {
  it('parses all eight fields including upstream tracking', () => {
    const stdout = record(
      'refs/heads/main',
      'main',
      '1111111',
      'origin/main',
      '*',
      '1700000000',
      'init commit',
      '[ahead 2, behind 1]'
    );
    const fields = parseRefFields(stdout);
    expect(fields).toHaveLength(1);
    expect(fields[0]).toMatchObject({
      fullName: 'refs/heads/main',
      shortName: 'main',
      sha: '1111111',
      upstream: 'origin/main',
      head: true,
      date: 1700000000,
      subject: 'init commit',
      ahead: 2,
      behind: 1,
      upstreamGone: false
    });
  });

  it('keeps subjects that contain spaces and ignores malformed records', () => {
    const stdout = [
      record('refs/heads/a', 'a', '1', '', ' ', '10', 'fix: a subject', ''),
      'broken'
    ].join('\r\n');
    const fields = parseRefFields(stdout);
    expect(fields).toHaveLength(1);
    expect(fields[0].subject).toBe('fix: a subject');
    expect(fields[0].head).toBe(false);
  });
});

describe('findRemoteForShortName', () => {
  it('prefers the longest matching remote prefix', () => {
    expect(
      findRemoteForShortName('origin/fork/topic', ['origin', 'origin/fork'])
    ).toEqual({ remote: 'origin/fork', remoteBranch: 'topic' });
    expect(findRemoteForShortName('upstream/main', ['origin'])).toBeUndefined();
  });
});

describe('parseBranches', () => {
  const refs = [
    record(
      'refs/heads/main',
      'main',
      'aaa',
      'origin/main',
      '*',
      '1700000000',
      'main work',
      '[ahead 1, behind 2]'
    ),
    record(
      'refs/heads/stale',
      'stale',
      'bbb',
      'origin/stale',
      ' ',
      '1700000000',
      'stale work',
      '[gone]'
    ),
    record(
      'refs/remotes/origin/main',
      'origin/main',
      'ccc',
      '',
      ' ',
      '1700000000',
      'remote work',
      ''
    ),
    record(
      'refs/remotes/origin/HEAD',
      'origin/HEAD',
      'ccc',
      '',
      ' ',
      '1700000000',
      'remote head',
      ''
    )
  ].join('\n');

  it('parses local and remote branches and skips remote HEAD', () => {
    const branches = parseBranches(refs, ['origin']);
    expect(branches.map((branch) => branch.fullName)).toEqual([
      'refs/heads/main',
      'refs/heads/stale',
      'refs/remotes/origin/main'
    ]);
    const main = branches[0];
    expect(main).toMatchObject({
      name: 'main',
      kind: 'local',
      head: true,
      upstream: 'origin/main',
      ahead: 1,
      behind: 2
    });
    const remote = branches[2];
    expect(remote).toMatchObject({
      name: 'origin/main',
      kind: 'remote',
      remote: 'origin',
      remoteBranch: 'main',
      head: false,
      ahead: 0,
      behind: 0
    });
  });

  it('drops gone upstreams', () => {
    const branches = parseBranches(refs, ['origin']);
    const stale = branches.find((branch) => branch.name === 'stale');
    expect(stale?.upstream).toBeUndefined();
  });
});

describe('parseRevListCount', () => {
  it('parses left/right counts', () => {
    expect(parseRevListCount('3\t4\n')).toEqual({ left: 3, right: 4 });
    expect(parseRevListCount('')).toEqual({ left: 0, right: 0 });
  });
});

describe('parseLog', () => {
  it('parses commit records', () => {
    const stdout = [
      record('aaa111', 'aaa', 'Alice', 'alice@example.com', '1700000000', 'feat: one'),
      record('bbb222', 'bbb', 'Bob', 'bob@example.com', '1700000001', 'fix: two')
    ].join('\n');
    const commits = parseLog(stdout);
    expect(commits).toHaveLength(2);
    expect(commits[0]).toEqual({
      sha: 'aaa111',
      shortSha: 'aaa',
      author: 'Alice',
      email: 'alice@example.com',
      date: 1700000000,
      subject: 'feat: one'
    });
  });
});

describe('stash parsing', () => {
  it('parses WIP and On subjects', () => {
    expect(parseStashSubject('WIP on main: 1234567 fix')).toEqual({
      branchName: 'main',
      message: '1234567 fix'
    });
    expect(parseStashSubject('On feature/x: wip message')).toEqual({
      branchName: 'feature/x',
      message: 'wip message'
    });
    expect(parseStashSubject('WIP on (no branch): detached')).toEqual({
      branchName: undefined,
      message: 'detached'
    });
    expect(parseStashSubject('custom stash message')).toEqual({
      message: 'custom stash message'
    });
  });

  it('parses stash list records and builds StashRef', () => {
    const stdout = record(
      'stash@{0}',
      'WIP on main: 1234567 work in progress',
      '1700000000',
      'stashsha'
    );
    const raw = parseStashList(stdout);
    expect(raw).toEqual([
      {
        ref: 'stash@{0}',
        index: 0,
        rawSubject: 'WIP on main: 1234567 work in progress',
        date: 1700000000,
        sha: 'stashsha'
      }
    ]);
    const stash = toStashRef(raw[0], 'basesha', 'main');
    expect(stash).toMatchObject({
      ref: 'stash@{0}',
      baseSha: 'basesha',
      branchName: 'main',
      linkedBranch: 'main',
      message: '1234567 work in progress'
    });
  });
});

describe('parseTags', () => {
  it('peels annotated tags and keeps lightweight tags', () => {
    const stdout = [
      record('v1.0.0', 'tagobj', 'commit1', 'tag', '1700000000', 'release 1.0.0'),
      record('v0.9.0', 'commit2', '', 'commit', '1690000000', 'release 0.9.0')
    ].join('\n');
    const tags = parseTags(stdout);
    expect(tags).toEqual([
      {
        name: 'v1.0.0',
        sha: 'commit1',
        annotated: true,
        subject: 'release 1.0.0',
        date: 1700000000
      },
      {
        name: 'v0.9.0',
        sha: 'commit2',
        annotated: false,
        subject: 'release 0.9.0',
        date: 1690000000
      }
    ]);
  });
});

describe('parseNameStatus', () => {
  it('parses modified, added, deleted and renamed files', () => {
    const stdout = [
      'M\tsrc/app.ts',
      'A\tsrc/new.ts',
      'D\tsrc/old.ts',
      'R100\tsrc/before.ts\tsrc/after.ts'
    ].join('\n');
    expect(parseNameStatus(stdout)).toEqual([
      { status: 'M', path: 'src/app.ts' },
      { status: 'A', path: 'src/new.ts' },
      { status: 'D', path: 'src/old.ts' },
      {
        status: 'R',
        oldPath: 'src/before.ts',
        path: 'src/after.ts'
      }
    ]);
  });

  it('ignores empty lines', () => {
    expect(parseNameStatus('\nM\ta.ts\n\n')).toEqual([
      { status: 'M', path: 'a.ts' }
    ]);
  });
});

describe('parseLsRemoteTags', () => {
  it('prefers peeled tag SHAs regardless of output order', () => {
    const stdout = [
      'aaa\trefs/tags/v1.0.0',
      'bbb\trefs/tags/v1.0.0^{}',
      'ccc\trefs/tags/v0.9.0^{}',
      'ddd\trefs/tags/v0.9.0'
    ].join('\n');
    const tags = parseLsRemoteTags(stdout);
    expect(tags.get('v1.0.0')).toBe('bbb');
    expect(tags.get('v0.9.0')).toBe('ccc');
  });
});

describe('status helpers', () => {
  it('detects conflicted files', () => {
    const porcelain = [
      'UU src/a.ts',
      'AA src/b.ts',
      ' M src/c.ts',
      '?? src/d.ts',
      'DD src/e.ts'
    ].join('\n');
    expect(parseConflictedFiles(porcelain)).toEqual([
      'src/a.ts',
      'src/b.ts',
      'src/e.ts'
    ]);
  });

  it('counts changed entries and handles CRLF', () => {
    expect(countPorcelainChanges(' M a\r\n?? b\r\n')).toBe(2);
    expect(countPorcelainChanges('')).toBe(0);
  });

  it('splits records and drops empty lines', () => {
    expect(splitRecords('a\r\nb\n\n')).toEqual(['a', 'b']);
  });
});

describe('parsePorcelainChanges', () => {
  it('parses staged, unstaged, untracked and renamed entries', () => {
    const porcelain = [
      'M  src/app.ts',
      ' M src/view.ts',
      'MM README.md',
      '?? notes/new file.md',
      'R  old/name.ts -> new/name.ts'
    ].join('\n');
    const changes = parsePorcelainChanges(porcelain, 'D:/repo');
    const byPath = new Map(changes.map((change) => [change.relativePath, change]));

    expect(byPath.get('src/app.ts')).toMatchObject({
      indexStatus: 'M',
      workTreeStatus: ' ',
      staged: true,
      untracked: false,
      path: path.resolve('D:/repo', 'src/app.ts')
    });
    expect(byPath.get('src/view.ts')).toMatchObject({
      staged: false,
      untracked: false
    });
    expect(byPath.get('README.md')).toMatchObject({
      indexStatus: 'M',
      workTreeStatus: 'M',
      staged: true
    });
    expect(byPath.get('notes/new file.md')).toMatchObject({
      staged: false,
      untracked: true
    });
    expect(byPath.get('new/name.ts')).toMatchObject({
      indexStatus: 'R',
      oldPath: 'old/name.ts'
    });
  });

  it('ignores ignored entries and keeps quoted names', () => {
    const changes = parsePorcelainChanges(
      ['!! dist/', ' M "src/with space.ts"'].join('\n'),
      'D:/repo'
    );
    expect(changes).toHaveLength(1);
    expect(changes[0].relativePath).toBe('src/with space.ts');
  });
});

describe('parseReflog', () => {
  it('parses selectors, actions and messages', () => {
    const stdout = [
      record('abc123', 'HEAD@{0}', 'commit: subject one', '1700000000'),
      record('def456', 'HEAD@{1}', 'checkout: moving from main to dev', '1699999999'),
      record('ghi789', 'HEAD@{2}', 'reset: moving to HEAD~1', '1699999998')
    ].join('\n');
    const entries = parseReflog(stdout);
    expect(entries).toHaveLength(3);
    expect(entries[0]).toMatchObject({
      index: 0,
      selector: 'HEAD@{0}',
      sha: 'abc123',
      action: 'commit',
      message: 'subject one',
      date: 1700000000
    });
    expect(entries[1]).toMatchObject({
      index: 1,
      action: 'checkout',
      message: 'moving from main to dev'
    });
    expect(entries[2]).toMatchObject({
      index: 2,
      action: 'reset',
      message: 'moving to HEAD~1'
    });
  });

  it('keeps entries without a colon as the action', () => {
    const entries = parseReflog(record('abc123', 'HEAD@{0}', 'initial', '1700000000'));
    expect(entries[0]).toMatchObject({
      action: 'initial',
      message: ''
    });
  });
});

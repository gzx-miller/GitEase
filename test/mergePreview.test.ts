import { describe, expect, it } from 'vitest';
import {
  parseMergeTreeConflicts,
  parseNumstatLog,
  parseNumstatPath,
  parseStatusLog
} from '../src/git/mergePreview';

describe('parseStatusLog', () => {
  it('parses commit metadata and file statuses, including renames', () => {
    const output =
      '\x1eabc123\x1fa1b2c3d\x1fAlice\x1fa@example.com\x1f1700000000\x1fFix bug\n' +
      'M\tsrc/a.ts\n' +
      'R100\told.ts\tnew.ts\n' +
      '\x1edef456\x1f1234abc\x1fBob\x1fb@example.com\x1f1700000100\x1fAdd file\n' +
      'A\tdocs/readme.md\n';

    const commits = parseStatusLog(output);

    expect(commits).toHaveLength(2);
    expect(commits[0].info.sha).toBe('abc123');
    expect(commits[0].info.shortSha).toBe('a1b2c3d');
    expect(commits[0].info.author).toBe('Alice');
    expect(commits[0].info.date).toBe(1700000000);
    expect(commits[0].info.subject).toBe('Fix bug');
    expect(commits[0].files).toEqual([
      { status: 'M', path: 'src/a.ts' },
      { status: 'R', oldPath: 'old.ts', path: 'new.ts' }
    ]);
    expect(commits[1].files).toEqual([
      { status: 'A', path: 'docs/readme.md' }
    ]);
  });
});

describe('parseNumstatPath', () => {
  it('resolves simple and braced rename paths', () => {
    expect(parseNumstatPath('a.ts')).toEqual({ path: 'a.ts' });
    expect(parseNumstatPath('old.ts => new.ts')).toEqual({
      oldPath: 'old.ts',
      path: 'new.ts'
    });
    expect(parseNumstatPath('src/{old => new}/file.ts')).toEqual({
      oldPath: 'src/old/file.ts',
      path: 'src/new/file.ts'
    });
  });
});

describe('parseNumstatLog', () => {
  it('collects additions, deletions and binary markers per commit', () => {
    const output =
      '\x1eabc123\n' +
      '10\t2\tsrc/a.ts\n' +
      '3\t0\told.ts => new.ts\n' +
      '-\t-\timage.png\n' +
      '\x1edef456\n' +
      '1\t1\tsrc/{old => new}/file.ts\n';

    const stats = parseNumstatLog(output);

    expect(stats.get('abc123')?.get('src/a.ts')).toEqual({
      additions: 10,
      deletions: 2,
      binary: false
    });
    expect(stats.get('abc123')?.get('new.ts')).toEqual({
      additions: 3,
      deletions: 0,
      binary: false
    });
    expect(stats.get('abc123')?.get('image.png')).toEqual({
      additions: 0,
      deletions: 0,
      binary: true
    });
    expect(stats.get('def456')?.get('src/new/file.ts')).toEqual({
      additions: 1,
      deletions: 1,
      binary: false
    });
  });
});

describe('parseMergeTreeConflicts', () => {
  it('deduplicates conflicted paths by stage lines', () => {
    const output =
      'treeoid\n' +
      '100644 aaaa 1\tfile1.txt\n' +
      '100644 bbbb 2\tfile1.txt\n' +
      '100644 cccc 3\tfile1.txt\n' +
      '100644 dddd 1\tdir/file2.txt\n' +
      '\n' +
      'Auto-merging file1.txt\n';

    expect(parseMergeTreeConflicts(output)).toEqual([
      'file1.txt',
      'dir/file2.txt'
    ]);
  });
});

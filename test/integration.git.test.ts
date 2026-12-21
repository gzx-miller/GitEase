import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { GitService } from '../src/git/gitService';
import { RepoScanner } from '../src/git/repoScanner';
import { RemoteRiskTracker, type MementoLike } from '../src/git/remoteRisk';
import { prepareAction, runCommands } from '../src/git/actions/prepare';
import { buildMergePreview } from '../src/git/mergePreview';
import type { PrepareDeps } from '../src/git/actions/prepare';
import type { RepoSnapshot, Selection } from '../src/git/types';
import { config, t } from './helpers';

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'git-branch-map-'));

afterAll(() => {
  fs.rmSync(ROOT, { recursive: true, force: true });
});

async function git(cwd: string, ...args: string[]): Promise<string> {
  const service = new GitService(cwd);
  const result = await service.run(args, { timeoutMs: 60_000 });
  if (result.exitCode !== 0) {
    throw new Error(
      `git ${args.join(' ')} failed in ${cwd}: ${result.stderr || result.stdout}`
    );
  }
  return result.stdout.trim();
}

async function cloneWork(repo: TestRepo, dirName: string): Promise<string> {
  const dir = path.join(repo.base, dirName);
  await git(repo.base, 'clone', repo.remoteUrl, dir);
  await git(dir, 'checkout', 'main');
  await git(dir, 'config', 'user.email', 'other@example.com');
  await git(dir, 'config', 'user.name', 'Other');
  await git(dir, 'config', 'core.autocrlf', 'false');
  return dir;
}

async function writeCommit(
  cwd: string,
  file: string,
  content: string,
  message: string
): Promise<string> {
  fs.writeFileSync(path.join(cwd, file), content);
  await git(cwd, 'add', '--', file);
  await git(cwd, 'commit', '-m', message);
  return git(cwd, 'rev-parse', 'HEAD');
}

function createMemento(): MementoLike {
  const store = new Map<string, unknown>();
  return {
    get<T>(key: string): T | undefined {
      return store.get(key) as T | undefined;
    },
    update(key: string, value: unknown): void {
      store.set(key, value);
    }
  };
}

interface TestRepo {
  base: string;
  remote: string;
  work: string;
  remoteUrl: string;
  service: GitService;
  scanner: RepoScanner;
  scan: () => Promise<RepoSnapshot>;
}

async function initRepo(name: string): Promise<TestRepo> {
  const base = path.join(ROOT, name);
  const remote = path.join(base, 'remote.git');
  const work = path.join(base, 'work');
  fs.mkdirSync(remote, { recursive: true });
  fs.mkdirSync(work, { recursive: true });

  await git(remote, 'init', '--bare');
  await git(work, 'init');
  await git(work, 'checkout', '-b', 'main');
  await git(work, 'config', 'user.email', 'dev@example.com');
  await git(work, 'config', 'user.name', 'Dev');
  await git(work, 'config', 'core.autocrlf', 'false');
  fs.writeFileSync(path.join(work, 'file.txt'), 'initial\n');
  await git(work, 'add', 'file.txt');
  await git(work, 'commit', '-m', 'initial');

  const remoteUrl = remote.replace(/\\/g, '/');
  await git(work, 'remote', 'add', 'origin', remoteUrl);
  await git(work, 'push', '-u', 'origin', 'main');

  const service = new GitService(work);
  const scanner = new RepoScanner(service, new RemoteRiskTracker(createMemento()));
  return {
    base,
    remote,
    work,
    remoteUrl,
    service,
    scanner,
    scan: () => scanner.scan(work, 'work')
  };
}

async function execute(
  repo: TestRepo,
  snapshot: RepoSnapshot,
  selection: Selection,
  actionType: PrepareDeps['actionType'],
  options: PrepareDeps['options'] = {}
) {
  const prepared = await prepareAction({
    service: repo.service,
    snapshot,
    selection,
    actionType,
    options,
    t,
    config
  });
  const logs: Array<{ command: string; exitCode: number }> = [];
  const outcome = await runCommands(repo.service, prepared.argv, (log) => {
    logs.push({ command: log.command, exitCode: log.exitCode });
  });
  expect(
    outcome.success,
    `${prepared.action.title}: ${outcome.error ?? ''}\n${logs
      .map((log) => `${log.command} (${log.exitCode})`)
      .join('\n')}`
  ).toBe(true);
  return prepared.action;
}

function branchNames(snapshot: RepoSnapshot): string[] {
  return snapshot.branches.map((branch) => branch.name);
}

describe('real git integration', () => {
  it('previews merge commits, file stats and conflicts', async () => {
    const repo = await initRepo('preview');
    const { work } = repo;

    await git(work, 'checkout', '-b', 'feature');
    await writeCommit(work, 'file.txt', 'feature change\n', 'feature change');
    await writeCommit(work, 'feature-only.txt', 'hello\n', 'add feature file');
    await git(work, 'checkout', 'main');
    await writeCommit(work, 'file.txt', 'main change\n', 'main change');

    const preview = await buildMergePreview(
      repo.service,
      'refs/heads/feature',
      'refs/heads/main'
    );

    expect(preview.commits).toHaveLength(2);
    expect(preview.conflict).toBe('conflict');
    expect(preview.conflictFiles).toContain('file.txt');
    const added = preview.commits.find((commit) =>
      commit.files.some((file) => file.path === 'feature-only.txt')
    );
    expect(added?.files).toEqual([
      { status: 'A', path: 'feature-only.txt', additions: 1, deletions: 0 }
    ]);

    await git(work, 'checkout', '-b', 'clean', 'main');
    await writeCommit(work, 'clean.txt', 'clean\n', 'clean work');
    const clean = await buildMergePreview(
      repo.service,
      'refs/heads/clean',
      'refs/heads/main'
    );
    expect(clean.commits).toHaveLength(1);
    expect(clean.conflict).toBe('clean');
    expect(clean.conflictFiles).toEqual([]);
  });

  it(
    'supports branch, push, pull, merge, reset, cherry-pick, tags and stashes',
    async () => {
      const repo = await initRepo('flow');
      const { work } = repo;

      let snapshot = await repo.scan();
      expect(branchNames(snapshot)).toEqual(['main', 'origin/main']);
      const main = snapshot.branches.find((branch) => branch.name === 'main');
      expect(main).toMatchObject({
        kind: 'local',
        head: true,
        upstream: 'origin/main',
        ahead: 0,
        behind: 0
      });

      // Create a local branch from main.
      await execute(
        repo,
        snapshot,
        { kind: 'branches', refs: ['refs/heads/main'] },
        'createBranch',
        { name: 'feature' }
      );
      expect(await git(work, 'symbolic-ref', '--short', 'HEAD')).toBe('feature');

      await writeCommit(work, 'feature.txt', 'feature\n', 'feature work');
      snapshot = await repo.scan();
      await execute(
        repo,
        snapshot,
        { kind: 'branches', refs: ['refs/heads/feature'] },
        'push'
      );
      snapshot = await repo.scan();
      expect(
        snapshot.branches.find((branch) => branch.name === 'feature')?.upstream
      ).toBe('origin/feature');

      // Ahead of the remote: push the next commit.
      await writeCommit(work, 'feature.txt', 'feature 2\n', 'feature work 2');
      snapshot = await repo.scan();
      expect(
        snapshot.branches.find((branch) => branch.name === 'feature')?.ahead
      ).toBe(1);
      await execute(
        repo,
        snapshot,
        { kind: 'branches', refs: ['refs/heads/feature'] },
        'push'
      );
      snapshot = await repo.scan();
      expect(
        snapshot.branches.find((branch) => branch.name === 'feature')?.ahead
      ).toBe(0);

      // Another clone moves main forward; pull it.
      const other = await cloneWork(repo, 'other');
      await writeCommit(other, 'remote.txt', 'remote\n', 'remote work');
      await git(other, 'push', 'origin', 'main');

      await git(work, 'fetch', 'origin');
      snapshot = await repo.scan();
      await execute(
        repo,
        snapshot,
        { kind: 'branches', refs: ['refs/heads/main'] },
        'checkout'
      );
      snapshot = await repo.scan();
      expect(
        snapshot.branches.find((branch) => branch.name === 'main')?.behind
      ).toBe(1);
      await execute(
        repo,
        snapshot,
        { kind: 'branches', refs: ['refs/heads/main'] },
        'pull'
      );
      snapshot = await repo.scan();
      expect(
        snapshot.branches.find((branch) => branch.name === 'main')?.behind
      ).toBe(0);
      expect(fs.existsSync(path.join(work, 'remote.txt'))).toBe(true);

      // Merge a feature branch into main.
      await execute(
        repo,
        snapshot,
        { kind: 'branches', refs: ['refs/heads/main'] },
        'createBranch',
        { name: 'topic' }
      );
      await writeCommit(work, 'topic.txt', 'topic\n', 'topic work');
      snapshot = await repo.scan();
      await execute(
        repo,
        snapshot,
        { kind: 'branches', refs: ['refs/heads/main'] },
        'checkout'
      );
      snapshot = await repo.scan();
      await execute(
        repo,
        snapshot,
        { kind: 'branches', refs: ['refs/heads/topic', 'refs/heads/main'] },
        'merge'
      );
      await expect(
        git(work, 'merge-base', '--is-ancestor', 'topic', 'main')
      ).resolves.toBe('');
      expect(fs.existsSync(path.join(work, 'topic.txt'))).toBe(true);

      // Hard reset a branch back to main.
      snapshot = await repo.scan();
      await execute(
        repo,
        snapshot,
        { kind: 'branches', refs: ['refs/heads/main'] },
        'createBranch',
        { name: 'reset-me' }
      );
      await writeCommit(work, 'reset1.txt', '1\n', 'reset one');
      await writeCommit(work, 'reset2.txt', '2\n', 'reset two');
      snapshot = await repo.scan();
      await expect(
        execute(
          repo,
          snapshot,
          { kind: 'branches', refs: ['refs/heads/main', 'refs/heads/reset-me'] },
          'reset',
          { resetMode: 'hard' }
        )
      ).rejects.toThrow('Reset is only available for the current branch');

      // Cherry-pick a commit from another branch.
      snapshot = await repo.scan();
      await execute(
        repo,
        snapshot,
        { kind: 'branches', refs: ['refs/heads/main'] },
        'createBranch',
        { name: 'cherry' }
      );
      const cherrySha = await writeCommit(
        work,
        'cherry.txt',
        'cherry\n',
        'cherry pick me'
      );
      snapshot = await repo.scan();
      await execute(
        repo,
        snapshot,
        { kind: 'branches', refs: ['refs/heads/main'] },
        'checkout'
      );
      snapshot = await repo.scan();
      await execute(
        repo,
        snapshot,
        { kind: 'commits', shas: [cherrySha] },
        'cherryPick'
      );
      expect(await git(work, 'log', '-1', '--format=%s')).toBe('cherry pick me');

      // Create a tag.
      snapshot = await repo.scan();
      await execute(
        repo,
        snapshot,
        { kind: 'branches', refs: ['refs/heads/main'] },
        'createTag',
        { name: 'v1.0.0' }
      );
      expect(await git(work, 'tag', '--list', 'v1.0.0')).toBe('v1.0.0');

      // Stash apply and drop.
      fs.writeFileSync(path.join(work, 'file.txt'), 'stashed change\n');
      await git(work, 'stash', 'push', '-m', 'wip');
      expect(await git(work, 'stash', 'list')).toContain('stash@{0}');
      snapshot = await repo.scan();
      const stash = snapshot.stashes[0];
      expect(stash, JSON.stringify(snapshot.stashes)).toBeDefined();
      await execute(
        repo,
        snapshot,
        { kind: 'stash', stashRef: stash.ref },
        'stashApply'
      );
      expect(fs.readFileSync(path.join(work, 'file.txt'), 'utf8')).toBe(
        'stashed change\n'
      );
      await git(work, 'checkout', '--', '.');
      snapshot = await repo.scan();
      await execute(
        repo,
        snapshot,
        { kind: 'stash', stashRef: snapshot.stashes[0].ref },
        'stashDrop'
      );
      expect(await git(work, 'stash', 'list')).toBe('');

      // Stash pop applies the changes and removes the entry.
      fs.writeFileSync(path.join(work, 'file.txt'), 'stash pop\n');
      await git(work, 'stash', 'push', '-m', 'pop me');
      snapshot = await repo.scan();
      expect(snapshot.stashes).toHaveLength(1);
      await execute(
        repo,
        snapshot,
        { kind: 'stash', stashRef: snapshot.stashes[0].ref },
        'stashPop'
      );
      expect(await git(work, 'stash', 'list')).toBe('');
      expect(fs.readFileSync(path.join(work, 'file.txt'), 'utf8')).toBe('stash pop\n');
      await git(work, 'checkout', '--', '.');

      // Rename and delete an existing branch.
      snapshot = await repo.scan();
      await execute(
        repo,
        snapshot,
        { kind: 'branches', refs: ['refs/heads/main'] },
        'createBranch',
        { name: 'tracked' }
      );
      await git(work, 'push', 'origin', 'tracked');
      snapshot = await repo.scan();

      await execute(
        repo,
        snapshot,
        { kind: 'branches', refs: ['refs/heads/tracked'] },
        'renameBranch',
        { name: 'renamed' }
      );
      snapshot = await repo.scan();
      expect(branchNames(snapshot)).toContain('renamed');
      expect(branchNames(snapshot)).not.toContain('tracked');

      await execute(
        repo,
        snapshot,
        { kind: 'branches', refs: ['refs/heads/main'] },
        'checkout'
      );
      snapshot = await repo.scan();
      await execute(
        repo,
        snapshot,
        { kind: 'branches', refs: ['refs/heads/renamed'] },
        'deleteBranch'
      );
      snapshot = await repo.scan();
      expect(branchNames(snapshot)).not.toContain('renamed');
    },
    120_000
  );

  it(
    'detects a rewound remote and warns before restoring removed commits',
    async () => {
      const repo = await initRepo('risk');
      const { work } = repo;
      const first = await git(work, 'rev-parse', 'HEAD');

      await repo.scan();
      await writeCommit(work, 'work.txt', 'local\n', 'local work');
      await git(work, 'push', 'origin', 'main');
      await repo.scan();

      const other = await cloneWork(repo, 'other');
      const removed = await writeCommit(other, 'other.txt', 'other\n', 'other work');
      await git(other, 'push', 'origin', 'main');
      await git(work, 'fetch', 'origin');
      await repo.scan();

      await git(repo.remote, 'update-ref', 'refs/heads/main', first);
      await git(work, 'fetch', 'origin');
      const snapshot = await repo.scan();
      const remote = snapshot.branches.find(
        (branch) => branch.name === 'origin/main'
      );
      expect(remote?.remoteRisk?.kind).toBe('rewound');
      expect(remote?.remoteRisk?.removedCount).toBe(2);
      expect(removed).not.toBe(first);

      const prepared = await prepareAction({
        service: repo.service,
        snapshot,
        selection: { kind: 'branches', refs: ['refs/heads/main'] },
        actionType: 'push',
        options: {},
        t,
        config
      });
      expect(prepared.action.risk.level).toBe('destructive');
      expect(prepared.action.risk.restoredCommits?.count).toBe(1);
      expect(prepared.action.risk.acknowledgeText).toContain('restore 1 commits');
    },
    120_000
  );

  it(
    'force pushes with an explicit lease after the remote diverges',
    async () => {
      const repo = await initRepo('force');
      const { work } = repo;

      await writeCommit(work, 'local.txt', 'local\n', 'local work');
      await git(work, 'push', 'origin', 'main');
      const localTip = await git(work, 'rev-parse', 'HEAD');

      const other = await cloneWork(repo, 'other');
      const remoteTip = await writeCommit(other, 'remote.txt', 'remote\n', 'remote work');
      await git(other, 'push', 'origin', 'main');

      await git(work, 'fetch', 'origin');
      const snapshot = await repo.scan();
      expect(
        snapshot.branches.find((branch) => branch.name === 'origin/main')?.sha
      ).toBe(remoteTip);

      const action = await execute(
        repo,
        snapshot,
        { kind: 'branches', refs: ['refs/heads/main'] },
        'forcePush'
      );
      expect(action.risk.level).toBe('destructive');
      expect(action.commands[0]).toContain(
        `--force-with-lease=refs/heads/main:${remoteTip}`
      );
      expect(await git(repo.remote, 'rev-parse', 'refs/heads/main')).toBe(localTip);
    },
    120_000
  );
});

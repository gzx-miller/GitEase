import * as path from 'node:path';
import {
  parseBranches,
  parseLog,
  parseLsRemoteTags,
  parseNameStatus,
  parsePorcelainChanges,
  parseReflog,
  parseStashList,
  parseStashSubject,
  parseTags,
  splitRecords,
  toStashRef
} from './parsers';
import { detectOperationState } from './operationState';
import { parseNumstatPath } from './mergePreview';
import { GitService } from './gitService';
import { RemoteRiskTracker } from './remoteRisk';
import { mapLimit } from '../utils/async';
import type {
  BranchRef,
  CommitFile,
  CommitInfo,
  CommitSample,
  CommitSummary,
  RemoteRisk,
  RepoSnapshot,
  StashFileStat,
  StashRef,
  TagRemoteStatus,
  TagRef
} from './types';

const REF_FORMAT = [
  '%(refname)',
  '%(refname:short)',
  '%(objectname)',
  '%(upstream:short)',
  '%(HEAD)',
  '%(committerdate:unix)',
  '%(subject)',
  '%(upstream:track)'
].join('%00');

const TAG_FORMAT = [
  '%(refname:short)',
  '%(objectname)',
  '%(*objectname)',
  '%(objecttype)',
  '%(creatordate:unix)',
  '%(subject)'
].join('%00');

const STASH_FORMAT = ['%gd', '%gs', '%ct', '%H'].join('%x00');

const LOG_FORMAT = '%H%x00%h%x00%an%x00%ae%x00%at%x00%s';

export class GitUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GitUnavailableError';
  }
}

export interface CommitPage {
  items: CommitInfo[];
  total: number;
  hasMore: boolean;
}

export class RepoScanner {
  private email: string | null = null;
  private gitVersion: string | null = null;
  private remoteTagCache = new Map<string, { at: number; tags: Map<string, string> }>();

  constructor(
    public readonly service: GitService,
    private readonly riskTracker?: RemoteRiskTracker
  ) {}

  async countChanges(root: string): Promise<number | undefined> {
    const result = await this.service.run(['status', '--porcelain']);
    if (result.exitCode !== 0) {
      return undefined;
    }
    return parsePorcelainChanges(result.stdout, root).length;
  }

  async scan(root: string, name: string): Promise<RepoSnapshot> {
    let gitVersion = this.gitVersion;
    if (!gitVersion) {
      const versionResult = await this.service.run(['--version']);
      if (versionResult.exitCode !== 0) {
        throw new GitUnavailableError(
          versionResult.stderr.trim() || 'Git executable was not found.'
        );
      }
      gitVersion = versionResult.stdout
        .replace(/^git version\s+/i, '')
        .trim();
      this.gitVersion = gitVersion;
    }

    const [
      remotesResult,
      refsResult,
      tagsResult,
      stashResult,
      statusResult,
      headResult,
      symbolic,
      emailResult,
      gitDirResult,
      reflogResult
    ] = await Promise.all([
      this.service.run(['remote']),
      this.service.run([
        'for-each-ref',
        `--format=${REF_FORMAT}`,
        'refs/heads/',
        'refs/remotes/'
      ]),
      this.service.run(['for-each-ref', `--format=${TAG_FORMAT}`, 'refs/tags/']),
      this.service.run(['stash', 'list', `--format=${STASH_FORMAT}`]),
      this.service.run(['status', '--porcelain']),
      this.service.run(['rev-parse', '--verify', 'HEAD']),
      this.service.run(['symbolic-ref', '--short', 'HEAD']),
      this.service.run(['config', 'user.email']),
      this.service.run(['rev-parse', '--git-dir']),
      this.service.run([
        'reflog',
        '-n',
        '100',
        '--format=%H%x00%gd%x00%gs%x00%at'
      ])
    ]);

    const remotes = splitRecords(remotesResult.stdout)
      .map((line) => line.trim())
      .filter(Boolean);
    const branches = parseBranches(refsResult.stdout, remotes);
    const risksPromise =
      this.riskTracker && remotes.length > 0
        ? this.riskTracker.detect(this.service, root, branches)
        : Promise.resolve(new Map<string, RemoteRisk>());
    const tags = parseTags(tagsResult.stdout);
    const rawStashes = parseStashList(stashResult.stdout).slice(0, 50);
    const porcelain = statusResult.stdout;
    const hasCommits = headResult.exitCode === 0;
    const headSha = hasCommits ? headResult.stdout.trim() : '';

    const currentBranch = symbolic.exitCode === 0 ? symbolic.stdout.trim() : null;
    const detachedSha = !currentBranch && headSha ? headSha.slice(0, 7) : undefined;

    this.email = emailResult.exitCode === 0 ? emailResult.stdout.trim() || null : null;

    const rawGitDir = gitDirResult.exitCode === 0 ? gitDirResult.stdout.trim() : '';
    const gitDir = rawGitDir
      ? path.isAbsolute(rawGitDir)
        ? rawGitDir
        : path.resolve(this.service.cwd, rawGitDir)
      : undefined;
    const operationStatePromise = detectOperationState(
      this.service,
      porcelain,
      gitDir
    );

    const parentMap = new Map<string, string>();
    if (rawStashes.length > 0) {
      const parentsResult = await this.service.run([
        'log',
        '--no-walk',
        '--format=%H %P',
        ...rawStashes.map((raw) => raw.sha)
      ]);
      if (parentsResult.exitCode === 0) {
        for (const line of splitRecords(parentsResult.stdout)) {
          const [sha, parent] = line.trim().split(/\s+/);
          if (sha && parent) {
            parentMap.set(sha, parent);
          }
        }
      }
    }

    const localNames = new Set(
      branches.filter((branch) => branch.kind === 'local').map((branch) => branch.name)
    );
    let containsBudget = 10;
    let stashStatBudget = 12;
    const stashes: StashRef[] = await mapLimit(rawStashes, 4, async (raw) => {
      const baseSha = parentMap.get(raw.sha) ?? raw.sha;
      const parsed = parseStashSubject(raw.rawSubject);
      let linkedBranch: string | undefined;
      if (parsed.branchName && localNames.has(parsed.branchName)) {
        linkedBranch = parsed.branchName;
      }
      if (!linkedBranch && containsBudget > 0) {
        containsBudget -= 1;
        const contains = await this.service.run([
          'branch',
          '--contains',
          baseSha,
          '--format=%(refname:short)'
        ]);
        if (contains.exitCode === 0) {
          const names = splitRecords(contains.stdout)
            .map((line) => line.trim())
            .filter(Boolean);
          linkedBranch = names.find((item) => item === currentBranch) ?? names[0];
        }
      }
      let stat: StashFileStat | undefined;
      if (stashStatBudget > 0) {
        stashStatBudget -= 1;
        try {
          stat = await this.getStashStat(raw.ref);
        } catch {
          stat = undefined;
        }
      }
      return { ...toStashRef(raw, baseSha, linkedBranch), stat };
    });

    const [operationState, risks] = await Promise.all([
      operationStatePromise,
      risksPromise
    ]);
    for (const branch of branches) {
      if (branch.kind === 'remote') {
        const risk = risks.get(branch.name);
        if (risk) {
          branch.remoteRisk = risk;
        }
      }
    }

    const changes = parsePorcelainChanges(porcelain, root);
    const dirtyFiles = changes.length;
    return {
      root,
      name,
      currentBranch,
      detachedSha,
      branches,
      stashes,
      tags,
      changes,
      remotes,
      operationState,
      userEmail: this.email,
      gitVersion,
      hasCommits,
      dirty: dirtyFiles > 0,
      dirtyFiles,
      reflog: parseReflog(reflogResult.stdout)
    };
  }

  async getCommitFiles(sha: string): Promise<CommitFile[]> {
    if (!/^[0-9a-f]{4,40}$/i.test(sha)) {
      return [];
    }
    const parentResult = await this.service.run([
      'rev-list',
      '--parents',
      '-n',
      '1',
      sha
    ]);
    if (parentResult.exitCode !== 0) {
      return [];
    }
    const parent = parentResult.stdout.trim().split(/\s+/)[1];
    const result = parent
      ? await this.service.run(['diff', '--name-status', '-M', parent, sha])
      : await this.service.run([
          'diff-tree',
          '--root',
          '--no-commit-id',
          '--name-status',
          '-r',
          '-M',
          sha
        ]);
    if (result.exitCode !== 0) {
      return [];
    }
    const files = parseNameStatus(result.stdout);
    const statResult = parent
      ? await this.service.run(['diff', '--numstat', '-M', parent, sha])
      : await this.service.run([
          'diff-tree',
          '--root',
          '--no-commit-id',
          '--numstat',
          '-r',
          '-M',
          sha
        ]);
    if (statResult.exitCode !== 0) {
      return files;
    }
    const stats = new Map<
      string,
      { additions: number; deletions: number; binary: boolean }
    >();
    for (const line of statResult.stdout.split('\n')) {
      const parts = line.split('\t');
      if (parts.length < 3) {
        continue;
      }
      const binary = parts[0] === '-' || parts[1] === '-';
      const { path } = parseNumstatPath(parts.slice(2).join('\t'));
      stats.set(path, {
        additions: binary ? 0 : Number.parseInt(parts[0], 10) || 0,
        deletions: binary ? 0 : Number.parseInt(parts[1], 10) || 0,
        binary
      });
    }
    for (const file of files) {
      const stat = stats.get(file.path);
      if (!stat) {
        continue;
      }
      file.additions = stat.additions;
      file.deletions = stat.deletions;
      if (stat.binary) {
        file.binary = true;
      }
    }
    return files;
  }

  async getCommitSummary(sha: string): Promise<CommitSummary> {
    const summary: CommitSummary = {
      filesChanged: 0,
      additions: 0,
      deletions: 0,
      refs: []
    };
    if (!/^[0-9a-f]{4,40}$/i.test(sha)) {
      return summary;
    }
    const statResult = await this.service.run([
      'show',
      '--format=',
      '--numstat',
      '-M',
      sha
    ]);
    if (statResult.exitCode === 0) {
      for (const line of statResult.stdout.split('\n')) {
        const parts = line.split('\t');
        if (parts.length < 3) {
          continue;
        }
        summary.filesChanged += 1;
        if (parts[0] !== '-' && parts[1] !== '-') {
          summary.additions += Number.parseInt(parts[0], 10) || 0;
          summary.deletions += Number.parseInt(parts[1], 10) || 0;
        }
      }
    }
    const refsResult = await this.service.run([
      'for-each-ref',
      `--points-at=${sha}`,
      '--format=%(refname)',
      'refs/heads',
      'refs/remotes',
      'refs/tags'
    ]);
    if (refsResult.exitCode === 0) {
      for (const line of refsResult.stdout.split('\n')) {
        const name = line.trim();
        if (name.startsWith('refs/heads/')) {
          summary.refs.push({
            kind: 'local',
            name: name.slice('refs/heads/'.length)
          });
        } else if (name.startsWith('refs/remotes/')) {
          summary.refs.push({
            kind: 'remote',
            name: name.slice('refs/remotes/'.length)
          });
        } else if (name.startsWith('refs/tags/')) {
          summary.refs.push({
            kind: 'tag',
            name: name.slice('refs/tags/'.length)
          });
        }
      }
    }
    return summary;
  }

  async getCommitContainment(sha: string, refs: string[]): Promise<string[]> {
    const valid = [
      ...new Set(
        refs.filter((ref) => /^refs\/(heads|remotes)\/[^\s]+$/.test(ref))
      )
    ];
    if (!/^[0-9a-f]{4,40}$/i.test(sha) || valid.length === 0) {
      return [];
    }
    const result = await this.service.run([
      'for-each-ref',
      `--contains=${sha}`,
      '--format=%(refname)',
      ...valid
    ]);
    if (result.exitCode !== 0) {
      return [];
    }
    const contained = new Set(
      result.stdout
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
    );
    return valid.filter((ref) => contained.has(ref));
  }

  async getRevisionInfo(
    ref: string
  ): Promise<{ sha: string; subject: string; author: string; date: number } | null> {
    const value = ref.trim();
    if (!value || value.startsWith('-')) {
      return null;
    }
    const result = await this.service.run([
      'show',
      '-s',
      '--format=%H%x00%s%x00%an%x00%at',
      `${value}^{commit}`
    ]);
    if (result.exitCode !== 0) {
      return null;
    }
    const [sha, subject, author, date] = result.stdout
      .replace(/\n$/, '')
      .split('\u0000');
    if (!sha) {
      return null;
    }
    const timestamp = Number.parseInt(date ?? '', 10);
    return {
      sha,
      subject: subject ?? '',
      author: author ?? '',
      date: Number.isFinite(timestamp) ? timestamp : 0
    };
  }

  async getCommits(
    branch: string,
    onlyMine: boolean,
    offset: number,
    pageSize: number,
    query = ''
  ): Promise<CommitPage> {
    const verify = await this.service.run(['rev-parse', '--verify', `${branch}^{commit}`]);
    if (verify.exitCode !== 0) {
      throw new Error(`Unknown revision: ${branch}`);
    }
    const sha = verify.stdout.trim();
    const author = onlyMine && this.email ? [`--author=${this.email}`] : [];
    const keyword = query.trim();
    const grep = keyword
      ? [`--grep=${keyword}`, '--fixed-strings', '--regexp-ignore-case']
      : [];

    const logResult = await this.service.run([
      'log',
      `--max-count=${pageSize}`,
      `--skip=${offset}`,
      ...author,
      ...grep,
      `--pretty=format:${LOG_FORMAT}`,
      sha
    ]);
    const countResult = await this.service.run([
      'rev-list',
      '--count',
      sha,
      ...author,
      ...grep
    ]);
    const items = parseLog(logResult.stdout);
    const total = Number.parseInt(countResult.stdout.trim(), 10) || 0;
    return {
      items,
      total,
      hasMore: offset + items.length < total
    };
  }

  async getCommitSamples(ref: string, exclude?: string): Promise<CommitSample[]> {
    const result = await this.service.run([
      'log',
      '--format=%h%x00%s',
      '-n',
      '3',
      ref,
      ...(exclude ? [`^${exclude}`] : [])
    ]);
    if (result.exitCode !== 0) {
      return [];
    }
    return splitRecords(result.stdout)
      .map((line) => line.split('\u0000'))
      .filter((parts) => parts.length >= 2)
      .map((parts) => ({ sha: parts[0], subject: parts[1] }));
  }

  async getCommitDetails(shas: string[]): Promise<CommitSample[]> {
    if (shas.length === 0) {
      return [];
    }
    const result = await this.service.run([
      'log',
      '--no-walk',
      '--format=%h%x00%s',
      ...shas.slice(0, 3)
    ]);
    if (result.exitCode !== 0) {
      return [];
    }
    return splitRecords(result.stdout)
      .map((line) => line.split('\u0000'))
      .filter((parts) => parts.length >= 2)
      .map((parts) => ({ sha: parts[0], subject: parts[1] }));
  }

  async getStashStat(ref: string): Promise<StashFileStat> {
    const result = await this.service.run(['stash', 'show', '--shortstat', ref]);
    const text = result.stdout;
    const files = /(\d+) files? changed/.exec(text);
    const insertions = /(\d+) insertions?/.exec(text);
    const deletions = /(\d+) deletions?/.exec(text);
    return {
      files: files ? Number.parseInt(files[1], 10) : 0,
      insertions: insertions ? Number.parseInt(insertions[1], 10) : 0,
      deletions: deletions ? Number.parseInt(deletions[1], 10) : 0
    };
  }

  async getTagRemoteStatus(tagName: string): Promise<TagRemoteStatus> {
    const remotesResult = await this.service.run(['remote']);
    const remotes = splitRecords(remotesResult.stdout)
      .map((line) => line.trim())
      .filter(Boolean);
    const status: TagRemoteStatus = {};
    const now = Date.now();

    for (const remote of remotes) {
      const cached = this.remoteTagCache.get(remote);
      let tags: Map<string, string>;
      if (cached && now - cached.at < 60_000) {
        tags = cached.tags;
      } else {
        const result = await this.service.run(['ls-remote', '--tags', remote], {
          timeoutMs: 15_000
        });
        if (result.exitCode !== 0) {
          status[remote] = { exists: false, unknown: true };
          continue;
        }
        tags = parseLsRemoteTags(result.stdout);
        this.remoteTagCache.set(remote, { at: now, tags });
      }
      const sha = tags.get(tagName);
      status[remote] = sha ? { exists: true, sha } : { exists: false };
    }

    return status;
  }

  invalidateTagCache(): void {
    this.remoteTagCache.clear();
  }

  getEmail(): string | null {
    return this.email;
  }

  findBranch(snapshot: RepoSnapshot, fullName: string): BranchRef | undefined {
    return snapshot.branches.find((branch) => branch.fullName === fullName);
  }

  findTag(snapshot: RepoSnapshot, name: string): TagRef | undefined {
    return snapshot.tags.find((tag) => tag.name === name);
  }
}

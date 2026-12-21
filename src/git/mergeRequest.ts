import { spawn } from 'node:child_process';
import type { GitService } from './gitService';
import type {
  MergeRequestActionResult,
  MergeRequestDraft,
  MergeRequestListResult,
  MergeRequestMergeOptions,
  MergeRequestProvider,
  MergeRequestResult,
  MergeRequestSummary,
  ProjectMember,
  ProjectMemberListResult
} from './types';

export interface RemoteTarget {
  remote: string;
  provider: MergeRequestProvider;
  host: string;
  webBase: string;
}

interface ProcessResult {
  available: boolean;
  code: number;
  stdout: string;
  stderr: string;
}

function stripGitSuffix(value: string): string {
  return value.replace(/\.git\/?$/i, '').replace(/\/+$/, '');
}

export function parseRemoteUrl(
  raw: string
): { provider: MergeRequestProvider; host: string; webBase: string } | undefined {
  const value = raw.trim();
  if (!value) {
    return undefined;
  }
  let host = '';
  let path = '';
  const scp = /^[\w.-]+@([^:]+):(.+)$/.exec(value);
  if (scp && !value.includes('://')) {
    host = scp[1];
    path = scp[2];
  } else {
    try {
      const url = new URL(value.replace(/^git\+/, ''));
      host = url.hostname;
      path = url.pathname;
    } catch {
      return undefined;
    }
  }
  const segments = stripGitSuffix(path.replace(/^\/+/, ''))
    .split('/')
    .filter(Boolean);
  if (segments.length < 2) {
    return undefined;
  }
  const lower = host.toLowerCase();
  const provider: MergeRequestProvider = lower.includes('github')
    ? 'github'
    : lower.includes('gitlab')
      ? 'gitlab'
      : lower.includes('bitbucket')
        ? 'bitbucket'
        : 'unknown';
  return {
    provider,
    host,
    webBase: `https://${host}/${segments.join('/')}`
  };
}

export async function detectRemoteTarget(
  service: GitService
): Promise<RemoteTarget | undefined> {
  const result = await service.run(['remote', '-v']);
  if (result.exitCode !== 0) {
    return undefined;
  }
  const entries = result.stdout
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .filter((parts) => parts.length >= 3 && parts[2] === '(fetch)');
  const chosen =
    entries.find((parts) => parts[0] === 'origin') ?? entries[0];
  if (!chosen) {
    return undefined;
  }
  const parsed = parseRemoteUrl(chosen[1]);
  if (!parsed) {
    return undefined;
  }
  return { remote: chosen[0], ...parsed };
}

function runProcess(
  file: string,
  args: string[],
  cwd: string,
  timeoutMs: number
): Promise<ProcessResult> {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(file, args, { cwd, windowsHide: true });
    } catch {
      resolve({ available: false, code: -1, stdout: '', stderr: '' });
      return;
    }
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (result: ProcessResult): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => {
      child.kill();
      finish({ available: true, code: -1, stdout, stderr: `${stderr}\nTimed out` });
    }, timeoutMs);
    child.stdout?.on('data', (chunk) => {
      stdout += String(chunk);
    });
    child.stderr?.on('data', (chunk) => {
      stderr += String(chunk);
    });
    child.on('error', () => {
      finish({ available: false, code: -1, stdout, stderr });
    });
    child.on('close', (code) => {
      finish({ available: true, code: code ?? -1, stdout, stderr });
    });
  });
}

function firstUrl(text: string): string | undefined {
  const matches = text.match(/https?:\/\/[^\s"'<>]+/g) ?? [];
  return (
    matches.find((url) => /\/(pull|merge_requests)\//.test(url)) ?? matches[0]
  );
}

function bodyWithReviewers(draft: MergeRequestDraft): string {
  const extra: string[] = [];
  if (draft.assignee) {
    extra.push(`Assignee: ${draft.assignee}`);
  }
  if (draft.reviewer) {
    extra.push(`Reviewer: ${draft.reviewer}`);
  }
  return extra.length > 0
    ? `${draft.description}\n\n${extra.join('\n')}`.trim()
    : draft.description;
}

function webCreateUrl(
  target: RemoteTarget,
  source: string,
  base: string,
  draft: MergeRequestDraft
): string {
  const body = bodyWithReviewers(draft);
  if (target.provider === 'gitlab') {
    const params = new URLSearchParams({
      'merge_request[source_branch]': source,
      'merge_request[target_branch]': base,
      'merge_request[title]': draft.title,
      'merge_request[description]': body
    });
    return `${target.webBase}/-/merge_requests/new?${params.toString()}`;
  }
  if (target.provider === 'bitbucket') {
    const params = new URLSearchParams({
      source,
      dest: base,
      title: draft.title,
      description: body
    });
    return `${target.webBase}/pull-requests/new?${params.toString()}`;
  }
  const params = new URLSearchParams({
    expand: '1',
    title: draft.title,
    body
  });
  return `${target.webBase}/compare/${encodeURIComponent(base)}...${encodeURIComponent(source)}?${params.toString()}`;
}

export async function createMergeRequest(
  service: GitService,
  source: string,
  target: string,
  draft: MergeRequestDraft
): Promise<MergeRequestResult> {
  const remote = await detectRemoteTarget(service);
  if (!remote) {
    return { provider: 'unknown', created: false, error: 'no-remote' };
  }
  if (remote.provider === 'unknown') {
    return { provider: 'unknown', created: false, error: 'unsupported' };
  }
  if (remote.provider === 'github') {
    const args = [
      'pr',
      'create',
      '--base',
      target,
      '--head',
      source,
      '--title',
      draft.title,
      '--body',
      draft.description
    ];
    if (draft.assignee) {
      args.push('--assignee', draft.assignee);
    }
    if (draft.reviewer) {
      args.push('--reviewer', draft.reviewer);
    }
    const result = await runProcess('gh', args, service.cwd, 60000);
    const url = firstUrl(result.stdout) ?? firstUrl(result.stderr);
    if (result.available && result.code === 0 && url) {
      return { provider: 'github', created: true, url };
    }
    return {
      provider: 'github',
      created: false,
      url: webCreateUrl(remote, source, target, draft),
      error: result.available ? 'failed' : 'missing-cli',
      detail: (result.stderr || result.stdout).trim().slice(0, 400)
    };
  }
  if (remote.provider === 'gitlab') {
    const args = [
      'mr',
      'create',
      '--source-branch',
      source,
      '--target-branch',
      target,
      '--title',
      draft.title,
      '--description',
      draft.description,
      '--yes'
    ];
    if (draft.assignee) {
      args.push('--assignee', draft.assignee);
    }
    if (draft.reviewer) {
      args.push('--reviewer', draft.reviewer);
    }
    const result = await runProcess('glab', args, service.cwd, 60000);
    const url = firstUrl(result.stdout) ?? firstUrl(result.stderr);
    if (result.available && result.code === 0 && url) {
      return { provider: 'gitlab', created: true, url };
    }
    return {
      provider: 'gitlab',
      created: false,
      url: webCreateUrl(remote, source, target, draft),
      error: result.available ? 'failed' : 'missing-cli',
      detail: (result.stderr || result.stdout).trim().slice(0, 400)
    };
  }
  return {
    provider: 'bitbucket',
    created: false,
    url: webCreateUrl(remote, source, target, draft)
  };
}

function userName(value: unknown): string | undefined {
  if (!value || typeof value !== 'object') {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  const name = record.login ?? record.username;
  if (typeof name !== 'string') {
    return undefined;
  }
  const trimmed = name.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function userNames(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const names = value
    .map(userName)
    .filter((name): name is string => Boolean(name));
  return [...new Set(names)];
}

export function parseGithubList(stdout: string): MergeRequestSummary[] {
  const parsed = JSON.parse(stdout) as Array<Record<string, unknown>>;
  return parsed
    .map((item) => ({
      id: String(item.number ?? ''),
      title: String(item.title ?? ''),
      state: String(item.isDraft ? 'draft' : item.state ?? 'open').toLowerCase(),
      url: String(item.url ?? ''),
      source: String(item.headRefName ?? ''),
      target: String(item.baseRefName ?? ''),
      updatedAt: item.updatedAt ? Date.parse(String(item.updatedAt)) : undefined,
      author: userName(item.author),
      reviewers: userNames(item.reviewRequests)
    }))
    .filter((item) => item.url);
}

export function parseGitlabList(stdout: string): MergeRequestSummary[] {
  const parsed = JSON.parse(stdout) as Array<Record<string, unknown>>;
  return parsed
    .map((item) => ({
      id: String(item.iid ?? item.id ?? ''),
      title: String(item.title ?? ''),
      state: String(item.draft ? 'draft' : item.state ?? 'open').toLowerCase(),
      url: String(item.web_url ?? ''),
      source: String(item.source_branch ?? ''),
      target: String(item.target_branch ?? ''),
      updatedAt: item.updated_at
        ? Date.parse(String(item.updated_at))
        : undefined,
      author: userName(item.author),
      reviewers: userNames(item.reviewers)
    }))
    .filter((item) => item.url);
}

const MR_LIST_LIMIT = 500;
const MR_PAGE_SIZE = 100;

function sortMergeRequests(
  items: MergeRequestSummary[]
): MergeRequestSummary[] {
  return [...items].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
}

async function fetchViewer(
  service: GitService,
  provider: MergeRequestProvider
): Promise<string | undefined> {
  if (provider === 'github') {
    const result = await runProcess('gh', ['api', 'user'], service.cwd, 15000);
    if (!result.available || result.code !== 0) {
      return undefined;
    }
    try {
      return userName(JSON.parse(result.stdout));
    } catch {
      return undefined;
    }
  }
  if (provider === 'gitlab') {
    const result = await runProcess('glab', ['api', 'user'], service.cwd, 15000);
    if (!result.available || result.code !== 0) {
      return undefined;
    }
    try {
      return userName(JSON.parse(result.stdout));
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export async function listMergeRequests(
  service: GitService,
  limit: number = MR_LIST_LIMIT
): Promise<MergeRequestListResult> {
  const pageLimit = Math.max(
    20,
    Math.min(MR_LIST_LIMIT, Math.floor(limit) || MR_LIST_LIMIT)
  );
  const remote = await detectRemoteTarget(service);
  if (!remote) {
    return { provider: 'unknown', items: [], error: 'no-remote' };
  }
  if (remote.provider === 'unknown') {
    return { provider: 'unknown', items: [], error: 'unsupported' };
  }
  if (remote.provider === 'github') {
    const viewerPromise = fetchViewer(service, 'github');
    const result = await runProcess(
      'gh',
      [
        'pr',
        'list',
        '--state',
        'all',
        '--limit',
        String(pageLimit),
        '--json',
        'number,title,state,url,headRefName,baseRefName,updatedAt,isDraft,author,reviewRequests'
      ],
      service.cwd,
      30000
    );
    if (!result.available) {
      return { provider: 'github', items: [], error: 'missing-cli' };
    }
    if (result.code !== 0) {
      return {
        provider: 'github',
        items: [],
        error: 'failed',
        detail: (result.stderr || result.stdout).trim().slice(0, 400)
      };
    }
    try {
      const items = sortMergeRequests(parseGithubList(result.stdout));
      return {
        provider: 'github',
        items,
        hasMore: items.length >= pageLimit && pageLimit < MR_LIST_LIMIT,
        viewer: await viewerPromise
      };
    } catch {
      return { provider: 'github', items: [], error: 'failed' };
    }
  }
  if (remote.provider === 'gitlab') {
    const viewerPromise = fetchViewer(service, 'gitlab');
    const perPage = Math.min(pageLimit, MR_PAGE_SIZE);
    const pages = Math.ceil(pageLimit / perPage);
    const runPage = (page: number): ReturnType<typeof runProcess> =>
      runProcess(
        'glab',
        [
          'mr',
          'list',
          '--all',
          '--per-page',
          String(perPage),
          '--page',
          String(page),
          '--output',
          'json'
        ],
        service.cwd,
        30000
      );
    const first = await runPage(1);
    if (!first.available) {
      return { provider: 'gitlab', items: [], error: 'missing-cli' };
    }
    if (first.code !== 0) {
      return {
        provider: 'gitlab',
        items: [],
        error: 'failed',
        detail: (first.stderr || first.stdout).trim().slice(0, 400)
      };
    }
    const batches: MergeRequestSummary[][] = [];
    try {
      batches.push(parseGitlabList(first.stdout));
    } catch {
      return { provider: 'gitlab', items: [], error: 'failed' };
    }
    if (batches[0].length >= perPage && pages > 1) {
      const rest = await Promise.all(
        Array.from({ length: pages - 1 }, (_, index) => runPage(index + 2))
      );
      for (const result of rest) {
        if (!result.available) {
          return { provider: 'gitlab', items: [], error: 'missing-cli' };
        }
        if (result.code !== 0) {
          return {
            provider: 'gitlab',
            items: [],
            error: 'failed',
            detail: (result.stderr || result.stdout).trim().slice(0, 400)
          };
        }
        try {
          batches.push(parseGitlabList(result.stdout));
        } catch {
          return { provider: 'gitlab', items: [], error: 'failed' };
        }
      }
    }
    const collected = batches.flat();
    const seen = new Set<string>();
    const unique = collected.filter((item) => {
      const key = item.id || item.url;
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
    const lastBatch = batches[batches.length - 1] ?? [];
    const items = unique.slice(0, pageLimit);
    return {
      provider: 'gitlab',
      items: sortMergeRequests(items),
      hasMore:
        lastBatch.length >= perPage && pageLimit < MR_LIST_LIMIT,
      viewer: await viewerPromise
    };
  }
  return { provider: 'bitbucket', items: [], error: 'unsupported' };
}

export async function approveMergeRequest(
  service: GitService,
  id: string
): Promise<MergeRequestActionResult> {
  const remote = await detectRemoteTarget(service);
  if (!remote) {
    return { provider: 'unknown', ok: false, error: 'no-remote' };
  }
  if (remote.provider === 'github') {
    const result = await runProcess(
      'gh',
      ['pr', 'review', id, '--approve'],
      service.cwd,
      30000
    );
    return {
      provider: 'github',
      ok: result.available && result.code === 0,
      error: result.available ? (result.code === 0 ? undefined : 'failed') : 'missing-cli',
      detail:
        result.code === 0
          ? undefined
          : (result.stderr || result.stdout).trim().slice(0, 400)
    };
  }
  if (remote.provider === 'gitlab') {
    const result = await runProcess(
      'glab',
      ['mr', 'approve', id],
      service.cwd,
      30000
    );
    return {
      provider: 'gitlab',
      ok: result.available && result.code === 0,
      error: result.available ? (result.code === 0 ? undefined : 'failed') : 'missing-cli',
      detail:
        result.code === 0
          ? undefined
          : (result.stderr || result.stdout).trim().slice(0, 400)
    };
  }
  return { provider: remote.provider, ok: false, error: 'unsupported' };
}

export async function mergeMergeRequest(
  service: GitService,
  id: string,
  options: MergeRequestMergeOptions
): Promise<MergeRequestActionResult> {
  const remote = await detectRemoteTarget(service);
  if (!remote) {
    return { provider: 'unknown', ok: false, error: 'no-remote' };
  }
  if (remote.provider === 'github') {
    const args = [
      'pr',
      'merge',
      id,
      options.squash ? '--squash' : '--merge'
    ];
    if (options.deleteSourceBranch) {
      args.push('--delete-branch');
    }
    const result = await runProcess('gh', args, service.cwd, 60000);
    return {
      provider: 'github',
      ok: result.available && result.code === 0,
      error: result.available ? (result.code === 0 ? undefined : 'failed') : 'missing-cli',
      detail:
        result.code === 0
          ? undefined
          : (result.stderr || result.stdout).trim().slice(0, 400)
    };
  }
  if (remote.provider === 'gitlab') {
    const args = ['mr', 'merge', id, '--yes'];
    if (options.deleteSourceBranch) {
      args.push('--remove-source-branch');
    }
    if (options.squash) {
      args.push('--squash');
    }
    const result = await runProcess('glab', args, service.cwd, 60000);
    return {
      provider: 'gitlab',
      ok: result.available && result.code === 0,
      error: result.available ? (result.code === 0 ? undefined : 'failed') : 'missing-cli',
      detail:
        result.code === 0
          ? undefined
          : (result.stderr || result.stdout).trim().slice(0, 400)
    };
  }
  return { provider: remote.provider, ok: false, error: 'unsupported' };
}

function memberName(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function parseGithubMembers(stdout: string): ProjectMember[] {
  const parsed = JSON.parse(stdout) as Array<Record<string, unknown>>;
  return parsed
    .map((item) => ({
      username: String(item.login ?? '').trim(),
      name: memberName(item.name)
    }))
    .filter((item) => item.username.length > 0);
}

export function parseGitlabMembers(stdout: string): ProjectMember[] {
  const parsed = JSON.parse(stdout) as Array<Record<string, unknown>>;
  return parsed
    .map((item) => ({
      username: String(item.username ?? '').trim(),
      name: memberName(item.name)
    }))
    .filter((item) => item.username.length > 0);
}

function projectPathOf(target: RemoteTarget): string {
  try {
    return new URL(target.webBase).pathname.replace(/^\/+/, '');
  } catch {
    return '';
  }
}

export async function listProjectMembers(
  service: GitService
): Promise<ProjectMemberListResult> {
  const remote = await detectRemoteTarget(service);
  if (!remote) {
    return { provider: 'unknown', items: [], error: 'no-remote' };
  }
  if (remote.provider === 'unknown') {
    return { provider: 'unknown', items: [], error: 'unsupported' };
  }
  if (remote.provider === 'github') {
    const repoPath = projectPathOf(remote);
    if (!repoPath) {
      return { provider: 'github', items: [], error: 'failed' };
    }
    const result = await runProcess(
      'gh',
      ['api', `repos/${repoPath}/assignees?per_page=100`],
      service.cwd,
      30000
    );
    if (!result.available) {
      return { provider: 'github', items: [], error: 'missing-cli' };
    }
    if (result.code !== 0) {
      return {
        provider: 'github',
        items: [],
        error: 'failed',
        detail: (result.stderr || result.stdout).trim().slice(0, 400)
      };
    }
    try {
      return { provider: 'github', items: parseGithubMembers(result.stdout) };
    } catch {
      return { provider: 'github', items: [], error: 'failed' };
    }
  }
  if (remote.provider === 'gitlab') {
    const result = await runProcess(
      'glab',
      ['api', 'projects/:id/members/all?per_page=100'],
      service.cwd,
      30000
    );
    if (!result.available) {
      return { provider: 'gitlab', items: [], error: 'missing-cli' };
    }
    if (result.code !== 0) {
      return {
        provider: 'gitlab',
        items: [],
        error: 'failed',
        detail: (result.stderr || result.stdout).trim().slice(0, 400)
      };
    }
    try {
      return { provider: 'gitlab', items: parseGitlabMembers(result.stdout) };
    } catch {
      return { provider: 'gitlab', items: [], error: 'failed' };
    }
  }
  return { provider: 'bitbucket', items: [] };
}

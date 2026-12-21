import * as path from 'node:path';
import type {
  BranchRef,
  CommitFile,
  CommitInfo,
  GitChange,
  ReflogEntry,
  StashRef,
  TagRef
} from './types';

export interface RawRefFields {
  fullName: string;
  shortName: string;
  sha: string;
  upstream: string;
  head: boolean;
  date: number;
  subject: string;
  ahead: number;
  behind: number;
  upstreamGone: boolean;
}

export function parseNameStatus(output: string): CommitFile[] {
  const files: CommitFile[] = [];
  for (const line of output.split('\n')) {
    if (!line.trim()) {
      continue;
    }
    const parts = line.split('\t');
    const status = parts[0]?.trim();
    if (!status) {
      continue;
    }
    if ((status[0] === 'R' || status[0] === 'C') && parts.length >= 3) {
      files.push({
        status: status[0],
        oldPath: parts[1],
        path: parts[2]
      });
    } else if (parts.length >= 2) {
      files.push({ status: status[0], path: parts[1] });
    }
  }
  return files;
}

export function parseUpstreamTrack(track: string): {
  ahead: number;
  behind: number;
  gone: boolean;
} {
  const ahead = /ahead (\d+)/.exec(track);
  const behind = /behind (\d+)/.exec(track);
  return {
    ahead: ahead ? Number.parseInt(ahead[1], 10) : 0,
    behind: behind ? Number.parseInt(behind[1], 10) : 0,
    gone: /gone/.test(track)
  };
}

export function splitRecords(stdout: string): string[] {
  return stdout
    .split('\n')
    .map((line) => line.replace(/\r$/, ''))
    .filter((line) => line.length > 0);
}

export function splitFields(record: string): string[] {
  return record.split('\u0000');
}

export function parseRefFields(stdout: string): RawRefFields[] {
  const fields: RawRefFields[] = [];
  for (const record of splitRecords(stdout)) {
    const parts = splitFields(record);
    if (parts.length < 7) {
      continue;
    }
    const date = Number.parseInt(parts[5], 10);
    const track = parseUpstreamTrack(parts[7] ?? '');
    fields.push({
      fullName: parts[0],
      shortName: parts[1],
      sha: parts[2],
      upstream: parts[3],
      head: parts[4].trim() === '*',
      date: Number.isFinite(date) ? date : 0,
      subject: parts[6],
      ahead: track.ahead,
      behind: track.behind,
      upstreamGone: track.gone
    });
  }
  return fields;
}

export function findRemoteForShortName(
  shortName: string,
  remotes: string[]
): { remote: string; remoteBranch: string } | undefined {
  const sorted = [...remotes].sort((a, b) => b.length - a.length);
  for (const remote of sorted) {
    if (shortName.startsWith(`${remote}/`)) {
      return { remote, remoteBranch: shortName.slice(remote.length + 1) };
    }
  }
  return undefined;
}

export function parseBranches(stdout: string, remotes: string[]): BranchRef[] {
  const result: BranchRef[] = [];
  for (const field of parseRefFields(stdout)) {
    if (field.fullName.startsWith('refs/remotes/')) {
      if (field.fullName.endsWith('/HEAD')) {
        continue;
      }
      const match = findRemoteForShortName(field.shortName, remotes);
      const remote = match?.remote ?? field.shortName.split('/')[0];
      const remoteBranch = match?.remoteBranch ?? field.shortName.split('/').slice(1).join('/');
      result.push({
        name: field.shortName,
        fullName: field.fullName,
        kind: 'remote',
        remote,
        remoteBranch,
        head: false,
        sha: field.sha,
        commitDate: field.date,
        subject: field.subject,
        ahead: 0,
        behind: 0
      });
      continue;
    }
    if (field.fullName.startsWith('refs/heads/')) {
      result.push({
        name: field.shortName,
        fullName: field.fullName,
        kind: 'local',
        upstream: field.upstreamGone ? undefined : field.upstream || undefined,
        head: field.head,
        sha: field.sha,
        commitDate: field.date,
        subject: field.subject,
        ahead: field.ahead,
        behind: field.behind
      });
    }
  }
  return result;
}

export function parseRevListCount(stdout: string): { left: number; right: number } {
  const parts = stdout.trim().split(/\s+/);
  const left = Number.parseInt(parts[0] ?? '0', 10);
  const right = Number.parseInt(parts[1] ?? '0', 10);
  return {
    left: Number.isFinite(left) ? left : 0,
    right: Number.isFinite(right) ? right : 0
  };
}

export function parseLog(stdout: string): CommitInfo[] {
  const commits: CommitInfo[] = [];
  for (const record of splitRecords(stdout)) {
    const parts = splitFields(record);
    if (parts.length < 6) {
      continue;
    }
    const date = Number.parseInt(parts[4], 10);
    commits.push({
      sha: parts[0],
      shortSha: parts[1],
      author: parts[2],
      email: parts[3],
      date: Number.isFinite(date) ? date : 0,
      subject: parts[5]
    });
  }
  return commits;
}

const STASH_PREFIX = /^(?:WIP on|On) ([^:]+): (.*)$/s;

export function parseStashSubject(subject: string): {
  branchName?: string;
  message: string;
} {
  const match = STASH_PREFIX.exec(subject);
  if (!match) {
    return { message: subject };
  }
  const branch = match[1].trim();
  const message = match[2].trim();
  return {
    branchName: branch === '(no branch)' || branch.length === 0 ? undefined : branch,
    message: message || subject
  };
}

export interface RawStash {
  ref: string;
  index: number;
  rawSubject: string;
  date: number;
  sha: string;
}

export function parseStashList(stdout: string): RawStash[] {
  const stashes: RawStash[] = [];
  for (const record of splitRecords(stdout)) {
    const parts = splitFields(record);
    if (parts.length < 4) {
      continue;
    }
    const ref = parts[0];
    const indexMatch = /stash@\{(\d+)\}/.exec(ref);
    const date = Number.parseInt(parts[2], 10);
    stashes.push({
      ref,
      index: indexMatch ? Number.parseInt(indexMatch[1], 10) : stashes.length,
      rawSubject: parts[1],
      date: Number.isFinite(date) ? date : 0,
      sha: parts[3]
    });
  }
  return stashes;
}

export function parseReflog(stdout: string): ReflogEntry[] {
  const entries: ReflogEntry[] = [];
  for (const record of splitRecords(stdout)) {
    const parts = splitFields(record);
    if (parts.length < 4) {
      continue;
    }
    const selector = parts[1];
    const indexMatch = /\{(\d+)\}/.exec(selector);
    const raw = parts[2].trim();
    const separator = raw.indexOf(':');
    const date = Number.parseInt(parts[3], 10);
    entries.push({
      index: indexMatch ? Number.parseInt(indexMatch[1], 10) : entries.length,
      selector,
      sha: parts[0],
      action: separator === -1 ? raw : raw.slice(0, separator),
      message: separator === -1 ? '' : raw.slice(separator + 1).trim(),
      date: Number.isFinite(date) ? date : 0
    });
  }
  return entries;
}

export function parseTags(stdout: string): TagRef[] {
  const tags: TagRef[] = [];
  for (const record of splitRecords(stdout)) {
    const parts = splitFields(record);
    if (parts.length < 6) {
      continue;
    }
    const objectType = parts[3];
    const peeled = parts[2];
    const date = Number.parseInt(parts[4], 10);
    tags.push({
      name: parts[0],
      sha: peeled || parts[1],
      annotated: objectType === 'tag',
      subject: parts[5],
      date: Number.isFinite(date) ? date : 0
    });
  }
  return tags;
}

export function parseLsRemoteTags(stdout: string): Map<string, string> {
  const result = new Map<string, string>();
  const peeled = new Set<string>();
  for (const line of splitRecords(stdout)) {
    const [sha, ref] = line.split('\t');
    if (!sha || !ref) {
      continue;
    }
    if (ref.endsWith('^{}')) {
      const name = ref.slice('refs/tags/'.length, -3);
      result.set(name, sha);
      peeled.add(name);
      continue;
    }
    if (ref.startsWith('refs/tags/')) {
      const name = ref.slice('refs/tags/'.length);
      if (!peeled.has(name)) {
        result.set(name, sha);
      }
    }
  }
  return result;
}

const CONFLICT_CODES = new Set(['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU']);

export function parseConflictedFiles(porcelain: string): string[] {
  const files: string[] = [];
  for (const line of porcelain.split('\n')) {
    if (line.length < 4) {
      continue;
    }
    const code = line.slice(0, 2);
    if (CONFLICT_CODES.has(code)) {
      files.push(line.slice(3).trim());
    }
  }
  return files;
}

export function countPorcelainChanges(porcelain: string): number {
  return porcelain
    .split('\n')
    .map((line) => line.replace(/\r$/, ''))
    .filter((line) => line.length > 0).length;
}

function unquotePorcelainPath(value: string): string {
  if (!value.startsWith('"') || !value.endsWith('"')) {
    return value;
  }
  return value
    .slice(1, -1)
    .replace(/\\(["\\nrt])/g, (_, code: string) => {
      if (code === 'n') {
        return '\n';
      }
      if (code === 't') {
        return '\t';
      }
      if (code === 'r') {
        return '\r';
      }
      return code;
    });
}

export function parsePorcelainChanges(porcelain: string, root: string): GitChange[] {
  const changes: GitChange[] = [];
  for (const line of porcelain.split('\n')) {
    const record = line.replace(/\r$/, '');
    if (record.length < 4) {
      continue;
    }
    const indexStatus = record[0];
    const workTreeStatus = record[1];
    if (indexStatus === '!' && workTreeStatus === '!') {
      continue;
    }
    let rest = record.slice(3);
    let oldPath: string | undefined;
    if (indexStatus === 'R' || indexStatus === 'C' || workTreeStatus === 'R' || workTreeStatus === 'C') {
      const separator = rest.indexOf(' -> ');
      if (separator >= 0) {
        oldPath = unquotePorcelainPath(rest.slice(0, separator));
        rest = rest.slice(separator + 4);
      }
    }
    const relativePath = unquotePorcelainPath(rest.trim());
    if (!relativePath) {
      continue;
    }
    const untracked = indexStatus === '?' && workTreeStatus === '?';
    changes.push({
      path: path.resolve(root, relativePath),
      relativePath,
      indexStatus,
      workTreeStatus,
      staged: !untracked && indexStatus !== ' ',
      untracked,
      ...(oldPath ? { oldPath } : {})
    });
  }
  return changes.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
}

export function parseWorktreeBranches(stdout: string): string[] {
  return splitRecords(stdout).map((line) => line.trim()).filter(Boolean);
}

export function toStashRef(
  raw: RawStash,
  baseSha: string,
  linkedBranch: string | undefined
): StashRef {
  const parsed = parseStashSubject(raw.rawSubject);
  return {
    index: raw.index,
    ref: raw.ref,
    sha: raw.sha,
    message: parsed.message,
    rawSubject: raw.rawSubject,
    date: raw.date,
    baseSha,
    branchName: parsed.branchName,
    linkedBranch
  };
}

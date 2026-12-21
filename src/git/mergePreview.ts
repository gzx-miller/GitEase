import type { GitService } from './gitService';
import type {
  CommitFile,
  CommitInfo,
  MergeConflictState,
  MergePreview,
  MergePreviewCommit,
  MergePreviewFile
} from './types';

const RECORD = '\x1e';
const FIELD = '\x1f';
const LOG_FORMAT = `--format=${RECORD}%H${FIELD}%h${FIELD}%an${FIELD}%ae${FIELD}%at${FIELD}%s`;

export interface ParsedCommit {
  info: CommitInfo;
  files: CommitFile[];
}

interface FileStats {
  additions: number;
  deletions: number;
  binary: boolean;
}

/**
 * Parses `git log --name-status` output keyed by record separators.
 */
export function parseStatusLog(stdout: string): ParsedCommit[] {
  const commits: ParsedCommit[] = [];
  for (const record of stdout.split(RECORD)) {
    if (!record.trim()) {
      continue;
    }
    const lines = record.split('\n');
    const columns = lines[0].split(FIELD);
    if (columns.length < 6) {
      continue;
    }
    const [sha, shortSha, author, email, at, ...subject] = columns;
    const files: CommitFile[] = [];
    for (const line of lines.slice(1)) {
      if (!line.trim()) {
        continue;
      }
      const parts = line.split('\t');
      const status = parts[0]?.trim() ?? '';
      const code = status[0];
      if (!code) {
        continue;
      }
      if ((code === 'R' || code === 'C') && parts.length >= 3) {
        files.push({ status: code, oldPath: parts[1], path: parts[2] });
      } else if (parts.length >= 2) {
        files.push({ status: code, path: parts[1] });
      }
    }
    commits.push({
      info: {
        sha,
        shortSha,
        author,
        email,
        date: Number.parseInt(at, 10),
        subject: subject.join(FIELD)
      },
      files
    });
  }
  return commits;
}

/**
 * Resolves the new path (and old path for renames) from a `--numstat` path
 * field. Renames can be rendered as `old => new` or `dir/{old => new}/file`.
 */
export function parseNumstatPath(note: string): {
  path: string;
  oldPath?: string;
} {
  const brace = /^(.*)\{(.*) => (.*)\}(.*)$/.exec(note);
  if (brace) {
    return {
      oldPath: `${brace[1]}${brace[2]}${brace[4]}`,
      path: `${brace[1]}${brace[3]}${brace[4]}`
    };
  }
  const index = note.indexOf(' => ');
  if (index !== -1) {
    return { oldPath: note.slice(0, index), path: note.slice(index + 4) };
  }
  return { path: note };
}

/**
 * Parses `git log --numstat` output into per-commit change counts.
 */
export function parseNumstatLog(
  stdout: string
): Map<string, Map<string, FileStats>> {
  const result = new Map<string, Map<string, FileStats>>();
  for (const record of stdout.split(RECORD)) {
    const lines = record.split('\n');
    const sha = lines[0]?.trim();
    if (!sha) {
      continue;
    }
    const stats = new Map<string, FileStats>();
    for (const line of lines.slice(1)) {
      if (!line.trim()) {
        continue;
      }
      const parts = line.split('\t');
      if (parts.length < 3) {
        continue;
      }
      const binary = parts[0] === '-' || parts[1] === '-';
      const additions = binary ? 0 : Number.parseInt(parts[0], 10) || 0;
      const deletions = binary ? 0 : Number.parseInt(parts[1], 10) || 0;
      const { path } = parseNumstatPath(parts.slice(2).join('\t'));
      stats.set(path, { additions, deletions, binary });
    }
    result.set(sha, stats);
  }
  return result;
}

/**
 * Extracts conflicted file paths from `git merge-tree --write-tree` output.
 */
export function parseMergeTreeConflicts(stdout: string): string[] {
  const files = new Set<string>();
  for (const raw of stdout.split('\n')) {
    const line = raw.replace(/\r$/, '');
    const match = /^[0-7]{6}\s+[0-9a-f]+\s+[123]\s+(.+)$/.exec(line);
    if (match) {
      files.add(match[1]);
    }
  }
  return [...files];
}

async function detectConflicts(
  service: GitService,
  sourceRef: string,
  targetRef: string
): Promise<{ state: MergeConflictState; files: string[] }> {
  const result = await service.run(
    [
      '-c',
      'core.quotePath=false',
      'merge-tree',
      '--write-tree',
      sourceRef,
      targetRef
    ],
    { timeoutMs: 30_000 }
  );
  if (result.exitCode === 0) {
    return { state: 'clean', files: [] };
  }
  if (result.exitCode === 1) {
    return { state: 'conflict', files: parseMergeTreeConflicts(result.stdout) };
  }
  return { state: 'unknown', files: [] };
}

export async function buildMergePreview(
  service: GitService,
  sourceRef: string,
  targetRef: string
): Promise<MergePreview> {
  const range = `${targetRef}..${sourceRef}`;
  const common = ['-c', 'core.quotePath=false'];
  const [statusResult, statResult, conflict] = await Promise.all([
    service.run(
      [...common, 'log', LOG_FORMAT, '--name-status', '-M', range],
      { timeoutMs: 60_000 }
    ),
    service.run(
      [...common, 'log', `--format=${RECORD}%H`, '--numstat', '-M', range],
      { timeoutMs: 60_000 }
    ),
    detectConflicts(service, sourceRef, targetRef)
  ]);
  if (statusResult.exitCode !== 0) {
    throw new Error(
      statusResult.stderr.trim() || 'Could not read commits to merge.'
    );
  }
  const entries = parseStatusLog(statusResult.stdout);
  const stats =
    statResult.exitCode === 0
      ? parseNumstatLog(statResult.stdout)
      : new Map<string, Map<string, FileStats>>();
  const commits: MergePreviewCommit[] = entries.map((entry) => ({
    ...entry.info,
    files: entry.files.map((file): MergePreviewFile => {
      const stat = stats.get(entry.info.sha)?.get(file.path);
      return {
        ...file,
        additions: stat?.additions ?? 0,
        deletions: stat?.deletions ?? 0,
        binary: stat?.binary || undefined
      };
    })
  }));
  return {
    commits,
    conflict: conflict.state,
    conflictFiles: conflict.files
  };
}

import { existsSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import type { OperationState } from './types';
import type { GitService } from './gitService';
import { parseConflictedFiles } from './parsers';

function readOperationMessage(gitDir: string): string | undefined {
  for (const file of ['MERGE_MSG', 'CHERRY_PICK_MSG']) {
    const full = path.join(gitDir, file);
    if (!existsSync(full)) {
      continue;
    }
    try {
      const cleaned = readFileSync(full, 'utf8')
        .split(/\r?\n/)
        .filter((line) => !line.startsWith('#'))
        .join('\n')
        .trim();
      if (cleaned) {
        return cleaned.slice(0, 2000);
      }
    } catch {
      // 忽略读取失败，提交信息留空
    }
  }
  return undefined;
}

export async function detectOperationState(
  service: GitService,
  porcelain?: string,
  knownGitDir?: string
): Promise<OperationState> {
  const state: OperationState = { kind: 'none', conflictedFiles: [] };

  const statusText = porcelain ?? (await service.run(['status', '--porcelain'])).stdout;
  state.conflictedFiles = parseConflictedFiles(statusText);

  let gitDir = knownGitDir;
  if (!gitDir) {
    const gitDirResult = await service.run(['rev-parse', '--git-dir']);
    if (gitDirResult.exitCode !== 0) {
      return state;
    }
    const raw = gitDirResult.stdout.trim();
    gitDir = path.isAbsolute(raw) ? raw : path.resolve(service.cwd, raw);
  }

  if (existsSync(path.join(gitDir, 'MERGE_HEAD'))) {
    state.kind = 'merge';
  } else if (existsSync(path.join(gitDir, 'CHERRY_PICK_HEAD'))) {
    state.kind = 'cherry-pick';
  } else if (
    existsSync(path.join(gitDir, 'rebase-merge')) ||
    existsSync(path.join(gitDir, 'rebase-apply'))
  ) {
    state.kind = 'rebase';
  }

  if (state.kind === 'merge' || state.kind === 'cherry-pick') {
    const message = readOperationMessage(gitDir);
    if (message) {
      state.message = message;
    }
  }

  return state;
}

import { existsSync } from 'node:fs';
import * as path from 'node:path';
import type { OperationState } from './types';
import type { GitService } from './gitService';
import { parseConflictedFiles } from './parsers';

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

  return state;
}

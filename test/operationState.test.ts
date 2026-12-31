import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { detectOperationState } from '../src/git/operationState';
import type { GitService } from '../src/git/gitService';

const tempDirs: string[] = [];

function makeGitDir(files: Record<string, string>): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'gitease-opstate-'));
  tempDirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(path.join(dir, name), content, 'utf8');
  }
  return dir;
}

const service = {
  cwd: process.cwd(),
  run: async () => ({ exitCode: 0, stdout: '', stderr: '' })
} as unknown as GitService;

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop() as string, { recursive: true, force: true });
  }
});

describe('detectOperationState', () => {
  it('reads the merge message written by git', async () => {
    const gitDir = makeGitDir({
      'MERGE_HEAD': 'abc123\n',
      'MERGE_MSG':
        "Merge remote-tracking branch 'origin/main' into feature\n\n# Conflicts:\n#\tREADME.md\n"
    });

    const state = await detectOperationState(service, '', gitDir);

    expect(state.kind).toBe('merge');
    expect(state.message).toBe(
      "Merge remote-tracking branch 'origin/main' into feature"
    );
  });

  it('leaves the message empty without a merge in progress', async () => {
    const gitDir = makeGitDir({ 'HEAD': 'ref: refs/heads/main\n' });

    const state = await detectOperationState(service, '', gitDir);

    expect(state.kind).toBe('none');
    expect(state.message).toBeUndefined();
  });
});

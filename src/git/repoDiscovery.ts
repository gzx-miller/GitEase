import * as path from 'node:path';
import * as vscode from 'vscode';
import { GitService } from './gitService';
import type { RepoInfo } from './types';

export async function discoverRepos(): Promise<RepoInfo[]> {
  const folders = vscode.workspace.workspaceFolders ?? [];
  const roots = await Promise.all(
    folders.map(async (folder) => {
      const service = new GitService(folder.uri.fsPath);
      const result = await service.run(['rev-parse', '--show-toplevel']);
      return result.exitCode === 0 ? path.normalize(result.stdout.trim()) : '';
    })
  );
  const repos: RepoInfo[] = [];
  for (const root of roots) {
    if (
      root &&
      !repos.some((repo) => path.resolve(repo.root) === path.resolve(root))
    ) {
      repos.push({ root, name: path.basename(root) });
    }
  }
  return repos;
}

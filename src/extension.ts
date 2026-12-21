import * as vscode from 'vscode';
import { GitMapViewProvider } from './view/gitMapView';
import { initStatusBar, updateStatusBar, disposeStatusBar } from './view/statusBar';
import { getOutput, disposeOutput } from './view/output';
import { discoverRepos } from './git/repoDiscovery';
import { GitService } from './git/gitService';

export function activate(context: vscode.ExtensionContext): void {
  const output = getOutput();
  output.appendLine('GitEase activated');
  initStatusBar();

  const provider = new GitMapViewProvider(context);
  context.subscriptions.push(
    provider,
    vscode.window.registerWebviewViewProvider('gitBranchMap.view', provider, {
      webviewOptions: { retainContextWhenHidden: true }
    }),
    vscode.commands.registerCommand('gitBranchMap.open', () => {
      GitMapViewProvider.reveal();
    }),
    vscode.commands.registerCommand('gitBranchMap.refresh', () => {
      GitMapViewProvider.refresh();
    }),
    vscode.window.registerUriHandler({
      handleUri(uri) {
        if (uri.path === '/restart-extensions') {
          void vscode.commands.executeCommand(
            'workbench.action.restartExtensionHost'
          );
        }
      }
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('gitBranchMap')) {
        GitMapViewProvider.notifyConfigChanged();
      }
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      void refreshStatusBar();
    })
  );

  void refreshStatusBar();
}

async function refreshStatusBar(): Promise<void> {
  try {
    const repos = await discoverRepos();
    if (repos.length === 0) {
      updateStatusBar(null);
      return;
    }
    const service = new GitService(repos[0].root);
    const [symbolic, head] = await Promise.all([
      service.run(['symbolic-ref', '--short', 'HEAD']),
      service.run(['rev-parse', '--verify', 'HEAD'])
    ]);
    const currentBranch = symbolic.exitCode === 0 ? symbolic.stdout.trim() : null;
    const detachedSha =
      !currentBranch && head.exitCode === 0
        ? head.stdout.trim().slice(0, 7)
        : undefined;
    updateStatusBar({
      root: repos[0].root,
      currentBranch,
      detachedSha
    });
  } catch (error) {
    const detail = error instanceof Error ? error.stack ?? error.message : String(error);
    getOutput().appendLine(`Status bar refresh failed: ${detail}`);
    updateStatusBar(null);
  }
}

export function deactivate(): void {
  disposeStatusBar();
  disposeOutput();
}

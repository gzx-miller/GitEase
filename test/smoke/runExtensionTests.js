const vscode = require('vscode');

exports.run = async function run() {
  const extension = vscode.extensions.getExtension('gzx-miller.gitease');
  if (!extension) {
    throw new Error('GitEase extension was not found in the development host.');
  }
  await extension.activate();
  await vscode.commands.executeCommand('gitBranchMap.open');
  await new Promise((resolve) => setTimeout(resolve, 1500));
  await vscode.commands.executeCommand('workbench.action.closeAllEditors');
};

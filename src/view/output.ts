import * as vscode from 'vscode';

let channel: vscode.OutputChannel | undefined;

export function getOutput(): vscode.OutputChannel {
  if (!channel) {
    channel = vscode.window.createOutputChannel('GitEase');
  }
  return channel;
}

export function disposeOutput(): void {
  channel?.dispose();
  channel = undefined;
}

import * as vscode from 'vscode';
import { createTranslator } from '../i18n';
import type { RepoSnapshot } from '../git/types';

let item: vscode.StatusBarItem | undefined;

function ensureItem(): vscode.StatusBarItem {
  if (!item) {
    item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 1000);
    item.command = 'gitBranchMap.open';
  }
  return item;
}

export function initStatusBar(): void {
  const t = createTranslator(vscode.env.language);
  const bar = ensureItem();
  bar.name = t('Branch Map');
  bar.text = `$(git-branch) ${t('Branch Map')}`;
  bar.tooltip = t('Open Branch Map');
  bar.accessibilityInformation = { label: t('Branch Map'), role: 'button' };
  bar.show();
}

export type StatusSnapshot = Pick<
  RepoSnapshot,
  'root' | 'currentBranch' | 'detachedSha'
>;

export function updateStatusBar(snapshot: StatusSnapshot | null | undefined): void {
  const t = createTranslator(vscode.env.language);
  const bar = ensureItem();
  bar.name = t('Branch Map');

  if (!snapshot) {
    bar.text = `$(git-branch) ${t('Branch Map')}`;
    bar.tooltip = t('Open Branch Map');
    bar.accessibilityInformation = { label: t('Branch Map'), role: 'button' };
    bar.show();
    return;
  }

  const label = snapshot.currentBranch ?? `HEAD ${snapshot.detachedSha ?? ''}`.trim();
  bar.text = `$(git-branch) ${t('Branch Map')} · ${label}`;
  const tooltip = new vscode.MarkdownString();
  tooltip.appendText(`${t('Branch Map')}\n`);
  tooltip.appendMarkdown(`${t('Current')}: \`${label}\`\n\n`);
  tooltip.appendText(`${snapshot.root}\n\n${t('Open Branch Map')}`);
  bar.tooltip = tooltip;
  bar.accessibilityInformation = {
    label: `${t('Branch Map')}: ${label}`,
    role: 'button'
  };
  bar.show();
}

export function disposeStatusBar(): void {
  item?.dispose();
  item = undefined;
}

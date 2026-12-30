import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { GitService } from '../git/gitService';
import { RepoScanner, GitUnavailableError } from '../git/repoScanner';
import { RemoteRiskTracker } from '../git/remoteRisk';
import { detectOperationState } from '../git/operationState';
import { discoverRepos } from '../git/repoDiscovery';
import { describeGitFailure, extractFailure, isConflictFailure, isRefLockError } from '../git/failure';
import { analyzeSelection, clearComparisonCache } from '../git/actions/analysis';
import { buildMergePreview } from '../git/mergePreview';
import { buildActionStates } from '../git/actions/buildActionStates';
import {
  prepareAction,
  PrepareError,
  verifyFingerprint,
  runCommands,
  type PreparedInternal,
  type RunCommandsResult
} from '../git/actions/prepare';
import { resolvePushPair, defaultRemote } from '../git/actions/buildBranchActions';
import {
  approveMergeRequest,
  createMergeRequest,
  detectRemoteTarget,
  listMergeRequests,
  listProjectMembers,
  mergeMergeRequest
} from '../git/mergeRequest';
import { createTranslator, getStrings, type Translate } from '../i18n';
import { Mutex } from '../utils/async';
import { getOutput } from './output';
import { updateStatusBar } from './statusBar';
import type {
  ActionOptions,
  ActionType,
  BranchRef,
  CommandLog,
  Config,
  GitChange,
  MergePreview,
  MergeRequestDraft,
  OperationKind,
  RepoInfo,
  RepoSnapshot,
  RunLog,
  Selection,
  TagRemoteStatus
} from '../git/types';
import type { FromWebviewMessage, ToWebviewMessage } from './messages';

const ACTIVE_REPO_KEY = 'gitBranchMap.activeRepo';
const PINNED_MEMBERS_KEY = 'gitBranchMap.pinnedMembers';
const PINNED_BRANCHES_KEY = 'gitBranchMap.pinnedBranches';
const PINNED_MR_SOURCES_KEY = 'gitBranchMap.pinnedMergeRequestSources';
const COMMIT_DIFF_SCHEME = 'git-branch-map-diff';
const COMMAND_LOG_KEY = 'gitMapView.commandLog';
const COMMAND_LOG_LIMIT = 999;
const COMMAND_LOG_OUTPUT_LIMIT = 4000;
const PINS_FILE = 'pins.json';

interface PinStore {
  branches: Record<string, string[]>;
  members: Record<string, string[]>;
  mergeRequestSources: Record<string, string[]>;
}

function sanitizePinMap(value: unknown): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  if (!value || typeof value !== 'object') {
    return result;
  }
  for (const [key, list] of Object.entries(value as Record<string, unknown>)) {
    if (!key || !Array.isArray(list)) {
      continue;
    }
    const clean = list
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
    if (clean.length > 0) {
      result[key] = clean;
    }
  }
  return result;
}

interface BuiltinGitRepository {
  toGitUri(uri: vscode.Uri, ref: string): vscode.Uri;
}

interface BuiltinGitApi {
  getRepository(uri: vscode.Uri): BuiltinGitRepository | null;
}

function parseWatchBranches(value: string[] | string): string[] {
  const parts = Array.isArray(value) ? value : value.split(';');
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of parts) {
    const name = part.trim();
    if (!name || seen.has(name)) {
      continue;
    }
    seen.add(name);
    result.push(name);
  }
  return result;
}

function stashEntryIndex(ref: string): number {
  const match = /^stash@\{(\d+)\}$/.exec(ref);
  return match ? Number(match[1]) : -1;
}

function isConflictedChange(change: GitChange): boolean {
  if (change.untracked) {
    return false;
  }
  const pair = `${change.indexStatus}${change.workTreeStatus}`;
  return (
    change.indexStatus === 'U' ||
    change.workTreeStatus === 'U' ||
    pair === 'AA' ||
    pair === 'DD'
  );
}

function isDeleteConflict(change: GitChange): boolean {
  return (
    isConflictedChange(change) &&
    (change.indexStatus === 'D' || change.workTreeStatus === 'D')
  );
}

function normalizeCommitMessage(text: string): string | undefined {
  const cleaned = text
    .trim()
    .replace(/^```[a-z]*\n?/i, '')
    .replace(/```$/, '')
    .replace(/^(commit message|提交信息)\s*[:：]\s*/i, '')
    .replace(/^["'`]+|["'`]+$/g, '')
    .trim();
  return cleaned ? cleaned.slice(0, 2000) : undefined;
}

function buildCommitMessagePrompt(changes: GitChange[], diff: string): string {
  const files = changes
    .map((change) => `${change.indexStatus} ${change.relativePath}`)
    .join('\n');
  return [
    'Write a Git commit message for the staged changes below.',
    'Output only the message. Use the imperative mood, keep the subject within 72 characters, and add a short body only if it helps.',
    '',
    files,
    '',
    diff.slice(0, 12000)
  ].join('\n');
}

function fallbackCommitMessage(changes: GitChange[]): string {
  if (changes.length === 1) {
    const change = changes[0];
    const verb =
      change.indexStatus === 'A'
        ? 'Add'
        : change.indexStatus === 'D'
          ? 'Delete'
          : change.indexStatus === 'R'
            ? 'Rename'
            : 'Update';
    return `${verb} ${path.basename(change.relativePath)}`;
  }
  const allAdded = changes.every((change) => change.indexStatus === 'A');
  const allDeleted = changes.every((change) => change.indexStatus === 'D');
  const verb = allAdded ? 'Add' : allDeleted ? 'Delete' : 'Update';
  return `${verb} ${changes.length} files`;
}

function truncateCommandOutput(value: string): string {
  if (value.length <= COMMAND_LOG_OUTPUT_LIMIT) {
    return value;
  }
  return `${value.slice(0, COMMAND_LOG_OUTPUT_LIMIT)}\n…`;
}

export class GitMapViewProvider implements vscode.WebviewViewProvider {
  private static current: GitMapViewProvider | undefined;

  private view: vscode.WebviewView | undefined;
  private viewDisposables: vscode.Disposable[] = [];
  private readonly mutex = new Mutex();
  private readonly prepared = new Map<string, PreparedInternal>();
  private readonly translate: Translate;
  private readonly locale: string;

  private repoList: RepoInfo[] = [];
  private activeRoot: string | undefined;
  private service: GitService | undefined;
  private scanner: RepoScanner | undefined;
  private snapshot: RepoSnapshot | undefined;
  private watcher: vscode.Disposable | undefined;
  private fileWatcher: vscode.FileSystemWatcher | undefined;
  private watcherToken = 0;
  private refreshTimer: NodeJS.Timeout | undefined;
  private badgeTimer: NodeJS.Timeout | undefined;
  private running = false;
  private scanning = false;
  private pendingScan = false;
  private lastScanAt = 0;
  private gitDir: string | undefined;
  private pins: PinStore = { branches: {}, members: {}, mergeRequestSources: {} };
  private readonly pinsReady: Promise<void>;
  private builtinGitApi: Promise<BuiltinGitApi | undefined> | undefined;
  private runLog: RunLog[] = [];
  private commandLogTimer: NodeJS.Timeout | undefined;

  static reveal(): void {
    void vscode.commands
      .executeCommand('gitBranchMap.view.focus')
      .then(undefined, () =>
        vscode.commands.executeCommand('workbench.view.extension.gitBranchMap')
      );
  }

  static refresh(): void {
    void GitMapViewProvider.current?.refreshNow();
  }

  static notifyConfigChanged(): void {
    void GitMapViewProvider.current?.handleConfigChanged();
  }

  constructor(private readonly context: vscode.ExtensionContext) {
    this.locale = vscode.env.language;
    this.translate = createTranslator(this.locale);
    this.pinsReady = this.loadPins();
    context.subscriptions.push(
      vscode.workspace.registerTextDocumentContentProvider(COMMIT_DIFF_SCHEME, {
        provideTextDocumentContent: (uri) =>
          this.provideCommitDiffContent(uri)
      }),
      vscode.workspace.onDidCreateFiles((event) =>
        this.handleWorkspaceFileUris(event.files)
      ),
      vscode.workspace.onDidDeleteFiles((event) =>
        this.handleWorkspaceFileUris(event.files)
      ),
      vscode.workspace.onDidRenameFiles((event) =>
        this.handleWorkspaceFileUris(
          event.files.flatMap((file) => [file.oldUri, file.newUri])
        )
      ),
      vscode.workspace.onDidSaveTextDocument((document) =>
        this.handleDocumentSaved(document)
      )
    );
    this.runLog = this.loadCommandLog();
    GitMapViewProvider.current = this;
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    this.viewDisposables = [];
    this.updateBadge();
    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview'),
        vscode.Uri.joinPath(this.context.extensionUri, 'media')
      ]
    };
    view.webview.html = this.getHtml(view.webview);

    view.webview.onDidReceiveMessage(
      (message: FromWebviewMessage) => {
        void this.onMessage(message);
      },
      undefined,
      this.viewDisposables
    );
    view.onDidDispose(() => this.releaseView(), undefined, this.viewDisposables);
    view.onDidChangeVisibility(
      () => {
        if (view.visible) {
          if (this.badgeTimer) {
            clearTimeout(this.badgeTimer);
            this.badgeTimer = undefined;
          }
          void this.refreshNow();
        }
        return;
      },
      undefined,
      this.viewDisposables
    );
    void this.setupWatcher();
  }

  dispose(): void {
    GitMapViewProvider.current = undefined;
    this.flushCommandLogSave();
    this.releaseView();
  }

  private releaseView(): void {
    for (const disposable of this.viewDisposables) {
      disposable.dispose();
    }
    this.viewDisposables = [];
    this.view = undefined;
    this.fileWatcher?.dispose();
    this.fileWatcher = undefined;
    this.watcher?.dispose();
    this.watcher = undefined;
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
      this.refreshTimer = undefined;
    }
    if (this.badgeTimer) {
      clearTimeout(this.badgeTimer);
      this.badgeTimer = undefined;
    }
  }

  private post(message: ToWebviewMessage): void {
    void this.view?.webview.postMessage(message);
  }

  private updateBadge(): void {
    this.setBadgeCount(this.snapshot?.changes.length ?? 0);
  }

  private setBadgeCount(count: number): void {
    if (!this.view) {
      return;
    }
    // VS Code does not clear the activity bar badge when a WebviewView badge
    // is set to undefined, so always publish a badge; the activity bar hides
    // number badges whose total is 0.
    this.view.badge = {
      value: count,
      tooltip: count > 0 ? this.translate('{0} files', count) : ''
    };
  }

  private notify(level: 'info' | 'warn' | 'error', message: string): void {
    this.post({ type: 'notification', level, message });
    getOutput().appendLine(`[${level}] ${message}`);
    if (level === 'error') {
      const viewLog = this.translate('View log');
      void vscode.window
        .showErrorMessage(message, viewLog)
        .then((choice) => {
          if (choice === viewLog) {
            getOutput().show(true);
          }
        });
    }
  }

  private readConfig(): Config {
    const config = vscode.workspace.getConfiguration('gitBranchMap');
    return {
      confirmBeforeRun: config.get<boolean>('confirmBeforeRun', true),
      confirmDestructiveAlways: config.get<boolean>('confirmDestructiveAlways', true),
      autoRefresh: config.get<boolean>('autoRefresh', true),
      commitPageSize: config.get<number>('commitPageSize', 100),
      protectedBranches: config.get<string[]>('protectedBranches', ['main', 'master']),
      watchBranches: parseWatchBranches(
        config.get<string[] | string>('watchBranches', [
          'master',
          'main',
          'release'
        ])
      )
    };
  }

  private async onMessage(message: FromWebviewMessage): Promise<void> {
    try {
      switch (message.type) {
        case 'ready':
          if (this.snapshot) {
            this.sendInit();
          } else {
            await this.initialize();
          }
          return;
        case 'refresh':
          await this.refreshNow();
          return;
        case 'clearCommandLog':
          this.clearCommandLog();
          return;
        case 'checkoutRemoteBranch':
          await this.handleCheckoutRemoteBranch(message.branch);
          return;
        case 'selectRepo':
          await this.activateRepo(message.root, false);
          return;
        case 'selectionChanged':
          await this.handleSelectionChanged(message.requestId, message.selection);
          return;
        case 'prepareAction':
          await this.handlePrepare(
            message.requestId,
            message.selection,
            message.actionType,
            message.options ?? {}
          );
          return;
        case 'executePreparedAction':
          await this.handleExecute(message.planId);
          return;
        case 'cancelPreparedAction':
          this.prepared.delete(message.planId);
          return;
        case 'stashCreate':
          await this.handleStashCreate(
            message.message,
            message.includeUntracked,
            message.paths
          );
          return;
        case 'dropStashes':
          await this.handleDropStashes(message.refs);
          return;
        case 'getCommits':
          await this.handleGetCommits(
            message.requestId,
            message.branch,
            message.onlyMine,
            message.offset,
            message.query ?? ''
          );
          return;
        case 'getCommitFiles':
          await this.handleGetCommitFiles(message.requestId, message.hash);
          return;
        case 'getCommitSummary':
          await this.handleGetCommitSummary(message.requestId, message.hash);
          return;
        case 'getCommitContainment':
          await this.handleGetCommitContainment(
            message.requestId,
            message.hash,
            message.refs
          );
          return;
        case 'getRevisionInfo':
          await this.handleGetRevisionInfo(message.requestId, message.ref);
          return;
        case 'openCommitFile':
          await this.handleOpenCommitFile(
            message.hash,
            message.path,
            message.oldPath
          );
          return;
        case 'setSetting':
          await vscode.workspace
            .getConfiguration('gitBranchMap')
            .update(message.key, message.value, vscode.ConfigurationTarget.Global);
          this.post({ type: 'configChanged', config: this.readConfig() });
          return;
        case 'openFile':
          await this.handleOpenFile(message.paths);
          return;
        case 'openChangeDiff':
          await this.handleOpenChangeDiff(
            message.path,
            message.staged,
            message.untracked,
            message.workTreeStatus,
            message.oldPath
          );
          return;
        case 'copyText':
          await vscode.env.clipboard.writeText(message.text);
          return;
        case 'stagePaths':
          await this.handleStagePaths(message.paths);
          return;
        case 'stageAll':
          await this.handleStageAll();
          return;
        case 'unstagePaths':
          await this.handleUnstagePaths(message.paths);
          return;
        case 'discardPaths':
          await this.handleDiscardPaths(message.paths, message.untracked);
          return;
        case 'discardAll':
          await this.handleDiscardAll();
          return;
        case 'ignorePath':
          await this.handleIgnorePath(message.path, message.directory);
          return;
        case 'commitChanges':
          await this.handleCommitChanges(message.message);
          return;
        case 'revertCommit':
          await this.handleRevertCommit(message.hash);
          return;
        case 'revertCommitFile':
          await this.handleRevertCommitFile(
            message.hash,
            message.path,
            message.oldPath,
            message.status
          );
          return;
        case 'undoLastCommit':
          await this.handleUndoLastCommit();
          return;
        case 'generateCommitMessage':
          await this.handleGenerateCommitMessage(message.requestId);
          return;
        case 'openScmView':
          await vscode.commands.executeCommand('workbench.view.scm');
          return;
        case 'openSettings':
          await vscode.commands.executeCommand(
            'workbench.action.openSettings',
            'gitBranchMap'
          );
          return;
        case 'abortOperation':
          await this.handleAbort(message.kind);
          return;
        case 'getMergeRequests':
          await this.handleGetMergeRequests(message.requestId, message.limit);
          return;
        case 'getMergeRequestDiff':
          await this.handleGetMergeRequestDiff(
            message.requestId,
            message.id,
            message.source,
            message.target,
            message.state
          );
          return;
        case 'approveMergeRequest':
          await this.handleApproveMergeRequest(message.requestId, message.id);
          return;
        case 'mergeMergeRequest':
          await this.handleMergeMergeRequest(
            message.requestId,
            message.id,
            message.deleteSourceBranch,
            message.squash
          );
          return;
        case 'getMergeRequestPreview':
          await this.handleGetMergeRequestPreview(
            message.requestId,
            message.selection
          );
          return;
        case 'createMergeRequest':
          await this.handleCreateMergeRequest(
            message.requestId,
            message.selection,
            message.draft
          );
          return;
        case 'getProjectMembers':
          await this.handleGetProjectMembers(message.requestId);
          return;
        case 'setPinnedMembers':
          await this.setPinnedMembers(message.usernames);
          return;
        case 'setPinnedBranches':
          await this.setPinnedBranches(message.pinned);
          return;
        case 'setPinnedMergeRequestSources':
          await this.setPinnedMergeRequestSources(message.pinned);
          return;
        case 'openExternal':
          if (/^https?:\/\//i.test(message.url)) {
            await vscode.env.openExternal(vscode.Uri.parse(message.url));
          }
          return;
        case 'cancelRun':
          this.service?.cancel();
          return;
        default:
          return;
      }
    } catch (error) {
      this.notify('error', this.errorText(error));
    }
  }

  private errorText(error: unknown): string {
    if (error instanceof GitUnavailableError) {
      return error.message;
    }
    if (error instanceof Error) {
      return error.message;
    }
    return String(error);
  }

  private async initialize(): Promise<void> {
    await this.pinsReady;
    try {
      this.repoList = await discoverRepos();
    } catch {
      this.repoList = [];
    }
    const stored = this.context.workspaceState.get<string>(ACTIVE_REPO_KEY);
    const root =
      this.repoList.find((repo) => repo.root === stored)?.root ??
      this.repoList[0]?.root;
    await this.activateRepo(root, true);
  }

  private async activateRepo(root: string | undefined, initial: boolean): Promise<void> {
    if (!root) {
      this.activeRoot = undefined;
      this.snapshot = undefined;
      this.updateBadge();
      updateStatusBar(null);
      this.sendInit('Open a folder that is a Git repository to use GitEase.');
      return;
    }

    this.activeRoot = root;
    this.gitDir = undefined;
    this.service = new GitService(root);
    this.scanner = new RepoScanner(
      this.service,
      new RemoteRiskTracker(this.context.workspaceState)
    );
    await this.context.workspaceState.update(ACTIVE_REPO_KEY, root);

    try {
      const snapshot = await this.scanner.scan(root, path.basename(root));
      this.snapshot = snapshot;
      this.lastScanAt = Date.now();
      clearComparisonCache();
      this.updateBadge();
      updateStatusBar(snapshot);
      this.setupWatcher();
      if (initial) {
        this.sendInit();
      } else {
        this.sendState();
        this.post({ type: 'configChanged', config: this.readConfig() });
      }
    } catch (error) {
      const message = this.errorText(error);
      if (initial) {
        this.sendInit(message);
      } else {
        this.notify('error', message);
      }
    }
  }

  private async sendInit(error?: string): Promise<void> {
    await this.pinsReady;
    this.updateBadge();
    this.post({
      type: 'init',
      snapshot: this.snapshot ?? null,
      config: this.readConfig(),
      activeRepo: this.activeRoot ?? null,
      repoList: this.repoList,
      pinnedBranches: this.getPinnedBranches(),
      pinnedMergeRequestSources: this.getPinnedMergeRequestSources(),
      runs: this.runLog,
      locale: this.locale,
      strings: getStrings(this.locale),
      error
    });
  }

  private async sendState(): Promise<void> {
    await this.pinsReady;
    if (!this.snapshot) {
      return;
    }
    this.updateBadge();
    this.post({
      type: 'state',
      snapshot: this.snapshot,
      repoList: this.repoList,
      activeRepo: this.activeRoot ?? null,
      pinnedBranches: this.getPinnedBranches(),
      pinnedMergeRequestSources: this.getPinnedMergeRequestSources()
    });
  }

  private async rescan(): Promise<void> {
    if (!this.scanner || !this.activeRoot) {
      return;
    }
    if (this.scanning) {
      this.pendingScan = true;
      return;
    }
    this.scanning = true;
    try {
      this.snapshot = await this.scanner.scan(this.activeRoot, path.basename(this.activeRoot));
      this.lastScanAt = Date.now();
      this.updateBadge();
      updateStatusBar(this.snapshot);
      this.sendState();
    } catch (error) {
      this.notify('error', this.errorText(error));
    } finally {
      this.scanning = false;
      if (this.pendingScan) {
        this.pendingScan = false;
        void this.rescan();
      }
    }
  }

  private async refreshNow(): Promise<void> {
    if (this.running) {
      return;
    }
    await this.rescan();
    if (!this.watcher) {
      void this.setupWatcher();
    }
  }

  private scheduleRefresh(): void {
    if (this.running) {
      return;
    }
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
    }
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = undefined;
      void this.refreshNow();
    }, 600);
  }

  private scheduleBadgeRefresh(): void {
    if (this.badgeTimer) {
      clearTimeout(this.badgeTimer);
    }
    this.badgeTimer = setTimeout(() => {
      this.badgeTimer = undefined;
      void this.refreshBadgeCount();
    }, 600);
  }

  private async refreshBadgeCount(): Promise<void> {
    if (!this.scanner || !this.activeRoot || this.running || this.scanning) {
      return;
    }
    const root = this.activeRoot;
    try {
      const count = await this.scanner.countChanges(root);
      if (count !== undefined && root === this.activeRoot) {
        this.setBadgeCount(count);
      }
    } catch {
      // Keep the previous badge when a transient status call fails.
    }
  }

  private handleDocumentSaved(document: vscode.TextDocument): void {
    if (document.uri.scheme !== 'file') {
      return;
    }
    if (!this.activeRoot) {
      return;
    }
    if (!this.readConfig().autoRefresh) {
      return;
    }
    const root = path.resolve(this.activeRoot);
    const saved = path.resolve(document.uri.fsPath);
    if (saved !== root && !saved.startsWith(root + path.sep)) {
      return;
    }
    if (this.view?.visible) {
      this.scheduleRefresh();
    } else {
      this.scheduleBadgeRefresh();
    }
  }

  private handleWorkspaceFileUris(uris: readonly vscode.Uri[]): void {
    if (!this.activeRoot || !this.readConfig().autoRefresh) {
      return;
    }
    const root = path.resolve(this.activeRoot);
    const relevant = uris.some((uri) => {
      if (uri.scheme !== 'file') {
        return false;
      }
      const resolved = path.resolve(uri.fsPath);
      return resolved === root || resolved.startsWith(root + path.sep);
    });
    if (!relevant) {
      return;
    }
    if (this.view?.visible) {
      this.scheduleRefresh();
    } else {
      this.scheduleBadgeRefresh();
    }
  }

  private async setupWatcher(): Promise<void> {
    const token = ++this.watcherToken;
    this.watcher?.dispose();
    this.watcher = undefined;
    this.fileWatcher?.dispose();
    this.fileWatcher = undefined;

    if (!this.service || !this.activeRoot || !this.readConfig().autoRefresh) {
      return;
    }
    if (!this.view) {
      return;
    }

    const root = this.activeRoot;
    const fileWatcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(root, '**/*')
    );
    const onFileEvent = (uri: vscode.Uri): void => {
      const relative = path.relative(root, uri.fsPath);
      if (
        !relative ||
        relative.startsWith('..') ||
        relative.split(path.sep).includes('.git')
      ) {
        return;
      }
      if (!this.readConfig().autoRefresh) {
        return;
      }
      if (this.view?.visible) {
        this.scheduleRefresh();
      } else {
        this.scheduleBadgeRefresh();
      }
    };
    fileWatcher.onDidCreate(onFileEvent);
    fileWatcher.onDidChange(onFileEvent);
    fileWatcher.onDidDelete(onFileEvent);
    this.fileWatcher = fileWatcher;

    const gitDir = await this.resolveGitDir();
    if (!gitDir || token !== this.watcherToken) {
      fileWatcher.dispose();
      if (this.fileWatcher === fileWatcher) {
        this.fileWatcher = undefined;
      }
      return;
    }

    const targets = [
      gitDir,
      path.join(gitDir, 'refs'),
      path.join(gitDir, 'refs', 'heads'),
      path.join(gitDir, 'refs', 'remotes'),
      path.join(gitDir, 'refs', 'tags'),
      path.join(gitDir, 'logs'),
      path.join(gitDir, 'logs', 'refs')
    ];
    const watchers: fs.FSWatcher[] = [];
    for (const target of targets) {
      try {
        if (!fs.existsSync(target)) {
          continue;
        }
        const watcher = fs.watch(target, { persistent: false }, () => {
          if (this.view?.visible) {
            this.scheduleRefresh();
          } else {
            this.scheduleBadgeRefresh();
          }
        });
        watcher.on('error', () => undefined);
        watchers.push(watcher);
      } catch {
        // Ignore paths that cannot be watched.
      }
    }

    this.watcher = new vscode.Disposable(() => {
      for (const watcher of watchers) {
        try {
          watcher.close();
        } catch {
          // Ignore close errors.
        }
      }
    });
  }

  private async resolveGitDir(): Promise<string | undefined> {
    if (this.gitDir) {
      return this.gitDir;
    }
    if (!this.service || !this.activeRoot) {
      return undefined;
    }
    const result = await this.service.run(['rev-parse', '--git-dir']);
    if (result.exitCode !== 0) {
      return undefined;
    }
    const raw = result.stdout.trim();
    this.gitDir = path.isAbsolute(raw) ? raw : path.resolve(this.activeRoot, raw);
    return this.gitDir;
  }

  private async handleConfigChanged(): Promise<void> {
    this.post({ type: 'configChanged', config: this.readConfig() });
    this.setupWatcher();
    await this.refreshNow();
  }

  private async handleSelectionChanged(
    requestId: number,
    selection: Selection
  ): Promise<void> {
    if (!this.snapshot || !this.service) {
      return;
    }
    let tagRemoteStatus: TagRemoteStatus | undefined;
    if (selection.kind === 'tag' && this.scanner) {
      const tag = this.snapshot.tags.find((item) => item.name === selection.tagName);
      if (tag) {
        try {
          tagRemoteStatus = await this.scanner.getTagRemoteStatus(tag.name);
        } catch {
          tagRemoteStatus = undefined;
        }
        if (tagRemoteStatus) {
          this.post({
            type: 'tagRemoteStatus',
            requestId,
            tagName: tag.name,
            remotes: tagRemoteStatus
          });
        }
      }
    }

    const analysis = await analyzeSelection(this.service, this.snapshot, selection, {
      tagRemoteStatus
    });
    const build = buildActionStates({
      analysis,
      snapshot: this.snapshot,
      t: this.translate,
      options: {},
      config: this.readConfig()
    });
    this.post({
      type: 'actionStates',
      requestId,
      selection,
      states: build.states
    });
  }

  private preflightRemote(
    analysis: Parameters<typeof resolvePushPair>[0],
    snapshot: RepoSnapshot,
    actionType: ActionType,
    options: ActionOptions
  ): string | undefined {
    if (actionType === 'sync') {
      return analysis.tracking?.remote.remote;
    }
    if (
      actionType !== 'push' &&
      actionType !== 'publishBranch' &&
      actionType !== 'forcePush'
    ) {
      return undefined;
    }
    const pair = resolvePushPair(analysis, snapshot);
    return pair.remote ?? options.remote ?? defaultRemote(snapshot);
  }

  private async tagStatusFor(
    selection: Selection
  ): Promise<TagRemoteStatus | undefined> {
    if (selection.kind !== 'tag' || !this.snapshot || !this.scanner) {
      return undefined;
    }
    const tag = this.snapshot.tags.find((item) => item.name === selection.tagName);
    if (!tag) {
      return undefined;
    }
    try {
      return await this.scanner.getTagRemoteStatus(tag.name);
    } catch {
      return undefined;
    }
  }

  private async handlePrepare(
    requestId: number,
    selection: Selection,
    actionType: ActionType,
    options: ActionOptions
  ): Promise<void> {
    const fail = (level: 'warn' | 'error', message: string): void => {
      this.post({ type: 'prepareFailed', requestId, message });
      this.notify(level, message);
    };

    try {
      if (!this.snapshot || !this.service) {
        fail('warn', this.translate('This action is not available.'));
        return;
      }
      const config = this.readConfig();
      const initialAnalysis = await analyzeSelection(this.service, this.snapshot, selection);
      const initialBuild = buildActionStates({
        analysis: initialAnalysis,
        snapshot: this.snapshot,
        t: this.translate,
        options,
        config
      });
      const initial = initialBuild.states.find((state) => state.type === actionType);
      if (!initial) {
        fail('warn', this.translate('This action is not available.'));
        return;
      }
      if (!initial.enabled) {
        fail('warn', initial.summary);
        return;
      }

      const remote = this.preflightRemote(initialAnalysis, this.snapshot, actionType, options);
      if (remote) {
        this.post({ type: 'prepareProgress', requestId, phase: 'fetch' });
        const fetched = await this.mutex.run(() =>
          this.runOperation(
            this.translate('Preflight fetch · {0}', remote),
            [['fetch', remote, '--prune']],
            { retryOnRefLock: true }
          )
        );
        if (!fetched.success) {
          this.notify(
            'warn',
            this.translate(
              'Preflight fetch failed: {0}',
              fetched.error ?? ''
            )
          );
        }
        this.scanner?.invalidateTagCache();
        await this.rescan();
        if (!this.snapshot || !this.service) {
          fail('warn', this.translate('Repository state changed. Please try again.'));
          return;
        }
      }

      const tagRemoteStatus = await this.tagStatusFor(selection);
      const prepared = await prepareAction({
        service: this.service,
        snapshot: this.snapshot,
        selection,
        actionType,
        options,
        t: this.translate,
        config,
        tagRemoteStatus
      });
      this.prepared.set(prepared.action.planId, prepared);
      this.post({ type: 'preparedAction', requestId, prepared: prepared.action });
    } catch (error) {
      fail('error', this.errorText(error));
    }
  }

  private async handleExecute(planId: string): Promise<void> {
    const internal = this.prepared.get(planId);
    if (!internal || !this.service) {
      this.notify('warn', this.translate('This action is no longer available.'));
      return;
    }
    this.prepared.delete(planId);

    if (Date.now() > internal.action.expiresAt) {
      this.notify('warn', this.translate('Repository state changed. Please try again.'));
      await this.rescan();
      return;
    }
    if (!(await verifyFingerprint(this.service, internal.action.fingerprint))) {
      this.notify('warn', this.translate('Repository state changed. Please try again.'));
      await this.rescan();
      return;
    }

    const result = await this.mutex.run(() =>
      this.runOperation(internal.action.title, internal.argv)
    );
    this.scanner?.invalidateTagCache();
    await this.rescan();

    if (result.success) {
      await this.dropKeptStash(internal.action);
      this.notify('info', this.translate('Done'));
    } else if (!result.conflict) {
      this.notify(
        'error',
        this.translate('Failed: {0}', result.error ?? '')
      );
    }
  }

  private async dropKeptStash(action: PreparedInternal['action']): Promise<void> {
    if (action.type !== 'stashPop' || !this.service || !this.snapshot) {
      return;
    }
    if (this.snapshot.operationState.conflictedFiles.length > 0) {
      return;
    }
    const stashRef = Object.keys(action.fingerprint.refs).find((ref) =>
      ref.startsWith('stash@{')
    );
    const sha = stashRef ? action.fingerprint.refs[stashRef] : undefined;
    if (!sha) {
      return;
    }
    const remaining = this.snapshot.stashes.find((stash) => stash.sha === sha);
    if (!remaining) {
      return;
    }
    const drop = await this.service.run(['stash', 'drop', remaining.ref]);
    if (drop.exitCode === 0) {
      await this.rescan();
      return;
    }
    const failure = extractFailure(drop.stdout, drop.stderr, drop.exitCode);
    this.notify(
      'warn',
      this.translate(
        'The stash entry could not be removed: {0}',
        failure.message
      )
    );
  }

  private async handleStashCreate(
    message: string,
    includeUntracked: boolean,
    paths?: string[]
  ): Promise<void> {
    if (!this.snapshot || !this.service) {
      return;
    }
    if (!this.snapshot.dirty && this.snapshot.dirtyFiles === 0) {
      this.notify('warn', this.translate('No changes to stash'));
      return;
    }
    const args = ['stash', 'push'];
    const trimmed = message.trim();
    if (trimmed) {
      args.push('-m', trimmed);
    }
    if (includeUntracked) {
      args.push('--include-untracked');
    }
    const known = new Set(
      (this.snapshot.changes ?? []).map((change) => change.relativePath)
    );
    const safePaths = this.safeRelativePaths(paths ?? []).filter((item) =>
      known.has(item)
    );
    if (safePaths.length > 0) {
      args.push('--', ...safePaths);
    }
    const result = await this.mutex.run(() =>
      this.runOperation(
        safePaths.length > 0
          ? this.translate('Stash · {0} files', safePaths.length)
          : this.translate('Stash · {0}', trimmed || 'stash'),
        [args]
      )
    );
    await this.rescan();
    if (result.success) {
      if (/\bNo local changes to save\b/i.test(result.output ?? '')) {
        this.notify('warn', this.translate('No changes to stash'));
      } else {
        this.notify('info', this.translate('Stash created'));
      }
    } else {
      this.notify('error', this.translate('Failed: {0}', result.error ?? ''));
    }
  }

  private async handleDropStashes(refs: string[]): Promise<void> {
    if (!this.snapshot || !this.service) {
      return;
    }
    const available = new Set(this.snapshot.stashes.map((stash) => stash.ref));
    const valid = Array.from(new Set(refs)).filter((ref) => available.has(ref));
    if (valid.length === 0) {
      this.notify('warn', this.translate('This stash is not available'));
      return;
    }
    const label = this.translate('Delete stash');
    const question =
      valid.length === 1
        ? this.translate('Delete this stash entry? It cannot be recovered.')
        : this.translate(
            'Delete {0} stash entries? They cannot be recovered.',
            valid.length
          );
    const confirmation = await vscode.window.showWarningMessage(
      question,
      { modal: true },
      label
    );
    if (confirmation !== label) {
      return;
    }
    // 储藏引用按索引编号，从大到小删除才不会让后续引用发生偏移
    const ordered = [...valid].sort(
      (a, b) => stashEntryIndex(b) - stashEntryIndex(a)
    );
    const result = await this.mutex.run(() =>
      this.runOperation(
        this.translate('Delete stashes · {0}', ordered.length),
        ordered.map((ref) => ['stash', 'drop', ref])
      )
    );
    await this.rescan();
    if (result.success) {
      this.notify(
        'info',
        ordered.length === 1
          ? this.translate('Stash deleted')
          : this.translate('{0} stash entries deleted', ordered.length)
      );
    } else {
      this.notify('error', this.translate('Failed: {0}', result.error ?? ''));
    }
  }

  private async handleGetCommits(
    requestId: number,
    branch: string,
    onlyMine: boolean,
    offset: number,
    query: string
  ): Promise<void> {
    if (!this.scanner || !this.snapshot) {
      return;
    }
    const known =
      this.snapshot.branches.some((item) => item.name === branch) ||
      branch === this.snapshot.currentBranch;
    if (!known) {
      this.notify('warn', this.translate('This action is not available.'));
      return;
    }
    const config = this.readConfig();
    const page = await this.scanner.getCommits(
      branch,
      onlyMine,
      offset,
      config.commitPageSize,
      query
    );
    this.post({
      type: 'commits',
      requestId,
      branch,
      items: page.items,
      total: page.total,
      hasMore: page.hasMore,
      onlyMine,
      offset
    });
  }

  private async handleGetCommitFiles(
    requestId: number,
    hash: string
  ): Promise<void> {
    if (!this.scanner || !/^[0-9a-f]{4,40}$/i.test(hash)) {
      this.post({
        type: 'commitFiles',
        requestId,
        hash,
        items: [],
        error: this.translate('This action is not available.')
      });
      return;
    }
    try {
      const items = await this.scanner.getCommitFiles(hash);
      this.post({ type: 'commitFiles', requestId, hash, items });
    } catch (error) {
      this.post({
        type: 'commitFiles',
        requestId,
        hash,
        items: [],
        error: this.translate(
          'Failed: {0}',
          error instanceof Error ? error.message : String(error)
        )
      });
    }
  }

  private async handleGetCommitSummary(
    requestId: number,
    hash: string
  ): Promise<void> {
    const empty = {
      filesChanged: 0,
      additions: 0,
      deletions: 0,
      refs: []
    };
    if (!this.scanner || !/^[0-9a-f]{4,40}$/i.test(hash)) {
      this.post({
        type: 'commitSummary',
        requestId,
        hash,
        summary: empty,
        error: this.translate('This action is not available.')
      });
      return;
    }
    try {
      const summary = await this.scanner.getCommitSummary(hash);
      this.post({ type: 'commitSummary', requestId, hash, summary });
    } catch (error) {
      this.post({
        type: 'commitSummary',
        requestId,
        hash,
        summary: empty,
        error: this.translate(
          'Failed: {0}',
          error instanceof Error ? error.message : String(error)
        )
      });
    }
  }

  private async handleGetCommitContainment(
    requestId: number,
    hash: string,
    refs: string[]
  ): Promise<void> {
    if (!this.scanner) {
      this.post({
        type: 'commitContainment',
        requestId,
        hash,
        refs,
        contained: [],
        error: this.translate('This action is not available.')
      });
      return;
    }
    try {
      const contained = await this.scanner.getCommitContainment(hash, refs);
      this.post({
        type: 'commitContainment',
        requestId,
        hash,
        refs,
        contained
      });
    } catch (error) {
      this.post({
        type: 'commitContainment',
        requestId,
        hash,
        refs,
        contained: [],
        error: this.translate(
          'Failed: {0}',
          error instanceof Error ? error.message : String(error)
        )
      });
    }
  }

  private async handleGetRevisionInfo(
    requestId: number,
    ref: string
  ): Promise<void> {
    if (!this.scanner) {
      this.post({
        type: 'revisionInfo',
        requestId,
        ref,
        error: this.translate('This action is not available.')
      });
      return;
    }
    try {
      const info = await this.scanner.getRevisionInfo(ref);
      if (!info) {
        this.post({
          type: 'revisionInfo',
          requestId,
          ref,
          error: this.translate('Cannot resolve the target revision')
        });
        return;
      }
      this.post({
        type: 'revisionInfo',
        requestId,
        ref,
        ...info
      });
    } catch (error) {
      this.post({
        type: 'revisionInfo',
        requestId,
        ref,
        error: this.translate(
          'Failed: {0}',
          error instanceof Error ? error.message : String(error)
        )
      });
    }
  }

  private languageExtensions: Map<string, string> | undefined;
  private languageFileNames: Map<string, string> | undefined;

  private getLanguageForPath(filePath: string): string | undefined {
    const base = path.basename(filePath).toLowerCase();
    const extension = path.extname(base);
    if (!this.languageExtensions) {
      const extensions = new Map<string, string>();
      const fileNames = new Map<string, string>();
      for (const extensionInfo of vscode.extensions.all) {
        const contributes = (
          extensionInfo.packageJSON as {
            contributes?: {
              languages?: Array<{
                id?: string;
                extensions?: string[];
                filenames?: string[];
              }>;
            };
          }
        ).contributes;
        const languages = contributes?.languages;
        if (!Array.isArray(languages)) {
          continue;
        }
        for (const language of languages) {
          if (typeof language?.id !== 'string') {
            continue;
          }
          for (const value of language.extensions ?? []) {
            if (typeof value === 'string' && value.startsWith('.')) {
              const key = value.toLowerCase();
              if (!extensions.has(key)) {
                extensions.set(key, language.id);
              }
            }
          }
          for (const value of language.filenames ?? []) {
            if (typeof value === 'string') {
              const key = value.toLowerCase();
              if (!fileNames.has(key)) {
                fileNames.set(key, language.id);
              }
            }
          }
        }
      }
      this.languageExtensions = extensions;
      this.languageFileNames = fileNames;
    }
    const byName = this.languageFileNames?.get(base);
    if (byName) {
      return byName;
    }
    return extension
      ? this.languageExtensions?.get(extension.toLowerCase())
      : undefined;
  }

  private async handleOpenCommitFile(
    hash: string,
    filePath: string,
    oldPath?: string
  ): Promise<void> {
    if (
      !this.activeRoot ||
      !/^[0-9a-f]{4,40}$/i.test(hash) ||
      !filePath
    ) {
      this.notify('warn', this.translate('This action is not available.'));
      return;
    }
    const paths = oldPath ? [filePath, oldPath] : [filePath];
    if (this.safeRelativePaths(paths).length !== paths.length) {
      this.notify('warn', this.translate('This action is not available.'));
      return;
    }
    const root = this.activeRoot;
    const leftPath = oldPath ?? filePath;
    const parent = await this.resolveParentCommit(root, hash);
    const left =
      parent && (await this.objectExists(root, parent, leftPath))
        ? await this.gitDiffUri(root, parent, leftPath)
        : this.commitDiffUri(root, 'EMPTY', leftPath);
    const right = (await this.objectExists(root, hash, filePath))
      ? await this.gitDiffUri(root, hash, filePath)
      : this.commitDiffUri(root, 'EMPTY', filePath);
    const label = oldPath ? `${oldPath} → ${filePath}` : filePath;
    await this.applyDiffLanguage(
      left,
      right,
      this.getLanguageForPath(filePath)
    );
    await vscode.commands.executeCommand(
      'vscode.diff',
      left,
      right,
      `${label} (${hash.slice(0, 7)})`
    );
  }

  private async applyDiffLanguage(
    left: vscode.Uri,
    right: vscode.Uri,
    language: string | undefined
  ): Promise<void> {
    if (!language) {
      return;
    }
    try {
      const [leftDocument, rightDocument] = await Promise.all([
        vscode.workspace.openTextDocument(left),
        vscode.workspace.openTextDocument(right)
      ]);
      await Promise.all([
        leftDocument.languageId === language
          ? Promise.resolve()
          : vscode.languages.setTextDocumentLanguage(leftDocument, language),
        rightDocument.languageId === language
          ? Promise.resolve()
          : vscode.languages.setTextDocumentLanguage(rightDocument, language)
      ]);
    } catch {
      // 忽略语言设置失败
    }
  }

  private async handleOpenFile(paths: string[]): Promise<void> {
    if (!this.activeRoot) {
      return;
    }
    const safe = this.safeRelativePaths(paths);
    for (const relative of safe) {
      const uri = vscode.Uri.file(path.resolve(this.activeRoot, relative));
      try {
        await vscode.window.showTextDocument(uri, { preview: false });
      } catch {
        // 文件可能已被删除
      }
    }
  }

  private async handleOpenChangeDiff(
    filePath: string,
    staged: boolean,
    untracked: boolean,
    workTreeStatus: string,
    oldPath?: string
  ): Promise<void> {
    if (!this.activeRoot || !filePath) {
      this.notify('warn', this.translate('This action is not available.'));
      return;
    }
    const root = this.activeRoot;
    const paths = oldPath ? [filePath, oldPath] : [filePath];
    if (this.safeRelativePaths(paths).length !== paths.length) {
      this.notify('warn', this.translate('This action is not available.'));
      return;
    }
    const oldRelative = oldPath ?? filePath;
    const empty = this.commitDiffUri(root, 'EMPTY', filePath);
    let left: vscode.Uri;
    let right: vscode.Uri;
    if (untracked) {
      left = empty;
      right = vscode.Uri.file(path.resolve(root, filePath));
    } else if (staged) {
      left = (await this.objectExists(root, 'HEAD', oldRelative))
        ? await this.gitDiffUri(root, 'HEAD', oldRelative)
        : empty;
      right = (await this.objectExists(root, '', filePath))
        ? await this.gitDiffUri(root, '', filePath, ':0')
        : empty;
    } else if (workTreeStatus === 'D') {
      left = await this.workTreeOriginalUri(root, oldRelative);
      right = empty;
    } else {
      left = await this.workTreeOriginalUri(root, oldRelative);
      right = vscode.Uri.file(path.resolve(root, filePath));
    }
    await this.applyDiffLanguage(
      left,
      right,
      this.getLanguageForPath(filePath)
    );
    const scope = untracked
      ? this.translate('Untracked')
      : staged
        ? this.translate('Staged changes')
        : this.translate('Working tree changes');
    const label = oldPath ? `${oldPath} → ${filePath}` : filePath;
    await vscode.commands.executeCommand(
      'vscode.diff',
      left,
      right,
      `${label} (${scope})`,
      { preview: true, preserveFocus: true }
    );
  }

  private commitDiffUri(
    root: string,
    ref: string,
    relativePath: string
  ): vscode.Uri {
    return vscode.Uri.from({
      scheme: COMMIT_DIFF_SCHEME,
      path: `/${relativePath}`,
      query: JSON.stringify({ root, ref, path: relativePath })
    });
  }

  private getBuiltinGitApi(): Promise<BuiltinGitApi | undefined> {
    if (!this.builtinGitApi) {
      // 内置 Git 扩展只对 file:/git: 文档提供行内 blame，因此优先复用它的
      // git: URI；扩展缺失或被禁用时回退到自定义内容方案。
      this.builtinGitApi = (async () => {
        const extension = vscode.extensions.getExtension<{
          getAPI?: (version: number) => BuiltinGitApi;
        }>('vscode.git');
        if (!extension) {
          return undefined;
        }
        const exports = extension.isActive
          ? extension.exports
          : await extension.activate();
        const api = exports?.getAPI?.(1);
        return api && typeof api.getRepository === 'function'
          ? api
          : undefined;
      })().then(
        (api) => api,
        () => undefined
      );
    }
    return this.builtinGitApi;
  }

  private async gitDiffUri(
    root: string,
    ref: string,
    relativePath: string,
    fallbackRef = ref
  ): Promise<vscode.Uri> {
    const api = await this.getBuiltinGitApi();
    if (api) {
      const fileUri = vscode.Uri.file(path.resolve(root, relativePath));
      const repository = api.getRepository(fileUri);
      if (repository) {
        try {
          return repository.toGitUri(fileUri, ref);
        } catch {
          // 回退到自定义内容方案
        }
      }
    }
    return this.commitDiffUri(root, fallbackRef, relativePath);
  }

  private async workTreeOriginalUri(
    root: string,
    relativePath: string
  ): Promise<vscode.Uri> {
    // 内置 git: 的 ~ 表示“暂存区存在该文件时取暂存区内容，否则取 HEAD”，
    // 与 VS Code 源代码管理的工作区对比保持一致。
    const inIndex = await this.objectExists(root, '', relativePath);
    const inHead = inIndex
      ? true
      : await this.objectExists(root, 'HEAD', relativePath);
    if (!inHead && !inIndex) {
      return this.commitDiffUri(root, 'EMPTY', relativePath);
    }
    return this.gitDiffUri(
      root,
      '~',
      relativePath,
      inIndex ? ':0' : 'HEAD'
    );
  }

  private async objectExists(
    root: string,
    ref: string,
    relativePath: string
  ): Promise<boolean> {
    try {
      const service = this.service ?? new GitService(root);
      const spec = ref === '' ? `:${relativePath}` : `${ref}:${relativePath}`;
      const result = await service.run(['cat-file', '-e', spec]);
      return result.exitCode === 0;
    } catch {
      return false;
    }
  }

  private async resolveParentCommit(
    root: string,
    hash: string
  ): Promise<string | undefined> {
    try {
      const service = this.service ?? new GitService(root);
      const result = await service.run(['rev-parse', '--verify', `${hash}^`]);
      const sha = result.stdout.trim();
      return result.exitCode === 0 && /^[0-9a-f]{40}$/i.test(sha)
        ? sha
        : undefined;
    } catch {
      return undefined;
    }
  }

  private async provideCommitDiffContent(uri: vscode.Uri): Promise<string> {
    let data: { root?: string; ref?: string; path?: string };
    try {
      data = JSON.parse(uri.query) as {
        root?: string;
        ref?: string;
        path?: string;
      };
    } catch {
      return '';
    }
    const root = typeof data.root === 'string' ? data.root : '';
    const ref = typeof data.ref === 'string' ? data.ref : '';
    const relative = typeof data.path === 'string' ? data.path : '';
    const knownRef =
      ref === 'HEAD' ||
      ref === ':0' ||
      ref === 'EMPTY' ||
      /^[0-9a-f]{4,40}\^?$/i.test(ref);
    if (!root || !knownRef || !relative) {
      return '';
    }
    if (ref === 'EMPTY') {
      return '';
    }
    if (path.isAbsolute(relative)) {
      return '';
    }
    const resolved = path.resolve(root, relative);
    if (resolved !== root && !resolved.startsWith(root + path.sep)) {
      return '';
    }
    try {
      const service = new GitService(root);
      const spec = ref === ':0' ? `:${relative}` : `${ref}:${relative}`;
      const result = await service.run(['show', spec]);
      if (result.exitCode !== 0) {
        return '';
      }
      return result.stdout.includes('\u0000') ? 'Binary file' : result.stdout;
    } catch {
      return '';
    }
  }

  private safeRelativePaths(paths: string[]): string[] {
    if (!this.activeRoot) {
      return [];
    }
    const root = path.resolve(this.activeRoot);
    return paths.filter((item) => {
      if (!item || path.isAbsolute(item)) {
        return false;
      }
      const resolved = path.resolve(root, item);
      return resolved !== root && resolved.startsWith(root + path.sep);
    });
  }

  private async runQuickGit(title: string, argv: string[][]): Promise<boolean> {
    if (!this.service || argv.length === 0) {
      return false;
    }
    const result = await this.mutex.run(() => this.runOperation(title, argv));
    await this.rescan();
    if (!result.success) {
      this.notify('error', this.translate('Failed: {0}', result.error ?? ''));
    }
    return result.success;
  }

  private async handleCheckoutRemoteBranch(fullName: string): Promise<void> {
    const snapshot = this.snapshot;
    if (!this.service || !snapshot) {
      return;
    }
    const branch = snapshot.branches.find(
      (item) => item.kind === 'remote' && item.fullName === fullName
    );
    if (!branch) {
      this.notify('warn', this.translate('This action is not available.'));
      this.post({ type: 'checkoutRemoteFailed' });
      return;
    }
    const localName =
      branch.remoteBranch ?? branch.name.replace(/^[^/]+\//, '');
    const existing = snapshot.branches.find(
      (item) => item.kind === 'local' && item.name === localName
    );
    const argv = existing
      ? [['switch', existing.name]]
      : [['switch', '-c', localName, '--track', branch.name]];
    await this.runQuickGit(this.translate('Checkout'), argv);
  }

  private async handleStagePaths(paths: string[]): Promise<void> {
    const safe = this.safeRelativePaths(paths);
    if (safe.length === 0) {
      return;
    }
    const changes = new Map(
      (this.snapshot?.changes ?? []).map((change) => [
        change.relativePath,
        change
      ])
    );
    const conflicted = safe
      .map((item) => changes.get(item))
      .filter(
        (change): change is GitChange =>
          change !== undefined && isConflictedChange(change)
      );
    if (conflicted.length > 0) {
      const deleteConflicts = conflicted.filter(isDeleteConflict);
      if (deleteConflicts.length > 0) {
        const keepLabel = this.translate('Keep file');
        const deleteLabel = this.translate('Delete file');
        const question =
          deleteConflicts.length === 1
            ? this.translate(
                '{0} has a delete conflict. Keep stages the current content; Delete removes the file.',
                deleteConflicts[0].relativePath
              )
            : this.translate(
                '{0} files have delete conflicts. Keep stages their current content; Delete removes them.',
                deleteConflicts.length
              );
        const choice = await vscode.window.showWarningMessage(
          question,
          { modal: true },
          keepLabel,
          deleteLabel
        );
        if (choice !== keepLabel && choice !== deleteLabel) {
          return;
        }
        const removePaths =
          choice === deleteLabel
            ? deleteConflicts.map((change) => change.relativePath)
            : [];
        const addPaths = safe.filter((item) => !removePaths.includes(item));
        const argv: string[][] = [];
        if (addPaths.length > 0) {
          argv.push(['add', '--', ...addPaths]);
        }
        if (removePaths.length > 0) {
          argv.push(['rm', '--', ...removePaths]);
        }
        await this.runQuickGit(this.translate('Stage'), argv);
        return;
      }
      const stageLabel = this.translate('Stage');
      const unresolved = conflicted.filter(
        (change) =>
          !isDeleteConflict(change) &&
          this.hasConflictMarkers(change.relativePath)
      );
      if (unresolved.length === 0) {
        await this.runQuickGit(this.translate('Stage'), [
          ['add', '--', ...safe]
        ]);
        return;
      }
      const confirmation = await vscode.window.showWarningMessage(
        unresolved.length === 1
          ? this.translate(
              '{0} still has unresolved conflicts. Mark it as resolved and stage it?',
              unresolved[0].relativePath
            )
          : this.translate(
              '{0} files still have unresolved conflicts. Mark them as resolved and stage them?',
              unresolved.length
            ),
        { modal: true },
        stageLabel
      );
      if (confirmation !== stageLabel) {
        return;
      }
    }
    await this.runQuickGit(this.translate('Stage'), [['add', '--', ...safe]]);
  }

  private hasConflictMarkers(relativePath: string): boolean {
    if (!this.activeRoot) {
      return true;
    }
    let buffer: Buffer;
    try {
      buffer = fs.readFileSync(path.resolve(this.activeRoot, relativePath));
    } catch {
      // 读不到文件时保守处理，仍然提示确认
      return true;
    }
    if (buffer.includes(0)) {
      // 二进制冲突无法通过文本标记判断，仍然提示确认
      return true;
    }
    return buffer
      .toString('utf8')
      .split(/\r?\n/)
      .some(
        (line) =>
          line === '=======' ||
          line.startsWith('<<<<<<< ') ||
          line.startsWith('||||||| ') ||
          line.startsWith('>>>>>>> ')
      );
  }

  private async handleUnstagePaths(paths: string[]): Promise<void> {
    const safe = this.safeRelativePaths(paths);
    if (safe.length === 0) {
      return;
    }
    await this.runQuickGit(this.translate('Unstage'), [
      ['restore', '--staged', '--', ...safe]
    ]);
  }

  private async handleStageAll(): Promise<void> {
    if (!this.snapshot || this.snapshot.changes.length === 0) {
      return;
    }
    await this.handleStagePaths(
      this.snapshot.changes.map((change) => change.relativePath)
    );
  }

  private async handleDiscardAll(): Promise<void> {
    const snapshot = this.snapshot;
    if (!this.service || !snapshot || snapshot.changes.length === 0) {
      return;
    }
    if (!snapshot.hasCommits) {
      this.notify('warn', this.translate('This repository has no commits yet'));
      return;
    }
    if (snapshot.operationState.kind !== 'none') {
      this.notify(
        'warn',
        this.translate('Finish or abort the current operation first')
      );
      return;
    }
    const tracked = snapshot.changes.filter((change) => !change.untracked).length;
    const untracked = snapshot.changes.filter((change) => change.untracked).length;
    const label = this.translate('Discard all');
    const confirmation = await vscode.window.showWarningMessage(
      this.translate(
        'Discard all changes? {0} tracked files will be reset to HEAD and {1} untracked files will be deleted.',
        tracked,
        untracked
      ),
      { modal: true },
      label
    );
    if (confirmation !== label) {
      return;
    }
    const argv: string[][] = [['reset', '--hard', 'HEAD']];
    if (untracked > 0) {
      argv.push(['clean', '-fd']);
    }
    await this.runQuickGit(this.translate('Discard all changes'), argv);
  }

  private async handleIgnorePath(
    relativePath: string,
    directory: boolean
  ): Promise<void> {
    if (!this.activeRoot) {
      return;
    }
    const safe = this.safeRelativePaths([relativePath]);
    if (safe.length === 0) {
      return;
    }
    const clean = safe[0].replace(/\\/g, '/').replace(/\/+$/g, '');
    if (!clean) {
      return;
    }
    const target = directory ? `${clean}/` : clean;
    const escaped =
      target.startsWith('#') || target.startsWith('!') ? `\\${target}` : target;
    const entry = `/${escaped}`;
    const ignoreFile = path.join(this.activeRoot, '.gitignore');
    let current = '';
    try {
      current = fs.readFileSync(ignoreFile, 'utf8');
    } catch {
      current = '';
    }
    const present = current
      .split(/\r?\n/)
      .some((line) => line.trim() === entry);
    if (present) {
      this.notify('info', this.translate('Already ignored: {0}', entry));
      return;
    }
    const prefix = current.length > 0 && !/\r?\n$/.test(current) ? '\n' : '';
    fs.writeFileSync(ignoreFile, `${current}${prefix}${entry}\n`, 'utf8');
    this.notify('info', this.translate('Added to .gitignore: {0}', entry));
    await this.refreshNow();
  }

  private async handleRevertCommit(hash: string): Promise<void> {
    if (!this.service || !/^[0-9a-f]{4,40}$/i.test(hash)) {
      return;
    }
    if (this.snapshot?.operationState.kind !== 'none') {
      this.notify(
        'warn',
        this.translate('Finish or abort the current operation first')
      );
      return;
    }
    const info = await this.service.run([
      'rev-list',
      '--parents',
      '-n',
      '1',
      hash
    ]);
    if (info.exitCode !== 0) {
      this.notify(
        'error',
        this.translate('Failed: {0}', info.stderr.trim())
      );
      return;
    }
    const [sha, ...parents] = info.stdout.trim().split(/\s+/);
    if (!sha) {
      return;
    }
    if (parents.length > 1) {
      this.notify('warn', this.translate('Cannot revert a merge commit'));
      return;
    }
    const label = this.translate('Revert');
    const confirmation = await vscode.window.showWarningMessage(
      this.translate(
        'Revert commit {0}? A new commit will be created.',
        sha.slice(0, 7)
      ),
      { modal: true },
      label
    );
    if (confirmation !== label) {
      return;
    }
    await this.runQuickGit(this.translate('Revert commit'), [
      ['revert', '--no-edit', sha]
    ]);
  }

  private async handleRevertCommitFile(
    hash: string,
    relativePath: string,
    oldPath: string | undefined,
    status: string
  ): Promise<void> {
    if (!this.service || !/^[0-9a-f]{4,40}$/i.test(hash)) {
      return;
    }
    if (this.snapshot?.operationState.kind !== 'none') {
      this.notify(
        'warn',
        this.translate('Finish or abort the current operation first')
      );
      return;
    }
    const safe = this.safeRelativePaths(
      oldPath ? [relativePath, oldPath] : [relativePath]
    );
    if (safe.length === 0) {
      return;
    }
    const parent = await this.service.run([
      'rev-parse',
      '--verify',
      `${hash}^`
    ]);
    if (parent.exitCode !== 0) {
      this.notify(
        'warn',
        this.translate('The first commit has no parent to revert to.')
      );
      return;
    }
    const normalizedPath = relativePath.replace(/\\/g, '/');
    const normalizedOld = oldPath ? oldPath.replace(/\\/g, '/') : undefined;
    const letter = (status[0] ?? 'M').toUpperCase();
    const removesFile =
      letter === 'A' || letter === 'C' || (letter === 'R' && Boolean(normalizedOld));
    const argv: string[][] = [];
    if (letter === 'R' && normalizedOld) {
      argv.push(['checkout', `${hash}^`, '--', normalizedOld]);
      argv.push(['rm', '-f', '--', normalizedPath]);
    } else if (letter === 'A' || letter === 'C') {
      argv.push(['rm', '-f', '--', normalizedPath]);
    } else {
      argv.push(['checkout', `${hash}^`, '--', normalizedPath]);
    }
    const name = normalizedPath.split('/').pop() ?? normalizedPath;
    const short = hash.slice(0, 7);
    const question = removesFile
      ? this.translate(
          'Revert the changes to {0} introduced by commit {1}? The file will be removed from the working tree; local changes to this file will be lost.',
          name,
          short
        )
      : this.translate(
          'Revert the changes to {0} introduced by commit {1}? The file will be restored and staged; local changes to this file will be lost.',
          name,
          short
        );
    const label = this.translate('Revert');
    const confirmation = await vscode.window.showWarningMessage(
      question,
      { modal: true },
      label
    );
    if (confirmation !== label) {
      return;
    }
    await this.runQuickGit(this.translate('Revert file changes'), argv);
  }

  private async handleUndoLastCommit(): Promise<void> {
    if (!this.service || !this.snapshot?.hasCommits) {
      return;
    }
    if (this.snapshot.operationState.kind !== 'none') {
      this.notify(
        'warn',
        this.translate('Finish or abort the current operation first')
      );
      return;
    }
    const parent = await this.service.run([
      'rev-parse',
      '--verify',
      'HEAD~1'
    ]);
    if (parent.exitCode !== 0) {
      this.notify(
        'warn',
        this.translate('There is no earlier commit to undo.')
      );
      return;
    }
    const label = this.translate('Undo last commit');
    const confirmation = await vscode.window.showWarningMessage(
      this.translate(
        'Undo the last commit? Its changes will return to the current changes.'
      ),
      { modal: true },
      label
    );
    if (confirmation !== label) {
      return;
    }
    await this.runQuickGit(label, [['reset', '--soft', 'HEAD~1']]);
  }

  private async handleDiscardPaths(
    paths: string[],
    untracked: boolean
  ): Promise<void> {
    const safe = this.safeRelativePaths(paths);
    if (safe.length === 0) {
      return;
    }
    const name = safe.length === 1 ? path.basename(safe[0]) : String(safe.length);
    const discardLabel = this.translate('Discard');
    const confirmation = await vscode.window.showWarningMessage(
      this.translate('Discard changes to {0}?', name),
      { modal: true },
      discardLabel
    );
    if (confirmation !== discardLabel) {
      return;
    }
    const argv = untracked
      ? ['clean', '-f', '--', ...safe]
      : ['restore', '--staged', '--worktree', '--', ...safe];
    await this.runQuickGit(this.translate('Discard changes'), [argv]);
  }

  private async handleCommitChanges(message: string): Promise<void> {
    const trimmed = message.trim();
    if (!trimmed) {
      return;
    }
    await this.runQuickGit(this.translate('Commit'), [['commit', '-m', trimmed]]);
  }

  private async handleGenerateCommitMessage(requestId: number): Promise<void> {
    if (!this.service || !this.snapshot) {
      this.post({
        type: 'commitMessage',
        requestId,
        error: this.translate('This action is not available.')
      });
      return;
    }
    const staged = this.snapshot.changes.filter(
      (change) => change.staged && !change.untracked && !isConflictedChange(change)
    );
    // 没有暂存内容时，与 VS Code 原生一致：按工作区改动生成
    const changes =
      staged.length > 0
        ? staged
        : this.snapshot.changes.filter((change) => !isConflictedChange(change));
    if (changes.length === 0) {
      this.post({
        type: 'commitMessage',
        requestId,
        error: this.translate('No changes')
      });
      return;
    }
    const cached = await this.service.run(['diff', '--cached', '--no-color']);
    if (cached.exitCode !== 0) {
      this.post({
        type: 'commitMessage',
        requestId,
        error: this.translate('Failed: {0}', cached.stderr.trim())
      });
      return;
    }
    let diffText = cached.stdout;
    if (staged.length === 0) {
      const working = await this.service.run(['diff', '--no-color']);
      if (working.exitCode !== 0) {
        this.post({
          type: 'commitMessage',
          requestId,
          error: this.translate('Failed: {0}', working.stderr.trim())
        });
        return;
      }
      diffText += working.stdout;
    }
    let message: string | undefined;
    try {
      message = await this.generateCommitMessageWithModel(changes, diffText);
    } catch {
      message = undefined;
    }
    this.post({
      type: 'commitMessage',
      requestId,
      message: message ?? fallbackCommitMessage(changes)
    });
  }

  private async generateCommitMessageWithModel(
    changes: GitChange[],
    diff: string
  ): Promise<string | undefined> {
    const models = await vscode.lm.selectChatModels({ vendor: 'copilot' });
    const available =
      models.length > 0 ? models : await vscode.lm.selectChatModels();
    const model = available[0];
    if (!model) {
      return undefined;
    }
    const source = new vscode.CancellationTokenSource();
    const timer = setTimeout(() => source.cancel(), 20000);
    try {
      const response = await model.sendRequest(
        [
          vscode.LanguageModelChatMessage.User(
            buildCommitMessagePrompt(changes, diff)
          )
        ],
        {},
        source.token
      );
      let text = '';
      for await (const fragment of response.text) {
        text += fragment;
      }
      return normalizeCommitMessage(text);
    } finally {
      clearTimeout(timer);
      source.dispose();
    }
  }

  private async handleAbort(kind: OperationKind): Promise<void> {
    if (!this.snapshot || !this.service) {
      return;
    }
    if (kind === 'none' || this.snapshot.operationState.kind !== kind) {
      this.notify('warn', this.translate('This action is not available.'));
      return;
    }
    const confirm = await vscode.window.showWarningMessage(
      this.translate('Aborting will discard the current operation state.'),
      { modal: true },
      this.translate('Abort')
    );
    if (confirm !== this.translate('Abort')) {
      return;
    }
    const args =
      kind === 'merge'
        ? ['merge', '--abort']
        : kind === 'rebase'
          ? ['rebase', '--abort']
          : ['cherry-pick', '--abort'];
    const title =
      kind === 'merge'
        ? this.translate('Abort merge')
        : kind === 'rebase'
          ? this.translate('Abort rebase')
          : this.translate('Abort cherry-pick');
    const result = await this.mutex.run(() => this.runOperation(title, [args]));
    await this.rescan();
    if (!result.success) {
      this.notify('error', this.translate('Failed: {0}', result.error ?? ''));
    }
  }

  private mergeRequestError(
    kind: string | undefined,
    provider: string,
    detail: string | undefined,
    creating: boolean
  ): string {
    switch (kind) {
      case 'no-remote':
        return this.translate('No Git remote is configured.');
      case 'unsupported':
        return this.translate(
          'Merge requests are only supported for GitHub, GitLab and Bitbucket remotes.'
        );
      case 'missing-cli':
        return provider === 'gitlab'
          ? this.translate(
              'Install GitLab CLI (glab) to manage merge requests from here.'
            )
          : this.translate(
              'Install GitHub CLI (gh) to manage merge requests from here.'
            );
      default:
        if (detail) {
          return this.translate('Failed: {0}', detail);
        }
        return this.translate(
          creating
            ? 'Failed to create the merge request.'
            : 'Failed to load merge requests.'
        );
    }
  }

  private async handleGetMergeRequests(
    requestId: number,
    limit: number
  ): Promise<void> {
    if (!this.service) {
      this.post({
        type: 'mergeRequests',
        requestId,
        provider: 'unknown',
        items: [],
        hasMore: false,
        error: this.translate('No Git remote is configured.')
      });
      return;
    }
    const result = await listMergeRequests(this.service, limit);
    this.post({
      type: 'mergeRequests',
      requestId,
      provider: result.provider,
      items: result.items,
      hasMore: Boolean(result.hasMore),
      viewer: result.viewer,
      error: result.error
        ? this.mergeRequestError(result.error, result.provider, result.detail, false)
        : undefined
    });
  }

  private async resolveLocalRef(name: string): Promise<string | undefined> {
    if (!this.service || !name) {
      return undefined;
    }
    const remote = await detectRemoteTarget(this.service);
    const candidates = [
      remote ? `refs/remotes/${remote.remote}/${name}` : '',
      `refs/heads/${name}`,
      name
    ].filter(Boolean);
    for (const ref of candidates) {
      const result = await this.service.run([
        'rev-parse',
        '--verify',
        '--quiet',
        ref
      ]);
      if (result.exitCode === 0) {
        return ref;
      }
    }
    return undefined;
  }

  private async handleGetMergeRequestDiff(
    requestId: number,
    id: string,
    source: string,
    target: string,
    state?: string
  ): Promise<void> {
    const fail = (error: string): void => {
      this.post({
        type: 'mergeRequestDiff',
        requestId,
        id,
        commits: [],
        conflict: 'unknown',
        conflictFiles: [],
        error
      });
    };
    if (!this.service) {
      fail(this.translate('No Git remote is configured.'));
      return;
    }
    if (state === 'merged') {
      const preview = await this.buildMergedPreview(id, target);
      if ('error' in preview) {
        fail(preview.error);
        return;
      }
      this.post({ type: 'mergeRequestDiff', requestId, id, ...preview });
      return;
    }
    const sourceRef = await this.resolveLocalRef(source);
    const targetRef = await this.resolveLocalRef(target);
    if (!sourceRef || !targetRef) {
      fail(
        this.translate(
          'The source or target branch is not available locally. Fetch it first.'
        )
      );
      return;
    }
    try {
      const preview = await buildMergePreview(this.service, sourceRef, targetRef);
      this.post({ type: 'mergeRequestDiff', requestId, id, ...preview });
    } catch (error) {
      fail(
        this.translate(
          'Failed: {0}',
          error instanceof Error ? error.message : String(error)
        )
      );
    }
  }

  private async buildMergedPreview(
    id: string,
    target: string
  ): Promise<MergePreview | { error: string }> {
    if (!this.service) {
      return { error: this.translate('No Git remote is configured.') };
    }
    const missing = this.translate(
      'The merged commit was not found. Fetch the target branch and try again.'
    );
    const sha = await this.findMergedCommit(id, target);
    if (!sha) {
      return { error: missing };
    }
    const info = await this.service.run([
      'show',
      '-s',
      '--format=%H%x00%h%x00%an%x00%ae%x00%at%x00%s',
      sha
    ]);
    if (info.exitCode !== 0) {
      return { error: missing };
    }
    const [fullSha, shortSha, author, email, at, subject] = info.stdout
      .replace(/\n$/, '')
      .split('\u0000');
    const hash = fullSha || sha;
    const files = (await this.scanner?.getCommitFiles(hash)) ?? [];
    return {
      commits: [
        {
          sha: hash,
          shortSha: shortSha || hash.slice(0, 7),
          author: author ?? '',
          email: email ?? '',
          date: Number.parseInt(at ?? '0', 10) || 0,
          subject: subject ?? '',
          files: files.map((file) => ({
            ...file,
            additions: file.additions ?? 0,
            deletions: file.deletions ?? 0
          }))
        }
      ],
      conflict: 'clean',
      conflictFiles: []
    };
  }

  private async findMergedCommit(
    id: string,
    target: string
  ): Promise<string | undefined> {
    if (!this.service) {
      return undefined;
    }
    const search = async (ref: string): Promise<string | undefined> => {
      const result = await this.service!.run([
        'log',
        ref,
        '-i',
        '--fixed-strings',
        '--grep',
        `(#${id})`,
        '--grep',
        `Merge pull request #${id}`,
        '--grep',
        `!${id}`,
        '--format=%H',
        '-n',
        '20'
      ]);
      if (result.exitCode !== 0) {
        return undefined;
      }
      const reference = new RegExp(`[#!]${id}(?!\\d)`);
      for (const sha of result.stdout
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)) {
        const body = await this.service!.run(['log', '-1', '--format=%B', sha]);
        if (body.exitCode === 0 && reference.test(body.stdout)) {
          return sha;
        }
      }
      return undefined;
    };

    const localRef = await this.resolveLocalRef(target);
    if (localRef) {
      const found = await search(localRef);
      if (found) {
        return found;
      }
    }
    const remoteNames = this.snapshot?.remotes ?? [];
    let remote = remoteNames.includes('origin') ? 'origin' : remoteNames[0];
    const localTarget = this.snapshot?.branches.find(
      (branch) => branch.kind === 'local' && branch.name === target
    );
    if (localTarget?.upstream) {
      const upstreamRemote = remoteNames.find((name) =>
        localTarget.upstream?.startsWith(`${name}/`)
      );
      if (upstreamRemote) {
        remote = upstreamRemote;
      }
    }
    if (!remote) {
      return undefined;
    }
    const explicitRemote = remoteNames.find((name) =>
      target.startsWith(`${name}/`)
    );
    const branch = explicitRemote
      ? target.slice(explicitRemote.length + 1)
      : target;
    const fetched = await this.service.run(['fetch', remote, branch]);
    if (fetched.exitCode !== 0) {
      return undefined;
    }
    const remoteRef = await this.resolveLocalRef(`${remote}/${branch}`);
    if (remoteRef) {
      const found = await search(remoteRef);
      if (found) {
        return found;
      }
    }
    return search('FETCH_HEAD');
  }

  private async handleApproveMergeRequest(
    requestId: number,
    id: string
  ): Promise<void> {
    if (!this.service) {
      this.post({
        type: 'mergeRequestApproved',
        requestId,
        id,
        ok: false,
        error: this.translate('No Git remote is configured.')
      });
      return;
    }
    const result = await approveMergeRequest(this.service, id);
    let error: string | undefined;
    if (!result.ok) {
      if (result.error === 'missing-cli') {
        error = this.mergeRequestError(
          'missing-cli',
          result.provider,
          undefined,
          false
        );
      } else if (result.error === 'no-remote') {
        error = this.translate('No Git remote is configured.');
      } else if (result.detail) {
        error = this.translate('Failed: {0}', result.detail);
      } else {
        error = this.translate('Failed to approve the merge request.');
      }
    }
    this.post({
      type: 'mergeRequestApproved',
      requestId,
      id,
      ok: result.ok,
      error
    });
  }

  private async handleMergeMergeRequest(
    requestId: number,
    id: string,
    deleteSourceBranch: boolean,
    squash: boolean
  ): Promise<void> {
    if (!this.service) {
      this.post({
        type: 'mergeRequestMerged',
        requestId,
        id,
        ok: false,
        error: this.translate('No Git remote is configured.')
      });
      return;
    }
    const result = await mergeMergeRequest(this.service, id, {
      deleteSourceBranch,
      squash
    });
    let error: string | undefined;
    if (!result.ok) {
      if (result.error === 'missing-cli') {
        error = this.mergeRequestError(
          'missing-cli',
          result.provider,
          undefined,
          false
        );
      } else if (result.error === 'no-remote') {
        error = this.translate('No Git remote is configured.');
      } else if (result.detail) {
        error = this.translate('Failed: {0}', result.detail);
      } else {
        error = this.translate('Failed to merge the merge request.');
      }
    }
    this.post({
      type: 'mergeRequestMerged',
      requestId,
      id,
      ok: result.ok,
      error
    });
  }

  private pinsUri(): vscode.Uri {
    return vscode.Uri.joinPath(this.context.globalStorageUri, PINS_FILE);
  }

  private async loadPins(): Promise<void> {
    try {
      const raw = await vscode.workspace.fs.readFile(this.pinsUri());
      const parsed = JSON.parse(Buffer.from(raw).toString('utf8')) as
        | Partial<PinStore>
        | undefined;
      this.pins = {
        branches: sanitizePinMap(parsed?.branches),
        members: sanitizePinMap(parsed?.members),
        mergeRequestSources: sanitizePinMap(parsed?.mergeRequestSources)
      };
      return;
    } catch {
      // 全局存储中还没有置顶文件，迁移旧版本保存在 workspaceState 的数据
    }
    this.pins = {
      branches: sanitizePinMap(
        this.context.workspaceState.get<Record<string, string[]>>(
          PINNED_BRANCHES_KEY
        )
      ),
      members: sanitizePinMap(
        this.context.workspaceState.get<Record<string, string[]>>(
          PINNED_MEMBERS_KEY
        )
      ),
      mergeRequestSources: sanitizePinMap(
        this.context.workspaceState.get<Record<string, string[]>>(
          PINNED_MR_SOURCES_KEY
        )
      )
    };
    await this.savePins();
  }

  private async savePins(): Promise<void> {
    try {
      await vscode.workspace.fs.createDirectory(this.context.globalStorageUri);
      await vscode.workspace.fs.writeFile(
        this.pinsUri(),
        Buffer.from(`${JSON.stringify(this.pins, null, 2)}\n`, 'utf8')
      );
    } catch (error) {
      getOutput().appendLine(
        `[warn] Failed to save pinned items: ${this.errorText(error)}`
      );
    }
  }

  private getPinnedMembers(): string[] {
    const root = this.activeRoot;
    if (!root) {
      return [];
    }
    const list = this.pins.members[root];
    return Array.isArray(list)
      ? list.filter((username) => typeof username === 'string' && username.length > 0)
      : [];
  }

  private async setPinnedMembers(usernames: string[]): Promise<void> {
    const root = this.activeRoot;
    if (!root) {
      return;
    }
    const clean = this.cleanPins(usernames);
    if (clean.length > 0) {
      this.pins.members[root] = clean;
    } else {
      delete this.pins.members[root];
    }
    await this.savePins();
  }

  private getPinnedBranches(): string[] {
    const root = this.activeRoot;
    if (!root) {
      return [];
    }
    const list = this.pins.branches[root];
    return Array.isArray(list)
      ? list.filter((branch) => typeof branch === 'string' && branch.length > 0)
      : [];
  }

  private async setPinnedBranches(pinned: string[]): Promise<void> {
    const root = this.activeRoot;
    if (!root) {
      return;
    }
    const clean = this.cleanPins(pinned);
    if (clean.length > 0) {
      this.pins.branches[root] = clean;
    } else {
      delete this.pins.branches[root];
    }
    await this.savePins();
  }

  private getPinnedMergeRequestSources(): string[] {
    const root = this.activeRoot;
    if (!root) {
      return [];
    }
    const list = this.pins.mergeRequestSources[root];
    return Array.isArray(list)
      ? list.filter((branch) => typeof branch === 'string' && branch.length > 0)
      : [];
  }

  private async setPinnedMergeRequestSources(pinned: string[]): Promise<void> {
    const root = this.activeRoot;
    if (!root) {
      return;
    }
    const clean = this.cleanPins(pinned);
    if (clean.length > 0) {
      this.pins.mergeRequestSources[root] = clean;
    } else {
      delete this.pins.mergeRequestSources[root];
    }
    await this.savePins();
  }

  private cleanPins(values: string[]): string[] {
    const seen = new Set<string>();
    const clean: string[] = [];
    for (const value of values) {
      if (typeof value !== 'string') {
        continue;
      }
      const trimmed = value.trim();
      if (!trimmed || seen.has(trimmed)) {
        continue;
      }
      seen.add(trimmed);
      clean.push(trimmed);
      if (clean.length >= 50) {
        break;
      }
    }
    return clean;
  }

  private async handleGetProjectMembers(requestId: number): Promise<void> {
    await this.pinsReady;
    const result = this.service
      ? await listProjectMembers(this.service)
      : { provider: 'unknown' as const, items: [], error: 'no-remote' };
    this.post({
      type: 'projectMembers',
      requestId,
      provider: result.provider,
      items: result.items,
      pinned: this.getPinnedMembers(),
      error:
        result.error && result.error !== 'unsupported'
          ? this.mergeRequestError(
              result.error,
              result.provider,
              result.detail,
              false
            )
          : undefined
    });
  }

  private async handleCreateMergeRequest(
    requestId: number,
    selection: Selection,
    draft: MergeRequestDraft
  ): Promise<void> {
    const fail = (message: string): void => {
      this.post({ type: 'mergeRequestCreated', requestId, created: false, error: message });
    };
    if (!this.service || !this.snapshot) {
      fail(this.translate('This action is not available.'));
      return;
    }
    const branches =
      selection.kind === 'branches'
        ? selection.refs
            .map((ref) =>
              this.snapshot!.branches.find((branch) => branch.fullName === ref)
            )
            .filter((branch): branch is BranchRef => Boolean(branch))
        : [];
    const local = branches.find((branch) => branch.kind === 'local');
    const remote = branches.find((branch) => branch.kind === 'remote');
    const source = local?.name;
    const target = remote
      ? remote.remoteBranch ?? remote.name.replace(/^[^/]+\//, '')
      : local?.upstream?.replace(/^[^/]+\//, '');
    if (!source || !target) {
      fail(
        this.translate('Select a local branch and a target branch first.')
      );
      return;
    }
    if (source === target) {
      fail(this.translate('The source and target branches must be different.'));
      return;
    }
    if (!draft.title.trim()) {
      fail(this.translate('The title is empty.'));
      return;
    }
    const result = await createMergeRequest(this.service, source, target, {
      ...draft,
      title: draft.title.trim()
    });
    if (result.created && result.url) {
      this.post({
        type: 'mergeRequestCreated',
        requestId,
        created: true,
        url: result.url
      });
      return;
    }
    if (result.url) {
      const reason = result.error
        ? this.mergeRequestError(result.error, result.provider, result.detail, true)
        : this.translate('Finish creating the merge request in your browser.');
      this.post({
        type: 'mergeRequestCreated',
        requestId,
        created: false,
        url: result.url,
        error: reason
      });
      return;
    }
    fail(
      this.mergeRequestError(result.error, result.provider, result.detail, true)
    );
  }

  private async handleGetMergeRequestPreview(
    requestId: number,
    selection: Selection
  ): Promise<void> {
    const fail = (error: string): void => {
      this.post({
        type: 'mergeRequestPreview',
        requestId,
        commits: [],
        conflict: 'unknown',
        conflictFiles: [],
        error
      });
    };
    if (!this.service || !this.snapshot) {
      fail(this.translate('This action is not available.'));
      return;
    }
    const branches =
      selection.kind === 'branches'
        ? selection.refs
            .map((ref) =>
              this.snapshot!.branches.find((branch) => branch.fullName === ref)
            )
            .filter((branch): branch is BranchRef => Boolean(branch))
        : [];
    const local = branches.find((branch) => branch.kind === 'local');
    const remote = branches.find((branch) => branch.kind === 'remote');
    const sourceName = local?.name;
    const targetName = remote
      ? remote.remoteBranch ?? remote.name.replace(/^[^/]+\//, '')
      : local?.upstream?.replace(/^[^/]+\//, '');
    if (!local || !sourceName || !targetName) {
      fail(
        this.translate('Select a local branch and a target branch first.')
      );
      return;
    }
    const remoteName = remote?.remote ?? defaultRemote(this.snapshot);
    const tracked = remoteName
      ? this.snapshot.branches.find(
          (branch) =>
            branch.kind === 'remote' &&
            branch.remote === remoteName &&
            branch.remoteBranch === sourceName
        )
      : undefined;
    const sourceRef = tracked?.fullName ?? local.fullName;
    const targetRef =
      remote?.fullName ??
      this.snapshot.branches.find(
        (branch) =>
          branch.kind === 'remote' && branch.name === local.upstream
      )?.fullName ??
      local.upstream;
    if (!targetRef) {
      fail(
        this.translate('Select a local branch and a target branch first.')
      );
      return;
    }
    try {
      const preview = await buildMergePreview(this.service, sourceRef, targetRef);
      this.post({ type: 'mergeRequestPreview', requestId, ...preview });
    } catch (error) {
      fail(
        this.translate(
          'Failed: {0}',
          error instanceof Error ? error.message : String(error)
        )
      );
    }
  }

  private loadCommandLog(): RunLog[] {
    const stored = this.context.workspaceState.get<RunLog[]>(
      COMMAND_LOG_KEY,
      []
    );
    if (!Array.isArray(stored)) {
      return [];
    }
    const valid: RunLog[] = [];
    for (const entry of stored) {
      if (
        !entry ||
        typeof entry.runId !== 'string' ||
        typeof entry.title !== 'string' ||
        !Array.isArray(entry.commands)
      ) {
        continue;
      }
      const commands = entry.commands
        .filter(
          (command) =>
            command &&
            typeof command.command === 'string' &&
            typeof command.stdout === 'string' &&
            typeof command.stderr === 'string'
        )
        .map((command) => ({
          command: command.command,
          stdout: command.stdout,
          stderr: command.stderr,
          exitCode: Number(command.exitCode) || 0,
          durationMs: Number(command.durationMs) || 0
        }));
      valid.push({
        runId: entry.runId,
        title: entry.title,
        commands,
        // 中断（扩展升级、窗口重载）时残留的 running 记录不再显示为进行中
        status: entry.status === 'running' ? 'failed' : entry.status,
        error: entry.error,
        startedAt: Number(entry.startedAt) || 0
      });
      if (valid.length >= COMMAND_LOG_LIMIT) {
        break;
      }
    }
    return valid;
  }

  private scheduleCommandLogSave(): void {
    if (this.commandLogTimer) {
      return;
    }
    this.commandLogTimer = setTimeout(() => {
      this.commandLogTimer = undefined;
      this.saveCommandLog();
    }, 300);
  }

  private flushCommandLogSave(): void {
    if (!this.commandLogTimer) {
      return;
    }
    clearTimeout(this.commandLogTimer);
    this.commandLogTimer = undefined;
    this.saveCommandLog();
  }

  private saveCommandLog(): void {
    const stored = this.runLog.slice(0, COMMAND_LOG_LIMIT).map((run) => ({
      ...run,
      commands: run.commands.map((command) => ({
        ...command,
        stdout: truncateCommandOutput(command.stdout),
        stderr: truncateCommandOutput(command.stderr)
      }))
    }));
    void this.context.workspaceState.update(COMMAND_LOG_KEY, stored);
  }

  private clearCommandLog(): void {
    this.runLog = [];
    if (this.commandLogTimer) {
      clearTimeout(this.commandLogTimer);
      this.commandLogTimer = undefined;
    }
    void this.context.workspaceState.update(COMMAND_LOG_KEY, []);
  }

  private recordRunStart(run: RunLog): void {
    this.runLog.unshift(run);
    if (this.runLog.length > COMMAND_LOG_LIMIT) {
      this.runLog.length = COMMAND_LOG_LIMIT;
    }
    this.scheduleCommandLogSave();
  }

  private recordRunCommand(runId: string, command: CommandLog): void {
    const run = this.runLog.find((entry) => entry.runId === runId);
    if (!run) {
      return;
    }
    run.commands.push(command);
    this.scheduleCommandLogSave();
  }

  private recordRunEnd(
    runId: string,
    status: 'success' | 'failed',
    error?: string
  ): void {
    const run = this.runLog.find((entry) => entry.runId === runId);
    if (!run) {
      return;
    }
    run.status = status;
    run.error = error;
    this.scheduleCommandLogSave();
    this.flushCommandLogSave();
  }

  private async runOperation(
    title: string,
    argv: string[][],
    options: { retryOnRefLock?: boolean } = {}
  ): Promise<{
    success: boolean;
    error?: string;
    command?: string;
    detail?: string;
    output?: string;
    conflict?: boolean;
  }> {
    if (!this.service) {
      return { success: false, error: this.translate('This action is not available.') };
    }
    const runId = randomUUID();
    this.running = true;
    const run: RunLog = {
      runId,
      title,
      commands: [],
      status: 'running',
      startedAt: Date.now()
    };
    this.post({ type: 'runStarted', run });
    this.recordRunStart(run);
    const output = getOutput();
    output.appendLine('');
    output.appendLine(`> ${title}`);

    const chunks: string[] = [];
    let result!: RunCommandsResult;
    const attempts = options.retryOnRefLock ? 3 : 1;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      result = await runCommands(this.service, argv, (log) => {
        this.post({ type: 'runCommandFinished', runId, command: log });
        this.recordRunCommand(runId, log);
        output.appendLine(`$ ${log.command}`);
        if (log.stdout.trim()) {
          output.appendLine(log.stdout.trimEnd());
        }
        if (log.stderr.trim()) {
          output.appendLine(log.stderr.trimEnd());
        }
        output.appendLine(`exit ${log.exitCode} · ${log.durationMs}ms`);
        chunks.push(log.stdout, log.stderr);
      });
      const transient =
        !result.success &&
        isRefLockError(`${result.error ?? ''}\n${result.detail ?? ''}`);
      if (!transient || attempt >= attempts) {
        break;
      }
      output.appendLine(
        `ref lock busy, retrying (${attempt + 1}/${attempts})…`
      );
      await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
    }

    const hint = result.success
      ? undefined
      : describeGitFailure(
          `${result.detail ?? ''}\n${result.error ?? ''}`,
          this.translate
        );
    const error = hint ?? result.error;
    const operationState = await detectOperationState(this.service);
    const conflict =
      !result.success &&
      operationState.conflictedFiles.length > 0 &&
      isConflictFailure(`${result.detail ?? ''}\n${result.error ?? ''}`);
    this.running = false;
    this.post({
      type: 'runFinished',
      runId,
      title,
      status: result.success ? 'success' : 'failed',
      error,
      command: result.command,
      detail: result.detail,
      operationState,
      conflict
    });
    this.recordRunEnd(runId, result.success ? 'success' : 'failed', error);
    return {
      ...result,
      error,
      output: chunks.join('\n').slice(0, 20000),
      conflict
    };
  }

  private getHtml(webview: vscode.Webview): string {
    const distRoot = vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview');
    const indexUri = vscode.Uri.joinPath(distRoot, 'index.html');
    let html: string;
    try {
      html = fs.readFileSync(indexUri.fsPath, 'utf8');
    } catch {
      return `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="font-family: var(--vscode-font-family); padding: 24px;">Webview assets not found. Run the build first.</body></html>`;
    }
    const nonce = randomUUID().replace(/-/g, '');
    const baseUri = webview.asWebviewUri(distRoot).toString();
    html = html.replace(/(src|href)="\.\/([^"]+)"/g, (_match, attr: string, rel: string) => {
      return `${attr}="${baseUri}/${rel}"`;
    });
    const csp =
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; ` +
      `img-src ${webview.cspSource} data:; ` +
      `style-src ${webview.cspSource} 'unsafe-inline'; ` +
      `font-src ${webview.cspSource}; ` +
      `script-src 'nonce-${nonce}' ${webview.cspSource};">`;
    html = html.replace('<head>', `<head>\n  ${csp}`);
    html = html.replace(/<script /g, `<script nonce="${nonce}" `);
    return html;
  }
}

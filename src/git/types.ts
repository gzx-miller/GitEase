export type RefKind = 'local' | 'remote';

export interface RemoteRisk {
  kind: 'rewound' | 'rewritten';
  remoteRef: string;
  previousTip: string;
  currentTip: string;
  removedCount: number;
  localRemovedCount: number;
  localContainsRemoved: boolean;
  detectedAt: number;
}

export interface BranchRef {
  name: string;
  fullName: string;
  kind: RefKind;
  remote?: string;
  remoteBranch?: string;
  upstream?: string;
  head: boolean;
  sha: string;
  commitDate: number;
  subject: string;
  ahead: number;
  behind: number;
  remoteRisk?: RemoteRisk;
}

export interface StashRef {
  index: number;
  ref: string;
  sha: string;
  message: string;
  rawSubject: string;
  date: number;
  baseSha: string;
  branchName?: string;
  linkedBranch?: string;
  stat?: StashFileStat;
}

export interface GitChange {
  path: string;
  relativePath: string;
  indexStatus: string;
  workTreeStatus: string;
  staged: boolean;
  untracked: boolean;
  oldPath?: string;
}

export interface TagRemoteInfo {
  exists: boolean;
  sha?: string;
  unknown?: boolean;
}

export type TagRemoteStatus = Record<string, TagRemoteInfo>;

export interface TagRef {
  name: string;
  sha: string;
  annotated: boolean;
  subject: string;
  date: number;
  remoteStatus?: TagRemoteStatus;
}

export type OperationKind = 'merge' | 'rebase' | 'cherry-pick' | 'none';

export interface OperationState {
  kind: OperationKind;
  conflictedFiles: string[];
  message?: string;
}

export interface RepoSnapshot {
  root: string;
  name: string;
  currentBranch: string | null;
  detachedSha?: string;
  branches: BranchRef[];
  stashes: StashRef[];
  tags: TagRef[];
  changes: GitChange[];
  remotes: string[];
  operationState: OperationState;
  userEmail: string | null;
  gitVersion: string;
  hasCommits: boolean;
  dirty: boolean;
  dirtyFiles: number;
  reflog?: ReflogEntry[];
}

export interface ReflogEntry {
  index: number;
  selector: string;
  sha: string;
  action: string;
  message: string;
  date: number;
}

export interface RepoInfo {
  root: string;
  name: string;
}

export type Selection =
  | { kind: 'branches'; refs: string[] }
  | { kind: 'stash'; stashRef: string }
  | { kind: 'commits'; shas: string[] }
  | { kind: 'tag'; tagName: string };

export type ActionType =
  | 'createBranch'
  | 'checkout'
  | 'pull'
  | 'push'
  | 'publishBranch'
  | 'forcePush'
  | 'sync'
  | 'merge'
  | 'reset'
  | 'deleteBranch'
  | 'renameBranch'
  | 'mergeRequest'
  | 'createTag'
  | 'stashApply'
  | 'stashPop'
  | 'stashDrop'
  | 'cherryPick'
  | 'pushTag'
  | 'deleteTag'
  | 'deleteRemoteTag';

export type ResetMode = 'soft' | 'mixed' | 'hard';

export type RiskLevel = 'none' | 'info' | 'warning' | 'destructive';

export interface CommitSample {
  sha: string;
  subject: string;
}

export interface CommitSampleSet {
  count: number;
  samples: CommitSample[];
}

export interface ActionRisk {
  level: RiskLevel;
  reasons: string[];
  remoteRisk?: RemoteRisk;
  lostCommits?: CommitSampleSet;
  restoredCommits?: CommitSampleSet;
  dirtyFiles?: number;
  // 当前分支的上游不是同源远端上的同名分支，重置后可能导致难以预料的合并
  upstreamMismatch?: { branch: string; upstream: string };
  requiresAcknowledge: boolean;
  acknowledgeText?: string;
}

export type ActionGroup = 'common' | 'change' | 'manage' | 'stash' | 'commit' | 'tag';

export type ActionDialog =
  | 'create'
  | 'reset'
  | 'rename'
  | 'delete'
  | 'mergeRequest'
  | 'tag'
  | null;

export interface ActionState {
  type: ActionType;
  group: ActionGroup;
  label: string;
  enabled: boolean;
  summary: string;
  detail: string;
  warnings: string[];
  commands: string[];
  risk: ActionRisk;
  dialog: ActionDialog;
}

export interface PreparedAction {
  planId: string;
  type: ActionType;
  kind: Selection['kind'];
  title: string;
  summary: string;
  commands: string[];
  risk: ActionRisk;
  fingerprint: {
    refs: Record<string, string>;
    head?: string;
  };
  expiresAt: number;
}

export interface ActionOptions {
  name?: string;
  resetMode?: ResetMode;
  forceDelete?: boolean;
  message?: string;
  includeUntracked?: boolean;
  annotated?: boolean;
  tagMessage?: string;
  remote?: string;
  deleteTarget?: 'local' | 'remote';
  target?: string;
  paths?: string[];
}

export type MergeRequestProvider = 'github' | 'gitlab' | 'bitbucket' | 'unknown';

export interface MergeRequestSummary {
  id: string;
  title: string;
  state: string;
  url: string;
  source: string;
  target: string;
  updatedAt?: number;
  author?: string;
  reviewers?: string[];
}

export interface MergeRequestDraft {
  title: string;
  description: string;
  assignee?: string;
  reviewer?: string;
}

export interface MergeRequestResult {
  provider: MergeRequestProvider;
  url?: string;
  created: boolean;
  error?: string;
  detail?: string;
}

export interface MergeRequestListResult {
  provider: MergeRequestProvider;
  items: MergeRequestSummary[];
  viewer?: string;
  hasMore?: boolean;
  error?: string;
  detail?: string;
}

export interface MergeRequestActionResult {
  provider: MergeRequestProvider;
  ok: boolean;
  error?: string;
  detail?: string;
}

export interface MergeRequestMergeOptions {
  deleteSourceBranch: boolean;
  squash: boolean;
}

export interface ProjectMember {
  username: string;
  name?: string;
}

export interface ProjectMemberListResult {
  provider: MergeRequestProvider;
  items: ProjectMember[];
  error?: string;
  detail?: string;
}

export interface CommitInfo {
  sha: string;
  shortSha: string;
  author: string;
  email: string;
  date: number;
  subject: string;
}

export interface CommitRefInfo {
  kind: 'local' | 'remote' | 'tag';
  name: string;
}

export interface CommitSummary {
  filesChanged: number;
  additions: number;
  deletions: number;
  refs: CommitRefInfo[];
}

export interface CommitFile {
  status: string;
  path: string;
  oldPath?: string;
  additions?: number;
  deletions?: number;
  binary?: boolean;
}

export interface MergePreviewFile extends CommitFile {
  additions: number;
  deletions: number;
  binary?: boolean;
}

export interface MergePreviewCommit extends CommitInfo {
  files: MergePreviewFile[];
}

export type MergeConflictState = 'clean' | 'conflict' | 'unknown';

export interface MergePreview {
  commits: MergePreviewCommit[];
  conflict: MergeConflictState;
  conflictFiles: string[];
}

export interface StashFileStat {
  files: number;
  insertions: number;
  deletions: number;
}

export interface Config {
  confirmBeforeRun: boolean;
  confirmDestructiveAlways: boolean;
  autoRefresh: boolean;
  commitPageSize: number;
  protectedBranches: string[];
  watchBranches: string[];
}

export interface CommandLog {
  command: string;
  stdout: string;
  stderr: string;
  exitCode: number;
  durationMs: number;
}

export type RunStatus = 'running' | 'success' | 'failed';

export interface RunLog {
  runId: string;
  title: string;
  commands: CommandLog[];
  status: RunStatus;
  error?: string;
  startedAt: number;
}

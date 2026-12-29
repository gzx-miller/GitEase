import type {
  ActionOptions,
  ActionState,
  ActionType,
  CommitFile,
  CommitInfo,
  CommandLog,
  Config,
  CommitSummary,
  MergeRequestDraft,
  MergeRequestProvider,
  MergeRequestSummary,
  MergeConflictState,
  MergePreviewCommit,
  OperationKind,
  OperationState,
  PreparedAction,
  ProjectMember,
  RepoInfo,
  RepoSnapshot,
  RunLog,
  Selection,
  TagRemoteStatus
} from '../git/types';

export interface InitMessage {
  type: 'init';
  snapshot: RepoSnapshot | null;
  config: Config;
  activeRepo: string | null;
  repoList: RepoInfo[];
  pinnedBranches: string[];
  pinnedMergeRequestSources: string[];
  runs: RunLog[];
  locale: string;
  strings: Record<string, string>;
  error?: string;
}

export interface StateMessage {
  type: 'state';
  snapshot: RepoSnapshot;
  repoList: RepoInfo[];
  activeRepo: string | null;
  pinnedBranches: string[];
  pinnedMergeRequestSources: string[];
}

export interface ActionStatesMessage {
  type: 'actionStates';
  requestId: number;
  selection: Selection;
  states: ActionState[];
}

export interface PrepareProgressMessage {
  type: 'prepareProgress';
  requestId: number;
  phase: 'fetch';
}

export interface PreparedActionMessage {
  type: 'preparedAction';
  requestId: number;
  prepared: PreparedAction;
}

export interface PrepareFailedMessage {
  type: 'prepareFailed';
  requestId: number;
  message: string;
}

export interface TagRemoteStatusMessage {
  type: 'tagRemoteStatus';
  requestId: number;
  tagName: string;
  remotes: TagRemoteStatus;
}

export interface RunStartedMessage {
  type: 'runStarted';
  run: RunLog;
}

export interface RunCommandFinishedMessage {
  type: 'runCommandFinished';
  runId: string;
  command: CommandLog;
}

export interface RunFinishedMessage {
  type: 'runFinished';
  runId: string;
  title: string;
  status: 'success' | 'failed';
  error?: string;
  command?: string;
  detail?: string;
  operationState: OperationState;
  conflict?: boolean;
}

export interface CheckoutRemoteFailedMessage {
  type: 'checkoutRemoteFailed';
}

export interface CommitsMessage {
  type: 'commits';
  requestId: number;
  branch: string;
  items: CommitInfo[];
  total: number;
  hasMore: boolean;
  onlyMine: boolean;
  offset: number;
}

export interface CommitFilesMessage {
  type: 'commitFiles';
  requestId: number;
  hash: string;
  items: CommitFile[];
  error?: string;
}

export interface CommitSummaryMessage {
  type: 'commitSummary';
  requestId: number;
  hash: string;
  summary: CommitSummary;
  error?: string;
}

export interface CommitContainmentMessage {
  type: 'commitContainment';
  requestId: number;
  hash: string;
  refs: string[];
  contained: string[];
  error?: string;
}

export interface RevisionInfoMessage {
  type: 'revisionInfo';
  requestId: number;
  ref: string;
  sha?: string;
  subject?: string;
  author?: string;
  date?: number;
  error?: string;
}

export interface NotificationMessage {
  type: 'notification';
  level: 'info' | 'warn' | 'error';
  message: string;
}

export interface RepoChangedMessage {
  type: 'repoChanged';
  snapshot: RepoSnapshot;
}

export interface ConfigChangedMessage {
  type: 'configChanged';
  config: Config;
}

export interface MergeRequestsMessage {
  type: 'mergeRequests';
  requestId: number;
  provider: MergeRequestProvider;
  items: MergeRequestSummary[];
  viewer?: string;
  hasMore: boolean;
  error?: string;
}

export interface MergeRequestDiffMessage {
  type: 'mergeRequestDiff';
  requestId: number;
  id: string;
  commits: MergePreviewCommit[];
  conflict: MergeConflictState;
  conflictFiles: string[];
  error?: string;
}

export interface MergeRequestApprovedMessage {
  type: 'mergeRequestApproved';
  requestId: number;
  id: string;
  ok: boolean;
  error?: string;
}

export interface MergeRequestMergedMessage {
  type: 'mergeRequestMerged';
  requestId: number;
  id: string;
  ok: boolean;
  error?: string;
}

export interface MergeRequestCreatedMessage {
  type: 'mergeRequestCreated';
  requestId: number;
  created: boolean;
  url?: string;
  error?: string;
}

export interface MergeRequestPreviewMessage {
  type: 'mergeRequestPreview';
  requestId: number;
  commits: MergePreviewCommit[];
  conflict: MergeConflictState;
  conflictFiles: string[];
  error?: string;
}

export interface ProjectMembersMessage {
  type: 'projectMembers';
  requestId: number;
  provider: MergeRequestProvider;
  items: ProjectMember[];
  pinned: string[];
  error?: string;
}

export interface CommitMessageMessage {
  type: 'commitMessage';
  requestId: number;
  message?: string;
  error?: string;
}

export type ToWebviewMessage =
  | InitMessage
  | StateMessage
  | ActionStatesMessage
  | PrepareProgressMessage
  | PreparedActionMessage
  | PrepareFailedMessage
  | TagRemoteStatusMessage
  | RunStartedMessage
  | RunCommandFinishedMessage
  | RunFinishedMessage
  | CheckoutRemoteFailedMessage
  | CommitsMessage
  | CommitFilesMessage
  | CommitSummaryMessage
  | CommitContainmentMessage
  | RevisionInfoMessage
  | NotificationMessage
  | RepoChangedMessage
  | ConfigChangedMessage
  | MergeRequestsMessage
  | MergeRequestDiffMessage
  | MergeRequestApprovedMessage
  | MergeRequestMergedMessage
  | MergeRequestCreatedMessage
  | MergeRequestPreviewMessage
  | ProjectMembersMessage
  | CommitMessageMessage;

export type FromWebviewMessage =
  | { type: 'ready' }
  | { type: 'clearCommandLog' }
  | { type: 'refresh' }
  | { type: 'checkoutRemoteBranch'; branch: string }
  | { type: 'selectRepo'; root: string }
  | { type: 'selectionChanged'; requestId: number; selection: Selection }
  | {
      type: 'prepareAction';
      requestId: number;
      selection: Selection;
      actionType: ActionType;
      options?: ActionOptions;
    }
  | { type: 'executePreparedAction'; planId: string }
  | { type: 'cancelPreparedAction'; planId: string }
  | {
      type: 'stashCreate';
      requestId: number;
      message: string;
      includeUntracked: boolean;
      paths?: string[];
    }
  | { type: 'dropStashes'; refs: string[] }
  | {
      type: 'getCommits';
      requestId: number;
      branch: string;
      onlyMine: boolean;
      offset: number;
      query?: string;
    }
  | { type: 'getCommitFiles'; requestId: number; hash: string }
  | { type: 'getCommitSummary'; requestId: number; hash: string }
  | { type: 'getRevisionInfo'; requestId: number; ref: string }
  | {
      type: 'getCommitContainment';
      requestId: number;
      hash: string;
      refs: string[];
    }
  | { type: 'openCommitFile'; hash: string; path: string; oldPath?: string }
  | { type: 'setSetting'; key: 'confirmBeforeRun'; value: boolean }
  | {
      type: 'openChangeDiff';
      path: string;
      oldPath?: string;
      staged: boolean;
      untracked: boolean;
      workTreeStatus: string;
    }
  | { type: 'openFile'; paths: string[] }
  | { type: 'generateCommitMessage'; requestId: number }
  | { type: 'copyText'; text: string }
  | { type: 'stagePaths'; paths: string[] }
  | { type: 'stageAll' }
  | { type: 'unstagePaths'; paths: string[] }
  | { type: 'discardPaths'; paths: string[]; untracked: boolean }
  | { type: 'discardAll' }
  | { type: 'ignorePath'; path: string; directory: boolean }
  | { type: 'commitChanges'; message: string }
  | { type: 'revertCommit'; hash: string }
  | {
      type: 'revertCommitFile';
      hash: string;
      path: string;
      oldPath?: string;
      status: string;
    }
  | { type: 'undoLastCommit' }
  | { type: 'openScmView' }
  | { type: 'openSettings' }
  | { type: 'abortOperation'; kind: OperationKind; requestId: number }
  | { type: 'getMergeRequests'; requestId: number; limit: number }
  | {
      type: 'getMergeRequestDiff';
      requestId: number;
      id: string;
      source: string;
      target: string;
      state?: string;
    }
  | { type: 'approveMergeRequest'; requestId: number; id: string }
  | {
      type: 'mergeMergeRequest';
      requestId: number;
      id: string;
      deleteSourceBranch: boolean;
      squash: boolean;
    }
  | {
      type: 'getMergeRequestPreview';
      requestId: number;
      selection: Selection;
    }
  | {
      type: 'createMergeRequest';
      requestId: number;
      selection: Selection;
      draft: MergeRequestDraft;
    }
  | { type: 'getProjectMembers'; requestId: number }
  | { type: 'setPinnedMembers'; usernames: string[] }
  | { type: 'setPinnedBranches'; pinned: string[] }
  | { type: 'setPinnedMergeRequestSources'; pinned: string[] }
  | { type: 'openExternal'; url: string }
  | { type: 'cancelRun' };

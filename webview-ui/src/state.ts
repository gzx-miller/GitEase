import type {
  ActionOptions,
  ActionState,
  ActionType,
  CommitFile,
  CommitInfo,
  CommitSummary,
  Config,
  MergeConflictState,
  MergePreviewCommit,
  MergeRequestProvider,
  MergeRequestSummary,
  OperationState,
  ProjectMember,
  PreparedAction,
  RepoInfo,
  RepoSnapshot,
  RunLog,
  Selection,
  TagRemoteStatus
} from '../../src/git/types';
import type { ToWebviewMessage } from '../../src/view/messages';
import {
  defaultSelection,
  resolveSelection,
  sanitizePicks,
  type BranchPicks,
  type Direction
} from './selection';

export type DialogKind =
  | 'create'
  | 'reset'
  | 'rename'
  | 'delete'
  | 'mergeRequest'
  | 'tag'
  | 'stashCreate'
  | 'confirm';

export interface SectionState {
  branches: boolean;
  changes: boolean;
  stashes: boolean;
  commits: boolean;
  reflog: boolean;
  mergeRequests: boolean;
  console: boolean;
}

export type SectionKey = keyof SectionState;

const MAX_OPEN_SECTIONS = 2;
const RUN_LOG_LIMIT = 999;
const REMOTE_WRITE_ACTIONS = new Set<ActionType>([
  'push',
  'sync',
  'publishBranch',
  'forcePush',
  'pushTag'
]);

function openSectionWithLimit(
  sections: SectionState,
  order: SectionKey[],
  key: SectionKey
): { sections: SectionState; order: SectionKey[] } {
  if (sections[key]) {
    return { sections, order };
  }
  const nextSections = { ...sections, [key]: true };
  const nextOrder = [...order.filter((item) => item !== key), key];
  while (nextOrder.length > MAX_OPEN_SECTIONS) {
    const oldest = nextOrder.shift();
    if (oldest) {
      nextSections[oldest] = false;
    }
  }
  return { sections: nextSections, order: nextOrder };
}

export interface DialogState {
  kind: DialogKind;
  actionType?: ActionType;
  options: ActionOptions;
  selection?: Selection;
  prepared?: PreparedAction;
}

export interface CommitFilesState {
  items: CommitFile[];
  loading: boolean;
  error?: string;
  requestId: number;
}

export interface CommitSummaryState {
  loading: boolean;
  requestId: number;
  summary?: CommitSummary;
  error?: string;
}

export interface CommitContainmentState {
  loading: boolean;
  requestId: number;
  contained?: string[];
  error?: string;
}

export interface RevisionInfoState {
  loading: boolean;
  requestId: number;
  sha?: string;
  subject?: string;
  author?: string;
  date?: number;
  error?: string;
}

export interface CommitsState {
  items: CommitInfo[];
  total: number;
  branch: string;
  hasMore: boolean;
  loading: boolean;
  onlyMine: boolean;
  query: string;
  requestId: number;
  expanded: string[];
  files: Record<string, CommitFilesState>;
  summaries: Record<string, CommitSummaryState>;
  containment: Record<string, CommitContainmentState>;
}

export interface StashesState {
  expanded: string[];
  files: Record<string, CommitFilesState>;
}

export interface NotificationState {
  id: number;
  level: 'info' | 'warn' | 'error';
  title?: string;
  message: string;
  url?: string;
  linkLabel?: string;
}

export interface FailureState {
  id: string;
  title: string;
  error: string;
  command?: string;
  detail?: string;
}

export type MergeRequestFilter = 'all' | 'open' | 'merged' | 'closed';

export interface MergeRequestDiffState {
  commits: MergePreviewCommit[];
  conflict: MergeConflictState;
  conflictFiles: string[];
  loading: boolean;
  error?: string;
  requestId: number;
}

export interface MergeRequestsState {
  items: MergeRequestSummary[];
  provider: MergeRequestProvider;
  viewer?: string;
  onlyMine: boolean;
  expanded: string[];
  diffs: Record<string, MergeRequestDiffState>;
  approving: string | null;
  merging: string | null;
  reviewing: string | null;
  loading: boolean;
  error?: string;
  requestId: number;
  filter: MergeRequestFilter;
  limit: number;
  hasMore: boolean;
}

export interface ProjectMembersState {
  items: ProjectMember[];
  pinned: string[];
  provider: MergeRequestProvider;
  loading: boolean;
  error?: string;
  requestId: number;
}

export interface MergePreviewState {
  requestId: number;
  loading: boolean;
  commits: MergePreviewCommit[];
  conflict: MergeConflictState;
  conflictFiles: string[];
  error?: string;
}

export interface AppState {
  initialized: boolean;
  snapshot: RepoSnapshot | null;
  repoList: RepoInfo[];
  activeRepo: string | null;
  pinnedBranches: string[];
  pinnedMergeRequestSources: string[];
  config: Config;
  locale: string;
  strings: Record<string, string>;
  error?: string;
  selection: Selection;
  picks: BranchPicks;
  picksAuto: boolean;
  direction: Direction;
  sections: SectionState;
  sectionOrder: SectionKey[];
  commitBranch: string | null;
  states: ActionState[];
  branchStates: ActionState[];
  statesLoading: boolean;
  statesRequestId: number;
  branchStatesRequestId: number;
  dialog: DialogState | null;
  prepared: PreparedAction | null;
  preparing: boolean;
  preparingPhase: 'fetch' | null;
  pendingExecute: PreparedAction | null;
  revisionInfo: Record<string, RevisionInfoState>;
  commits: CommitsState;
  stashes: StashesState;
  mergeRequests: MergeRequestsState;
  projectMembers: ProjectMembersState;
  mergePreview: MergePreviewState;
  mergeRequestSending: boolean;
  runs: RunLog[];
  consoleOpen: boolean;
  notification: NotificationState | null;
  failure: FailureState | null;
  operationState: OperationState;
  busy: boolean;
  tagRemoteStatus: TagRemoteStatus | null;
  refreshToken: number;
}

export const BASELINE_SELECTION: Selection = { kind: 'branches', refs: [] };

const DEFAULT_CONFIG: Config = {
  confirmBeforeRun: true,
  confirmDestructiveAlways: true,
  autoRefresh: true,
  commitPageSize: 100,
  protectedBranches: ['main', 'master'],
  watchBranches: ['master', 'main', 'release']
};

export const initialState: AppState = {
  initialized: false,
  snapshot: null,
  repoList: [],
  activeRepo: null,
  pinnedBranches: [],
  pinnedMergeRequestSources: [],
  config: DEFAULT_CONFIG,
  locale: 'en',
  strings: {},
  selection: BASELINE_SELECTION,
  picks: {},
  picksAuto: true,
  direction: 'remoteToLocal',
  sections: {
    branches: true,
    changes: true,
    stashes: false,
    commits: false,
    reflog: false,
    mergeRequests: false,
    console: false
  },
  sectionOrder: ['branches', 'changes'],
  commitBranch: null,
  states: [],
  branchStates: [],
  statesLoading: false,
  statesRequestId: 0,
  branchStatesRequestId: 0,
  dialog: null,
  prepared: null,
  preparing: false,
  preparingPhase: null,
  pendingExecute: null,
  revisionInfo: {},
  commits: {
    items: [],
    total: 0,
    branch: '',
    hasMore: false,
    loading: false,
    onlyMine: false,
    query: '',
    requestId: 0,
    expanded: [],
    files: {},
    summaries: {},
    containment: {}
  },
  stashes: {
    expanded: [],
    files: {}
  },
  mergeRequests: {
    items: [],
    provider: 'unknown',
    viewer: undefined,
    onlyMine: false,
    expanded: [],
    diffs: {},
    approving: null,
    merging: null,
    reviewing: null,
    loading: false,
    requestId: 0,
    filter: 'all',
    limit: 50,
    hasMore: false
  },
  projectMembers: {
    items: [],
    pinned: [],
    provider: 'unknown',
    loading: false,
    requestId: 0
  },
  mergePreview: {
    requestId: 0,
    loading: false,
    commits: [],
    conflict: 'unknown',
    conflictFiles: []
  },
  mergeRequestSending: false,
  runs: [],
  consoleOpen: false,
  notification: null,
  failure: null,
  operationState: { kind: 'none', conflictedFiles: [] },
  busy: false,
  tagRemoteStatus: null,
  refreshToken: 0
};

function sanitizeSelection(
  selection: Selection,
  snapshot: RepoSnapshot | null
): Selection {
  if (!snapshot) {
    return BASELINE_SELECTION;
  }
  if (selection.kind === 'branches') {
    const refs = selection.refs.filter((fullName) =>
      snapshot.branches.some((branch) => branch.fullName === fullName)
    );
    return refs.length > 0 ? { kind: 'branches', refs } : BASELINE_SELECTION;
  }
  if (selection.kind === 'stash') {
    return snapshot.stashes.some((stash) => stash.ref === selection.stashRef)
      ? selection
      : BASELINE_SELECTION;
  }
  if (selection.kind === 'tag') {
    return snapshot.tags.some((tag) => tag.name === selection.tagName)
      ? selection
      : BASELINE_SELECTION;
  }
  return selection;
}

export type Action =
  | { type: 'init'; message: Extract<ToWebviewMessage, { type: 'init' }> }
  | { type: 'state'; message: Extract<ToWebviewMessage, { type: 'state' }> }
  | { type: 'repoChanged'; message: Extract<ToWebviewMessage, { type: 'repoChanged' }> }
  | { type: 'actionStates'; message: Extract<ToWebviewMessage, { type: 'actionStates' }> }
  | { type: 'select'; selection: Selection }
  | { type: 'picks'; picks: BranchPicks; auto?: boolean }
  | { type: 'pinnedBranches'; pinned: string[] }
  | { type: 'pinnedMergeRequestSources'; pinned: string[] }
  | { type: 'clearPicks' }
  | { type: 'reverseDirection' }
  | { type: 'toggleSection'; section: keyof SectionState }
  | { type: 'openSection'; section: keyof SectionState }
  | { type: 'commitBranch'; branch: string | null }
  | { type: 'restoreBranchSelection' }
  | {
      type: 'statesRequest';
      requestId?: number;
      branchRequestId?: number;
    }
  | { type: 'dialog'; dialog: DialogState }
  | { type: 'dialogOptions'; options: ActionOptions }
  | { type: 'prepareStart' }
  | { type: 'prepareProgress' }
  | { type: 'prepareFailed'; message: string }
  | { type: 'prepared'; prepared: PreparedAction; requestId: number }
  | { type: 'clearPendingExecute' }
  | { type: 'closeDialog' }
  | { type: 'busy'; busy: boolean }
  | {
      type: 'runStarted';
      message: Extract<ToWebviewMessage, { type: 'runStarted' }>;
    }
  | {
      type: 'runCommandFinished';
      message: Extract<ToWebviewMessage, { type: 'runCommandFinished' }>;
    }
  | {
      type: 'runFinished';
      message: Extract<ToWebviewMessage, { type: 'runFinished' }>;
    }
  | {
      type: 'commitsRequest';
      branch: string;
      onlyMine: boolean;
      query: string;
      requestId: number;
      append?: boolean;
    }
  | { type: 'commitQuery'; query: string }
  | { type: 'commits'; message: Extract<ToWebviewMessage, { type: 'commits' }> }
  | { type: 'commitsError' }
  | { type: 'toggleCommitFiles'; sha: string }
  | { type: 'commitFilesRequest'; sha: string; requestId: number }
  | { type: 'toggleStashFiles'; sha: string }
  | { type: 'stashFilesRequest'; sha: string; requestId: number }
  | {
      type: 'commitFiles';
      message: Extract<ToWebviewMessage, { type: 'commitFiles' }>;
    }
  | { type: 'commitSummaryRequest'; sha: string; requestId: number }
  | {
      type: 'commitSummary';
      message: Extract<ToWebviewMessage, { type: 'commitSummary' }>;
    }
  | { type: 'commitContainmentRequest'; key: string; requestId: number }
  | {
      type: 'commitContainment';
      message: Extract<ToWebviewMessage, { type: 'commitContainment' }>;
    }
  | { type: 'revisionInfoRequest'; ref: string; requestId: number }
  | {
      type: 'revisionInfo';
      message: Extract<ToWebviewMessage, { type: 'revisionInfo' }>;
    }
  | { type: 'onlyMine'; value: boolean }
  | { type: 'notification'; message: Extract<ToWebviewMessage, { type: 'notification' }> }
  | {
      type: 'notify';
      level: 'info' | 'warn' | 'error';
      title?: string;
      message: string;
      url?: string;
      linkLabel?: string;
    }
  | { type: 'mergeRequestsRequest'; requestId: number; limit: number }
  | { type: 'mergeRequests'; message: Extract<ToWebviewMessage, { type: 'mergeRequests' }> }
  | { type: 'mergeRequestFilter'; filter: MergeRequestFilter }
  | { type: 'mergeRequestOnlyMine'; value: boolean }
  | { type: 'toggleMergeRequest'; id: string }
  | { type: 'mergeRequestDiffRequest'; id: string; requestId: number }
  | {
      type: 'mergeRequestDiff';
      message: Extract<ToWebviewMessage, { type: 'mergeRequestDiff' }>;
    }
  | { type: 'mergeRequestApproveStart'; id: string }
  | {
      type: 'mergeRequestApproved';
      message: Extract<ToWebviewMessage, { type: 'mergeRequestApproved' }>;
    }
  | { type: 'mergeRequestReview'; id: string | null }
  | { type: 'mergeRequestMergeStart'; id: string }
  | {
      type: 'mergeRequestMerged';
      message: Extract<ToWebviewMessage, { type: 'mergeRequestMerged' }>;
    }
  | { type: 'projectMembersRequest'; requestId: number }
  | {
      type: 'projectMembers';
      message: Extract<ToWebviewMessage, { type: 'projectMembers' }>;
    }
  | { type: 'memberPins'; usernames: string[] }
  | { type: 'mergePreviewRequest'; requestId: number }
  | {
      type: 'mergePreview';
      message: Extract<ToWebviewMessage, { type: 'mergeRequestPreview' }>;
    }
  | { type: 'mergeRequestStart' }
  | { type: 'mergeRequestDone' }
  | { type: 'clearNotification'; id: number }
  | { type: 'dismissFailure' }
  | { type: 'config'; config: Config }
  | {
      type: 'tagStatus';
      message: Extract<ToWebviewMessage, { type: 'tagRemoteStatus' }>;
    }
  | { type: 'toggleConsole' }
  | { type: 'clearLogs' }
  | { type: 'clearSelection' };

function applySnapshot(state: AppState, snapshot: RepoSnapshot): AppState {
  const switched = state.snapshot?.root !== snapshot.root;
  const sanitized = switched ? {} : sanitizePicks(state.picks, snapshot);
  const useDefaults =
    switched ||
    state.picksAuto ||
    (!sanitized.local && !sanitized.remote);
  const picks = useDefaults ? {} : sanitized;
  const picksAuto = useDefaults;
  const selection = switched
    ? state.selection.kind === 'branches'
      ? resolveSelection(snapshot, picks, state.direction)
      : sanitizeSelection(state.selection, snapshot)
    : state.selection.kind === 'branches'
      ? resolveSelection(snapshot, picks, state.direction)
      : sanitizeSelection(state.selection, snapshot);
  const commitBranch =
    !switched &&
    state.commitBranch &&
    snapshot.branches.some(
      (branch) => branch.kind === 'local' && branch.name === state.commitBranch
    )
      ? state.commitBranch
      : null;
  return {
    ...state,
    snapshot,
    activeRepo: snapshot.root,
    error: undefined,
    operationState: snapshot.operationState,
    picks,
    picksAuto,
    selection,
    commitBranch,
    commits: switched
      ? {
          items: [],
          total: 0,
          branch: '',
          hasMore: false,
          loading: false,
          onlyMine: state.commits.onlyMine,
          query: switched ? '' : state.commits.query,
          requestId: state.commits.requestId,
          expanded: [],
          files: {},
          summaries: state.commits.summaries,
          containment: {}
        }
      : state.commits,
    stashes: switched ? { expanded: [], files: {} } : state.stashes,
    mergeRequests: switched
      ? {
          items: [],
          provider: 'unknown',
          viewer: undefined,
          onlyMine: false,
          expanded: [],
          diffs: {},
          approving: null,
          merging: null,
          reviewing: null,
          loading: false,
          requestId: 0,
          filter: 'all',
          limit: 50,
          hasMore: false
        }
      : state.mergeRequests,
    projectMembers: switched
      ? {
          items: [],
          pinned: [],
          provider: 'unknown',
          loading: false,
          requestId: 0
        }
      : state.projectMembers,
    mergeRequestSending: switched ? false : state.mergeRequestSending,
    failure: switched ? null : state.failure
  };
}

export function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'init': {
      const message = action.message;
      const next: AppState = {
        ...state,
        initialized: true,
        snapshot: message.snapshot,
        repoList: message.repoList,
        activeRepo: message.activeRepo,
        pinnedBranches: message.pinnedBranches ?? [],
        pinnedMergeRequestSources: message.pinnedMergeRequestSources ?? [],
        config: message.config,
        runs: message.runs ?? state.runs,
        locale: message.locale,
        strings: message.strings,
        error: message.error,
        operationState: message.snapshot?.operationState ?? { kind: 'none', conflictedFiles: [] }
      };
      const hasPicks = Boolean(state.picks.local || state.picks.remote);
      const picks =
        state.picksAuto || !hasPicks
          ? {}
          : sanitizePicks(state.picks, message.snapshot);
      next.picks = picks;
      next.picksAuto = state.picksAuto || !hasPicks;
      next.selection = sanitizeSelection(
        state.selection.kind === 'branches'
          ? resolveSelection(message.snapshot, picks, state.direction)
          : state.selection,
        message.snapshot
      );
      return next;
    }
    case 'state': {
      const message = action.message;
      return {
        ...applySnapshot(state, message.snapshot),
        repoList: message.repoList,
        activeRepo: message.activeRepo,
        pinnedBranches: message.pinnedBranches ?? [],
        pinnedMergeRequestSources:
          message.pinnedMergeRequestSources ?? []
      };
    }
    case 'repoChanged': {
      return applySnapshot(state, action.message.snapshot);
    }
    case 'actionStates': {
      const isCurrent = action.message.requestId === state.statesRequestId;
      const isBranch =
        action.message.selection.kind === 'branches' &&
        action.message.requestId === state.branchStatesRequestId;
      if (!isCurrent && !isBranch) {
        return state;
      }
      return {
        ...state,
        states: isCurrent ? action.message.states : state.states,
        branchStates: isBranch ? action.message.states : state.branchStates,
        statesLoading: isCurrent ? false : state.statesLoading,
        selection: isCurrent ? action.message.selection : state.selection
      };
    }
    case 'select': {
      const autoOpen =
        action.selection.kind === 'stash'
          ? 'stashes'
          : action.selection.kind === 'commits' || action.selection.kind === 'tag'
            ? 'commits'
            : null;
      const opened = autoOpen
        ? openSectionWithLimit(state.sections, state.sectionOrder, autoOpen)
        : { sections: state.sections, order: state.sectionOrder };
      return {
        ...state,
        selection: action.selection,
        sections: opened.sections,
        sectionOrder: opened.order,
        statesLoading: true,
        tagRemoteStatus: null
      };
    }
    case 'picks': {
      return {
        ...state,
        picks: action.picks,
        picksAuto: action.auto ?? false,
        selection: resolveSelection(
          state.snapshot,
          action.picks,
          state.direction
        ),
        statesLoading: true,
        tagRemoteStatus: null
      };
    }
    case 'reverseDirection': {
      const direction: Direction =
        state.direction === 'remoteToLocal' ? 'localToRemote' : 'remoteToLocal';
      return {
        ...state,
        direction,
        selection: resolveSelection(state.snapshot, state.picks, direction),
        statesLoading: true,
        tagRemoteStatus: null
      };
    }
    case 'pinnedBranches':
      return { ...state, pinnedBranches: action.pinned };
    case 'pinnedMergeRequestSources':
      return {
        ...state,
        pinnedMergeRequestSources: action.pinned
      };
    case 'clearPicks':
      return {
        ...state,
        picks: {},
        picksAuto: true,
        selection: defaultSelection(state.snapshot, state.direction),
        statesLoading: true,
        tagRemoteStatus: null
      };
    case 'toggleSection': {
      if (state.sections[action.section]) {
        return {
          ...state,
          sections: { ...state.sections, [action.section]: false },
          sectionOrder: state.sectionOrder.filter(
            (item) => item !== action.section
          )
        };
      }
      const opened = openSectionWithLimit(
        state.sections,
        state.sectionOrder,
        action.section
      );
      return {
        ...state,
        sections: opened.sections,
        sectionOrder: opened.order
      };
    }
    case 'openSection': {
      const opened = openSectionWithLimit(
        state.sections,
        state.sectionOrder,
        action.section
      );
      if (opened.sections === state.sections) {
        return state;
      }
      return {
        ...state,
        sections: opened.sections,
        sectionOrder: opened.order
      };
    }
    case 'commitBranch':
      return {
        ...state,
        commitBranch: action.branch,
        commits: {
          ...state.commits,
          items: [],
          total: 0,
          hasMore: false,
          loading: true,
          expanded: [],
          files: {}
        }
      };
    case 'restoreBranchSelection':
      return {
        ...state,
        selection: resolveSelection(
          state.snapshot,
          state.picks,
          state.direction
        ),
        statesLoading: true,
        tagRemoteStatus: null
      };
    case 'statesRequest':
      return {
        ...state,
        statesRequestId: action.requestId ?? state.statesRequestId,
        branchStatesRequestId:
          action.branchRequestId ?? state.branchStatesRequestId,
        statesLoading:
          action.requestId !== undefined ? true : state.statesLoading
      };
    case 'dialog':
      return { ...state, dialog: action.dialog };
    case 'dialogOptions':
      return state.dialog
        ? {
            ...state,
            dialog: {
              ...state.dialog,
              options: { ...state.dialog.options, ...action.options }
            }
          }
        : state;
    case 'prepareStart':
      return { ...state, preparing: true, preparingPhase: null };
    case 'prepareProgress':
      return {
        ...state,
        preparing: true,
        preparingPhase: 'fetch',
        dialog: state.dialog
      };
    case 'prepareFailed':
      return { ...state, preparing: false, preparingPhase: null };
    case 'prepared': {
      const prepared = action.prepared;
      const fromDialog = Boolean(
        state.dialog && state.dialog.kind !== 'confirm'
      );
      // 只有存在真实风险（warning / destructive）时才需要确认；例行操作直接执行。
      // 远端被回退/改写时，写远端的操作必须确认并说明情况。
      const remoteWriteRisk =
        Boolean(prepared.risk.remoteRisk) &&
        REMOTE_WRITE_ACTIONS.has(prepared.type);
      const needsConfirm =
        prepared.risk.level === 'destructive'
          ? state.config.confirmDestructiveAlways || state.config.confirmBeforeRun
          : remoteWriteRisk
            ? true
            : prepared.risk.upstreamMismatch
              ? state.config.confirmBeforeRun
              : fromDialog
                ? false
                : prepared.risk.level === 'warning' && state.config.confirmBeforeRun;
      const actionType = prepared.type;
      if (!needsConfirm) {
        return {
          ...state,
          preparing: false,
          preparingPhase: null,
          prepared: null,
          dialog: null,
          pendingExecute: prepared
        };
      }
      return {
        ...state,
        preparing: false,
        preparingPhase: null,
        prepared,
        pendingExecute: null,
        dialog: {
          kind: 'confirm',
          actionType,
          options: state.dialog?.options ?? {},
          prepared
        }
      };
    }
    case 'clearPendingExecute':
      return { ...state, pendingExecute: null, busy: true };
    case 'closeDialog':
      return {
        ...state,
        dialog: null,
        prepared: null,
        preparing: false,
        preparingPhase: null,
        mergePreview: initialState.mergePreview
      };
    case 'busy':
      return { ...state, busy: action.busy };
    case 'runStarted':
      return {
        ...state,
        busy: true,
        runs: [action.message.run, ...state.runs].slice(0, RUN_LOG_LIMIT)
      };
    case 'runCommandFinished':
      return {
        ...state,
        runs: state.runs.map((run) =>
          run.runId === action.message.runId
            ? { ...run, commands: [...run.commands, action.message.command] }
            : run
        )
      };
    case 'runFinished': {
      const message = action.message;
      const failed = message.status === 'failed';
      const conflict = message.conflict === true;
      return {
        ...state,
        busy: false,
        operationState: message.operationState,
        refreshToken: state.refreshToken + 1,
        sections: conflict
          ? { ...state.sections, changes: true }
          : state.sections,
        failure: conflict
          ? null
          : failed
            ? {
                id: message.runId,
                title: message.title,
                error: message.error ?? '',
                command: message.command,
                detail: message.detail
              }
            : state.failure,
        runs: state.runs.map((run) =>
          run.runId === message.runId
            ? {
                ...run,
                status: message.status,
                error: message.error
              }
            : run
        )
      };
    }
    case 'commitsRequest':
      return {
        ...state,
        commits: {
          ...state.commits,
          branch: action.branch,
          onlyMine: action.onlyMine,
          query: action.query,
          loading: true,
          requestId: action.requestId,
          items: action.append ? state.commits.items : [],
          total: action.append ? state.commits.total : 0,
          hasMore: action.append ? state.commits.hasMore : false
        }
      };
    case 'commitQuery':
      return {
        ...state,
        commits: { ...state.commits, query: action.query }
      };
    case 'commits': {
      const message = action.message;
      if (message.requestId !== state.commits.requestId) {
        return state;
      }
      const items =
        message.offset === 0
          ? message.items
          : [...state.commits.items, ...message.items];
      const seen = new Set<string>();
      const deduped = items.filter((item) => {
        if (seen.has(item.sha)) {
          return false;
        }
        seen.add(item.sha);
        return true;
      });
      return {
        ...state,
        commits: {
          ...state.commits,
          items: deduped,
          total: message.total,
          hasMore: message.hasMore,
          loading: false,
          branch: message.branch,
          onlyMine: message.onlyMine
        }
      };
    }
    case 'commitsError':
      return { ...state, commits: { ...state.commits, loading: false } };
    case 'toggleCommitFiles':
      return {
        ...state,
        commits: {
          ...state.commits,
          expanded: state.commits.expanded.includes(action.sha)
            ? state.commits.expanded.filter((sha) => sha !== action.sha)
            : [...state.commits.expanded, action.sha]
        }
      };
    case 'commitFilesRequest':
      return {
        ...state,
        commits: {
          ...state.commits,
          files: {
            ...state.commits.files,
            [action.sha]: {
              items: [],
              loading: true,
              requestId: action.requestId
            }
          }
        }
      };
    case 'commitFiles': {
      const message = action.message;
      const commitEntry = state.commits.files[message.hash];
      const stashEntry = state.stashes.files[message.hash];
      const updateCommit =
        commitEntry && commitEntry.requestId === message.requestId;
      const updateStash =
        stashEntry && stashEntry.requestId === message.requestId;
      if (!updateCommit && !updateStash) {
        return state;
      }
      const entry: CommitFilesState = {
        items: message.items,
        loading: false,
        error: message.error,
        requestId: message.requestId
      };
      return {
        ...state,
        commits: updateCommit
          ? {
              ...state.commits,
              files: {
                ...state.commits.files,
                [message.hash]: entry
              }
            }
          : state.commits,
        stashes: updateStash
          ? {
              ...state.stashes,
              files: {
                ...state.stashes.files,
                [message.hash]: entry
              }
            }
          : state.stashes
      };
    }
    case 'commitSummaryRequest':
      return {
        ...state,
        commits: {
          ...state.commits,
          summaries: {
            ...state.commits.summaries,
            [action.sha]: {
              loading: true,
              requestId: action.requestId
            }
          }
        }
      };
    case 'commitSummary': {
      const message = action.message;
      const existing = state.commits.summaries[message.hash];
      if (existing && existing.requestId !== message.requestId) {
        return state;
      }
      return {
        ...state,
        commits: {
          ...state.commits,
          summaries: {
            ...state.commits.summaries,
            [message.hash]: {
              loading: false,
              requestId: message.requestId,
              summary: message.summary,
              error: message.error
            }
          }
        }
      };
    }
    case 'commitContainmentRequest':
      return {
        ...state,
        commits: {
          ...state.commits,
          containment: {
            ...state.commits.containment,
            [action.key]: {
              loading: true,
              requestId: action.requestId
            }
          }
        }
      };
    case 'commitContainment': {
      const message = action.message;
      const key = `${message.hash}|${message.refs.join(',')}`;
      const existing = state.commits.containment[key];
      if (existing && existing.requestId !== message.requestId) {
        return state;
      }
      return {
        ...state,
        commits: {
          ...state.commits,
          containment: {
            ...state.commits.containment,
            [key]: {
              loading: false,
              requestId: message.requestId,
              contained: message.contained,
              error: message.error
            }
          }
        }
      };
    }
    case 'revisionInfoRequest':
      return {
        ...state,
        revisionInfo: {
          ...state.revisionInfo,
          [action.ref]: {
            loading: true,
            requestId: action.requestId
          }
        }
      };
    case 'revisionInfo': {
      const message = action.message;
      const existing = state.revisionInfo[message.ref];
      if (existing && existing.requestId !== message.requestId) {
        return state;
      }
      return {
        ...state,
        revisionInfo: {
          ...state.revisionInfo,
          [message.ref]: {
            loading: false,
            requestId: message.requestId,
            sha: message.sha,
            subject: message.subject,
            author: message.author,
            date: message.date,
            error: message.error
          }
        }
      };
    }
    case 'toggleStashFiles':
      return {
        ...state,
        stashes: {
          ...state.stashes,
          expanded: state.stashes.expanded.includes(action.sha)
            ? state.stashes.expanded.filter((sha) => sha !== action.sha)
            : [...state.stashes.expanded, action.sha]
        }
      };
    case 'stashFilesRequest':
      return {
        ...state,
        stashes: {
          ...state.stashes,
          files: {
            ...state.stashes.files,
            [action.sha]: {
              items: [],
              loading: true,
              requestId: action.requestId
            }
          }
        }
      };
    case 'onlyMine':
      return { ...state, commits: { ...state.commits, onlyMine: action.value } };
    case 'notification':
      return {
        ...state,
        notification: {
          id: Date.now() + Math.random(),
          level: action.message.level,
          message: action.message.message
        }
      };
    case 'notify':
      return {
        ...state,
        notification: {
          id: Date.now() + Math.random(),
          level: action.level,
          title: action.title,
          message: action.message,
          url: action.url,
          linkLabel: action.linkLabel
        }
      };
    case 'mergeRequestsRequest':
      return {
        ...state,
        mergeRequests: {
          ...state.mergeRequests,
          loading: true,
          error: undefined,
          requestId: action.requestId,
          limit: action.limit
        }
      };
    case 'mergeRequests':
      if (action.message.requestId !== state.mergeRequests.requestId) {
        return state;
      }
      return {
        ...state,
        mergeRequests: {
          ...state.mergeRequests,
          items: action.message.items,
          provider: action.message.provider,
          viewer: action.message.viewer,
          hasMore: action.message.hasMore,
          onlyMine: action.message.viewer
            ? state.mergeRequests.onlyMine
            : false,
          error: action.message.error,
          loading: false
        }
      };
    case 'mergeRequestFilter':
      return {
        ...state,
        mergeRequests: {
          ...state.mergeRequests,
          filter: action.filter
        }
      };
    case 'mergeRequestOnlyMine':
      return {
        ...state,
        mergeRequests: {
          ...state.mergeRequests,
          onlyMine: action.value
        }
      };
    case 'toggleMergeRequest': {
      const expanded = state.mergeRequests.expanded.includes(action.id)
        ? state.mergeRequests.expanded.filter((id) => id !== action.id)
        : [...state.mergeRequests.expanded, action.id];
      return {
        ...state,
        mergeRequests: {
          ...state.mergeRequests,
          expanded
        }
      };
    }
    case 'mergeRequestDiffRequest': {
      const existing = state.mergeRequests.diffs[action.id];
      return {
        ...state,
        mergeRequests: {
          ...state.mergeRequests,
          diffs: {
            ...state.mergeRequests.diffs,
            [action.id]: {
              commits: existing?.commits ?? [],
              conflict: existing?.conflict ?? 'unknown',
              conflictFiles: existing?.conflictFiles ?? [],
              loading: true,
              error: undefined,
              requestId: action.requestId
            }
          }
        }
      };
    }
    case 'mergeRequestDiff': {
      const current = state.mergeRequests.diffs[action.message.id];
      if (!current || current.requestId !== action.message.requestId) {
        return state;
      }
      return {
        ...state,
        mergeRequests: {
          ...state.mergeRequests,
          diffs: {
            ...state.mergeRequests.diffs,
            [action.message.id]: {
              ...current,
              commits: action.message.commits,
              conflict: action.message.conflict,
              conflictFiles: action.message.conflictFiles,
              loading: false,
              error: action.message.error
            }
          }
        }
      };
    }
    case 'mergeRequestApproveStart':
      return {
        ...state,
        mergeRequests: {
          ...state.mergeRequests,
          approving: action.id
        }
      };
    case 'mergeRequestApproved':
      return {
        ...state,
        mergeRequests: {
          ...state.mergeRequests,
          approving: null,
          reviewing:
            action.message.ok &&
            state.mergeRequests.reviewing === action.message.id
              ? null
              : state.mergeRequests.reviewing
        }
      };
    case 'mergeRequestReview':
      return {
        ...state,
        mergeRequests: {
          ...state.mergeRequests,
          reviewing: action.id
        }
      };
    case 'mergeRequestMergeStart':
      return {
        ...state,
        mergeRequests: {
          ...state.mergeRequests,
          merging: action.id
        }
      };
    case 'mergeRequestMerged':
      return {
        ...state,
        mergeRequests: {
          ...state.mergeRequests,
          merging: null,
          reviewing:
            action.message.ok &&
            state.mergeRequests.reviewing === action.message.id
              ? null
              : state.mergeRequests.reviewing
        }
      };
    case 'projectMembersRequest':
      return {
        ...state,
        projectMembers: {
          ...state.projectMembers,
          loading: true,
          error: undefined,
          requestId: action.requestId
        }
      };
    case 'projectMembers':
      if (action.message.requestId !== state.projectMembers.requestId) {
        return state;
      }
      return {
        ...state,
        projectMembers: {
          items: action.message.items,
          pinned: action.message.pinned,
          provider: action.message.provider,
          error: action.message.error,
          loading: false,
          requestId: state.projectMembers.requestId
        }
      };
    case 'memberPins':
      return {
        ...state,
        projectMembers: {
          ...state.projectMembers,
          pinned: action.usernames
        }
      };
    case 'mergePreviewRequest':
      return {
        ...state,
        mergePreview: {
          requestId: action.requestId,
          loading: true,
          commits: [],
          conflict: 'unknown',
          conflictFiles: []
        }
      };
    case 'mergePreview': {
      if (action.message.requestId !== state.mergePreview.requestId) {
        return state;
      }
      return {
        ...state,
        mergePreview: {
          requestId: action.message.requestId,
          loading: false,
          commits: action.message.commits,
          conflict: action.message.conflict,
          conflictFiles: action.message.conflictFiles,
          error: action.message.error
        }
      };
    }
    case 'mergeRequestStart':
      return { ...state, mergeRequestSending: true };
    case 'mergeRequestDone':
      return {
        ...state,
        mergeRequestSending: false,
        dialog: null,
        mergePreview: initialState.mergePreview
      };
    case 'clearNotification':
      return state.notification?.id === action.id
        ? { ...state, notification: null }
        : state;
    case 'dismissFailure':
      return { ...state, failure: null };
    case 'config':
      return { ...state, config: action.config };
    case 'tagStatus':
      return {
        ...state,
        tagRemoteStatus: action.message.remotes
      };
    case 'toggleConsole':
      return { ...state, consoleOpen: !state.consoleOpen };
    case 'clearLogs':
      return { ...state, runs: [] };
    case 'clearSelection':
      return { ...state, selection: BASELINE_SELECTION, statesLoading: true };
    default:
      return state;
  }
}

import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type {
  ActionOptions,
  ActionState,
  ActionType,
  CommitFile,
  CommitInfo,
  OperationKind,
  RepoSnapshot,
  Selection,
  StashRef,
  TagRef
} from '../../src/git/types';
import type { ToWebviewMessage } from '../../src/view/messages';
import {
  ACTION_ICONS,
  PULL_ICON,
  PUSH_ICON,
  PLUS_ICON,
  REFRESH_ICON,
  STAGE_ALL_ICON,
  SYNC_ICON,
  TRASH_ICON,
  UNDO_COMMIT_ICON
} from './actionIcons';
import { post } from './bridge';
import { makeT } from './i18n';
import { BASELINE_SELECTION, initialState, reducer, type SectionState } from './state';
import {
  applyPick,
  currentHead,
  defaultRemoteName,
  remoteBranchesOf,
  resolveSelection,
  type BranchPicks
} from './selection';
import { Accordion, type SectionHeight } from './components/Accordion';
import { ActionBar } from './components/ActionBar';
import { BranchPicker } from './components/BranchPicker';
import { ChangesList } from './components/ChangesList';
import { CommitPanel } from './components/CommitPanel';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ConsolePanel } from './components/ConsolePanel';
import { FailureBanner } from './components/FailureBanner';
import { Header } from './components/Header';
import { InlineActions } from './components/InlineActions';
import { StashList } from './components/StashList';
import { Toast } from './components/Toast';
import { MergeRequestDialog } from './components/MergeRequestDialog';
import { MergeRequestsPanel } from './components/MergeRequestsPanel';
import { ReflogPanel } from './components/ReflogPanel';
import type {
  MergeRequestDraft,
  MergeRequestMergeOptions,
  MergeRequestSummary,
  ReflogEntry
} from '../../src/git/types';

const MR_INITIAL_LIMIT = 50;
const MR_LOAD_MORE_STEP = 50;

const BRANCH_PROGRESS_ACTIONS = new Set<ActionType>([
  'createBranch',
  'checkout',
  'pull',
  'push',
  'sync',
  'merge',
  'reset',
  'deleteBranch',
  'renameBranch',
  'forcePush',
  'publishBranch'
]);

function selectionSignature(selection: Selection): string {
  switch (selection.kind) {
    case 'branches':
      return `branches:${selection.refs.join(',')}`;
    case 'stash':
      return `stash:${selection.stashRef}`;
    case 'tag':
      return `tag:${selection.tagName}`;
    case 'commits':
      return `commits:${selection.shas.join(',')}`;
  }
}

function snapshotSignature(snapshot: RepoSnapshot): string {
  let staged = 0;
  let untracked = 0;
  for (const change of snapshot.changes) {
    if (change.staged) {
      staged += 1;
    }
    if (change.untracked) {
      untracked += 1;
    }
  }
  return [
    snapshot.root,
    snapshot.currentBranch ?? '',
    snapshot.detachedSha ?? '',
    snapshot.dirty ? '1' : '0',
    snapshot.dirtyFiles,
    snapshot.operationState.kind,
    snapshot.operationState.conflictedFiles.join(','),
    snapshot.remotes.join(','),
    `${snapshot.changes.length}:${staged}:${untracked}`,
    snapshot.branches
      .map(
        (branch) =>
          `${branch.fullName}:${branch.kind}:${branch.sha}:${branch.ahead}:${branch.behind}:${branch.head ? 1 : 0}:${branch.upstream ?? ''}:${branch.remoteBranch ?? ''}:${branch.remoteRisk?.currentTip ?? ''}`
      )
      .join('|'),
    snapshot.stashes.map((stash) => `${stash.ref}:${stash.sha}`).join('|'),
    snapshot.tags.map((tag) => `${tag.name}:${tag.sha}`).join('|')
  ].join('~');
}

export function App() {
  const [state, dispatch] = useReducer(reducer, initialState);
  const t = useMemo(() => makeT(state.strings), [state.strings]);

  useEffect(() => {
    const onContextMenu = (event: MouseEvent): void => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, [contenteditable="true"]')) {
        return;
      }
      event.preventDefault();
    };
    document.addEventListener('contextmenu', onContextMenu);
    return () => {
      document.removeEventListener('contextmenu', onContextMenu);
    };
  }, []);
  const tRef = useRef(t);
  tRef.current = t;
  const nextId = useRef(0);
  const selectionTimer = useRef<number | undefined>(undefined);
  const commitsRequestId = useRef(0);
  const mrRequestId = useRef(0);
  const mrLimitRef = useRef(MR_INITIAL_LIMIT);
  mrLimitRef.current = state.mergeRequests.limit || MR_INITIAL_LIMIT;
  const mrDiffRequestId = useRef(0);
  const mrApproveRequestId = useRef(0);
  const mrMergeRequestId = useRef(0);
  const memberRequestId = useRef(0);
  const previewRequestId = useRef(0);
  const checkoutPendingRef = useRef(false);
  const [branchProgress, setBranchProgress] = useState(false);
  const lastCommitKey = useRef('');
  const lastSelectionKey = useRef('');
  const [commitMessage, setCommitMessage] = useState('');
  const autoCommitMessage = useRef('');
  useEffect(() => {
    const operation = state.snapshot?.operationState;
    const message =
      operation && (operation.kind === 'merge' || operation.kind === 'cherry-pick')
        ? operation.message ?? ''
        : '';
    const previous = autoCommitMessage.current;
    autoCommitMessage.current = message;
    setCommitMessage((current) =>
      current === '' || current === previous ? message : current
    );
  }, [
    state.snapshot?.operationState.kind,
    state.snapshot?.operationState.message
  ]);
  const [generatingCommitMessage, setGeneratingCommitMessage] = useState(false);
  const [checkoutBranch, setCheckoutBranch] = useState<string | null>(null);
  const commitMessageRequestId = useRef(0);
  const [sectionHeights, setSectionHeights] = useState<
    Record<string, SectionHeight>
  >({});

  const handleSectionHeight = (id: string, height: SectionHeight): void => {
    setSectionHeights((prev) => {
      const current = prev[id];
      if (
        current &&
        current.size === height.size &&
        current.min === height.min
      ) {
        return prev;
      }
      return { ...prev, [id]: height };
    });
  };
  const openSectionSignature = Object.entries(state.sections)
    .filter(([, open]) => open)
    .map(([section]) => section)
    .join(',');
  const lastOpenSignature = useRef(openSectionSignature);
  useEffect(() => {
    if (lastOpenSignature.current === openSectionSignature) {
      return;
    }
    lastOpenSignature.current = openSectionSignature;
    setSectionHeights({});
  }, [openSectionSignature]);

  useEffect(() => {
    const handler = (event: MessageEvent<ToWebviewMessage>): void => {
      const message = event.data;
      switch (message.type) {
        case 'init':
          dispatch({ type: 'init', message });
          break;
        case 'state':
          dispatch({ type: 'state', message });
          break;
        case 'repoChanged':
          dispatch({ type: 'repoChanged', message });
          break;
        case 'actionStates':
          dispatch({ type: 'actionStates', message });
          break;
        case 'prepareProgress':
          dispatch({ type: 'prepareProgress' });
          break;
        case 'prepareFailed':
          checkoutPendingRef.current = false;
          setCheckoutBranch(null);
          setBranchProgress(false);
          dispatch({ type: 'prepareFailed', message: message.message });
          break;
        case 'checkoutRemoteFailed':
          checkoutPendingRef.current = false;
          setCheckoutBranch(null);
          setBranchProgress(false);
          break;
        case 'preparedAction':
          dispatch({
            type: 'prepared',
            prepared: message.prepared,
            requestId: message.requestId
          });
          break;
        case 'runStarted':
          dispatch({ type: 'runStarted', message });
          break;
        case 'runCommandFinished':
          dispatch({ type: 'runCommandFinished', message });
          break;
        case 'runFinished':
          setBranchProgress(false);
          if (checkoutPendingRef.current) {
            checkoutPendingRef.current = false;
            setCheckoutBranch(null);
            if (message.status === 'success') {
              dispatch({ type: 'select', selection: BASELINE_SELECTION });
            }
          }
          dispatch({ type: 'runFinished', message });
          break;
        case 'commits':
          dispatch({ type: 'commits', message });
          break;
        case 'commitFiles':
          dispatch({ type: 'commitFiles', message });
          break;
        case 'commitSummary':
          dispatch({ type: 'commitSummary', message });
          break;
        case 'commitContainment':
          dispatch({ type: 'commitContainment', message });
          break;
        case 'revisionInfo':
          dispatch({ type: 'revisionInfo', message });
          break;
        case 'notification':
          dispatch({ type: 'notification', message });
          break;
        case 'configChanged':
          dispatch({ type: 'config', config: message.config });
          break;
        case 'tagRemoteStatus':
          dispatch({ type: 'tagStatus', message });
          break;
        case 'mergeRequests':
          dispatch({ type: 'mergeRequests', message });
          break;
        case 'mergeRequestDiff':
          dispatch({ type: 'mergeRequestDiff', message });
          break;
        case 'mergeRequestApproved':
          dispatch({ type: 'mergeRequestApproved', message });
          if (message.ok) {
            dispatch({
              type: 'notify',
              level: 'info',
              message: tRef.current('Merge request approved')
            });
            requestMergeRequests();
          } else if (message.error) {
            dispatch({
              type: 'notify',
              level: 'error',
              message: message.error
            });
          }
          break;
        case 'mergeRequestMerged':
          dispatch({ type: 'mergeRequestMerged', message });
          if (message.ok) {
            dispatch({
              type: 'notify',
              level: 'info',
              message: tRef.current('Merge request merged')
            });
            requestMergeRequests();
          } else if (message.error) {
            dispatch({
              type: 'notify',
              level: 'error',
              message: message.error
            });
          }
          break;
        case 'projectMembers':
          dispatch({ type: 'projectMembers', message });
          break;
        case 'commitMessage':
          if (message.requestId === commitMessageRequestId.current) {
            setGeneratingCommitMessage(false);
            if (message.message) {
              setCommitMessage(message.message);
            } else if (message.error) {
              dispatch({
                type: 'notify',
                level: 'error',
                message: message.error
              });
            }
          }
          break;
        case 'mergeRequestPreview':
          dispatch({ type: 'mergePreview', message });
          break;
        case 'mergeRequestCreated':
          dispatch({ type: 'mergeRequestDone' });
          if (message.created) {
            dispatch({
              type: 'notify',
              level: 'info',
              message: tRef.current('Merge request created'),
              url: message.url,
              linkLabel: tRef.current('Open')
            });
            requestMergeRequests(true);
          } else if (message.url) {
            dispatch({
              type: 'notify',
              level: 'warn',
              title: tRef.current('Failed to create the merge request.'),
              message:
                message.error ??
                tRef.current('Finish creating the merge request in your browser.'),
              url: message.url,
              linkLabel: tRef.current('Open')
            });
          } else {
            dispatch({
              type: 'notify',
              level: 'error',
              message:
                message.error ?? tRef.current('Failed to create the merge request.')
            });
          }
          break;
        default:
          break;
      }
    };
    window.addEventListener('message', handler);
    post({ type: 'ready' });
    return () => window.removeEventListener('message', handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!state.snapshot) {
      return;
    }
    const selection =
      state.selection.kind === 'branches' && state.selection.refs.length === 0
        ? resolveSelection(state.snapshot, state.picks, state.direction)
        : state.selection;
    if (selection !== state.selection) {
      dispatch({ type: 'select', selection });
    }
    const branchSelection =
      selection.kind === 'branches'
        ? selection
        : resolveSelection(state.snapshot, state.picks, state.direction);
    const key = [
      snapshotSignature(state.snapshot),
      selectionSignature(selection),
      selectionSignature(branchSelection),
      JSON.stringify(state.picks),
      state.direction,
      JSON.stringify(state.config)
    ].join('|');
    if (lastSelectionKey.current === key) {
      return;
    }
    lastSelectionKey.current = key;
    const requestId = ++nextId.current;
    if (selection.kind === 'branches') {
      dispatch({ type: 'statesRequest', requestId, branchRequestId: requestId });
      post({ type: 'selectionChanged', requestId, selection });
    } else {
      dispatch({ type: 'statesRequest', requestId });
      post({ type: 'selectionChanged', requestId, selection });
      const branchRequestId = ++nextId.current;
      dispatch({ type: 'statesRequest', branchRequestId });
      post({
        type: 'selectionChanged',
        requestId: branchRequestId,
        selection: branchSelection
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.snapshot]);

  const head = currentHead(state.snapshot);
  const headerAhead = head?.upstream ? head.ahead ?? 0 : 0;
  const headerBehind = head?.upstream ? head.behind ?? 0 : 0;
  const headerCanPush = headerAhead > 0;
  const headerCanPull = headerBehind > 0;
  const headerCanSync = headerCanPush && headerCanPull;
  const headerSyncDisabled =
    state.busy ||
    state.preparing ||
    (state.snapshot?.operationState.kind ?? 'none') !== 'none';
  const branchSelection = useMemo(
    () => resolveSelection(state.snapshot, state.picks, state.direction),
    [state.snapshot, state.picks, state.direction]
  );
  const pickedLocal = state.picks.local
    ? state.snapshot?.branches.find(
        (branch) => branch.fullName === state.picks.local
      )
    : undefined;
  const stashSelection =
    state.selection.kind === 'stash' ? state.selection.stashRef : undefined;
  const focusBranch =
    state.commitBranch ??
    pickedLocal?.name ??
    (stashSelection
      ? state.snapshot?.stashes.find((stash) => stash.ref === stashSelection)?.linkedBranch
      : undefined) ??
    state.snapshot?.currentBranch ??
    null;

  useEffect(() => {
    if (!focusBranch) {
      return;
    }
    const key = `${state.snapshot?.root}|${focusBranch}|${state.commits.onlyMine}|${state.commits.query}|${state.refreshToken}`;
    if (lastCommitKey.current === key) {
      return;
    }
    lastCommitKey.current = key;
    const requestId = ++commitsRequestId.current;
    dispatch({
      type: 'commitsRequest',
      branch: focusBranch,
      onlyMine: state.commits.onlyMine,
      query: state.commits.query,
      requestId
    });
    post({
      type: 'getCommits',
      requestId,
      branch: focusBranch,
      onlyMine: state.commits.onlyMine,
      query: state.commits.query,
      offset: 0
    });
  }, [focusBranch, state.commits.onlyMine, state.commits.query, state.refreshToken, state.snapshot?.root]);

  useEffect(() => {
    if (!state.pendingExecute) {
      return;
    }
    post({ type: 'executePreparedAction', planId: state.pendingExecute.planId });
    dispatch({ type: 'clearPendingExecute' });
  }, [state.pendingExecute]);

  const localBranches = useMemo(() => {
    if (!state.snapshot) {
      return [];
    }
    return state.snapshot.branches
      .filter((branch) => branch.kind === 'local')
      .sort(
        (a, b) => Number(b.head) - Number(a.head) || b.commitDate - a.commitDate
      );
  }, [state.snapshot]);

  const remoteName = defaultRemoteName(state.snapshot);
  const remoteBranches = state.snapshot ? remoteBranchesOf(state.snapshot, remoteName) : [];
  const upstreamName = (pickedLocal ?? head)?.upstream
    ? state.snapshot?.branches.find(
        (branch) =>
          branch.kind === 'remote' &&
          branch.name === (pickedLocal ?? head)!.upstream
      )?.fullName
    : undefined;

  const requestStates = (selection: Selection): void => {
    window.clearTimeout(selectionTimer.current);
    selectionTimer.current = window.setTimeout(() => {
      const requestId = ++nextId.current;
      dispatch({
        type: 'statesRequest',
        requestId,
        branchRequestId: selection.kind === 'branches' ? requestId : undefined
      });
      post({ type: 'selectionChanged', requestId, selection });
    }, 150);
  };

  const applySelection = (selection: Selection): void => {
    dispatch({ type: 'select', selection });
    requestStates(selection);
  };

  const handlePick = (
    role: keyof BranchPicks,
    fullName: string | null
  ): void => {
    const picks = applyPick(state.picks, role, fullName);
    const selection = resolveSelection(state.snapshot, picks, state.direction);
    dispatch({ type: 'picks', picks, auto: false });
    dispatch({ type: 'select', selection });
    requestStates(selection);
  };

  const togglePinnedBranch = (fullName: string): void => {
    const pinned = state.pinnedBranches.includes(fullName)
      ? state.pinnedBranches.filter((item) => item !== fullName)
      : [fullName, ...state.pinnedBranches];
    dispatch({ type: 'pinnedBranches', pinned });
    post({ type: 'setPinnedBranches', pinned });
  };

  const handleReverseDirection = (): void => {
    const direction =
      state.direction === 'remoteToLocal' ? 'localToRemote' : 'remoteToLocal';
    const selection = resolveSelection(state.snapshot, state.picks, direction);
    dispatch({ type: 'reverseDirection' });
    dispatch({ type: 'select', selection });
    requestStates(selection);
  };

  const handleCheckoutLocal = (fullName: string): void => {
    const keptRemote = state.picks.remote ?? upstreamName;
    if (keptRemote) {
      dispatch({
        type: 'picks',
        picks: { remote: keptRemote },
        auto: false
      });
    }
    const selection: Selection = { kind: 'branches', refs: [fullName] };
    checkoutPendingRef.current = true;
    setCheckoutBranch(fullName);
    dispatch({ type: 'select', selection });
    requestStates(selection);
    requestPrepare('checkout', {}, selection);
  };

  const handleCheckoutRemote = (fullName: string): void => {
    const branch = state.snapshot?.branches.find(
      (item) => item.fullName === fullName
    );
    if (!branch || branch.kind !== 'remote') {
      return;
    }
    const localName =
      branch.remoteBranch ?? branch.name.replace(/^[^/]+\//, '');
    const existing = state.snapshot?.branches.find(
      (item) => item.kind === 'local' && item.name === localName
    );
    if (existing) {
      handleCheckoutLocal(existing.fullName);
      return;
    }
    checkoutPendingRef.current = true;
    setCheckoutBranch(fullName);
    setBranchProgress(true);
    post({ type: 'checkoutRemoteBranch', branch: fullName });
  };

  const handleSync = (): void => {
    if (!head?.upstream) {
      return;
    }
    requestPrepare(
      'sync',
      {},
      { kind: 'branches', refs: [head.fullName] }
    );
  };

  const handleHeaderPush = (): void => {
    if (!head?.upstream) {
      return;
    }
    requestPrepare('push', {}, { kind: 'branches', refs: [head.fullName] });
  };

  const handleHeaderPull = (): void => {
    if (!head?.upstream) {
      return;
    }
    requestPrepare('pull', {}, { kind: 'branches', refs: [head.fullName] });
  };

  const requestPrepare = (
    actionType: ActionType,
    options: ActionOptions,
    selection: Selection = state.selection
  ): void => {
    if (BRANCH_PROGRESS_ACTIONS.has(actionType)) {
      setBranchProgress(true);
    }
    const requestId = ++nextId.current;
    dispatch({ type: 'prepareStart' });
    post({
      type: 'prepareAction',
      requestId,
      selection,
      actionType,
      options
    });
  };

  const requestProjectMembers = (): void => {
    const requestId = ++memberRequestId.current;
    dispatch({ type: 'projectMembersRequest', requestId });
    post({ type: 'getProjectMembers', requestId });
  };

  const requestCommitMessage = (): void => {
    const requestId = ++commitMessageRequestId.current;
    setGeneratingCommitMessage(true);
    post({ type: 'generateCommitMessage', requestId });
  };

  const requestMergePreview = (selection: Selection): void => {
    const requestId = ++previewRequestId.current;
    dispatch({ type: 'mergePreviewRequest', requestId });
    post({ type: 'getMergeRequestPreview', requestId, selection });
  };

  const openAction = (
    actionState: ActionState,
    selection: Selection
  ): void => {
    if (actionState.type === 'checkout' && actionState.enabled) {
      if (selection.kind === 'branches' && selection.refs.length > 0) {
        checkoutPendingRef.current = true;
        setCheckoutBranch(selection.refs[0]);
      }
    }
    if (actionState.dialog) {
      dispatch({
        type: 'dialog',
        dialog: {
          kind: actionState.dialog,
          actionType: actionState.type,
          options: {}
        }
      });
      if (actionState.dialog === 'mergeRequest') {
        requestProjectMembers();
        requestMergePreview(selection);
      }
      return;
    }
    requestPrepare(actionState.type, {}, selection);
  };

  const handleBranchAction = (actionState: ActionState): void => {
    if (state.selection.kind !== 'branches') {
      dispatch({ type: 'select', selection: branchSelection });
      requestStates(branchSelection);
    }
    openAction(actionState, branchSelection);
  };

  const handleSelectionAction = (actionState: ActionState): void => {
    openAction(actionState, state.selection);
  };

  const handleCommitContextAction = (
    sha: string,
    action: 'cherryPick' | 'createTag' | 'reset'
  ): void => {
    if (action === 'reset') {
      const head = state.snapshot?.branches.find(
        (branch) => branch.kind === 'local' && branch.head
      );
      if (!head) {
        return;
      }
      const branchSelection: Selection = {
        kind: 'branches',
        refs: [head.fullName]
      };
      dispatch({ type: 'select', selection: branchSelection });
      requestStates(branchSelection);
      dispatch({
        type: 'dialog',
        dialog: {
          kind: 'reset',
          actionType: 'reset',
          options: { target: sha },
          selection: branchSelection
        }
      });
      return;
    }
    const selection: Selection = { kind: 'commits', shas: [sha] };
    dispatch({ type: 'select', selection });
    requestStates(selection);
    if (action === 'createTag') {
      dispatch({
        type: 'dialog',
        dialog: { kind: 'tag', actionType: 'createTag', options: {} }
      });
      return;
    }
    requestPrepare(action, {}, selection);
  };

  const selectStash = (stash: StashRef): void => {
    if (state.selection.kind === 'stash' && state.selection.stashRef === stash.ref) {
      return;
    }
    applySelection({ kind: 'stash', stashRef: stash.ref });
  };

  const handleStashAction = (stash: StashRef, type: ActionType): void => {
    const selection: Selection = { kind: 'stash', stashRef: stash.ref };
    if (
      state.selection.kind !== 'stash' ||
      state.selection.stashRef !== stash.ref
    ) {
      dispatch({ type: 'select', selection });
      requestStates(selection);
    }
    requestPrepare(type, {}, selection);
  };

  const selectTag = (tag: TagRef): void => {
    applySelection({ kind: 'tag', tagName: tag.name });
  };

  const toggleCommitFiles = (commit: CommitInfo): void => {
    const expanded = state.commits.expanded.includes(commit.sha);
    dispatch({ type: 'toggleCommitFiles', sha: commit.sha });
    if (expanded) {
      return;
    }
    const cached = state.commits.files[commit.sha];
    if (cached && (cached.loading || cached.error === undefined)) {
      return;
    }
    const requestId = ++nextId.current;
    dispatch({
      type: 'commitFilesRequest',
      sha: commit.sha,
      requestId
    });
    post({ type: 'getCommitFiles', requestId, hash: commit.sha });
  };

  const requestCommitSummary = (hash: string): void => {
    const cached = state.commits.summaries[hash];
    if (cached?.loading || cached?.summary) {
      return;
    }
    const requestId = ++nextId.current;
    dispatch({ type: 'commitSummaryRequest', sha: hash, requestId });
    post({ type: 'getCommitSummary', requestId, hash });
  };

  const requestCommitContainment = (hash: string, refs: string[]): void => {
    if (refs.length === 0) {
      return;
    }
    const key = `${hash}|${refs.join(',')}`;
    const cached = state.commits.containment[key];
    if (cached?.loading || (cached && !cached.error)) {
      return;
    }
    const requestId = ++nextId.current;
    dispatch({ type: 'commitContainmentRequest', key, requestId });
    post({ type: 'getCommitContainment', requestId, hash, refs });
  };

  const requestRevisionInfo = (ref: string): void => {
    const trimmed = ref.trim();
    if (!trimmed) {
      return;
    }
    const requestId = ++nextId.current;
    dispatch({ type: 'revisionInfoRequest', ref: trimmed, requestId });
    post({ type: 'getRevisionInfo', requestId, ref: trimmed });
  };

  const openCommitFile = (hash: string, file: CommitFile): void => {
    post({
      type: 'openCommitFile',
      hash,
      path: file.path,
      oldPath: file.oldPath
    });
  };

  const toggleStashFiles = (stash: StashRef): void => {
    const expanded = state.stashes.expanded.includes(stash.sha);
    dispatch({ type: 'toggleStashFiles', sha: stash.sha });
    if (expanded) {
      return;
    }
    const cached = state.stashes.files[stash.sha];
    if (cached && (cached.loading || cached.error === undefined)) {
      return;
    }
    const requestId = ++nextId.current;
    dispatch({ type: 'stashFilesRequest', sha: stash.sha, requestId });
    post({ type: 'getCommitFiles', requestId, hash: stash.sha });
  };

  const openStashCreate = (): void => {
    dispatch({
      type: 'dialog',
      dialog: { kind: 'stashCreate', options: {} }
    });
  };

  const openStashCreateFor = (paths: string[]): void => {
    if (paths.length === 0) {
      return;
    }
    dispatch({
      type: 'dialog',
      dialog: { kind: 'stashCreate', options: { paths } }
    });
  };

  const dropStashes = (refs: string[]): void => {
    if (refs.length === 0) {
      return;
    }
    post({ type: 'dropStashes', refs });
  };

  const handleToggleMine = (): void => {
    dispatch({ type: 'onlyMine', value: !state.commits.onlyMine });
  };

  const handleCommitQuery = (query: string): void => {
    if (query === state.commits.query) {
      return;
    }
    dispatch({ type: 'commitQuery', query });
  };

  const handleRevertCommit = (sha: string): void => {
    post({ type: 'revertCommit', hash: sha });
  };

  const handleRevertCommitFile = (sha: string, file: CommitFile): void => {
    post({
      type: 'revertCommitFile',
      hash: sha,
      path: file.path,
      oldPath: file.oldPath,
      status: file.status
    });
  };

  const stageAllChanges = (): void => {
    post({ type: 'stageAll' });
  };

  const discardAllChanges = (): void => {
    post({ type: 'discardAll' });
  };

  const ignorePath = (relativePath: string, directory: boolean): void => {
    post({ type: 'ignorePath', path: relativePath, directory });
  };

  const handleCommitBranch = (branch: string): void => {
    lastCommitKey.current = '';
    dispatch({ type: 'commitBranch', branch });
    if (
      state.selection.kind === 'commits' ||
      state.selection.kind === 'tag'
    ) {
      dispatch({ type: 'select', selection: branchSelection });
      requestStates(branchSelection);
    }
  };

  const handleLoadMore = (): void => {
    if (!state.commits.branch || state.commits.loading) {
      return;
    }
    const requestId = ++commitsRequestId.current;
    dispatch({
      type: 'commitsRequest',
      branch: state.commits.branch,
      onlyMine: state.commits.onlyMine,
      query: state.commits.query,
      requestId,
      append: true
    });
    post({
      type: 'getCommits',
      requestId,
      branch: state.commits.branch,
      onlyMine: state.commits.onlyMine,
      query: state.commits.query,
      offset: state.commits.items.length
    });
  };

  const handleAbort = (kind: OperationKind): void => {
    post({ type: 'abortOperation', kind, requestId: ++nextId.current });
  };

  const handleConfirm = (planId: string): void => {
    dispatch({ type: 'closeDialog' });
    dispatch({ type: 'busy', busy: true });
    post({ type: 'executePreparedAction', planId });
  };

  const handleCancelPrepared = (planId: string): void => {
    checkoutPendingRef.current = false;
    setCheckoutBranch(null);
    setBranchProgress(false);
    post({ type: 'cancelPreparedAction', planId });
  };

  const handleCloseDialog = (): void => {
    if (checkoutPendingRef.current) {
      checkoutPendingRef.current = false;
      setCheckoutBranch(null);
    }
    setBranchProgress(false);
    dispatch({ type: 'closeDialog' });
  };

  const handleDontShowAgain = (): void => {
    post({ type: 'setSetting', key: 'confirmBeforeRun', value: false });
    dispatch({ type: 'config', config: { ...state.config, confirmBeforeRun: false } });
  };

  const handleDialogOptions = (options: ActionOptions): void => {
    const actionType = state.dialog?.actionType;
    dispatch({ type: 'dialogOptions', options });
    if (!actionType) {
      return;
    }
    let selection = state.dialog?.selection ?? state.selection;
    if (actionType === 'deleteBranch' && options.name) {
      selection = { kind: 'branches', refs: [options.name] };
    } else if (
      actionType === 'deleteBranch' &&
      options.deleteTarget &&
      selection.kind === 'branches'
    ) {
      const branch = selection.refs
        .map((ref) =>
          state.snapshot?.branches.find((item) => item.fullName === ref)
        )
        .find((item) => item?.kind === options.deleteTarget);
      if (branch) {
        selection = { kind: 'branches', refs: [branch.fullName] };
      }
    }
    requestPrepare(actionType, options, selection);
  };

  const handleReflogAction = (
    entry: ReflogEntry,
    action: 'createBranch' | 'reset' | 'cherryPick'
  ): void => {
    const head = state.snapshot?.branches.find(
      (branch) => branch.kind === 'local' && branch.head
    );
    if (!head) {
      return;
    }
    if (action === 'cherryPick') {
      const selection: Selection = { kind: 'commits', shas: [entry.sha] };
      dispatch({ type: 'select', selection });
      requestStates(selection);
      requestPrepare('cherryPick', {}, selection);
      return;
    }
    const selection: Selection = {
      kind: 'branches',
      refs: [head.fullName]
    };
    dispatch({
      type: 'dialog',
      dialog: {
        kind: action === 'createBranch' ? 'create' : 'reset',
        actionType: action,
        options: { target: entry.sha },
        selection
      }
    });
  };

  const handleStashCreateSubmit = (
    message: string,
    includeUntracked: boolean,
    paths: string[]
  ): void => {
    post({
      type: 'stashCreate',
      requestId: ++nextId.current,
      message,
      includeUntracked,
      paths
    });
  };

  const toggleSection = (section: keyof SectionState): void => {
    dispatch({ type: 'toggleSection', section });
  };

  const requestMergeRequests = (
    open = false,
    limit = mrLimitRef.current
  ): void => {
    if (open) {
      dispatch({ type: 'openSection', section: 'mergeRequests' });
    }
    const requestId = ++mrRequestId.current;
    dispatch({ type: 'mergeRequestsRequest', requestId, limit });
    post({ type: 'getMergeRequests', requestId, limit });
  };

  const loadMoreMergeRequests = (): void => {
    requestMergeRequests(
      false,
      state.mergeRequests.limit + MR_LOAD_MORE_STEP
    );
  };

  const toggleMergeRequests = (): void => {
    const willOpen = !state.sections.mergeRequests;
    dispatch({ type: 'toggleSection', section: 'mergeRequests' });
    if (willOpen && state.mergeRequests.requestId === 0) {
      requestMergeRequests();
    }
  };

  const toggleMergeRequestDiff = (item: MergeRequestSummary): void => {
    const willExpand = !state.mergeRequests.expanded.includes(item.id);
    dispatch({ type: 'toggleMergeRequest', id: item.id });
    if (!willExpand) {
      return;
    }
    const existing = state.mergeRequests.diffs[item.id];
    if (existing && !existing.error) {
      return;
    }
    const requestId = ++mrDiffRequestId.current;
    dispatch({ type: 'mergeRequestDiffRequest', id: item.id, requestId });
    post({
      type: 'getMergeRequestDiff',
      requestId,
      id: item.id,
      source: item.source,
      target: item.target,
      state: item.state
    });
  };

  const approveMergeRequestItem = (item: MergeRequestSummary): void => {
    const requestId = ++mrApproveRequestId.current;
    dispatch({ type: 'mergeRequestApproveStart', id: item.id });
    post({ type: 'approveMergeRequest', requestId, id: item.id });
  };

  const reviewMergeRequestItem = (item: MergeRequestSummary): void => {
    dispatch({ type: 'mergeRequestReview', id: item.id });
  };

  const closeMergeRequestReview = (): void => {
    dispatch({ type: 'mergeRequestReview', id: null });
  };

  const mergeMergeRequestItem = (
    item: MergeRequestSummary,
    options: MergeRequestMergeOptions
  ): void => {
    const requestId = ++mrMergeRequestId.current;
    dispatch({ type: 'mergeRequestMergeStart', id: item.id });
    post({
      type: 'mergeMergeRequest',
      requestId,
      id: item.id,
      deleteSourceBranch: options.deleteSourceBranch,
      squash: options.squash
    });
  };

  const handleMergeRequestSubmit = (draft: MergeRequestDraft): void => {
    dispatch({ type: 'mergeRequestStart' });
    post({
      type: 'createMergeRequest',
      requestId: ++nextId.current,
      selection: branchSelection,
      draft
    });
  };

  const handleToggleMemberPin = (username: string): void => {
    const pinned = state.projectMembers.pinned;
    const next = pinned.includes(username)
      ? pinned.filter((item) => item !== username)
      : [username, ...pinned];
    dispatch({ type: 'memberPins', usernames: next });
    post({ type: 'setPinnedMembers', usernames: next });
  };

  const togglePinnedMergeRequestSource = (source: string): void => {
    const pinned = state.pinnedMergeRequestSources;
    const next = pinned.includes(source)
      ? pinned.filter((item) => item !== source)
      : [source, ...pinned];
    dispatch({ type: 'pinnedMergeRequestSources', pinned: next });
    post({ type: 'setPinnedMergeRequestSources', pinned: next });
  };

  const handleViewLog = (): void => {
    dispatch({ type: 'openSection', section: 'console' });
    if (state.notification) {
      dispatch({ type: 'clearNotification', id: state.notification.id });
    }
    window.setTimeout(() => {
      document
        .getElementById('command-log')
        ?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }, 60);
  };

  if (!state.initialized) {
    return <div className="app loading-screen">{t('Loading…')}</div>;
  }

  if (!state.snapshot) {
    return (
      <div className="app">
        <div className="empty-state">
          <div className="empty-title">{t('Git not found')}</div>
          <p>
            {state.error ??
              t('Open a folder that is a Git repository to use GitEase.')}
          </p>
          <button
            type="button"
            className="secondary-button"
            onClick={() => post({ type: 'refresh' })}
          >
            {t('Retry')}
          </button>
        </div>
      </div>
    );
  }

  const snapshot = state.snapshot;

  const changesSyncIndicator =
    head?.upstream && (headerCanPush || headerCanPull) ? (
      headerCanSync ? (
        <button
          type="button"
          className="sync-button accordion-sync-chip"
          title={t(
            '↓{0} ↑{1} · pull then push',
            headerBehind,
            headerAhead
          )}
          aria-label={t(
            '↓{0} ↑{1} · pull then push',
            headerBehind,
            headerAhead
          )}
          disabled={headerSyncDisabled}
          onClick={handleSync}
        >
          <span className="sync-icon">{SYNC_ICON}</span>
          <span className="sync-behind">↓{headerBehind}</span>
          <span className="sync-ahead">↑{headerAhead}</span>
        </button>
      ) : headerCanPush ? (
        <button
          type="button"
          className="sync-button accordion-sync-chip"
          title={t('Push')}
          aria-label={t('Push')}
          disabled={headerSyncDisabled}
          onClick={handleHeaderPush}
        >
          <span className="sync-icon">{PUSH_ICON}</span>
          <span className="sync-ahead">↑{headerAhead}</span>
        </button>
      ) : (
        <button
          type="button"
          className="sync-button accordion-sync-chip"
          title={t('Pull')}
          aria-label={t('Pull')}
          disabled={headerSyncDisabled}
          onClick={handleHeaderPull}
        >
          <span className="sync-icon">{PULL_ICON}</span>
          <span className="sync-behind">↓{headerBehind}</span>
        </button>
      )
    ) : undefined;

  return (
    <div className="app">
      {state.failure && (
        <FailureBanner
          failure={state.failure}
          t={t}
          onViewLog={handleViewLog}
          onDismiss={() => dispatch({ type: 'dismissFailure' })}
        />
      )}

      <div className="sidebar-scroll">
        <Accordion
          id="branches"
          label={t('Branches')}
          open={state.sections.branches}
          onToggle={() => toggleSection('branches')}
          progress={
            branchProgress &&
            (state.preparing || state.busy || state.pendingExecute !== null)
          }
          progressLabel={t('Running…')}
          resizable={false}
          onHeightChange={handleSectionHeight}
          height={sectionHeights.branches}
        >
          <Header
            app={state}
            t={t}
            onRefresh={() => post({ type: 'refresh' })}
            onOpenSettings={() => post({ type: 'openSettings' })}
            onSync={handleSync}
          />

          <div className="pickers-row">
            <div className="pickers">
              <BranchPicker
                role="remote"
                label={t('Remote branches ({0})', remoteName ?? '—')}
                branches={remoteBranches}
                snapshot={snapshot}
                locale={state.locale}
                selected={state.picks.remote}
                upstreamName={upstreamName}
                pinnedBranches={state.pinnedBranches}
                watchBranches={state.config.watchBranches}
                busy={state.busy}
                t={t}
                onSelect={(fullName) => handlePick('remote', fullName)}
                onCheckout={handleCheckoutRemote}
                onTogglePin={togglePinnedBranch}
              />
              <BranchPicker
                role="local"
                label={t('Local branches (local)')}
                branches={localBranches}
                snapshot={snapshot}
                locale={state.locale}
                selected={state.picks.local}
                headName={head?.fullName}
                busy={state.busy}
                checkoutBranch={checkoutBranch}
                checkoutActive={
                  checkoutBranch !== null && (state.preparing || state.busy)
                }
                pinnedBranches={state.pinnedBranches}
                watchBranches={state.config.watchBranches}
                t={t}
                onSelect={(fullName) => handlePick('local', fullName)}
                onCheckout={handleCheckoutLocal}
                onTogglePin={togglePinnedBranch}
              />
            </div>
            <div className="direction-rail">
              <span className="direction-rail-line" aria-hidden="true" />
              <button
                type="button"
                className="direction-toggle"
                title={t('Reverse direction')}
                aria-label={t('Reverse direction')}
                onClick={handleReverseDirection}
              >
                {state.direction === 'remoteToLocal' ? '↓' : '↑'}
              </button>
            </div>
          </div>

          <ActionBar
            app={state}
            states={state.branchStates.filter(
              (item) => item.type !== 'sync' && item.type !== 'checkout'
            )}
            t={t}
            onAction={handleBranchAction}
          />
        </Accordion>

        <Accordion
          id="changes"
          label={t('Current changes')}
          badge={snapshot.changes.length}
          inline={changesSyncIndicator}
          open={state.sections.changes}
          onToggle={() => {
            const willOpen = !state.sections.changes;
            dispatch({ type: 'toggleSection', section: 'changes' });
            if (willOpen) {
              post({ type: 'refresh' });
            }
          }}
          onFocusEnter={() => post({ type: 'refresh' })}
          onHeightChange={handleSectionHeight}
          height={sectionHeights.changes}
          action={
            state.sections.changes ? (
              <>
                <button
                  type="button"
                  className="icon-button"
                  title={
                    snapshot.changes.length > 0
                      ? t('Stage all')
                      : t('No changes')
                  }
                  aria-label={t('Stage all')}
                  disabled={state.busy || snapshot.changes.length === 0}
                  onClick={stageAllChanges}
                >
                  {STAGE_ALL_ICON}
                </button>
                <button
                  type="button"
                  className="icon-button"
                  title={
                    snapshot.operationState.kind !== 'none'
                      ? t('Finish or abort the current operation first')
                      : !snapshot.hasCommits
                        ? t('This repository has no commits yet')
                        : snapshot.changes.length === 0
                          ? t('No changes')
                          : t('Discard all changes')
                  }
                  aria-label={t('Discard all changes')}
                  disabled={
                    state.busy ||
                    snapshot.changes.length === 0 ||
                    snapshot.operationState.kind !== 'none' ||
                    !snapshot.hasCommits
                  }
                  onClick={discardAllChanges}
                >
                  {TRASH_ICON}
                </button>
                <button
                  type="button"
                  className="icon-button"
                  title={
                    snapshot.operationState.kind !== 'none'
                      ? t('Finish or abort the current operation first')
                      : t('Undo last commit')
                  }
                  aria-label={t('Undo last commit')}
                  disabled={
                    state.busy ||
                    !snapshot.hasCommits ||
                    snapshot.operationState.kind !== 'none'
                  }
                  onClick={() => post({ type: 'undoLastCommit' })}
                >
                  {UNDO_COMMIT_ICON}
                </button>
                <button
                  type="button"
                  className="icon-button"
                  title={t('Refresh')}
                  aria-label={t('Refresh')}
                  onClick={() => post({ type: 'refresh' })}
                >
                  {REFRESH_ICON}
                </button>
              </>
            ) : undefined
          }
        >
          <ChangesList
            snapshot={snapshot}
            t={t}
            busy={state.busy}
            message={commitMessage}
            recentMessages={state.commits.items.map((item) => item.subject)}
            generatingMessage={generatingCommitMessage}
            onMessageChange={setCommitMessage}
            onGenerateMessage={requestCommitMessage}
            onOpen={(change, staged) =>
              post({
                type: 'openChangeDiff',
                path: change.relativePath,
                oldPath: change.oldPath,
                staged,
                untracked: change.untracked,
                workTreeStatus: change.workTreeStatus
              })
            }
            onOpenFile={(changes) =>
              post({
                type: 'openFile',
                paths: changes.map((change) => change.relativePath)
              })
            }
            onStage={(paths) => post({ type: 'stagePaths', paths })}
            onUnstage={(paths) => post({ type: 'unstagePaths', paths })}
            onDiscard={(paths, untracked) =>
              post({ type: 'discardPaths', paths, untracked })
            }
            onStash={openStashCreateFor}
            onIgnore={ignorePath}
            onCommit={(message) => {
              post({ type: 'commitChanges', message });
              setCommitMessage('');
              setGeneratingCommitMessage(false);
              commitMessageRequestId.current += 1;
            }}
            onCopy={(text) => post({ type: 'copyText', text })}
          />
        </Accordion>

        <Accordion
          id="stashes"
          label={t('Stashes (stash)')}
          badge={snapshot.stashes.length}
          open={state.sections.stashes}
          onToggle={() => toggleSection('stashes')}
          onHeightChange={handleSectionHeight}
          height={sectionHeights.stashes}
          action={
            <button
              type="button"
              className="icon-button"
              title={
                snapshot.changes.length > 0
                  ? t('Stash current changes')
                  : t('No changes')
              }
              aria-label={t('Stash current changes')}
              disabled={snapshot.changes.length === 0}
              onClick={openStashCreate}
            >
              {PLUS_ICON}
            </button>
          }
        >
          <StashList
            snapshot={snapshot}
            selection={state.selection}
            stashes={state.stashes}
            t={t}
            locale={state.locale}
            onSelectStash={selectStash}
            onStashCreate={openStashCreate}
            onToggleFiles={toggleStashFiles}
            onOpenFile={openCommitFile}
            onAction={handleStashAction}
            onDeleteStashes={dropStashes}
          />
        </Accordion>

        <Accordion
          id="merge-requests"
          label={t('Merge request records')}
          badge={
            state.mergeRequests.requestId > 0 && !state.mergeRequests.loading
              ? state.mergeRequests.items.length
              : undefined
          }
          open={state.sections.mergeRequests}
          onToggle={toggleMergeRequests}
          onHeightChange={handleSectionHeight}
          height={sectionHeights['merge-requests']}
          action={
            state.sections.mergeRequests ? (
              <button
                type="button"
                className="icon-button"
                title={t('Refresh')}
                aria-label={t('Refresh')}
                disabled={state.mergeRequests.loading}
                onClick={() => requestMergeRequests()}
              >
                {REFRESH_ICON}
              </button>
            ) : undefined
          }
        >
          <MergeRequestsPanel
            state={state.mergeRequests}
            currentBranch={snapshot.currentBranch}
            locale={state.locale}
            pinnedSources={state.pinnedMergeRequestSources}
            watchBranches={state.config.watchBranches}
            onTogglePinSource={togglePinnedMergeRequestSource}
            t={t}
            onFilter={(filter) =>
              dispatch({ type: 'mergeRequestFilter', filter })
            }
            onToggleMine={(value) =>
              dispatch({ type: 'mergeRequestOnlyMine', value })
            }
            onToggleDiff={toggleMergeRequestDiff}
            onReview={reviewMergeRequestItem}
            onApprove={approveMergeRequestItem}
            onMerge={mergeMergeRequestItem}
            onCloseReview={closeMergeRequestReview}
            onLoadMore={loadMoreMergeRequests}
            onOpenCommitFile={openCommitFile}
            onOpenExternal={(url) => post({ type: 'openExternal', url })}
            onCopy={(text) => post({ type: 'copyText', text })}
          />
        </Accordion>

        <Accordion
          id="commits"
          label={t('Commits')}
          badge={state.commits.total}
          open={state.sections.commits}
          onToggle={() => toggleSection('commits')}
          onHeightChange={handleSectionHeight}
          height={sectionHeights.commits}
        >
          <CommitPanel
            app={state}
            t={t}
            branch={focusBranch ?? ''}
            branches={localBranches}
            onBranchChange={handleCommitBranch}
            onToggleMine={handleToggleMine}
            onQueryChange={handleCommitQuery}
            onLoadMore={handleLoadMore}
            onToggleCommitFiles={toggleCommitFiles}
            onOpenCommitFile={openCommitFile}
            onRequestCommitSummary={requestCommitSummary}
            onRequestCommitContainment={requestCommitContainment}
            onSelectTag={selectTag}
            onCopy={(text) => post({ type: 'copyText', text })}
            onContextAction={handleCommitContextAction}
            onRevertCommit={handleRevertCommit}
            onRevertCommitFile={handleRevertCommitFile}
          />
          {state.selection.kind === 'tag' && (
            <InlineActions
              expected={[
                {
                  type: 'pushTag',
                  label: t('Push tag'),
                  icon: ACTION_ICONS.pushTag
                },
                {
                  type: 'deleteTag',
                  label: t('Delete local tag'),
                  icon: ACTION_ICONS.deleteTag
                },
                {
                  type: 'deleteRemoteTag',
                  label: t('Delete remote tag'),
                  icon: ACTION_ICONS.deleteRemoteTag
                }
              ]}
              states={state.states.filter((item) => item.group === 'tag')}
              onAction={handleSelectionAction}
            />
          )}
        </Accordion>

        <Accordion
          id="reflog"
          label={t('Reflog')}
          badge={snapshot.reflog?.length ?? 0}
          open={state.sections.reflog}
          onToggle={() => toggleSection('reflog')}
          onHeightChange={handleSectionHeight}
          height={sectionHeights.reflog}
        >
          <ReflogPanel
            entries={snapshot.reflog ?? []}
            locale={state.locale}
            t={t}
            canAct={Boolean(head)}
            onAction={handleReflogAction}
            onCopy={(text) => post({ type: 'copyText', text })}
          />
        </Accordion>

        <Accordion
          id="command-log"
          label={t('Command log')}
          badge={state.runs.length}
          open={state.sections.console}
          onToggle={() => toggleSection('console')}
          onHeightChange={handleSectionHeight}
          height={sectionHeights['command-log']}
          action={
            state.runs.length > 0 ? (
              <button
                type="button"
                className="ghost-button"
                onClick={() => {
                  post({ type: 'clearCommandLog' });
                  dispatch({ type: 'clearLogs' });
                }}
              >
                {t('Clear')}
              </button>
            ) : undefined
          }
        >
          <ConsolePanel
            app={state}
            t={t}
            onOpenScm={() => post({ type: 'openScmView' })}
            onAbort={handleAbort}
          />
        </Accordion>
      </div>

      {state.dialog &&
        (state.dialog.kind === 'mergeRequest' ? (
          <MergeRequestDialog
            app={state}
            t={t}
            sending={state.mergeRequestSending}
            members={state.projectMembers}
            onTogglePin={handleToggleMemberPin}
            onOpenCommitFile={openCommitFile}
            onClose={() => dispatch({ type: 'closeDialog' })}
            onSubmit={handleMergeRequestSubmit}
          />
        ) : (
          <ConfirmDialog
            dialog={state.dialog}
            app={state}
            t={t}
            onClose={handleCloseDialog}
            onSubmitOptions={handleDialogOptions}
            onConfirm={handleConfirm}
            onCancelPrepared={handleCancelPrepared}
            onDontShowAgain={handleDontShowAgain}
            onStashCreate={handleStashCreateSubmit}
            onRequestRevision={requestRevisionInfo}
          />
        ))}

      <Toast
        notification={state.notification}
        t={t}
        onDismiss={(id) => dispatch({ type: 'clearNotification', id })}
        onViewLog={state.runs.length > 0 ? handleViewLog : undefined}
        viewLogLabel={t('View log')}
        onOpenLink={(url) => post({ type: 'openExternal', url })}
      />
    </div>
  );
}

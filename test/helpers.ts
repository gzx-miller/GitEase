import { createTranslator } from '../src/i18n';
import type { GitResult, GitService } from '../src/git/gitService';
import type { RefComparison, SelectionAnalysis } from '../src/git/actions/analysis';
import type {
  BranchRef,
  Config,
  RemoteRisk,
  RepoSnapshot,
  StashRef,
  TagRef
} from '../src/git/types';

export const config: Config = {
  confirmBeforeRun: true,
  confirmDestructiveAlways: true,
  autoRefresh: true,
  commitPageSize: 100,
  protectedBranches: ['main', 'master']
};

export const t = createTranslator('en');

export function makeBranch(
  input: Partial<BranchRef> & { name: string; sha: string }
): BranchRef {
  const kind = input.kind ?? 'local';
  return {
    kind,
    fullName:
      kind === 'local' ? `refs/heads/${input.name}` : `refs/remotes/${input.name}`,
    head: false,
    commitDate: 1_700_000_000,
    subject: '',
    ahead: 0,
    behind: 0,
    ...input
  };
}

export function makeSnapshot(overrides: Partial<RepoSnapshot> = {}): RepoSnapshot {
  return {
    root: 'C:/repo',
    name: 'repo',
    currentBranch: 'main',
    branches: [],
    stashes: [],
    tags: [],
    changes: [],
    remotes: ['origin'],
    operationState: { kind: 'none', conflictedFiles: [] },
    userEmail: 'me@example.com',
    gitVersion: '2.54.0',
    hasCommits: true,
    dirty: false,
    dirtyFiles: 0,
    ...overrides
  };
}

export function makeAnalysis(
  snapshot: RepoSnapshot,
  selected: BranchRef[],
  extra: Partial<SelectionAnalysis> = {}
): SelectionAnalysis {
  const headRef = snapshot.branches.find(
    (branch) => branch.kind === 'local' && branch.head
  );
  return {
    selection: {
      kind: 'branches' as const,
      refs: selected.map((branch) => branch.fullName)
    },
    selected,
    a: selected[0],
    b: selected[1],
    headRef,
    comparisons: {},
    mergeStatus: {},
    dirty: snapshot.dirty,
    dirtyFiles: snapshot.dirtyFiles,
    operationInProgress: snapshot.operationState.kind !== 'none',
    currentBranch: snapshot.currentBranch,
    detached: !snapshot.currentBranch,
    remotes: snapshot.remotes,
    tags: snapshot.tags.map((tag) => tag.name),
    commitShas: [],
    ...extra
  };
}

export function makeComparison(
  overrides: Partial<RefComparison> = {}
): RefComparison {
  return {
    leftOnly: 0,
    rightOnly: 0,
    leftIsAncestorOfRight: false,
    rightIsAncestorOfLeft: false,
    leftOnlySamples: [],
    rightOnlySamples: [],
    ...overrides
  };
}

export function addComparison(
  analysis: SelectionAnalysis,
  left: BranchRef,
  right: BranchRef,
  overrides: Partial<RefComparison> = {}
): void {
  analysis.comparisons[`${left.sha}|${right.sha}`] = makeComparison(overrides);
}

export function makeStash(overrides: Partial<StashRef> = {}): StashRef {
  return {
    index: 0,
    ref: 'stash@{0}',
    sha: 'stashsha',
    message: 'work in progress',
    rawSubject: 'WIP on main: 1234567 work in progress',
    date: 1_700_000_000,
    baseSha: 'bbb',
    branchName: 'main',
    linkedBranch: 'main',
    ...overrides
  };
}

export function makeTag(overrides: Partial<TagRef> = {}): TagRef {
  return {
    name: 'v1.0.0',
    sha: 'tagsha',
    annotated: false,
    subject: 'release',
    date: 1_700_000_000,
    ...overrides
  };
}

export function makeRemoteRisk(overrides: Partial<RemoteRisk> = {}): RemoteRisk {
  return {
    kind: 'rewound',
    remoteRef: 'origin/main',
    previousTip: 'old',
    currentTip: 'new',
    removedCount: 2,
    localRemovedCount: 2,
    localContainsRemoved: true,
    detectedAt: 1_700_000_000,
    ...overrides
  };
}

export type ServiceHandler = (args: string[]) => Partial<GitResult> | undefined;

export function makeService(handler: ServiceHandler): GitService {
  return {
    run: async (args: string[]): Promise<GitResult> => ({
      command: ['git', ...args].join(' '),
      args,
      stdout: '',
      stderr: '',
      exitCode: 0,
      durationMs: 1,
      ...(handler(args) ?? {})
    })
  } as unknown as GitService;
}

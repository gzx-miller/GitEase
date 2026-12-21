import type { GitService } from '../gitService';
import type {
  BranchRef,
  CommitSample,
  RepoSnapshot,
  Selection,
  StashRef,
  TagRef,
  TagRemoteStatus
} from '../types';
import { parseRevListCount, splitRecords } from '../parsers';

export interface RefComparison {
  leftOnly: number;
  rightOnly: number;
  leftIsAncestorOfRight: boolean;
  rightIsAncestorOfLeft: boolean;
  leftOnlySamples: CommitSample[];
  rightOnlySamples: CommitSample[];
}

export interface MergeStatus {
  mergedIntoHead: boolean;
  aheadOfHead: number;
}

export interface SelectionAnalysis {
  selection: Selection;
  selected: BranchRef[];
  a?: BranchRef;
  b?: BranchRef;
  headRef?: BranchRef;
  comparisons: Record<string, RefComparison>;
  tracking?: { local: BranchRef; remote: BranchRef };
  mergeStatus: Record<string, MergeStatus>;
  dirty: boolean;
  dirtyFiles: number;
  operationInProgress: boolean;
  currentBranch: string | null;
  detached: boolean;
  remotes: string[];
  tags: string[];
  tag?: TagRef;
  tagRemoteStatus?: TagRemoteStatus;
  stash?: StashRef;
  commitShas: string[];
}

const CACHE_TTL_MS = 5000;
const compareCache = new Map<string, { at: number; value: RefComparison }>();

export function clearComparisonCache(): void {
  compareCache.clear();
}

function parseSamples(stdout: string): CommitSample[] {
  return splitRecords(stdout)
    .map((line) => line.split('\u0000'))
    .filter((parts) => parts.length >= 2)
    .map((parts) => ({ sha: parts[0], subject: parts[1] }));
}

function reverseComparison(compare: RefComparison): RefComparison {
  return {
    leftOnly: compare.rightOnly,
    rightOnly: compare.leftOnly,
    leftIsAncestorOfRight: compare.rightIsAncestorOfLeft,
    rightIsAncestorOfLeft: compare.leftIsAncestorOfRight,
    leftOnlySamples: compare.rightOnlySamples,
    rightOnlySamples: compare.leftOnlySamples
  };
}

function comparisonKey(leftSha: string, rightSha: string): string {
  return `${leftSha}|${rightSha}`;
}

export function getComparison(
  analysis: SelectionAnalysis,
  leftSha: string,
  rightSha: string
): RefComparison | undefined {
  if (leftSha === rightSha) {
    return {
      leftOnly: 0,
      rightOnly: 0,
      leftIsAncestorOfRight: true,
      rightIsAncestorOfLeft: true,
      leftOnlySamples: [],
      rightOnlySamples: []
    };
  }
  const direct = analysis.comparisons[comparisonKey(leftSha, rightSha)];
  if (direct) {
    return direct;
  }
  const reverse = analysis.comparisons[comparisonKey(rightSha, leftSha)];
  return reverse ? reverseComparison(reverse) : undefined;
}

async function compareRefs(
  service: GitService,
  left: BranchRef,
  right: BranchRef
): Promise<RefComparison> {
  if (left.sha === right.sha) {
    return {
      leftOnly: 0,
      rightOnly: 0,
      leftIsAncestorOfRight: true,
      rightIsAncestorOfLeft: true,
      leftOnlySamples: [],
      rightOnlySamples: []
    };
  }

  const key = comparisonKey(left.sha, right.sha);
  const cached = compareCache.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.value;
  }

  const [countResult, leftAncestor, rightAncestor, leftLog, rightLog] = await Promise.all([
    service.run(['rev-list', '--left-right', '--count', `${left.sha}...${right.sha}`]),
    service.run(['merge-base', '--is-ancestor', left.sha, right.sha]),
    service.run(['merge-base', '--is-ancestor', right.sha, left.sha]),
    service.run(['log', '--format=%h%x00%s', '-n', '3', left.sha, `^${right.sha}`]),
    service.run(['log', '--format=%h%x00%s', '-n', '3', right.sha, `^${left.sha}`])
  ]);

  const counts = parseRevListCount(countResult.stdout);
  const value: RefComparison = {
    leftOnly: counts.left,
    rightOnly: counts.right,
    leftIsAncestorOfRight: leftAncestor.exitCode === 0,
    rightIsAncestorOfLeft: rightAncestor.exitCode === 0,
    leftOnlySamples: parseSamples(leftLog.stdout),
    rightOnlySamples: parseSamples(rightLog.stdout)
  };
  compareCache.set(key, { at: Date.now(), value });
  return value;
}

function makeHeadRef(snapshot: RepoSnapshot): BranchRef | undefined {
  if (snapshot.currentBranch) {
    const branch = snapshot.branches.find(
      (item) => item.kind === 'local' && item.name === snapshot.currentBranch
    );
    if (branch) {
      return branch;
    }
  }
  if (snapshot.detachedSha) {
    return {
      name: 'HEAD',
      fullName: 'HEAD',
      kind: 'local',
      head: true,
      sha: snapshot.detachedSha,
      commitDate: 0,
      subject: '',
      ahead: 0,
      behind: 0
    };
  }
  return undefined;
}

function findTracking(
  snapshot: RepoSnapshot,
  selected: BranchRef[]
): { local: BranchRef; remote: BranchRef } | undefined {
  const remotes = snapshot.branches.filter((branch) => branch.kind === 'remote');
  const locals = snapshot.branches.filter((branch) => branch.kind === 'local');

  if (selected.length === 2) {
    const [first, second] = selected;
    if (first.kind === 'local' && second.kind === 'remote' && first.upstream === second.name) {
      return { local: first, remote: second };
    }
    if (second.kind === 'local' && first.kind === 'remote' && second.upstream === first.name) {
      return { local: second, remote: first };
    }
    return undefined;
  }

  if (selected.length === 1 && selected[0].kind === 'local' && selected[0].upstream) {
    const remote = remotes.find((branch) => branch.name === selected[0].upstream);
    if (remote) {
      return { local: selected[0], remote };
    }
  }

  if (selected.length === 0) {
    const head = locals.find((branch) => branch.head);
    if (head?.upstream) {
      const remote = remotes.find((branch) => branch.name === head.upstream);
      if (remote) {
        return { local: head, remote };
      }
    }
  }

  return undefined;
}

export async function analyzeSelection(
  service: GitService,
  snapshot: RepoSnapshot,
  selection: Selection,
  extra?: { tagRemoteStatus?: TagRemoteStatus }
): Promise<SelectionAnalysis> {
  const headRef = makeHeadRef(snapshot);
  const analysis: SelectionAnalysis = {
    selection,
    selected: [],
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
    commitShas: []
  };

  if (selection.kind === 'branches') {
    analysis.selected = selection.refs
      .map((fullName) => snapshot.branches.find((branch) => branch.fullName === fullName))
      .filter((branch): branch is BranchRef => Boolean(branch))
      .slice(0, 2);
    analysis.a = analysis.selected[0];
    analysis.b = analysis.selected[1];

    const jobs: Promise<void>[] = [];
    if (analysis.a && analysis.b) {
      jobs.push(
        compareRefs(service, analysis.a, analysis.b).then((compare) => {
          analysis.comparisons[comparisonKey(analysis.a!.sha, analysis.b!.sha)] = compare;
        })
      );
    }
    if (analysis.a && headRef && analysis.a.sha !== headRef.sha) {
      jobs.push(
        compareRefs(service, analysis.a, headRef).then((compare) => {
          analysis.comparisons[comparisonKey(analysis.a!.sha, headRef.sha)] = compare;
        })
      );
    }
    if (analysis.b && headRef && analysis.b.sha !== headRef.sha) {
      jobs.push(
        compareRefs(service, analysis.b, headRef).then((compare) => {
          analysis.comparisons[comparisonKey(analysis.b!.sha, headRef.sha)] = compare;
        })
      );
    }
    await Promise.all(jobs);

    analysis.tracking = findTracking(snapshot, analysis.selected);

    for (const branch of analysis.selected) {
      if (branch.kind !== 'local') {
        continue;
      }
      if (!headRef) {
        analysis.mergeStatus[branch.fullName] = { mergedIntoHead: false, aheadOfHead: 0 };
        continue;
      }
      if (branch.sha === headRef.sha) {
        analysis.mergeStatus[branch.fullName] = { mergedIntoHead: true, aheadOfHead: 0 };
        continue;
      }
      const [ancestor, ahead] = await Promise.all([
        service.run(['merge-base', '--is-ancestor', branch.sha, headRef.sha]),
        service.run(['rev-list', '--count', `${headRef.sha}..${branch.sha}`])
      ]);
      const aheadCount = Number.parseInt(ahead.stdout.trim(), 10);
      analysis.mergeStatus[branch.fullName] = {
        mergedIntoHead: ancestor.exitCode === 0,
        aheadOfHead: Number.isFinite(aheadCount) ? aheadCount : 0
      };
    }
  } else if (selection.kind === 'stash') {
    analysis.stash = snapshot.stashes.find((stash) => stash.ref === selection.stashRef);
  } else if (selection.kind === 'tag') {
    analysis.tag = snapshot.tags.find((tag) => tag.name === selection.tagName);
    analysis.tagRemoteStatus = extra?.tagRemoteStatus ?? analysis.tag?.remoteStatus;
  } else if (selection.kind === 'commits') {
    analysis.commitShas = [...selection.shas];
  }

  return analysis;
}

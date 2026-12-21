import type { BranchRef, RepoSnapshot, Selection } from '../../src/git/types';

export type Direction = 'remoteToLocal' | 'localToRemote';

export interface BranchPicks {
  local?: string;
  remote?: string;
}

export function currentHead(
  snapshot: RepoSnapshot | null | undefined
): BranchRef | undefined {
  return snapshot?.branches.find((branch) => branch.kind === 'local' && branch.head);
}

export function deriveSelection(
  picks: BranchPicks,
  direction: Direction
): Selection {
  if (picks.remote && picks.local) {
    return {
      kind: 'branches',
      refs:
        direction === 'remoteToLocal'
          ? [picks.remote, picks.local]
          : [picks.local, picks.remote]
    };
  }
  if (picks.remote) {
    return { kind: 'branches', refs: [picks.remote] };
  }
  if (picks.local) {
    return { kind: 'branches', refs: [picks.local] };
  }
  return { kind: 'branches', refs: [] };
}

export function defaultSelection(
  snapshot: RepoSnapshot | null | undefined,
  direction: Direction
): Selection {
  const head = currentHead(snapshot);
  if (!snapshot || !head) {
    return { kind: 'branches', refs: [] };
  }
  const upstream = head.upstream
    ? snapshot.branches.find(
        (branch) => branch.kind === 'remote' && branch.name === head.upstream
      )
    : undefined;
  if (!upstream) {
    return { kind: 'branches', refs: [head.fullName] };
  }
  return {
    kind: 'branches',
    refs:
      direction === 'remoteToLocal'
        ? [upstream.fullName, head.fullName]
        : [head.fullName, upstream.fullName]
  };
}

export function resolveSelection(
  snapshot: RepoSnapshot | null | undefined,
  picks: BranchPicks,
  direction: Direction
): Selection {
  if (!snapshot) {
    return deriveSelection(picks, direction);
  }
  const head = currentHead(snapshot);
  const localFullName = picks.local ?? head?.fullName;
  const localBranch = localFullName
    ? snapshot.branches.find(
        (branch) => branch.kind === 'local' && branch.fullName === localFullName
      )
    : undefined;
  const upstream = localBranch?.upstream;
  const remoteFullName =
    picks.remote ??
    (upstream
      ? snapshot.branches.find(
          (branch) => branch.kind === 'remote' && branch.name === upstream
        )?.fullName
      : undefined);
  if (localFullName && remoteFullName) {
    return {
      kind: 'branches',
      refs:
        direction === 'remoteToLocal'
          ? [remoteFullName, localFullName]
          : [localFullName, remoteFullName]
    };
  }
  if (localFullName) {
    return { kind: 'branches', refs: [localFullName] };
  }
  if (remoteFullName) {
    return { kind: 'branches', refs: [remoteFullName] };
  }
  return { kind: 'branches', refs: [] };
}

export function applyPick(
  picks: BranchPicks,
  role: keyof BranchPicks,
  fullName: string | null
): BranchPicks {
  const next: BranchPicks = { ...picks };
  const value = fullName ?? undefined;
  if (role === 'local') {
    next.local = value;
  } else {
    next.remote = next.remote === value ? undefined : value;
  }
  return next;
}

export function branchPicksFromSelection(
  selection: Selection,
  snapshot: RepoSnapshot | null | undefined
): BranchPicks {
  if (!snapshot || selection.kind !== 'branches') {
    return {};
  }
  const picks: BranchPicks = {};
  for (const fullName of selection.refs) {
    const branch = snapshot.branches.find((item) => item.fullName === fullName);
    if (!branch) {
      continue;
    }
    if (branch.kind === 'local') {
      picks.local = picks.local ?? branch.fullName;
    } else {
      picks.remote = picks.remote ?? branch.fullName;
    }
  }
  return picks;
}

export function hasBranchPicks(picks: BranchPicks): boolean {
  return Boolean(picks.local || picks.remote);
}

export function sanitizePicks(
  picks: BranchPicks,
  snapshot: RepoSnapshot | null
): BranchPicks {
  if (!snapshot) {
    return {};
  }
  const valid = new Set(snapshot.branches.map((branch) => branch.fullName));
  const pick = (value: string | undefined): string | undefined =>
    value && valid.has(value) ? value : undefined;
  return {
    local: pick(picks.local),
    remote: pick(picks.remote)
  };
}

export function defaultRemoteName(
  snapshot: RepoSnapshot | null | undefined
): string | undefined {
  if (!snapshot || snapshot.remotes.length === 0) {
    return undefined;
  }
  if (snapshot.remotes.includes('origin')) {
    return 'origin';
  }
  return snapshot.remotes[0];
}

export function remoteBranchesOf(
  snapshot: RepoSnapshot,
  remoteName: string | undefined
): BranchRef[] {
  if (!remoteName) {
    return [];
  }
  return snapshot.branches.filter(
    (branch) => branch.kind === 'remote' && branch.remote === remoteName
  );
}

export function resolveWatchBranches(
  branches: BranchRef[],
  names: string[]
): BranchRef[] {
  const seen = new Set<string>();
  const result: BranchRef[] = [];
  for (const name of names) {
    const local = branches.find(
      (branch) => branch.kind === 'local' && branch.name === name
    );
    const remotes = branches.filter(
      (branch) =>
        branch.kind === 'remote' &&
        (branch.name === name || branch.remoteBranch === name)
    );
    const remote =
      remotes.find((branch) => branch.remote === 'origin') ?? remotes[0];
    const match = remote ?? local;
    if (match && !seen.has(match.fullName)) {
      seen.add(match.fullName);
      result.push(match);
    }
  }
  return result;
}

export function branchDisplayName(
  branch: BranchRef,
  snapshot: RepoSnapshot
): string {
  if (branch.kind === 'local') {
    return branch.name;
  }
  if (snapshot.remotes.length > 1) {
    return branch.name;
  }
  return branch.remoteBranch ?? branch.name;
}

export function sortForPicker(
  branches: BranchRef[],
  pinned: Array<string | null | undefined>
): BranchRef[] {
  const pinIndex = (branch: BranchRef): number => {
    const index = pinned.findIndex(
      (fullName) => Boolean(fullName) && fullName === branch.fullName
    );
    return index === -1 ? Number.MAX_SAFE_INTEGER : index;
  };
  return [...branches].sort(
    (a, b) => pinIndex(a) - pinIndex(b) || b.commitDate - a.commitDate
  );
}

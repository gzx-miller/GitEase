import { describe, expect, it } from 'vitest';
import { buildActionStates } from '../src/git/actions/buildActionStates';
import { buildBranchActionStates, resolvePushPair } from '../src/git/actions/buildBranchActions';
import { buildCommitActionStates } from '../src/git/actions/buildCommitActions';
import { buildStashActionStates } from '../src/git/actions/buildStashActions';
import { buildTagActionStates } from '../src/git/actions/buildTagActions';
import type { ActionOptions, ActionState, ActionType, Config } from '../src/git/types';
import type { SelectionAnalysis } from '../src/git/actions/analysis';
import {
  addComparison,
  config,
  makeAnalysis,
  makeBranch,
  makeRemoteRisk,
  makeSnapshot,
  makeStash,
  makeTag,
  t
} from './helpers';

function build(
  analysis: SelectionAnalysis,
  snapshot: ReturnType<typeof makeSnapshot>,
  options: ActionOptions = {},
  cfg: Config = config
) {
  return buildBranchActionStates({ analysis, snapshot, t, options, config: cfg });
}

function stateOf(
  result: ReturnType<typeof build>,
  type: ActionType
): ActionState {
  const state = result.states.find((item) => item.type === type);
  if (!state) {
    throw new Error(`Missing action state: ${type}`);
  }
  return state;
}

function localAheadScenario() {
  const main = makeBranch({
    name: 'main',
    sha: 'aaa',
    head: true,
    upstream: 'origin/main',
    ahead: 2
  });
  const originMain = makeBranch({
    name: 'origin/main',
    kind: 'remote',
    remote: 'origin',
    remoteBranch: 'main',
    sha: 'bbb'
  });
  const snapshot = makeSnapshot({ branches: [main, originMain] });
  const analysis = makeAnalysis(snapshot, [main], {
    tracking: { local: main, remote: originMain }
  });
  addComparison(analysis, main, originMain, {
    leftOnly: 2,
    rightOnly: 0,
    rightIsAncestorOfLeft: true
  });
  return { main, originMain, snapshot, analysis };
}

describe('branch action matrix', () => {
  it('disables every branch action without a selection', () => {
    const main = makeBranch({ name: 'main', sha: 'aaa', head: true });
    const originMain = makeBranch({
      name: 'origin/main',
      kind: 'remote',
      remote: 'origin',
      remoteBranch: 'main',
      sha: 'aaa'
    });
    const snapshot = makeSnapshot({ branches: [main, originMain] });
    const analysis = makeAnalysis(snapshot, []);
    const result = build(analysis, snapshot);

    expect(result.states.map((state) => state.type).sort()).toEqual(
      [
        'checkout',
        'createBranch',
        'createTag',
        'deleteBranch',
        'forcePush',
        'merge',
        'mergeRequest',
        'pull',
        'publishBranch',
        'push',
        'renameBranch',
        'reset',
        'sync'
      ].sort()
    );
    for (const state of result.states) {
      expect(state.enabled, state.type).toBe(false);
    }
  });

  it('enables publishing a local branch that does not exist on the remote', () => {
    const feature = makeBranch({
      name: 'feature',
      sha: 'ccc',
      head: true,
      upstream: 'origin/main'
    });
    const main = makeBranch({ name: 'main', sha: 'aaa' });
    const originMain = makeBranch({
      name: 'origin/main',
      kind: 'remote',
      remote: 'origin',
      remoteBranch: 'main',
      sha: 'aaa'
    });
    const snapshot = makeSnapshot({ branches: [feature, main, originMain] });
    const analysis = makeAnalysis(snapshot, [originMain, feature], {
      tracking: { local: feature, remote: originMain }
    });

    const result = build(analysis, snapshot);
    const publish = stateOf(result, 'publishBranch');

    expect(publish.enabled).toBe(true);
    expect(publish.summary).toBe('Publish feature to origin and set upstream');
    expect(result.commands.publishBranch?.map((command) => command.argv)).toEqual([
      ['push', '-u', 'origin', 'feature']
    ]);
    expect(publish.risk.reasons).toContain(
      'This will change the upstream of feature from origin/main to origin/feature'
    );
  });

  it('keeps the current branch selected as the only enabled common action', () => {
    const main = makeBranch({
      name: 'main',
      sha: 'aaa',
      head: true,
      upstream: 'origin/main',
      ahead: 2
    });
    const originMain = makeBranch({
      name: 'origin/main',
      kind: 'remote',
      remote: 'origin',
      remoteBranch: 'main',
      sha: 'bbb'
    });
    const snapshot = makeSnapshot({ branches: [main, originMain] });
    const analysis = makeAnalysis(snapshot, [main], {
      tracking: { local: main, remote: originMain }
    });
    addComparison(analysis, main, originMain, {
      leftOnly: 2,
      rightOnly: 0,
      rightIsAncestorOfLeft: true
    });
    const result = build(analysis, snapshot);

    const checkout = stateOf(result, 'checkout');
    expect(checkout.enabled).toBe(false);
    expect(checkout.summary).toBe('Already on this branch');

    const create = stateOf(result, 'createBranch');
    expect(create.enabled).toBe(true);
    expect(create.summary).toBe('Create from main');
    expect(create.dialog).toBe('create');
  });

  it('predicts push, pull and sync results from tracking counts', () => {
    const { main, originMain, snapshot, analysis } = localAheadScenario();
    const result = build(analysis, snapshot);

    const push = stateOf(result, 'push');
    expect(push.enabled).toBe(true);
    expect(push.summary).toBe('Push 2 commits');
    expect(push.commands).toEqual([
      'git fetch origin --prune',
      'git push origin refs/heads/main:refs/heads/main'
    ]);
    expect(result.commands.push?.map((command) => command.argv)).toEqual([
      ['push', 'origin', 'refs/heads/main:refs/heads/main']
    ]);

    const pull = stateOf(result, 'pull');
    expect(pull.enabled).toBe(false);
    expect(pull.summary).toBe('Already up to date');

    const sync = stateOf(result, 'sync');
    expect(sync.enabled).toBe(true);
    expect(sync.summary).toBe('↓0 ↑2 · pull then push');
    expect(result.commands.sync?.map((command) => command.argv)).toEqual([
      ['fetch', 'origin', '--prune'],
      ['merge', 'origin/main'],
      ['push', 'origin', 'refs/heads/main:refs/heads/main']
    ]);

    const pair = resolvePushPair(analysis, snapshot);
    expect(pair).toMatchObject({
      source: main,
      dest: originMain,
      remote: 'origin',
      destBranch: 'main',
      explicit: false
    });
  });

  it('enables pull when the local branch is behind', () => {
    const main = makeBranch({
      name: 'main',
      sha: 'aaa',
      head: true,
      upstream: 'origin/main',
      behind: 2
    });
    const originMain = makeBranch({
      name: 'origin/main',
      kind: 'remote',
      remote: 'origin',
      remoteBranch: 'main',
      sha: 'bbb'
    });
    const snapshot = makeSnapshot({ branches: [main, originMain] });
    const analysis = makeAnalysis(snapshot, [main], {
      tracking: { local: main, remote: originMain }
    });
    addComparison(analysis, main, originMain, {
      rightOnly: 2,
      leftIsAncestorOfRight: true
    });
    const result = build(analysis, snapshot);

    const pull = stateOf(result, 'pull');
    expect(pull.enabled).toBe(true);
    expect(pull.summary).toBe('Pull 2 commits');
    expect(result.commands.pull?.map((command) => command.argv)).toEqual([
      ['pull', '--no-rebase']
    ]);

    const push = stateOf(result, 'push');
    expect(push.enabled).toBe(false);
    expect(push.summary).toBe('Nothing to push');

    const sync = stateOf(result, 'sync');
    expect(sync.enabled).toBe(true);
    expect(sync.summary).toBe('↓2 ↑0 · pull then push');
  });

  it('warns about dirty trees and protected branches', () => {
    const main = makeBranch({
      name: 'main',
      sha: 'aaa',
      head: true,
      upstream: 'origin/main',
      ahead: 1
    });
    const originMain = makeBranch({
      name: 'origin/main',
      kind: 'remote',
      remote: 'origin',
      remoteBranch: 'main',
      sha: 'bbb'
    });
    const feature = makeBranch({ name: 'feature', sha: 'fff' });
    const snapshot = makeSnapshot({
      branches: [main, originMain, feature],
      dirty: true,
      dirtyFiles: 2
    });

    const dirtyResult = build(makeAnalysis(snapshot, [feature]), snapshot);
    const checkout = stateOf(dirtyResult, 'checkout');
    expect(checkout.enabled).toBe(true);
    expect(checkout.risk.level).toBe('info');
    expect(checkout.risk.reasons).toContain('Working tree has uncommitted changes');
    expect(checkout.risk.dirtyFiles).toBe(2);

    const pushAnalysis = makeAnalysis(snapshot, [main], {
      tracking: { local: main, remote: originMain }
    });
    addComparison(pushAnalysis, main, originMain, {
      leftOnly: 1,
      rightIsAncestorOfLeft: true
    });
    const push = stateOf(build(pushAnalysis, snapshot), 'push');
    expect(push.enabled).toBe(true);
    expect(push.risk.reasons).toContain('Protected branch: main');
  });
});

describe('remote rewound risk', () => {
  function scenario() {
    const main = makeBranch({
      name: 'main',
      sha: 'local',
      head: true,
      upstream: 'origin/main',
      ahead: 3
    });
    const originMain = makeBranch({
      name: 'origin/main',
      kind: 'remote',
      remote: 'origin',
      remoteBranch: 'main',
      sha: 'remote',
      remoteRisk: makeRemoteRisk({ currentTip: 'remote', localRemovedCount: 3 })
    });
    const snapshot = makeSnapshot({ branches: [main, originMain] });
    const analysis = makeAnalysis(snapshot, [main], {
      tracking: { local: main, remote: originMain }
    });
    addComparison(analysis, main, originMain, {
      leftOnly: 3,
      rightOnly: 0,
      rightIsAncestorOfLeft: true
    });
    return build(analysis, snapshot);
  }

  it('escalates push and sync to destructive with restored commits', () => {
    const result = scenario();

    const push = stateOf(result, 'push');
    expect(push.enabled).toBe(true);
    expect(push.risk.level).toBe('destructive');
    expect(push.risk.requiresAcknowledge).toBe(true);
    expect(push.risk.restoredCommits?.count).toBe(3);
    expect(push.risk.acknowledgeText).toContain('restore 3 commits');
    expect(push.risk.reasons).toContain(
      'Remote branch was rewound; pushing will restore removed commits.'
    );

    const sync = stateOf(result, 'sync');
    expect(sync.enabled).toBe(true);
    expect(sync.risk.level).toBe('destructive');
    expect(sync.risk.restoredCommits?.count).toBe(3);
    expect(sync.risk.requiresAcknowledge).toBe(true);

    const pull = stateOf(result, 'pull');
    expect(pull.risk.level).toBe('warning');
    expect(pull.risk.reasons).toContain(
      'Remote branch was rewound; pulling may create an unexpected merge'
    );
  });

  it('always uses force-with-lease and a destructive acknowledgement', () => {
    const result = scenario();
    const force = stateOf(result, 'forcePush');
    expect(force.enabled).toBe(true);
    expect(force.risk.level).toBe('destructive');
    expect(force.risk.requiresAcknowledge).toBe(true);
    expect(force.risk.acknowledgeText).toContain('force push overwrites the remote');
    expect(force.risk.remoteRisk?.kind).toBe('rewound');

    const command = result.commands.forcePush?.[0];
    expect(command?.argv).toEqual([
      'push',
      '--force-with-lease=refs/heads/main:remote',
      'origin',
      'refs/heads/main:refs/heads/main'
    ]);
    expect(command?.argv).not.toContain('--force');
    expect(command?.argv).not.toContain('-f');
  });
});

describe('merge and reset', () => {
  it('reports fast-forward merges and merge commits', () => {
    const feature = makeBranch({ name: 'feature', sha: 'fff' });
    const develop = makeBranch({ name: 'develop', sha: 'ddd', head: true });
    const snapshot = makeSnapshot({
      currentBranch: 'develop',
      branches: [feature, develop]
    });

    const ffAnalysis = makeAnalysis(snapshot, [feature, develop]);
    addComparison(ffAnalysis, feature, develop, {
      leftOnly: 2,
      rightOnly: 0,
      rightIsAncestorOfLeft: true
    });
    const ffResult = build(ffAnalysis, snapshot);
    const ffMerge = stateOf(ffResult, 'merge');
    expect(ffMerge.enabled).toBe(true);
    expect(ffMerge.summary).toBe('Merge 2 commits · fast-forward');
    expect(ffMerge.risk.level).toBe('none');
    expect(ffMerge.risk.reasons).toContain('Conflicts may need to be resolved manually');
    expect(ffResult.commands.merge?.map((command) => command.argv)).toEqual([
      ['merge', 'feature']
    ]);

    const diverged = makeAnalysis(snapshot, [feature, develop]);
    addComparison(diverged, feature, develop, {
      leftOnly: 2,
      rightOnly: 1,
      leftIsAncestorOfRight: false,
      rightIsAncestorOfLeft: false
    });
    const divergedResult = build(diverged, snapshot);
    const merge = stateOf(divergedResult, 'merge');
    expect(merge.enabled).toBe(true);
    expect(merge.summary).toBe('Merge 2 commits · merge commit');
    expect(merge.risk.level).toBe('info');
    expect(merge.risk.reasons).toContain('This will create a merge commit');
  });

  it('disables merge when the target already contains the source', () => {
    const feature = makeBranch({ name: 'feature', sha: 'fff' });
    const main = makeBranch({ name: 'main', sha: 'mmm', head: true });
    const snapshot = makeSnapshot({ branches: [feature, main] });
    const analysis = makeAnalysis(snapshot, [feature, main]);
    addComparison(analysis, feature, main, {
      leftOnly: 0,
      rightOnly: 3,
      rightIsAncestorOfLeft: true
    });
    const result = build(analysis, snapshot);

    expect(stateOf(result, 'merge').enabled).toBe(false);
    expect(stateOf(result, 'merge').summary).toBe(
      'Target already contains all commits from source'
    );
  });

  it('turns a backward reset into a warning and a hard reset into a destructive action', () => {
    const originMain = makeBranch({
      name: 'origin/main',
      kind: 'remote',
      remote: 'origin',
      remoteBranch: 'main',
      sha: 'old'
    });
    const feature = makeBranch({
      name: 'feature',
      sha: 'new',
      head: true,
      upstream: 'origin/main'
    });
    const snapshot = makeSnapshot({ branches: [feature, originMain] });
    const analysis = makeAnalysis(snapshot, [originMain, feature]);
    addComparison(analysis, originMain, feature, {
      leftOnly: 0,
      rightOnly: 3,
      leftIsAncestorOfRight: true
    });

    const mixed = build(analysis, snapshot, { resetMode: 'mixed' });
    const reset = stateOf(mixed, 'reset');
    expect(reset.enabled).toBe(true);
    expect(reset.summary).toBe('Reset feature back 3 commits');
    expect(reset.risk.level).toBe('warning');
    expect(reset.risk.lostCommits?.count).toBe(3);
    expect(reset.risk.requiresAcknowledge).toBe(false);
    expect(mixed.commands.reset?.map((command) => command.argv)).toEqual([
      ['reset', '--mixed', 'origin/main']
    ]);

    const hard = build(analysis, snapshot, { resetMode: 'hard' });
    const hardReset = stateOf(hard, 'reset');
    expect(hardReset.risk.level).toBe('destructive');
    expect(hardReset.risk.requiresAcknowledge).toBe(true);
    expect(hardReset.risk.acknowledgeText).toBe(
      'I understand: uncommitted changes and commits will be lost.'
    );
    expect(hard.commands.reset?.map((command) => command.argv)).toEqual([
      ['reset', '--hard', 'origin/main']
    ]);
  });

  it('refuses to reset to a remote branch', () => {
    const feature = makeBranch({ name: 'feature', sha: 'fff', head: true });
    const originMain = makeBranch({
      name: 'origin/main',
      kind: 'remote',
      remote: 'origin',
      remoteBranch: 'main',
      sha: 'mmm'
    });
    const snapshot = makeSnapshot({ branches: [feature, originMain] });
    const analysis = makeAnalysis(snapshot, [feature, originMain]);
    const result = build(analysis, snapshot);
    const reset = stateOf(result, 'reset');
    expect(reset.enabled).toBe(false);
    expect(reset.summary).toBe('Cannot reset to a remote branch');
  });
});

describe('direction and reset safety', () => {
  it('only allows push and force push in the local → remote direction', () => {
    const main = makeBranch({
      name: 'main',
      sha: 'aaa',
      head: true,
      upstream: 'origin/main',
      ahead: 2
    });
    const originMain = makeBranch({
      name: 'origin/main',
      kind: 'remote',
      remote: 'origin',
      remoteBranch: 'main',
      sha: 'bbb'
    });
    const snapshot = makeSnapshot({ branches: [main, originMain] });
    const remoteFirst = build(
      makeAnalysis(snapshot, [originMain, main], {
        tracking: { local: main, remote: originMain }
      }),
      snapshot
    );
    for (const type of ['push', 'forcePush'] as const) {
      const state = stateOf(remoteFirst, type);
      expect(state.enabled).toBe(false);
      expect(state.summary).toBe('Switch the arrow to local → remote');
    }
  });

  it('only allows pull in the remote → local direction', () => {
    const { main, originMain, snapshot } = localAheadScenario();
    const localFirst = build(
      makeAnalysis(snapshot, [main, originMain], {
        tracking: { local: main, remote: originMain }
      }),
      snapshot
    );
    const pull = stateOf(localFirst, 'pull');
    expect(pull.enabled).toBe(false);
    expect(pull.summary).toBe('Switch the arrow to remote → local');
  });

  it('only allows reset on the current branch and its upstream', () => {
    const main = makeBranch({
      name: 'main',
      sha: 'bbb',
      head: true,
      upstream: 'origin/main'
    });
    const originMain = makeBranch({
      name: 'origin/main',
      kind: 'remote',
      remote: 'origin',
      remoteBranch: 'main',
      sha: 'aaa'
    });
    const originNext = makeBranch({
      name: 'origin/next',
      kind: 'remote',
      remote: 'origin',
      remoteBranch: 'next',
      sha: 'ccc'
    });
    const feature = makeBranch({ name: 'feature', sha: 'ddd' });
    const snapshot = makeSnapshot({
      branches: [main, originMain, originNext, feature]
    });

    const validAnalysis = makeAnalysis(snapshot, [originMain, main]);
    addComparison(validAnalysis, originMain, main, {
      leftOnly: 0,
      rightOnly: 2,
      leftIsAncestorOfRight: true
    });
    expect(stateOf(build(validAnalysis, snapshot), 'reset').enabled).toBe(true);

    const nonCurrent = build(
      makeAnalysis(snapshot, [originMain, feature]),
      snapshot
    );
    expect(stateOf(nonCurrent, 'reset').summary).toBe(
      'Reset is only available for the current branch'
    );

    const nonUpstream = build(
      makeAnalysis(snapshot, [originNext, main]),
      snapshot
    );
    expect(stateOf(nonUpstream, 'reset').summary).toBe(
      'Reset is only available for its upstream branch'
    );
  });

  it('warns when an explicit reset target is not the upstream', () => {
    const main = makeBranch({
      name: 'main',
      sha: 'bbb',
      head: true,
      upstream: 'origin/main'
    });
    const originMain = makeBranch({
      name: 'origin/main',
      kind: 'remote',
      remote: 'origin',
      remoteBranch: 'main',
      sha: 'aaa'
    });
    const dev = makeBranch({ name: 'dev', sha: 'ccc' });
    const snapshot = makeSnapshot({ branches: [main, originMain, dev] });
    const warning =
      'The reset target is not the upstream of main. Resetting to another ref may cause unexpected changes.';

    const toUpstream = stateOf(
      build(makeAnalysis(snapshot, [main]), snapshot, { target: 'origin/main' }),
      'reset'
    );
    expect(toUpstream.enabled).toBe(true);
    expect(toUpstream.risk.reasons).not.toContain(warning);

    const toLocal = stateOf(
      build(makeAnalysis(snapshot, [main]), snapshot, { target: 'dev' }),
      'reset'
    );
    expect(toLocal.enabled).toBe(true);
    expect(toLocal.risk.level).toBe('warning');
    expect(toLocal.risk.reasons).toContain(warning);

    const solo = makeBranch({ name: 'solo', sha: 'ddd', head: true });
    const soloSnapshot = makeSnapshot({ branches: [solo] });
    const noUpstream = stateOf(
      build(makeAnalysis(soloSnapshot, [solo]), soloSnapshot, {
        target: 'HEAD~1'
      }),
      'reset'
    );
    expect(noUpstream.risk.reasons).toContain(
      'solo has no upstream branch. Resetting to another ref may cause unexpected changes.'
    );
  });

  it('flags a reset whose upstream is not the same-named branch on the same remote', () => {
    const feature = makeBranch({
      name: 'feature',
      sha: 'bbb',
      head: true,
      upstream: 'origin/main'
    });
    const originMain = makeBranch({
      name: 'origin/main',
      kind: 'remote',
      remote: 'origin',
      remoteBranch: 'main',
      sha: 'aaa'
    });
    const snapshot = makeSnapshot({ branches: [feature, originMain] });

    const mismatch = stateOf(
      build(makeAnalysis(snapshot, [feature]), snapshot, {
        target: 'origin/main'
      }),
      'reset'
    );
    expect(mismatch.risk.upstreamMismatch).toEqual({
      branch: 'feature',
      upstream: 'origin/main'
    });

    const tracked = makeBranch({
      name: 'feature',
      sha: 'bbb',
      head: true,
      upstream: 'origin/feature'
    });
    const originFeature = makeBranch({
      name: 'origin/feature',
      kind: 'remote',
      remote: 'origin',
      remoteBranch: 'feature',
      sha: 'aaa'
    });
    const trackedSnapshot = makeSnapshot({
      branches: [tracked, originFeature]
    });
    const aligned = stateOf(
      build(makeAnalysis(trackedSnapshot, [tracked]), trackedSnapshot, {
        target: 'origin/feature'
      }),
      'reset'
    );
    expect(aligned.risk.upstreamMismatch).toBeUndefined();
  });
});

describe('branch management actions', () => {
  it('guards current, unmerged and remote branch deletion', () => {
    const main = makeBranch({ name: 'main', sha: 'mmm', head: true });
    const feature = makeBranch({ name: 'feature', sha: 'fff' });
    const originOld = makeBranch({
      name: 'origin/old',
      kind: 'remote',
      remote: 'origin',
      remoteBranch: 'old',
      sha: 'ooo'
    });
    const snapshot = makeSnapshot({ branches: [main, feature, originOld] });

    const current = build(
      makeAnalysis(snapshot, [main], {
        mergeStatus: { [main.fullName]: { mergedIntoHead: true, aheadOfHead: 0 } }
      }),
      snapshot
    );
    expect(stateOf(current, 'deleteBranch').enabled).toBe(false);
    expect(stateOf(current, 'deleteBranch').summary).toBe(
      'Cannot delete the current branch'
    );

    const pair = build(
      makeAnalysis(snapshot, [originOld, main], {
        mergeStatus: { [main.fullName]: { mergedIntoHead: true, aheadOfHead: 0 } }
      }),
      snapshot
    );
    const pairRemove = stateOf(pair, 'deleteBranch');
    expect(pairRemove.enabled).toBe(true);
    expect(pairRemove.summary).toBe('Delete origin/old from origin (remote)');
    expect(pairRemove.risk.level).toBe('destructive');
    expect(pair.commands.deleteBranch?.map((command) => command.argv)).toEqual([
      ['push', 'origin', '--delete', 'old']
    ]);

    const unmergedAnalysis = makeAnalysis(snapshot, [feature], {
      mergeStatus: {
        [feature.fullName]: { mergedIntoHead: false, aheadOfHead: 2 }
      }
    });
    addComparison(unmergedAnalysis, feature, main, { leftOnly: 2 });
    const unmerged = build(unmergedAnalysis, snapshot);
    const remove = stateOf(unmerged, 'deleteBranch');
    expect(remove.enabled).toBe(true);
    expect(remove.summary).toBe('Not merged · force delete required');
    expect(remove.risk.level).toBe('warning');
    expect(remove.risk.lostCommits?.count).toBe(2);
    expect(unmerged.commands.deleteBranch?.map((command) => command.argv)).toEqual([
      ['branch', '-d', 'feature']
    ]);

    const forced = build(unmergedAnalysis, snapshot, { forceDelete: true });
    const forceRemove = stateOf(forced, 'deleteBranch');
    expect(forceRemove.summary).toBe('Force delete local branch feature');
    expect(forceRemove.risk.level).toBe('destructive');
    expect(forceRemove.risk.requiresAcknowledge).toBe(true);
    expect(forced.commands.deleteBranch?.map((command) => command.argv)).toEqual([
      ['branch', '-D', 'feature']
    ]);

    const remote = build(makeAnalysis(snapshot, [originOld]), snapshot);
    const removeRemote = stateOf(remote, 'deleteBranch');
    expect(removeRemote.enabled).toBe(true);
    expect(removeRemote.risk.level).toBe('destructive');
    expect(remote.commands.deleteBranch?.map((command) => command.argv)).toEqual([
      ['push', 'origin', '--delete', 'old']
    ]);
  });

  it('renames branches and sets upstream with the expected warnings', () => {
    const main = makeBranch({ name: 'main', sha: 'mmm', head: true });
    const feature = makeBranch({ name: 'feature', sha: 'fff' });
    const originMain = makeBranch({
      name: 'origin/main',
      kind: 'remote',
      remote: 'origin',
      remoteBranch: 'main',
      sha: 'mmm'
    });
    const snapshot = makeSnapshot({ branches: [main, feature, originMain] });

    const rename = build(makeAnalysis(snapshot, [feature]), snapshot, {
      name: 'renamed'
    });
    const renameState = stateOf(rename, 'renameBranch');
    expect(renameState.enabled).toBe(true);
    expect(renameState.summary).toBe('Rename feature to renamed');
    expect(rename.commands.renameBranch?.map((command) => command.argv)).toEqual([
      ['branch', '-m', 'feature', 'renamed']
    ]);

    const renameCurrent = build(makeAnalysis(snapshot, [main]), snapshot, {
      name: 'main2'
    });
    expect(stateOf(renameCurrent, 'renameBranch').risk.level).toBe('warning');
  });

  it('offers a merge request from the selected local branch into the selected remote branch', () => {
    const main = makeBranch({ name: 'main', sha: 'mmm', head: true });
    const feature = makeBranch({ name: 'feature', sha: 'fff' });
    const originMain = makeBranch({
      name: 'origin/main',
      kind: 'remote',
      remote: 'origin',
      remoteBranch: 'main',
      sha: 'mmm'
    });
    const snapshot = makeSnapshot({ branches: [main, feature, originMain] });

    const result = build(makeAnalysis(snapshot, [feature, originMain]), snapshot);
    const state = stateOf(result, 'mergeRequest');
    expect(state.enabled).toBe(true);
    expect(state.summary).toBe('Merge feature into main');
    expect(state.dialog).toBe('mergeRequest');

    const same = build(makeAnalysis(snapshot, [main, originMain]), snapshot);
    expect(stateOf(same, 'mergeRequest').enabled).toBe(false);
    expect(stateOf(same, 'mergeRequest').summary).toBe(
      'The source and target branches must be different'
    );
  });

  it('creates lightweight and annotated tags and rejects duplicates', () => {
    const main = makeBranch({ name: 'main', sha: 'mmm', head: true });
    const snapshot = makeSnapshot({ branches: [main] });

    const light = build(makeAnalysis(snapshot, [main]), snapshot, {
      name: 'v1.0.0'
    });
    expect(stateOf(light, 'createTag').enabled).toBe(true);
    expect(light.commands.createTag?.map((command) => command.argv)).toEqual([
      ['tag', 'v1.0.0', 'main']
    ]);

    const annotated = build(makeAnalysis(snapshot, [main]), snapshot, {
      name: 'v1.0.0',
      annotated: true,
      tagMessage: 'release'
    });
    expect(annotated.commands.createTag?.map((command) => command.argv)).toEqual([
      ['tag', '-a', 'v1.0.0', '-m', 'release', 'main']
    ]);

    const withTag = makeSnapshot({
      branches: [main],
      tags: [makeTag({ name: 'v1.0.0' })]
    });
    const duplicate = build(makeAnalysis(withTag, [main]), withTag, {
      name: 'v1.0.0'
    });
    expect(stateOf(duplicate, 'createTag').enabled).toBe(false);
    expect(stateOf(duplicate, 'createTag').summary).toBe('Tag already exists');
  });

  it('blocks conflicting branch actions while an operation is in progress', () => {
    const main = makeBranch({
      name: 'main',
      sha: 'mmm',
      head: true,
      upstream: 'origin/main'
    });
    const feature = makeBranch({ name: 'feature', sha: 'fff' });
    const originMain = makeBranch({
      name: 'origin/main',
      kind: 'remote',
      remote: 'origin',
      remoteBranch: 'main',
      sha: 'rrr'
    });
    const snapshot = makeSnapshot({
      branches: [main, feature, originMain],
      operationState: { kind: 'merge', conflictedFiles: ['a.ts'] }
    });
    const analysis = makeAnalysis(snapshot, [feature, main], {
      tracking: { local: main, remote: originMain }
    });
    addComparison(analysis, feature, main, { leftOnly: 2, rightOnly: 1 });
    addComparison(analysis, main, originMain, { leftOnly: 1 });
    const result = build(analysis, snapshot);

    expect(stateOf(result, 'checkout').enabled).toBe(false);
    expect(stateOf(result, 'checkout').summary).toBe('Already on this branch');
    for (const type of [
      'pull',
      'push',
      'sync',
      'merge',
      'reset',
      'renameBranch'
    ] as ActionType[]) {
      const state = stateOf(result, type);
      expect(state.enabled, type).toBe(false);
      expect(state.summary, type).toBe('Finish or abort the current operation first');
    }
  });
});

describe('stash actions', () => {
  function stashAnalysis(dirty = false, operationInProgress = false) {
    const main = makeBranch({ name: 'main', sha: 'mmm', head: true });
    const stash = makeStash();
    const snapshot = makeSnapshot({
      branches: [main],
      stashes: [stash],
      dirty,
      dirtyFiles: dirty ? 1 : 0
    });
    const analysis = makeAnalysis(snapshot, [], {
      selection: { kind: 'stash', stashRef: stash.ref },
      stash,
      operationInProgress
    });
    return { snapshot, analysis };
  }

  it('offers apply, pop and drop', () => {
    const { snapshot, analysis } = stashAnalysis();
    const result = buildStashActionStates({ analysis, snapshot, t, options: {}, config });
    expect(result.states.map((state) => state.type)).toEqual([
      'stashApply',
      'stashPop',
      'stashDrop'
    ]);
    expect(stateOf(result, 'stashApply').enabled).toBe(true);
    expect(result.commands.stashApply?.map((command) => command.argv)).toEqual([
      ['stash', 'apply', 'stash@{0}']
    ]);

    const pop = stateOf(result, 'stashPop');
    expect(pop.enabled).toBe(true);
    expect(pop.risk.level).toBe('info');
    expect(pop.risk.reasons).toContain(
      'The stash is kept if the operation conflicts'
    );

    const drop = stateOf(result, 'stashDrop');
    expect(drop.enabled).toBe(true);
    expect(drop.risk.level).toBe('destructive');
    expect(drop.risk.requiresAcknowledge).toBe(true);
  });

  it('warns when the working tree is dirty and blocks during an operation', () => {
    const { snapshot, analysis } = stashAnalysis(true);
    const result = buildStashActionStates({ analysis, snapshot, t, options: {}, config });
    expect(stateOf(result, 'stashApply').risk.level).toBe('info');

    const inProgress = stashAnalysis(false, true);
    const blocked = buildStashActionStates({
      analysis: inProgress.analysis,
      snapshot: inProgress.snapshot,
      t,
      options: {},
      config
    });
    expect(stateOf(blocked, 'stashApply').enabled).toBe(false);
    expect(stateOf(blocked, 'stashApply').summary).toBe(
      'Finish or abort the current operation first'
    );
    expect(stateOf(blocked, 'stashPop').enabled).toBe(false);
    expect(stateOf(blocked, 'stashDrop').enabled).toBe(true);
  });

  it('disables stash actions without a stash', () => {
    const main = makeBranch({ name: 'main', sha: 'mmm', head: true });
    const snapshot = makeSnapshot({ branches: [main] });
    const analysis = makeAnalysis(snapshot, [], {
      selection: { kind: 'stash', stashRef: 'stash@{0}' }
    });
    const result = buildStashActionStates({ analysis, snapshot, t, options: {}, config });
    for (const state of result.states) {
      expect(state.enabled, state.type).toBe(false);
    }
  });
});

describe('commit actions', () => {
  it('cherry-picks multiple selected commits', () => {
    const main = makeBranch({ name: 'main', sha: 'mmm', head: true });
    const snapshot = makeSnapshot({ branches: [main] });
    const analysis = makeAnalysis(snapshot, [], {
      selection: { kind: 'commits', shas: ['aaa', 'bbb'] },
      commitShas: ['aaa', 'bbb']
    });
    const result = buildCommitActionStates({ analysis, snapshot, t, options: {}, config });
    const pick = stateOf(result, 'cherryPick');
    expect(pick.enabled).toBe(true);
    expect(pick.summary).toBe('Cherry-pick 2 commits to main');
    expect(result.commands.cherryPick?.map((command) => command.argv)).toEqual([
      ['cherry-pick', 'aaa', 'bbb']
    ]);
    expect(stateOf(result, 'createTag').enabled).toBe(false);
    expect(stateOf(result, 'createTag').summary).toBe('Select exactly one commit');
  });

  it('creates a tag only from a single selected commit', () => {
    const main = makeBranch({ name: 'main', sha: 'mmm', head: true });
    const snapshot = makeSnapshot({ branches: [main] });
    const analysis = makeAnalysis(snapshot, [], {
      selection: { kind: 'commits', shas: ['aaa'] },
      commitShas: ['aaa']
    });
    const result = buildCommitActionStates({
      analysis,
      snapshot,
      t,
      options: { name: 'v1.0.0' },
      config
    });
    expect(stateOf(result, 'createTag').enabled).toBe(true);
    expect(result.commands.createTag?.map((command) => command.argv)).toEqual([
      ['tag', 'v1.0.0', 'aaa']
    ]);
  });
});

describe('tag actions', () => {
  function tagAnalysis(status?: Record<string, { exists: boolean; sha?: string; unknown?: boolean }>) {
    const tag = makeTag();
    const snapshot = makeSnapshot({ tags: [tag], remotes: ['origin'] });
    const analysis = makeAnalysis(snapshot, [], {
      selection: { kind: 'tag', tagName: tag.name },
      tag,
      tagRemoteStatus: status
    });
    return { snapshot, analysis };
  }

  it('pushes a missing remote tag and deletes the local tag with a warning', () => {
    const { snapshot, analysis } = tagAnalysis({ origin: { exists: false } });
    const result = buildTagActionStates({ analysis, snapshot, t, options: {}, config });
    const push = stateOf(result, 'pushTag');
    expect(push.enabled).toBe(true);
    expect(result.commands.pushTag?.map((command) => command.argv)).toEqual([
      ['push', 'origin', 'refs/tags/v1.0.0:refs/tags/v1.0.0']
    ]);

    const removeLocal = stateOf(result, 'deleteTag');
    expect(removeLocal.enabled).toBe(true);
    expect(removeLocal.risk.level).toBe('warning');
    expect(result.commands.deleteTag?.map((command) => command.argv)).toEqual([
      ['tag', '-d', 'v1.0.0']
    ]);
  });

  it('disables pushing when the remote tag already matches', () => {
    const { snapshot, analysis } = tagAnalysis({
      origin: { exists: true, sha: 'tagsha' }
    });
    const result = buildTagActionStates({ analysis, snapshot, t, options: {}, config });
    expect(stateOf(result, 'pushTag').enabled).toBe(false);
    expect(stateOf(result, 'pushTag').summary).toBe(
      'Tag is already up to date on origin'
    );

    const removeRemote = stateOf(result, 'deleteRemoteTag');
    expect(removeRemote.enabled).toBe(true);
    expect(removeRemote.risk.level).toBe('destructive');
    expect(removeRemote.risk.requiresAcknowledge).toBe(true);
    expect(result.commands.deleteRemoteTag?.map((command) => command.argv)).toEqual([
      ['push', 'origin', ':refs/tags/v1.0.0']
    ]);
  });

  it('blocks pushing when the remote tag points elsewhere', () => {
    const { snapshot, analysis } = tagAnalysis({
      origin: { exists: true, sha: 'othersha' }
    });
    const result = buildTagActionStates({ analysis, snapshot, t, options: {}, config });
    expect(stateOf(result, 'pushTag').enabled).toBe(false);
    expect(stateOf(result, 'pushTag').summary).toBe(
      'Remote tag points to a different commit'
    );
    expect(stateOf(result, 'deleteRemoteTag').enabled).toBe(true);
  });

  it('allows an unknown remote tag status but warns', () => {
    const { snapshot, analysis } = tagAnalysis({
      origin: { exists: false, unknown: true }
    });
    const result = buildTagActionStates({ analysis, snapshot, t, options: {}, config });
    const push = stateOf(result, 'pushTag');
    expect(push.enabled).toBe(true);
    expect(push.risk.level).toBe('info');
    expect(push.risk.reasons).toContain(
      'Remote tag status is unknown; the push may fail'
    );
    expect(stateOf(result, 'deleteRemoteTag').enabled).toBe(false);
  });

  it('cannot manage remote tags without a remote', () => {
    const tag = makeTag();
    const snapshot = makeSnapshot({ tags: [tag], remotes: [] });
    const analysis = makeAnalysis(snapshot, [], {
      selection: { kind: 'tag', tagName: tag.name },
      tag
    });
    const result = buildTagActionStates({ analysis, snapshot, t, options: {}, config });
    expect(stateOf(result, 'pushTag').enabled).toBe(false);
    expect(stateOf(result, 'pushTag').summary).toBe('No remote configured');
    expect(stateOf(result, 'deleteRemoteTag').enabled).toBe(false);
    expect(stateOf(result, 'deleteRemoteTag').summary).toBe('No remote configured');
  });
});

describe('buildActionStates dispatch', () => {
  it('routes stash selections to the stash group', () => {
    const stash = makeStash();
    const main = makeBranch({ name: 'main', sha: 'mmm', head: true });
    const snapshot = makeSnapshot({ branches: [main], stashes: [stash] });
    const analysis = makeAnalysis(snapshot, [], {
      selection: { kind: 'stash', stashRef: stash.ref },
      stash
    });
    const result = buildActionStates({ analysis, snapshot, t, options: {}, config });
    expect(result.states).toHaveLength(3);
    expect(result.states.every((state) => state.group === 'stash')).toBe(true);
  });
});

describe('branch selection safety', () => {
  it('warns when pushing a local branch to a differently named remote branch', () => {
    const feature = makeBranch({ name: 'feature', sha: 'bbb' });
    const originMain = makeBranch({
      name: 'origin/main',
      kind: 'remote',
      remote: 'origin',
      remoteBranch: 'main',
      sha: 'aaa'
    });
    const snapshot = makeSnapshot({ branches: [feature, originMain] });
    const analysis = makeAnalysis(snapshot, [feature, originMain]);
    addComparison(analysis, feature, originMain, {
      leftOnly: 1,
      rightOnly: 0,
      rightIsAncestorOfLeft: true
    });

    const result = build(analysis, snapshot);
    const push = stateOf(result, 'push');
    expect(push.enabled).toBe(true);
    expect(push.risk.level).toBe('warning');
    expect(push.risk.reasons).toContain(
      'Pushing feature to main: the branch names differ, so another remote branch is updated.'
    );
    expect(result.commands.push?.map((command) => command.argv)).toEqual([
      ['push', 'origin', 'refs/heads/feature:refs/heads/main']
    ]);
  });

  it('switches to the selected local branch before pulling while HEAD is detached', () => {
    const feature = makeBranch({ name: 'feature', sha: 'bbb' });
    const originFeature = makeBranch({
      name: 'origin/feature',
      kind: 'remote',
      remote: 'origin',
      remoteBranch: 'feature',
      sha: 'ccc'
    });
    const snapshot = makeSnapshot({
      currentBranch: null,
      branches: [feature, originFeature]
    });
    const analysis = makeAnalysis(snapshot, [originFeature, feature], {
      tracking: { local: feature, remote: originFeature }
    });
    addComparison(analysis, feature, originFeature, {
      leftOnly: 0,
      rightOnly: 2,
      leftIsAncestorOfRight: true
    });

    const result = build(analysis, snapshot);
    const pull = stateOf(result, 'pull');
    expect(pull.enabled).toBe(true);
    expect(pull.risk.reasons).toContain('Switches to feature first');
    expect(result.commands.pull?.map((command) => command.argv)).toEqual([
      ['switch', 'feature'],
      ['pull', '--no-rebase']
    ]);
  });
});

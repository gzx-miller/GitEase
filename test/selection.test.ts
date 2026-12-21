import { describe, expect, it } from 'vitest';
import {
  branchDisplayName,
  branchPicksFromSelection,
  defaultSelection,
  deriveSelection,
  resolveSelection,
  sortForPicker
} from '../webview-ui/src/selection';
import { makeBranch, makeSnapshot } from './helpers';

function scenario() {
  const main = makeBranch({ name: 'main', sha: 'aaa', head: true });
  const originMain = makeBranch({
    name: 'origin/main',
    kind: 'remote',
    remote: 'origin',
    remoteBranch: 'main',
    sha: 'bbb',
    commitDate: 1_700_000_050
  });
  const feature = makeBranch({
    name: 'feature',
    sha: 'ccc',
    commitDate: 1_700_000_100
  });
  const snapshot = makeSnapshot({ branches: [main, originMain, feature] });
  return { main, originMain, feature, snapshot };
}

describe('deriveSelection', () => {
  it('falls back to the baseline selection without picks', () => {
    expect(deriveSelection({}, 'remoteToLocal')).toEqual({
      kind: 'branches',
      refs: []
    });
  });

  it('uses an explicit local branch', () => {
    const { main } = scenario();
    expect(deriveSelection({ local: main.fullName }, 'remoteToLocal')).toEqual({
      kind: 'branches',
      refs: [main.fullName]
    });
  });

  it('uses a remote branch on its own', () => {
    const { originMain } = scenario();
    expect(
      deriveSelection({ remote: originMain.fullName }, 'remoteToLocal')
    ).toEqual({ kind: 'branches', refs: [originMain.fullName] });
  });

  it('points from the remote branch to the local branch', () => {
    const { main, originMain } = scenario();
    expect(
      deriveSelection(
        { local: main.fullName, remote: originMain.fullName },
        'remoteToLocal'
      )
    ).toEqual({ kind: 'branches', refs: [originMain.fullName, main.fullName] });
  });

  it('reverses the direction on request', () => {
    const { main, originMain } = scenario();
    expect(
      deriveSelection(
        { local: main.fullName, remote: originMain.fullName },
        'localToRemote'
      )
    ).toEqual({ kind: 'branches', refs: [main.fullName, originMain.fullName] });
  });
});

describe('default selection', () => {
  it('selects the current branch and its upstream', () => {
    const { snapshot, main, originMain } = scenario();
    const branches = [{ ...main, upstream: 'origin/main' }, originMain];
    const withUpstream = { ...snapshot, branches };
    expect(defaultSelection(withUpstream, 'remoteToLocal')).toEqual({
      kind: 'branches',
      refs: [originMain.fullName, main.fullName]
    });
    expect(defaultSelection(withUpstream, 'localToRemote')).toEqual({
      kind: 'branches',
      refs: [main.fullName, originMain.fullName]
    });
    expect(resolveSelection(withUpstream, {}, 'remoteToLocal')).toEqual({
      kind: 'branches',
      refs: [originMain.fullName, main.fullName]
    });
  });

  it('falls back to the current branch without an upstream', () => {
    const { snapshot, main } = scenario();
    const withHead = { ...snapshot, branches: [main] };
    expect(defaultSelection(withHead, 'remoteToLocal')).toEqual({
      kind: 'branches',
      refs: [main.fullName]
    });
  });

  it('prefers explicit picks over the default pair', () => {
    const { snapshot, main, originMain, feature } = scenario();
    const withUpstream = {
      ...snapshot,
      branches: [{ ...main, upstream: 'origin/main' }, originMain, feature]
    };
    expect(
      resolveSelection(withUpstream, { local: feature.fullName }, 'remoteToLocal')
    ).toEqual({ kind: 'branches', refs: [feature.fullName] });
  });

  it('fills a missing side with the displayed default', () => {
    const { snapshot, main, originMain } = scenario();
    const withUpstream = {
      ...snapshot,
      branches: [{ ...main, upstream: 'origin/main' }, originMain]
    };
    expect(
      resolveSelection(withUpstream, { remote: originMain.fullName }, 'remoteToLocal')
    ).toEqual({
      kind: 'branches',
      refs: [originMain.fullName, main.fullName]
    });
    expect(
      resolveSelection(withUpstream, { remote: originMain.fullName }, 'localToRemote')
    ).toEqual({
      kind: 'branches',
      refs: [main.fullName, originMain.fullName]
    });
  });

  it('fills the remote side from the selected local branch upstream', () => {
    const { snapshot, main, originMain, feature } = scenario();
    const originFeature = makeBranch({
      name: 'origin/feature',
      kind: 'remote',
      remote: 'origin',
      remoteBranch: 'feature',
      sha: 'ddd'
    });
    const withBranches = {
      ...snapshot,
      branches: [
        { ...main, upstream: 'origin/main' },
        originMain,
        { ...feature, upstream: 'origin/feature' },
        originFeature
      ]
    };
    expect(
      resolveSelection(withBranches, { local: feature.fullName }, 'remoteToLocal')
    ).toEqual({
      kind: 'branches',
      refs: [originFeature.fullName, feature.fullName]
    });
  });

  it('converts the effective pair into picks so changing one side keeps the other', () => {
    const { snapshot, main, originMain } = scenario();
    const withUpstream = {
      ...snapshot,
      branches: [{ ...main, upstream: 'origin/main' }, originMain]
    };
    const selected = defaultSelection(withUpstream, 'remoteToLocal');
    expect(branchPicksFromSelection(selected, withUpstream)).toEqual({
      local: main.fullName,
      remote: originMain.fullName
    });
  });
});

describe('picker helpers', () => {
  it('pins the selected branch before newest-first ordering', () => {
    const { main, originMain, feature } = scenario();
    const sorted = sortForPicker([main, feature, originMain], [feature.fullName]);
    expect(sorted.map((branch) => branch.name)).toEqual([
      'feature',
      'origin/main',
      'main'
    ]);
  });

  it('strips the remote prefix when only one remote exists', () => {
    const { originMain, snapshot } = scenario();
    expect(branchDisplayName(originMain, snapshot)).toBe('main');
    expect(
      branchDisplayName(originMain, { ...snapshot, remotes: ['origin', 'upstream'] })
    ).toBe('origin/main');
  });
});

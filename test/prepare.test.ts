import { describe, expect, it } from 'vitest';
import {
  PrepareError,
  buildFingerprint,
  prepareAction,
  runCommands,
  verifyFingerprint
} from '../src/git/actions/prepare';
import type { PrepareDeps } from '../src/git/actions/prepare';
import type { ResetMode } from '../src/git/types';
import {
  config,
  makeBranch,
  makeService,
  makeSnapshot,
  t
} from './helpers';

function singleBranchDeps(
  overrides: Partial<PrepareDeps> = {}
): PrepareDeps {
  const main = makeBranch({ name: 'main', sha: 'aaa', head: true });
  const snapshot = makeSnapshot({ branches: [main] });
  return {
    service: makeService((args) => {
      if (args[0] === 'check-ref-format') {
        return { exitCode: 0 };
      }
      if (args[0] === 'rev-parse') {
        return { stdout: 'aaa\n' };
      }
      return undefined;
    }),
    snapshot,
    selection: { kind: 'branches', refs: [main.fullName] },
    actionType: 'createBranch',
    options: { name: 'feature' },
    t,
    config,
    ...overrides
  };
}

describe('prepareAction', () => {
  it('prepares a branch creation with commands and a fingerprint', async () => {
    const deps = singleBranchDeps();
    const prepared = await prepareAction(deps);

    expect(prepared.action.type).toBe('createBranch');
    expect(prepared.action.title).toBe('Create branch · feature');
    expect(prepared.action.commands).toEqual(['git switch -c feature main']);
    expect(prepared.action.risk.level).toBe('none');
    expect(prepared.action.fingerprint).toEqual({
      refs: { 'refs/heads/main': 'aaa' },
      head: 'aaa'
    });
    expect(prepared.action.planId.length).toBeGreaterThan(0);
    expect(prepared.action.expiresAt).toBeGreaterThan(Date.now());
    expect(prepared.argv).toEqual([['switch', '-c', 'feature', 'main']]);
  });

  it('rejects an empty or invalid branch name', async () => {
    await expect(
      prepareAction(singleBranchDeps({ options: { name: '   ' } }))
    ).rejects.toThrow(new PrepareError('Name is empty'));

    const invalid = singleBranchDeps({
      service: makeService((args) =>
        args[0] === 'check-ref-format' ? { exitCode: 1 } : undefined
      )
    });
    await expect(prepareAction(invalid)).rejects.toThrow('Invalid branch name');
  });

  it('rejects an existing branch and an invalid reset mode', async () => {
    const main = makeBranch({ name: 'main', sha: 'aaa', head: true });
    const feature = makeBranch({ name: 'feature', sha: 'bbb' });
    const snapshot = makeSnapshot({ branches: [main, feature] });
    await expect(
      prepareAction(
        singleBranchDeps({
          snapshot,
          selection: { kind: 'branches', refs: [main.fullName] },
          options: { name: 'feature' }
        })
      )
    ).rejects.toThrow('Branch already exists');

    await expect(
      prepareAction(
        singleBranchDeps({
          actionType: 'reset',
          options: { resetMode: 'invalid' as ResetMode }
        })
      )
    ).rejects.toThrow('Invalid reset mode');
  });

  it('does not duplicate the preflight fetch in prepared push commands', async () => {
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
    const snapshot = makeSnapshot({ branches: [main, originMain] });
    const service = makeService((args) => {
      if (args[0] === 'rev-list' && args[1] === '--left-right') {
        return { stdout: '1\t0\n' };
      }
      if (args[0] === 'merge-base') {
        return { exitCode: 1 };
      }
      if (args[0] === 'rev-parse') {
        if (args[2] === 'HEAD') {
          return { stdout: 'aaa\n' };
        }
        if (args[2] === 'refs/remotes/origin/main') {
          return { stdout: 'bbb\n' };
        }
        return { stdout: 'aaa\n' };
      }
      return undefined;
    });

    const prepared = await prepareAction({
      service,
      snapshot,
      selection: { kind: 'branches', refs: [main.fullName] },
      actionType: 'push',
      options: {},
      t,
      config
    });

    expect(prepared.action.commands).toEqual([
      'git push origin refs/heads/main:refs/heads/main'
    ]);
    expect(prepared.argv).toEqual([
      ['push', 'origin', 'refs/heads/main:refs/heads/main']
    ]);
    expect(prepared.action.title).toBe('Push · main → origin/main');
  });
});

describe('fingerprints', () => {
  it('builds and verifies reference snapshots', async () => {
    const shas: Record<string, string> = {
      'refs/heads/main': 'aaa',
      HEAD: 'aaa'
    };
    const service = makeService((args) => {
      if (args[0] === 'rev-parse') {
        const ref = args[2];
        const sha = shas[ref];
        return sha ? { stdout: `${sha}\n` } : { exitCode: 1 };
      }
      return undefined;
    });

    const fingerprint = await buildFingerprint(service, ['refs/heads/main']);
    expect(fingerprint).toEqual({
      refs: { 'refs/heads/main': 'aaa' },
      head: 'aaa'
    });
    await expect(verifyFingerprint(service, fingerprint)).resolves.toBe(true);

    shas['refs/heads/main'] = 'changed';
    await expect(verifyFingerprint(service, fingerprint)).resolves.toBe(false);

    delete shas['refs/heads/main'];
    await expect(verifyFingerprint(service, fingerprint)).resolves.toBe(false);
  });
});

describe('runCommands', () => {
  it('streams each command result and stops on the first failure', async () => {
    let call = 0;
    const service = makeService((args) => {
      call += 1;
      if (call === 1) {
        return { stdout: 'ok\n' };
      }
      return { exitCode: 1, stderr: 'boom\ndetails' };
    });
    const logs: Array<{ command: string; exitCode: number }> = [];
    const outcome = await runCommands(
      service,
      [
        ['fetch', 'origin'],
        ['push', 'origin']
      ],
      (log) => logs.push({ command: log.command, exitCode: log.exitCode })
    );

    expect(outcome).toEqual({
      success: false,
      error: 'boom',
      command: 'git push origin',
      detail: 'boom\ndetails'
    });
    expect(logs).toEqual([
      { command: 'git fetch origin', exitCode: 0 },
      { command: 'git push origin', exitCode: 1 }
    ]);
  });

  it('reports success when all commands succeed', async () => {
    const service = makeService(() => ({ stdout: 'done' }));
    const outcome = await runCommands(service, [['status']], () => undefined);
    expect(outcome).toEqual({ success: true });
  });
});

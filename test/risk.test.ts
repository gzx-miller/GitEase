import { describe, expect, it } from 'vitest';
import { RemoteRiskTracker, type MementoLike } from '../src/git/remoteRisk';
import { makeBranch, makeService } from './helpers';

const ROOT = 'C:/repo';
const REMOTE_REF = 'refs/remotes/origin/main';

function createMemento(): {
  store: Map<string, unknown>;
  memento: MementoLike;
} {
  const store = new Map<string, unknown>();
  return {
    store,
    memento: {
      get<T>(key: string): T | undefined {
        return store.get(key) as T | undefined;
      },
      update(key: string, value: unknown): void {
        store.set(key, value);
      }
    }
  };
}

function storedTips(store: Map<string, unknown>): Record<string, string> {
  return (store.get('gitBranchMap.highestSeenTips') as Record<string, string>) ?? {};
}

function remoteBranch(sha: string) {
  return makeBranch({
    name: 'origin/main',
    kind: 'remote',
    remote: 'origin',
    remoteBranch: 'main',
    sha
  });
}

describe('RemoteRiskTracker', () => {
  it('records the first seen remote tip without reporting a risk', async () => {
    const { store, memento } = createMemento();
    const service = makeService((args) =>
      args[0] === 'reflog' ? { exitCode: 1 } : undefined
    );
    const tracker = new RemoteRiskTracker(memento);

    const risks = await tracker.detect(service, ROOT, [remoteBranch('a1')]);
    expect(risks.size).toBe(0);
    expect(storedTips(store)).toEqual({ [`${ROOT}:${REMOTE_REF}`]: 'a1' });
  });

  it('detects a rewound remote and keeps the previous tip for later warnings', async () => {
    const { store, memento } = createMemento();
    const tracker = new RemoteRiskTracker(memento);
    const service = makeService((args) => {
      if (args[0] === 'reflog') {
        return { exitCode: 1 };
      }
      if (args[0] === 'merge-base') {
        const [, , ancestor, descendant] = args;
        if (ancestor === 'new' && descendant === 'old') {
          return { exitCode: 0 };
        }
        if (ancestor === 'old' && descendant === 'headsha') {
          return { exitCode: 0 };
        }
        return { exitCode: 1 };
      }
      if (args[0] === 'rev-parse') {
        return { stdout: 'headsha\n' };
      }
      if (args[0] === 'rev-list') {
        if (args[2] === 'new..HEAD') {
          return { stdout: '1\n' };
        }
        if (args[2] === 'new..old') {
          return { stdout: '3\n' };
        }
      }
      return undefined;
    });

    await tracker.detect(service, ROOT, [remoteBranch('old')]);
    const risks = await tracker.detect(service, ROOT, [remoteBranch('new')]);

    const risk = risks.get('origin/main');
    expect(risk).toBeDefined();
    expect(risk).toMatchObject({
      kind: 'rewound',
      remoteRef: 'origin/main',
      previousTip: 'old',
      currentTip: 'new',
      removedCount: 3,
      localRemovedCount: 3,
      localContainsRemoved: true
    });
    expect(storedTips(store)[`${ROOT}:${REMOTE_REF}`]).toBe('old');
  });

  it('accepts forward progress and updates the stored tip', async () => {
    const { store, memento } = createMemento();
    const tracker = new RemoteRiskTracker(memento);
    const service = makeService((args) => {
      if (args[0] === 'reflog') {
        return { exitCode: 1 };
      }
      if (args[0] === 'merge-base') {
        const [, , ancestor, descendant] = args;
        return {
          exitCode: ancestor === 'old' && descendant === 'new' ? 0 : 1
        };
      }
      return undefined;
    });

    await tracker.detect(service, ROOT, [remoteBranch('old')]);
    const risks = await tracker.detect(service, ROOT, [remoteBranch('new')]);

    expect(risks.size).toBe(0);
    expect(storedTips(store)[`${ROOT}:${REMOTE_REF}`]).toBe('new');
  });

  it('detects rewritten history when neither tip is an ancestor', async () => {
    const { memento } = createMemento();
    const tracker = new RemoteRiskTracker(memento);
    const service = makeService((args) => {
      if (args[0] === 'reflog') {
        return { exitCode: 1 };
      }
      if (args[0] === 'merge-base') {
        return { exitCode: 1 };
      }
      if (args[0] === 'rev-parse') {
        return { stdout: 'headsha\n' };
      }
      if (args[0] === 'rev-list') {
        if (args[2] === 'new..old') {
          return { stdout: '2\n' };
        }
        if (args[1] === 'old' && args[2] === '^new') {
          return { stdout: 'r1\nr2\n' };
        }
        return { stdout: '0\n' };
      }
      return undefined;
    });

    await tracker.detect(service, ROOT, [remoteBranch('old')]);
    const risks = await tracker.detect(service, ROOT, [remoteBranch('new')]);

    const risk = risks.get('origin/main');
    expect(risk?.kind).toBe('rewritten');
    expect(risk?.removedCount).toBe(2);
    expect(risk?.localContainsRemoved).toBe(false);
  });

  it('does not flag restored commits when local commits are unrelated to the rewind', async () => {
    const { memento } = createMemento();
    const tracker = new RemoteRiskTracker(memento);
    const service = makeService((args) => {
      if (args[0] === 'reflog') {
        return { exitCode: 1 };
      }
      if (args[0] === 'merge-base') {
        const [, , ancestor, descendant] = args;
        if (ancestor === 'new' && descendant === 'old') {
          return { exitCode: 0 };
        }
        return { exitCode: 1 };
      }
      if (args[0] === 'rev-parse') {
        return { stdout: 'headsha\n' };
      }
      if (args[0] === 'rev-list') {
        if (args[2] === 'new..old') {
          return { stdout: '1\n' };
        }
        if (args[1] === 'old' && args[2] === '^new') {
          return { stdout: 'r1\n' };
        }
        return { stdout: '0\n' };
      }
      return undefined;
    });

    await tracker.detect(service, ROOT, [remoteBranch('old')]);
    const risks = await tracker.detect(service, ROOT, [remoteBranch('new')]);

    const risk = risks.get('origin/main');
    expect(risk?.kind).toBe('rewound');
    expect(risk?.removedCount).toBe(1);
    expect(risk?.localRemovedCount).toBe(0);
    expect(risk?.localContainsRemoved).toBe(false);
  });

  it('uses the reflog as the first-run baseline', async () => {
    const { memento } = createMemento();
    const tracker = new RemoteRiskTracker(memento);
    const service = makeService((args) => {
      if (args[0] === 'log' && args.includes('-g')) {
        return {
          stdout: [
            'new\u0000refs/remotes/origin/main@{0}',
            'old\u0000refs/remotes/origin/main@{1}',
            ''
          ].join('\n')
        };
      }
      if (args[0] === 'merge-base') {
        const [, , ancestor, descendant] = args;
        if (ancestor === 'new' && descendant === 'old') {
          return { exitCode: 0 };
        }
        return { exitCode: 1 };
      }
      if (args[0] === 'rev-parse') {
        return { stdout: 'headsha\n' };
      }
      if (args[0] === 'rev-list') {
        if (args[2] === 'new..old') {
          return { stdout: '2\n' };
        }
        return { stdout: '0\n' };
      }
      return undefined;
    });

    const risks = await tracker.detect(service, ROOT, [remoteBranch('new')]);
    expect(risks.get('origin/main')?.kind).toBe('rewound');
    expect(risks.get('origin/main')?.previousTip).toBe('old');
  });

});

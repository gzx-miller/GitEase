import type { BranchRef, RemoteRisk } from './types';
import type { GitService } from './gitService';
import { mapLimit } from '../utils/async';

export interface MementoLike {
  get<T>(key: string): T | undefined;
  update(key: string, value: unknown): Thenable<void> | void;
}

const STORE_KEY = 'gitBranchMap.highestSeenTips';

async function isAncestor(
  service: GitService,
  ancestor: string,
  descendant: string
): Promise<boolean | null> {
  const result = await service.run(['merge-base', '--is-ancestor', ancestor, descendant]);
  if (result.exitCode === 0) {
    return true;
  }
  if (result.exitCode === 1) {
    return false;
  }
  return null;
}

async function countCommits(service: GitService, range: string): Promise<number> {
  const result = await service.run(['rev-list', '--count', range]);
  if (result.exitCode !== 0) {
    return 0;
  }
  const value = Number.parseInt(result.stdout.trim(), 10);
  return Number.isFinite(value) ? value : 0;
}

export class RemoteRiskTracker {
  constructor(private readonly memento: MementoLike) {}

  private readStore(): Record<string, string> {
    try {
      return this.memento.get<Record<string, string>>(STORE_KEY) ?? {};
    } catch {
      return {};
    }
  }

  private async localRemovedInfo(
    service: GitService,
    previousTip: string,
    currentTip: string
  ): Promise<number> {
    const head = await service.run(['rev-parse', '--verify', 'HEAD']);
    if (head.exitCode !== 0) {
      return 0;
    }
    const headSha = head.stdout.trim();
    if ((await isAncestor(service, previousTip, headSha)) === true) {
      return countCommits(service, `${currentTip}..${previousTip}`);
    }
    const removed = await service.run([
      'rev-list',
      previousTip,
      `^${currentTip}`
    ]);
    if (removed.exitCode !== 0) {
      return 0;
    }
    const shas = removed.stdout
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 200);
    if (shas.length === 0) {
      return 0;
    }
    const contained = await mapLimit(shas, 6, (sha) =>
      isAncestor(service, sha, headSha)
    );
    return contained.filter((value) => value === true).length;
  }

  private async makeRisk(
    service: GitService,
    branch: BranchRef,
    kind: RemoteRisk['kind'],
    previousTip: string,
    currentTip: string,
    removedCount: number
  ): Promise<RemoteRisk> {
    const localRemovedCount = await this.localRemovedInfo(
      service,
      previousTip,
      currentTip
    );
    return {
      kind,
      remoteRef: branch.name,
      previousTip,
      currentTip,
      removedCount,
      localRemovedCount,
      localContainsRemoved: localRemovedCount > 0,
      detectedAt: Date.now()
    };
  }

  private async readReflogTips(
    service: GitService
  ): Promise<Map<string, string[]>> {
    const tips = new Map<string, string[]>();
    const result = await service.run([
      'log',
      '-g',
      '--format=%H%x00%gD',
      '--glob=refs/remotes/*'
    ]);
    if (result.exitCode !== 0) {
      return tips;
    }
    for (const line of result.stdout.split('\n')) {
      const separator = line.indexOf('\u0000');
      if (separator === -1) {
        continue;
      }
      const sha = line.slice(0, separator).trim();
      const selector = line.slice(separator + 1).trim();
      const at = selector.lastIndexOf('@{');
      if (!sha || at === -1) {
        continue;
      }
      const ref = selector.slice(0, at);
      const hashes = tips.get(ref) ?? [];
      if (hashes.length < 2 && !hashes.includes(sha)) {
        hashes.push(sha);
        tips.set(ref, hashes);
      }
    }
    return tips;
  }

  async detect(
    service: GitService,
    root: string,
    branches: BranchRef[]
  ): Promise<Map<string, RemoteRisk>> {
    const store = this.readStore();
    const remotes = branches.filter((branch) => branch.kind === 'remote');
    const missing = remotes.filter(
      (branch) => !store[`${root}:${branch.fullName}`]
    );
    const reflogTips =
      missing.length > 0 ? await this.readReflogTips(service) : undefined;

    interface ProbeResult {
      key: string;
      baseline?: string;
      risk?: RemoteRisk;
    }

    const results = await mapLimit(remotes, 6, async (branch): Promise<ProbeResult> => {
      const key = `${root}:${branch.fullName}`;
      const current = branch.sha;
      const previous = store[key];

      if (!previous) {
        let baseline = current;
        const lines = reflogTips?.get(branch.fullName) ?? [];
        if (lines[0] && lines[0] !== current) {
          baseline = lines[0];
        } else if (lines[1] && lines[1] !== current) {
          baseline = lines[1];
        }

        if (baseline !== current) {
          const currentIsAncestor = await isAncestor(service, current, baseline);
          const baselineIsAncestor = await isAncestor(service, baseline, current);
          if (currentIsAncestor === true) {
            return {
              key,
              baseline,
              risk: await this.makeRisk(
                service,
                branch,
                'rewound',
                baseline,
                current,
                await countCommits(service, `${current}..${baseline}`)
              )
            };
          }
          if (currentIsAncestor === false && baselineIsAncestor === false) {
            return {
              key,
              baseline,
              risk: await this.makeRisk(
                service,
                branch,
                'rewritten',
                baseline,
                current,
                await countCommits(service, `${current}..${baseline}`)
              )
            };
          }
        }

        return { key, baseline: current };
      }

      if (previous === current) {
        return { key };
      }

      const previousIsAncestor = await isAncestor(service, previous, current);
      if (previousIsAncestor === true) {
        return { key, baseline: current };
      }
      const currentIsAncestor = await isAncestor(service, current, previous);
      if (currentIsAncestor === true) {
        return {
          key,
          risk: await this.makeRisk(
            service,
            branch,
            'rewound',
            previous,
            current,
            await countCommits(service, `${current}..${previous}`)
          )
        };
      }
      if (previousIsAncestor === false && currentIsAncestor === false) {
        return {
          key,
          risk: await this.makeRisk(
            service,
            branch,
            'rewritten',
            previous,
            current,
            await countCommits(service, `${current}..${previous}`)
          )
        };
      }
      return { key };
    });

    const risks = new Map<string, RemoteRisk>();
    let storeChanged = false;
    for (const result of results) {
      if (result.baseline !== undefined) {
        store[result.key] = result.baseline;
        storeChanged = true;
      }
      if (result.risk) {
        risks.set(result.risk.remoteRef, result.risk);
      }
    }

    if (storeChanged) {
      await this.memento.update(STORE_KEY, store);
    }
    return risks;
  }

}

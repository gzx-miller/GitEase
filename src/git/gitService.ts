import { spawn, type ChildProcess } from 'node:child_process';
import { formatCommand } from './command';

export interface GitResult {
  command: string;
  args: string[];
  stdout: string;
  stderr: string;
  exitCode: number;
  durationMs: number;
  timedOut?: boolean;
}

export class GitError extends Error {
  constructor(public readonly result: GitResult) {
    super(result.stderr.trim() || `${result.command} exited with code ${result.exitCode}`);
    this.name = 'GitError';
  }
}

export interface RunOptions {
  timeoutMs?: number;
}

export class GitService {
  private current: ChildProcess | undefined;

  constructor(
    public readonly cwd: string,
    private readonly gitPath = 'git'
  ) {}

  cancel(): void {
    if (this.current && !this.current.killed) {
      this.current.kill();
    }
  }

  run(args: string[], options: RunOptions = {}): Promise<GitResult> {
    const started = Date.now();
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0',
      GIT_PAGER: 'cat',
      GIT_MERGE_AUTOEDIT: 'no',
      GIT_EDITOR: 'true',
      GIT_OPTIONAL_LOCKS: '0',
      LC_ALL: 'C'
    };

    return new Promise<GitResult>((resolve) => {
      let stdout = '';
      let stderr = '';
      let timedOut = false;
      let settled = false;

      const finish = (exitCode: number): void => {
        if (settled) {
          return;
        }
        settled = true;
        if (timer) {
          clearTimeout(timer);
        }
        resolve({
          command: formatCommand(args),
          args,
          stdout,
          stderr: timedOut ? `${stderr}\nCommand timed out`.trim() : stderr,
          exitCode,
          durationMs: Date.now() - started,
          timedOut
        });
      };

      let timer: NodeJS.Timeout | undefined;
      const child = spawn(this.gitPath, args, {
        cwd: this.cwd,
        env,
        windowsHide: true
      });
      this.current = child;
      child.on('close', () => {
        if (this.current === child) {
          this.current = undefined;
        }
      });

      child.stdout.on('data', (data: Buffer) => {
        stdout += data.toString('utf8');
      });
      child.stderr.on('data', (data: Buffer) => {
        stderr += data.toString('utf8');
      });
      child.on('error', (error) => {
        stderr += (stderr ? '\n' : '') + String(error.message || error);
        finish(-1);
      });
      child.on('close', (code) => {
        finish(code ?? -1);
      });

      if (options.timeoutMs) {
        timer = setTimeout(() => {
          timedOut = true;
          child.kill();
          finish(-1);
        }, options.timeoutMs);
      }
    });
  }

  async runOrThrow(args: string[], options: RunOptions = {}): Promise<GitResult> {
    const result = await this.run(args, options);
    if (result.exitCode !== 0) {
      throw new GitError(result);
    }
    return result;
  }

  async text(args: string[], options: RunOptions = {}): Promise<string> {
    const result = await this.runOrThrow(args, options);
    return result.stdout;
  }
}

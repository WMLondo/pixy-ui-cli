import { spawn } from 'node:child_process';
import { homedir, hostname } from 'node:os';
import { createTerminal, type Terminal } from './terminal.ts';

export type ExecOptions = { cwd: string };

/** Everything that a command touches outside of its own files. The tests replace it. */
export type System = Terminal & {
  cwd: string;
  env: Readonly<Record<string, string | undefined>>;
  home: string;
  hostname: string;
  platform: NodeJS.Platform;
  /** Whether a person can answer in this terminal. */
  isTerminal: boolean;
  /** Runs a program and shows what it writes. Gives its exit code. */
  exec: (command: string, args: ReadonlyArray<string>, options: ExecOptions) => Promise<number>;
  /** What a program writes, or `null` if it fails or does not exist. */
  capture: (command: string, args: ReadonlyArray<string>, options: ExecOptions) => Promise<string | null>;
  openBrowser: (url: string) => void;
  fetch: typeof fetch;
  sleep: (milliseconds: number) => Promise<void>;
};

/** `npm`, `npx` and the others are `.cmd` files in Windows, which only run through a shell. */
const needsShell = process.platform === 'win32';

export const createSystem = (): System => ({
  cwd: process.cwd(),
  env: process.env,
  home: homedir(),
  hostname: hostname(),
  platform: process.platform,
  ...createTerminal(Boolean(process.stdin.isTTY && process.stdout.isTTY) && !process.env['CI']),
  isTerminal: Boolean(process.stdin.isTTY && process.stdout.isTTY),
  exec: (command, args, { cwd }) =>
    new Promise((resolve) => {
      const child = spawn(command, args, { cwd, stdio: 'inherit', shell: needsShell });
      child.on('error', () => resolve(127));
      child.on('close', (code) => resolve(code ?? 1));
    }),
  capture: (command, args, { cwd }) =>
    new Promise((resolve) => {
      const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'ignore'], shell: needsShell });
      let output = '';
      child.stdout.on('data', (chunk) => (output += String(chunk)));
      child.on('error', () => resolve(null));
      child.on('close', (code) => resolve(code === 0 ? output.trim() : null));
    }),
  openBrowser: (url) => {
    const [command, args] =
      process.platform === 'darwin'
        ? ['open', [url]]
        : process.platform === 'win32'
          ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
          : ['xdg-open', [url]];
    const child = spawn(command, args, { stdio: 'ignore', detached: true });
    // The address is also written in the terminal, so without a browser nothing is lost.
    child.on('error', () => {});
    child.unref();
  },
  fetch: (input, init) => fetch(input, init),
  sleep: (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
});

/** Without a terminal, or in CI, no command waits for an answer. */
export const canAsk = ({ isTerminal, env }: System): boolean => isTerminal && !env['CI'];

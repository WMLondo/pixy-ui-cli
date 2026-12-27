import { join } from 'node:path';
import type { Change } from './change.ts';
import { CliError } from './errors.ts';
import { type Framework, hasPackage, type PackageJson, type PackageManager, type Workspace } from './project.ts';
import type { RegistryItem } from './registry.ts';
import type { System } from './system.ts';

/** What the components need that the app does not have. Its own versions are left alone. */
export type Needed = {
  /** `name@range`, installed by the package manager. */
  dependencies: Array<string>;
  /** Names. In Expo, `expo install` picks the version that works with its SDK. */
  peerDependencies: Array<string>;
};

const NAME = /^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*$/i;
const RANGE = /^[\w.^~<>=*| +-]+$/;

export const neededPackages = (items: ReadonlyArray<RegistryItem>, app: PackageJson): Needed => {
  const dependencies = new Map<string, string>();
  const peers = new Set<string>();
  for (const item of items) {
    for (const [name, range] of Object.entries(item.dependencies)) dependencies.set(name, range);
    for (const name of Object.keys(item.peerDependencies)) peers.add(name);
  }
  // They are written in a command: nothing else than a name and a range.
  for (const [name, range] of [...dependencies, ...[...peers].map((peer) => [peer, '*'] as const)]) {
    if (!NAME.test(name) || !RANGE.test(range))
      throw new CliError(`The registry has a package that is not valid: ${name}.`);
  }
  const missing = (name: string) => !hasPackage(app, name);
  return {
    dependencies: [...dependencies]
      .filter(([name]) => missing(name) && !peers.has(name))
      .map(([name, range]) => `${name}@${range}`)
      .toSorted(),
    peerDependencies: [...peers].filter(missing).toSorted(),
  };
};

export type Command = readonly [string, ReadonlyArray<string>];

const addCommand = (manager: PackageManager, specs: ReadonlyArray<string>): Command => [
  manager,
  [manager === 'npm' ? 'install' : 'add', ...specs],
];

const expoCommand = (manager: PackageManager, names: ReadonlyArray<string>): Command => {
  const [command, ...first] = { pnpm: ['pnpm', 'exec'], npm: ['npx'], yarn: ['yarn'], bun: ['bunx'] }[manager];
  return [command ?? 'npx', [...first, 'expo', 'install', ...names]];
};

export const installCommands = (
  { dependencies, peerDependencies }: Needed,
  { manager }: Workspace,
  framework: Framework,
): Array<Command> => {
  const commands: Array<Command> = [];
  if (framework === 'expo') {
    if (peerDependencies.length > 0) commands.push(expoCommand(manager, peerDependencies));
    if (dependencies.length > 0) commands.push(addCommand(manager, dependencies));
    return commands;
  }
  const all = [...dependencies, ...peerDependencies];
  return all.length > 0 ? [addCommand(manager, all)] : commands;
};

const LOCKFILES = ['pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb', 'package-lock.json'];

/** Runs the commands of a package manager. What it changes is remembered first. */
export const runInstall = async (
  system: System,
  change: Change,
  workspace: Workspace,
  commands: ReadonlyArray<Command>,
): Promise<void> => {
  if (commands.length === 0) return;
  for (const folder of new Set([system.cwd, workspace.root])) {
    for (const file of ['package.json', 'pnpm-workspace.yaml', ...LOCKFILES]) await change.keep(join(folder, file));
  }
  for (const [command, args] of commands) {
    if ((await system.exec(command, args, { cwd: system.cwd })) !== 0) {
      throw new CliError(
        `\`${command} ${args.join(' ')}\` failed. The files of the app were left as they were. Fix what it says and try again.`,
      );
    }
  }
};

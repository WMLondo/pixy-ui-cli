import { readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import type { Change } from './change.ts';
import { CONFIG_FILE, type PixyConfig, writeConfigContent } from './config.ts';
import { readText } from './copy.ts';
import { getFile, getManifest } from './downloads.ts';
import { CliError } from './errors.ts';
import { setYamlOverride } from './overrides.ts';
import { type Command, installCommands, neededPackages, runInstall } from './packages.ts';
import { detectFramework, findWorkspace, type PackageJson, readPackage, type Workspace } from './project.ts';
import type { CodePlatform, RegistryItem } from './registry.ts';
import type { System } from './system.ts';
import { readPackedManifest } from './tarball.ts';

export const FOLDER = '.pixy-ui';
const THEME = '@pixy-ui/theme';

type Packed = { name: string; file: string; content: Buffer };

export type InstallPlan = {
  config: PixyConfig;
  packed: ReadonlyArray<Packed>;
  /** What the app needs from npm: the peers of the packages that it does not have. */
  peers: Array<Command>;
  workspace: Workspace;
};

type Options = {
  system: System;
  platform: CodePlatform;
  version: string;
  /** Packages that the set up of the app needs too. */
  extra?: ReadonlyArray<RegistryItem>;
};

const libraryOf = (platform: CodePlatform): string => (platform === 'web' ? 'react' : 'react-native');

/** The peers that a package cannot work without, as an item of the registry. */
const peersOf = (manifest: Record<string, unknown>): RegistryItem => {
  const peers = (manifest['peerDependencies'] ?? {}) as Record<string, string>;
  const meta = (manifest['peerDependenciesMeta'] ?? {}) as Record<string, { optional?: boolean }>;
  const required = Object.entries(peers).filter(([name]) => !name.startsWith('@pixy-ui/') && !meta[name]?.optional);
  return { name: 'peers', files: [], uses: [], dependencies: {}, peerDependencies: Object.fromEntries(required) };
};

/** Downloads and checks the packages of a version, and says what else the app needs. */
export const planInstall = async ({ system, platform, version, extra = [] }: Options): Promise<InstallPlan> => {
  const manifest = await getManifest(system, version);
  const packed = await Promise.all(
    ['theme', libraryOf(platform)].map(async (short) => {
      const file = `pixy-ui-${short}-${version}.tgz`;
      return { name: `@pixy-ui/${short}`, file, content: await getFile(system, manifest, `packages/${file}`) };
    }),
  );
  const app = await readPackage(system.cwd);
  const workspace = await findWorkspace(system.cwd);
  const peers = packed.map(({ content, file }) => peersOf(readPackedManifest(content, file)));
  return {
    config: { platform, mode: 'package', version },
    packed,
    peers: installCommands(neededPackages([...peers, ...extra], app), workspace, detectFramework(app)),
    workspace,
  };
};

const merge = (current: unknown, value: string) => ({ ...(current as object | undefined), [THEME]: value });

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

const major = async (system: System, manager: string): Promise<number> =>
  Number.parseInt((await system.capture(manager, ['--version'], { cwd: system.cwd })) ?? '', 10);

/** Makes every `@pixy-ui/theme` come from its file, and never from npm. */
const overrideTheme = async (system: System, change: Change, { manager, root }: Workspace, file: string) => {
  const fromRoot = `file:${relative(root, join(system.cwd, FOLDER, file)).replaceAll('\\', '/')}`;
  // An old pnpm reads them from `package.json`, and a new one only from its file of the workspace.
  if (manager === 'pnpm' && !((await major(system, 'pnpm')) < 10)) {
    const yaml = join(root, 'pnpm-workspace.yaml');
    await change.write(yaml, setYamlOverride(readText(yaml), fromRoot));
    return;
  }
  const path = join(root, 'package.json');
  const manifest = await readPackage(root);
  if (manager === 'yarn') manifest['resolutions'] = merge(manifest['resolutions'], fromRoot);
  else if (manager === 'pnpm') {
    const pnpm = (manifest['pnpm'] ?? {}) as Record<string, unknown>;
    manifest['pnpm'] = { ...pnpm, overrides: merge(pnpm['overrides'], fromRoot) };
  } else {
    // npm refuses an override that differs from a dependency of its own: `$` means "that one".
    const isDirect = manager === 'npm' && root === system.cwd;
    manifest['overrides'] = merge(manifest['overrides'], isDirect ? `$${THEME}` : fromRoot);
  }
  await change.write(path, json(manifest));
};

const sorted = (record: Record<string, string>) =>
  Object.fromEntries(Object.entries(record).toSorted(([a], [b]) => a.localeCompare(b, 'en')));

const installCommand = async (system: System, { manager }: Workspace): Promise<Command> => {
  // In CI they refuse to change the lockfile, which is what this does.
  if (manager === 'pnpm') return ['pnpm', ['install', '--no-frozen-lockfile']];
  if (manager === 'yarn' && (await major(system, 'yarn')) >= 2) return ['yarn', ['install', '--no-immutable']];
  return [manager, ['install']];
};

const removeOld = async (system: System, change: Change, keep: ReadonlyArray<string>) => {
  const folder = join(system.cwd, FOLDER);
  const names = await readdir(folder).catch(() => []);
  for (const name of names) {
    if (/^pixy-ui-.*\.tgz$/.test(name) && !keep.includes(name)) await change.remove(join(folder, name));
  }
};

export const applyInstall = async (system: System, change: Change, plan: InstallPlan): Promise<void> => {
  const { packed, peers, workspace, config } = plan;
  // First, so that no package manager brings by itself a version that the framework does not support.
  await runInstall(system, change, workspace, peers);
  for (const { file, content } of packed) await change.write(join(system.cwd, FOLDER, file), content);

  const app: PackageJson = await readPackage(system.cwd);
  const own = Object.fromEntries(packed.map(({ name, file }) => [name, `file:${FOLDER}/${file}`]));
  app.dependencies = sorted({ ...app.dependencies, ...own });
  await change.write(join(system.cwd, 'package.json'), json(app));
  const theme = packed.find(({ name }) => name === THEME);
  if (theme === undefined) throw new CliError('The version has no package of the theme.');
  await overrideTheme(system, change, workspace, theme.file);

  await change.write(join(system.cwd, CONFIG_FILE), writeConfigContent(config));
  await runInstall(system, change, workspace, [await installCommand(system, workspace)]);
  // Only when the new ones work.
  await removeOld(
    system,
    change,
    packed.map(({ file }) => file),
  );
};

export const reportInstall = (system: System, plan: InstallPlan, isDryRun: boolean): void => {
  const { packed, config, peers } = plan;
  if (!isDryRun) {
    system.out(`Installed version ${config.version}: ${packed.map(({ name }) => name).join(' and ')}.`);
    system.out(`Commit ${FOLDER}/ with your app: CI installs from it, without a token.`);
    return;
  }
  system.out(`It would install version ${config.version}:`);
  for (const { file } of packed) system.out(`  ${FOLDER}/${file}`);
  for (const [command, args] of peers) system.out(`It would run: ${command} ${args.join(' ')}`);
};

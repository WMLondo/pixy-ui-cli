import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { CliError } from './errors.ts';
import type { CodePlatform } from './registry.ts';

export type PackageJson = {
  packageManager?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  [key: string]: unknown;
};

export type Framework = 'expo' | 'next' | 'vite';

export type PackageManager = 'pnpm' | 'npm' | 'yarn' | 'bun';

export const readPackage = async (folder: string): Promise<PackageJson> => {
  const file = join(folder, 'package.json');
  const content = await readFile(file, 'utf8').catch(() => null);
  if (content === null)
    throw new CliError('There is no package.json and no Xcode project here. Run this in the folder of your app.');
  try {
    return JSON.parse(content) as PackageJson;
  } catch {
    throw new CliError(`${file} is not valid JSON. Fix it and run the command again.`);
  }
};

export const hasPackage = ({ dependencies, devDependencies }: PackageJson, name: string): boolean =>
  dependencies?.[name] !== undefined || devDependencies?.[name] !== undefined;

export const detectFramework = (json: PackageJson): Framework => {
  if (hasPackage(json, 'expo')) return 'expo';
  if (hasPackage(json, 'next')) return 'next';
  if (hasPackage(json, 'vite') && hasPackage(json, 'react')) return 'vite';
  throw new CliError('This is not an app of Expo, Next.js or React with Vite. Run this in the folder of your app.');
};

export const platformOf = (framework: Framework): CodePlatform => (framework === 'expo' ? 'native' : 'web');

const LOCKFILES: ReadonlyArray<readonly [string, PackageManager]> = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
  ['package-lock.json', 'npm'],
];

export type Workspace = {
  manager: PackageManager;
  /** The folder of the lockfile, which in a monorepo is above the app. */
  root: string;
};

/** The nearest lockfile says which package manager is used. Without one, `packageManager`, or npm. */
export const findWorkspace = async (app: string): Promise<Workspace> => {
  for (let folder = app; ; folder = dirname(folder)) {
    const found = LOCKFILES.find(([file]) => existsSync(join(folder, file)));
    if (found !== undefined) return { manager: found[1], root: folder };
    if (dirname(folder) === folder || existsSync(join(folder, '.git'))) break;
  }
  const named = /^(pnpm|npm|yarn|bun)@/.exec((await readPackage(app)).packageManager ?? '')?.[1];
  return { manager: (named as PackageManager | undefined) ?? 'npm', root: app };
};

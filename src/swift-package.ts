import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import type { Change } from './change.ts';
import { getFile, getManifest, getSwiftCatalog, type SwiftCatalog } from './downloads.ts';
import { CliError } from './errors.ts';
import type { System } from './system.ts';
import { type PackedFile, unpack } from './tarball.ts';

/** It goes into the repository of the app, so that building needs no token. */
export const SWIFT_FOLDER = '.pixy-ui/PixyUI';

export type SwiftPackage = { version: string; catalog: SwiftCatalog; files: ReadonlyArray<PackedFile> };

/** Downloads, checks and unpacks the Swift package of a version, without writing it in the app. */
export const getSwiftPackage = async (system: System, version: string): Promise<SwiftPackage> => {
  const manifest = await getManifest(system, version);
  const catalog = await getSwiftCatalog(system, manifest);
  const name = `pixy-ui-swift-${version}.tgz`;
  const files = unpack(await getFile(system, manifest, `packages/${name}`), name);
  if (!files.some(({ path }) => path === 'Package.swift')) {
    throw new CliError(`${name} has no Package.swift. Nothing was written.`);
  }
  return { version, catalog, files };
};

/** What the folder has now. What Xcode writes in it, such as `.swiftpm` and `.build`, is not of the package. */
const currentFiles = async (folder: string): Promise<Array<string>> => {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true }).catch(() => []);
  return entries
    .filter((entry) => !entry.isDirectory())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
    .filter((path) => !path.startsWith('.'));
};

/** Leaves the folder with exactly the files of this version. */
export const applySwiftPackage = async (system: System, change: Change, { files }: SwiftPackage): Promise<void> => {
  const folder = join(system.cwd, SWIFT_FOLDER);
  const next = new Set(files.map(({ path }) => path));
  for (const path of await currentFiles(folder)) if (!next.has(path)) await change.remove(join(folder, path));
  for (const { path, content } of files) {
    const current = await readFile(join(folder, path)).catch(() => null);
    if (current === null || !current.equals(content)) await change.write(join(folder, path), content);
  }
};

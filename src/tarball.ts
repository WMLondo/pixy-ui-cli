import { gunzipSync } from 'node:zlib';
import { CliError } from './errors.ts';
import { isInside } from './registry.ts';

const BLOCK = 512;
/** Where every package manager puts the files of a package. */
const ROOT = 'package/';

export type PackedFile = { path: string; content: Buffer };

const field = (header: Buffer, start: number, length: number): string =>
  header
    .subarray(start, start + length)
    .toString()
    .split('\0', 1)[0] ?? '';

/** The long name that a `pax` header gives to the next file. */
const paxPath = (content: string): string | undefined => /^\d+ path=(.*)$/m.exec(content)?.[1];

/** The files of a `.tgz` of a package manager, with their paths from its root. None can be written outside of it. */
export const unpack = (tarball: Buffer, name: string): Array<PackedFile> => {
  const content = gunzipSync(tarball);
  const files: Array<PackedFile> = [];
  let longName: string | undefined;
  for (let offset = 0; offset + BLOCK <= content.length;) {
    const header = content.subarray(offset, offset + BLOCK);
    const start = offset + BLOCK;
    const size = Number.parseInt(field(header, 124, 12).trim() || '0', 8);
    const body = content.subarray(start, start + size);
    offset = start + Math.ceil(size / BLOCK) * BLOCK;

    const prefix = field(header, 257, 5) === 'ustar' ? field(header, 345, 155) : '';
    const written = longName ?? [prefix, field(header, 0, 100)].filter((part) => part !== '').join('/');
    // Two empty blocks end the file.
    if (written === '') continue;
    const kind = field(header, 156, 1) || '0';
    if (kind === 'x') {
      longName = paxPath(body.toString());
      continue;
    }
    longName = undefined;
    // A header for every file, and a folder: each file makes its own.
    if (kind === 'g' || kind === '5') continue;
    const path = written.slice(ROOT.length);
    if (kind !== '0' || !written.startsWith(ROOT) || !isInside(path)) {
      throw new CliError(`${name} has a file outside its folder: ${written}. Nothing was written.`);
    }
    files.push({ path, content: body });
  }
  return files;
};

/** The `package.json` that a `.tgz` of a package manager has inside. */
export const readPackedManifest = (tarball: Buffer, name: string): Record<string, unknown> => {
  const manifest = unpack(tarball, name).find(({ path }) => path === 'package.json');
  if (manifest === undefined) throw new CliError(`${name} has no package.json. Nothing was written.`);
  return JSON.parse(manifest.content.toString()) as Record<string, unknown>;
};

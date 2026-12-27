import { gunzipSync } from 'node:zlib';
import { CliError } from './errors.ts';

const BLOCK = 512;

const field = (header: Buffer, start: number, length: number): string =>
  header
    .subarray(start, start + length)
    .toString()
    .split('\0', 1)[0] ?? '';

/** The `package.json` that a `.tgz` of a package manager has inside. */
export const readPackedManifest = (tarball: Buffer, name: string): Record<string, unknown> => {
  const content = gunzipSync(tarball);
  for (let offset = 0; offset + BLOCK <= content.length;) {
    const header = content.subarray(offset, offset + BLOCK);
    const size = Number.parseInt(field(header, 124, 12).trim() || '0', 8);
    const start = offset + BLOCK;
    if (field(header, 0, 100) === 'package/package.json') {
      return JSON.parse(content.subarray(start, start + size).toString()) as Record<string, unknown>;
    }
    offset = start + Math.ceil(size / BLOCK) * BLOCK;
  }
  throw new CliError(`${name} has no package.json. Nothing was written.`);
};

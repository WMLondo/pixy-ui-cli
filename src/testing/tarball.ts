import { gzipSync } from 'node:zlib';

/** A `.tgz` as `pnpm pack` makes it, with only its `package.json`. */
export const tarballOf = (manifest: Record<string, unknown>): Buffer => {
  const content = Buffer.from(JSON.stringify(manifest));
  const header = Buffer.alloc(512);
  header.write('package/package.json', 0);
  header.write(`${content.length.toString(8).padStart(11, '0')}\0`, 124);
  const body = Buffer.alloc(Math.ceil(content.length / 512) * 512);
  content.copy(body);
  return gzipSync(Buffer.concat([header, body, Buffer.alloc(1024)]));
};

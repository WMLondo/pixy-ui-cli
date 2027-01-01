import { gzipSync } from 'node:zlib';

type Entry = {
  /** The whole path, with the `package/` of every package manager. */
  name: string;
  content: string;
  /** `0` for a file, `2` for a link, `x` for a header of `pax`. */
  kind?: string;
  /** The start of a long path, apart, as `ustar` does. */
  prefix?: string;
};

const pack = ({ name, content, kind = '0', prefix = '' }: Entry): Buffer => {
  const bytes = Buffer.from(content);
  const header = Buffer.alloc(512);
  header.write(name, 0);
  header.write(`${bytes.length.toString(8).padStart(11, '0')}\0`, 124);
  header.write(kind, 156);
  header.write('ustar\0', 257);
  header.write(prefix, 345);
  const body = Buffer.alloc(Math.ceil(bytes.length / 512) * 512);
  bytes.copy(body);
  return Buffer.concat([header, body]);
};

/** A `.tgz` with these entries. */
export const tarballWith = (entries: ReadonlyArray<Entry>): Buffer =>
  gzipSync(Buffer.concat([...entries.map(pack), Buffer.alloc(1024)]));

/** A `.tgz` as `pnpm pack` makes it, with only its `package.json`. */
export const tarballOf = (manifest: Record<string, unknown>): Buffer =>
  tarballWith([{ name: 'package/package.json', content: JSON.stringify(manifest) }]);

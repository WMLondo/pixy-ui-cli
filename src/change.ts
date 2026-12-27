import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

/** The changes of one command in the app. If it fails, they are undone. */
export type Change = {
  write: (file: string, content: string | Uint8Array) => Promise<void>;
  remove: (file: string) => Promise<void>;
  /** Remembers a file that another program is going to change. */
  keep: (file: string) => Promise<void>;
};

export const changeApp = async (apply: (change: Change) => Promise<void>): Promise<void> => {
  /** What each file had before the first change: `null` if it was not there. */
  const before = new Map<string, Buffer | null>();
  const folders: Array<string> = [];

  const keep = async (file: string) => {
    if (!before.has(file)) before.set(file, await readFile(file).catch(() => null));
  };
  const change: Change = {
    keep,
    write: async (file, content) => {
      await keep(file);
      const missing: Array<string> = [];
      for (let folder = dirname(file); !existsSync(folder); folder = dirname(folder)) missing.push(folder);
      folders.push(...missing);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, content);
    },
    remove: async (file) => {
      await keep(file);
      await rm(file, { force: true });
    },
  };

  try {
    await apply(change);
  } catch (error) {
    for (const [file, content] of before) {
      if (content === null) await rm(file, { force: true });
      else await writeFile(file, content);
    }
    // The deepest first. One that now has something else stays.
    for (const folder of folders.toSorted((a, b) => b.length - a.length)) await rmdir(folder).catch(() => {});
    throw error;
  }
};

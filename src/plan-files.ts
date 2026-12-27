import { sha256 } from './downloads.ts';
import type { RegistryFile } from './registry.ts';

export type FilePlan = {
  /** Paths that are not there, or that the app did not change. */
  writes: Array<RegistryFile>;
  /** Files that the app changed: the new one goes next to them. */
  conflicts: Array<RegistryFile>;
  /** Path to the hash of the file as it was copied. */
  records: Record<string, string>;
};

/** Git can write other ends of line in Windows, and that is not a change of the app. */
export const fileHash = (content: string): string => sha256(content.replaceAll('\r\n', '\n'));

type Options = {
  files: ReadonlyArray<RegistryFile>;
  recorded: Readonly<Record<string, string>>;
  /** What the app has in a path, or `null`. */
  read: (path: string) => string | null;
};

export const planFiles = ({ files, recorded, read }: Options): FilePlan => {
  const plan: FilePlan = { writes: [], conflicts: [], records: { ...recorded } };
  for (const file of files) {
    const { path, content } = file;
    const next = fileHash(content);
    const current = read(path);
    const copied = recorded[path];
    if (current !== null && fileHash(current) === next) plan.records[path] = next;
    else if (current === null || fileHash(current) === copied) {
      plan.writes.push(file);
      plan.records[path] = next;
    } else if (copied !== next) {
      // The app changed it, and the library did too. What was copied stays in the record.
      plan.conflicts.push(file);
    }
  }
  return plan;
};

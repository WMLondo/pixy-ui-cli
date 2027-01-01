import { CliError } from './errors.ts';

export type Platform = 'web' | 'native' | 'swift';

/** The ones whose components can be copied. Swift goes whole, as a package. */
export type CodePlatform = Exclude<Platform, 'swift'>;

export type RegistryFile = { path: string; content: string };

export type RegistryItem = {
  name: string;
  /** Paths from `src/` of the library. */
  files: ReadonlyArray<RegistryFile>;
  uses: ReadonlyArray<string>;
  dependencies: Readonly<Record<string, string>>;
  peerDependencies: Readonly<Record<string, string>>;
};

export type Registry = {
  version: string;
  platform: CodePlatform;
  base: RegistryItem;
  items: ReadonlyArray<RegistryItem>;
};

/** A path that stays inside the folder where it is written. */
export const isInside = (path: string): boolean =>
  path !== '' && !/^([a-z]:|[\\/])/i.test(path) && !path.split(/[\\/]/).includes('..') && !path.includes('\0');

export const readRegistry = (content: string): Registry => {
  const registry = JSON.parse(content) as Registry;
  for (const item of [registry.base, ...registry.items]) {
    const unsafe = item.files.find(({ path }) => !isInside(path));
    if (unsafe !== undefined) {
      throw new CliError(`The registry has a file outside its folder: ${unsafe.path}. Nothing was written.`);
    }
  }
  return registry;
};

/** `Button`, `button` and `AlertDialog` name the folders `button` and `alert-dialog`. */
export const itemName = (written: string): string =>
  written
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .toLowerCase();

/** The items of `names` and everything that they use. */
export const closureOf = ({ items }: Registry, names: ReadonlyArray<string>): Array<RegistryItem> => {
  const byName = new Map(items.map((item) => [item.name, item]));
  const found = new Map<string, RegistryItem>();
  const queue = [...names];
  for (let name = queue.shift(); name !== undefined; name = queue.shift()) {
    const item = byName.get(name);
    if (item === undefined) throw new CliError(`There is no component '${name}'. Run \`pixy-ui list\`.`);
    if (found.has(name)) continue;
    found.set(name, item);
    queue.push(...item.uses);
  }
  return [...found.values()].toSorted((a, b) => a.name.localeCompare(b.name, 'en'));
};

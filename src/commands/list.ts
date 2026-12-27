import { type PixyConfig, readConfig } from '../config.ts';
import { getRegistry, resolveVersion } from '../downloads.ts';
import { detectFramework, platformOf, readPackage } from '../project.ts';
import type { Command } from '../run.ts';

/** `added` if it was asked for, `used` if another one brought it. In words, so that it can be read anywhere. */
export const stateOf = (name: string, config: PixyConfig | null): 'added' | 'used' | null => {
  if (config?.components?.includes(name)) return 'added';
  const isCopied = Object.keys(config?.files ?? {}).some((path) => path.startsWith(`components/${name}/`));
  return isCopied ? 'used' : null;
};

export const list: Command = async (system) => {
  const config = await readConfig(system.cwd);
  const platform = config?.platform ?? platformOf(detectFramework(await readPackage(system.cwd)));
  const version = config?.version ?? (await resolveVersion(system, undefined));
  const { items } = await getRegistry(system, version, platform);

  system.out(`${items.length} components for ${platform}, version ${version}:`);
  const width = Math.max(...items.map(({ name }) => name.length));
  for (const item of items) {
    const state = stateOf(item.name, config);
    system.out(state === null ? `  ${item.name}` : `  ${item.name.padEnd(width)}  ${state}`);
  }
  if (config?.mode === 'package') system.out('All of them come with the package of this app.');
};

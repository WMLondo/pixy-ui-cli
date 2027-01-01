import { type PixyConfig, readConfig } from '../config.ts';
import { getManifest, getRegistry, getSwiftCatalog, resolveVersion } from '../downloads.ts';
import { platformOf } from '../project.ts';
import type { Platform } from '../registry.ts';
import type { Command } from '../run.ts';
import { detectApp } from '../swift-app.ts';
import type { System } from '../system.ts';

/** `added` if it was asked for, `used` if another one brought it. In words, so that it can be read anywhere. */
export const stateOf = (name: string, config: PixyConfig | null): 'added' | 'used' | null => {
  if (config?.components?.includes(name)) return 'added';
  const isCopied = Object.keys(config?.files ?? {}).some((path) => path.startsWith(`components/${name}/`));
  return isCopied ? 'used' : null;
};

const namesOf = async (system: System, version: string, platform: Platform): Promise<Array<string>> => {
  const found =
    platform === 'swift'
      ? (await getSwiftCatalog(system, await getManifest(system, version))).components
      : (await getRegistry(system, version, platform)).items;
  return found.map(({ name }) => name);
};

const platformHere = async (folder: string): Promise<Platform> => {
  const app = await detectApp(folder);
  return app.platform === 'swift' ? 'swift' : platformOf(app.framework);
};

export const list: Command = async (system) => {
  const config = await readConfig(system.cwd);
  const platform = config?.platform ?? (await platformHere(system.cwd));
  const version = config?.version ?? (await resolveVersion(system, undefined));
  const names = await namesOf(system, version, platform);

  system.out(`${names.length} components for ${platform}, version ${version}:`);
  const width = Math.max(...names.map((name) => name.length));
  for (const name of names) {
    const state = stateOf(name, config);
    system.out(state === null ? `  ${name}` : `  ${name.padEnd(width)}  ${state}`);
  }
  if (config?.mode === 'package') system.out('All of them come with the package of this app.');
};

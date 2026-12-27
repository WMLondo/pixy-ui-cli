import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CliError } from './errors.ts';
import { isInside, type Platform } from './registry.ts';

export type Mode = 'copy' | 'package';

/** `pixy-ui.json`. It goes into the repository of the app, and never has a token. */
export type PixyConfig = {
  platform: Platform;
  mode: Mode;
  version: string;
  /** Mode `copy`. Folder of the copied code. */
  dir?: string;
  /** Mode `copy`. Path inside `dir` to the SHA-256 of the file as it was copied. */
  files?: Record<string, string>;
  /** Mode `copy`. The components that were asked for. */
  components?: Array<string>;
};

export const CONFIG_FILE = 'pixy-ui.json';

export const writeConfigContent = (config: PixyConfig): string => `${JSON.stringify(config, null, 2)}\n`;

export const readConfig = async (app: string): Promise<PixyConfig | null> => {
  const content = await readFile(join(app, CONFIG_FILE), 'utf8').catch(() => null);
  if (content === null) return null;
  let config: PixyConfig | undefined;
  try {
    config = JSON.parse(content) as PixyConfig;
  } catch {
    config = undefined;
  }
  const isValid =
    (config?.platform === 'web' || config?.platform === 'native') &&
    (config.mode === 'copy' || config.mode === 'package') &&
    /^\d+\.\d+\.\d+$/.test(config.version) &&
    (config.dir === undefined || isInside(config.dir)) &&
    Object.keys(config.files ?? {}).every(isInside);
  if (config === undefined || !isValid)
    throw new CliError(`${CONFIG_FILE} is not valid. Fix it, or delete it and run \`pixy-ui init\`.`);
  return config;
};

export const requireConfig = async (app: string): Promise<PixyConfig> => {
  const config = await readConfig(app);
  if (config === null) throw new CliError(`This app has no ${CONFIG_FILE}. Run \`pixy-ui init\` first.`);
  return config;
};

export const requireMode = (config: PixyConfig, mode: Mode): void => {
  if (config.mode === mode) return;
  const use = config.mode === 'copy' ? '`pixy-ui add` and `pixy-ui update`' : '`pixy-ui install`';
  throw new CliError(`This app uses the mode ${config.mode}. Use ${use}.`);
};

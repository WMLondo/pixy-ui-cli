import { changeApp } from '../change.ts';
import { type PixyConfig, requireConfig, requireCopy } from '../config.ts';
import { applyCopy, planCopy, reportCopy } from '../copy.ts';
import { getRegistry, resolveVersion } from '../downloads.ts';
import { CliError } from '../errors.ts';
import { itemName } from '../registry.ts';
import type { Command } from '../run.ts';

const union = (first: ReadonlyArray<string>, second: ReadonlyArray<string>): Array<string> =>
  [...new Set([...first, ...second])].toSorted();

export const add: Command = async (system, { positionals, flags }) => {
  const config = await requireConfig(system.cwd);
  const platform = requireCopy(config);
  if (positionals.length === 0 && !flags.all) {
    throw new CliError('Say which components, such as `pixy-ui add button`, or use --all.');
  }
  const version = flags.version === undefined ? config.version : await resolveVersion(system, flags.version);
  const registry = await getRegistry(system, version, platform);
  const asked = flags.all ? registry.items.map(({ name }) => name) : positionals.map(itemName);
  const installed = config.components ?? [];
  const components = union(installed, asked);
  // Another version moves everything: `pixy-ui.json` has one for the whole app.
  const names = version === config.version ? asked : components;
  const next: PixyConfig = { ...config, components };

  const plan = await planCopy({ system, registry, config: next, names });
  if (!flags.dryRun) await changeApp((change) => applyCopy(system, change, plan));
  reportCopy(system, plan, flags.dryRun);
};

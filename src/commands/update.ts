import { changeApp } from '../change.ts';
import { requireConfig, requireCopy } from '../config.ts';
import { applyCopy, planCopy, reportCopy } from '../copy.ts';
import { getRegistry, resolveVersion } from '../downloads.ts';
import { CliError } from '../errors.ts';
import { itemName } from '../registry.ts';
import type { Command } from '../run.ts';
import { stateOf } from './list.ts';

export const update: Command = async (system, { positionals, flags }) => {
  const config = await requireConfig(system.cwd);
  const platform = requireCopy(config);
  const version = await resolveVersion(system, undefined);
  const registry = await getRegistry(system, version, platform);

  const asked = positionals.map(itemName);
  const missing = asked.find((name) => stateOf(name, config) === null);
  if (missing !== undefined)
    throw new CliError(`'${missing}' is not in this app. Add it with \`pixy-ui add ${missing}\`.`);

  const names = asked.length > 0 ? asked : (config.components ?? []);
  const plan = await planCopy({ system, registry, config, names });
  if (!flags.dryRun) await changeApp((change) => applyCopy(system, change, plan));
  system.out(
    version === config.version
      ? `The app already has the newest version, ${version}.`
      : `${flags.dryRun ? 'It would move' : 'Moved'} from version ${config.version} to ${version}.`,
  );
  reportCopy(system, plan, flags.dryRun);
};

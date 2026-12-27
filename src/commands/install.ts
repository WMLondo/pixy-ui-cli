import { changeApp } from '../change.ts';
import { checkVersion } from '../args.ts';
import { requireConfig, requireMode } from '../config.ts';
import { resolveVersion } from '../downloads.ts';
import { applyInstall, planInstall, reportInstall } from '../install-packages.ts';
import type { Command } from '../run.ts';

export const install: Command = async (system, { positionals, flags }) => {
  const config = await requireConfig(system.cwd);
  requireMode(config, 'package');
  const [asked] = positionals;
  const version = await resolveVersion(system, asked === undefined ? undefined : checkVersion(asked));
  const plan = await planInstall({ system, platform: config.platform, version });
  if (!flags.dryRun) await changeApp((change) => applyInstall(system, change, plan));
  reportInstall(system, plan, flags.dryRun);
};

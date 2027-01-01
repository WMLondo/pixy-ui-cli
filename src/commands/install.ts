import { join } from 'node:path';
import { checkVersion } from '../args.ts';
import { changeApp } from '../change.ts';
import { CONFIG_FILE, type PixyConfig, requireConfig, requireMode, writeConfigContent } from '../config.ts';
import { resolveVersion } from '../downloads.ts';
import { applyInstall, planInstall, reportInstall } from '../install-packages.ts';
import type { Command } from '../run.ts';
import { applySwiftPackage, getSwiftPackage, SWIFT_FOLDER } from '../swift-package.ts';
import type { System } from '../system.ts';

type Input = { config: PixyConfig; version: string; isDryRun: boolean };

/** The project already leads to the folder, so only what is inside changes. */
const installSwift = async (system: System, { config, version, isDryRun }: Input): Promise<void> => {
  const found = await getSwiftPackage(system, version);
  if (isDryRun) {
    system.out(`It would replace ${SWIFT_FOLDER}/ with version ${version}.`);
    return;
  }
  await changeApp(async (change) => {
    await applySwiftPackage(system, change, found);
    await change.write(join(system.cwd, CONFIG_FILE), writeConfigContent({ ...config, version }));
  });
  system.out(`Installed version ${version} in ${SWIFT_FOLDER}/. Commit it with your app.`);
};

export const install: Command = async (system, { positionals, flags }) => {
  const config = await requireConfig(system.cwd);
  requireMode(config, 'package');
  const [asked] = positionals;
  const version = await resolveVersion(system, asked === undefined ? undefined : checkVersion(asked));
  const { platform } = config;
  if (platform === 'swift') return installSwift(system, { config, version, isDryRun: flags.dryRun });
  const plan = await planInstall({ system, platform, version });
  if (!flags.dryRun) await changeApp((change) => applyInstall(system, change, plan));
  reportInstall(system, plan, flags.dryRun);
};

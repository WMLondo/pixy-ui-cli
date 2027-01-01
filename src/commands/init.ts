import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { changeApp } from '../change.ts';
import { CONFIG_FILE, type Mode, type PixyConfig, readConfig } from '../config.ts';
import { applyCopy, planCopy, reportCopy } from '../copy.ts';
import { getRegistry, resolveVersion } from '../downloads.ts';
import { CliError } from '../errors.ts';
import { initSwift } from '../init-swift.ts';
import { applyInstall, planInstall, reportInstall } from '../install-packages.ts';
import { type Framework, type PackageJson, platformOf } from '../project.ts';
import type { Command } from '../run.ts';
import { setUpNative } from '../setup/native.ts';
import { setUpWeb, webPackages } from '../setup/web.ts';
import { detectApp } from '../swift-app.ts';
import { canAsk, type System } from '../system.ts';

const askMode = (system: System): Promise<Mode> =>
  system.choose<Mode>('How should pixy-ui be installed?', [
    { value: 'copy', label: 'copy', hint: 'the source goes into your app, and you can change it' },
    { value: 'package', label: 'package', hint: 'the compiled packages, which you do not change' },
  ]);

const chooseMode = async (system: System, mode: Mode | undefined, yes: boolean): Promise<Mode> => {
  if (mode !== undefined) return mode;
  if (yes) return 'copy';
  if (canAsk(system)) return askMode(system);
  throw new CliError('Say how to install it: --mode copy or --mode package (or --yes for copy).');
};

type Setup = { framework: Framework; json: PackageJson; version: string };

const initPackage = async (system: System, { framework, json, version }: Setup): Promise<void> => {
  const app = system.cwd;
  const platform = platformOf(framework);
  const extra = platform === 'web' ? webPackages(framework) : [];
  const plan = await planInstall({ system, platform, version, extra });
  const notes: Array<string> = [];
  await changeApp(async (change) => {
    notes.push(
      ...(platform === 'web'
        ? await setUpWeb(change, { app, framework, json, mode: 'package', dir: '' })
        : await setUpNative(change, { app, mode: 'package', dir: '', theme: '' })),
    );
    await applyInstall(system, change, plan);
  });
  reportInstall(system, plan, false);
  for (const note of notes) system.out(note);
  system.outro('Ready.');
};

const initCopy = async (system: System, { framework, json, version }: Setup): Promise<void> => {
  const app = system.cwd;
  const platform = platformOf(framework);
  const registry = await getRegistry(system, version, platform);
  const dir = existsSync(join(app, 'src')) ? 'src/components/pixy' : 'components/pixy';
  const config: PixyConfig = { platform, mode: 'copy', version, dir, files: {}, components: [] };
  const extra = platform === 'web' ? webPackages(framework) : [];
  const plan = await planCopy({ system, registry, config, names: [], extra });
  const notes: Array<string> = [];
  await changeApp(async (change) => {
    const theme = registry.base.files.find(({ path }) => path === 'theme.css')?.content ?? '';
    notes.push(
      ...(platform === 'web'
        ? await setUpWeb(change, { app, framework, json, mode: 'copy', dir })
        : await setUpNative(change, { app, mode: 'copy', dir, theme })),
    );
    await applyCopy(system, change, plan);
  });
  reportCopy(system, plan, false);
  for (const note of notes) system.out(note);
  system.outro('Ready. Add a component with `pixy-ui add button`.');
};

const SWIFT_FLAGS = [
  ['dryRun', '--dry-run'],
  ['project', '--project'],
  ['target', '--target'],
  ['noLink', '--no-link'],
] as const;

export const init: Command = async (system, { flags }) => {
  const existing = await readConfig(system.cwd);
  if (existing !== null) {
    throw new CliError(
      `This app is already set up, in the mode ${existing.mode}: see ${CONFIG_FILE}. Use \`pixy-ui ${existing.mode === 'copy' ? 'add' : 'install'}\`.`,
    );
  }
  const app = await detectApp(system.cwd);
  if (app.platform === 'swift') return initSwift(system, app.swift, flags);
  const extra = SWIFT_FLAGS.find(([name]) => flags[name]);
  if (extra !== undefined)
    throw new CliError(`\`init\` only takes ${extra[1]} in a Swift app. Run \`pixy-ui --help\`.`);
  const { framework, json } = app;
  system.intro('pixy-ui init');
  const mode = await chooseMode(system, flags.mode, flags.yes);
  const version = await resolveVersion(system, flags.version);
  const start = mode === 'copy' ? initCopy : initPackage;
  await start(system, { framework, json, version });
};

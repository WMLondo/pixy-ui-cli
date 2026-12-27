import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Change } from './change.ts';
import { CONFIG_FILE, type PixyConfig, writeConfigContent } from './config.ts';
import { type Command, installCommands, neededPackages, runInstall } from './packages.ts';
import { type FilePlan, planFiles } from './plan-files.ts';
import { detectFramework, findWorkspace, type PackageJson, readPackage, type Workspace } from './project.ts';
import { closureOf, type Registry, type RegistryFile, type RegistryItem } from './registry.ts';
import type { System } from './system.ts';

export type CopyPlan = {
  config: PixyConfig;
  dir: string;
  files: FilePlan;
  commands: Array<Command>;
  workspace: Workspace;
};

export const readText = (file: string): string | null => {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return null;
  }
};

type Options = {
  system: System;
  registry: Registry;
  config: PixyConfig;
  /** Components to bring, besides what every app needs. */
  names: ReadonlyArray<string>;
  /** Packages that the set up of the app needs too. */
  extra?: ReadonlyArray<RegistryItem>;
  app?: PackageJson;
};

/** What bringing those components into the app means, without doing it. */
export const planCopy = async ({ system, registry, config, names, extra = [] }: Options): Promise<CopyPlan> => {
  const dir = config.dir ?? 'components/pixy';
  // What every app needs can need components too.
  const items = [registry.base, ...closureOf(registry, [...registry.base.uses, ...names])];
  const files = new Map<string, RegistryFile>(items.flatMap((item) => item.files.map((file) => [file.path, file])));
  const plan = planFiles({
    files: [...files.values()],
    recorded: config.files ?? {},
    read: (path) => readText(join(system.cwd, dir, path)),
  });
  const app = await readPackage(system.cwd);
  const workspace = await findWorkspace(system.cwd);
  const commands = installCommands(neededPackages([...items, ...extra], app), workspace, detectFramework(app));
  return {
    config: { ...config, version: registry.version, dir, files: plan.records },
    dir,
    files: plan,
    commands,
    workspace,
  };
};

export const applyCopy = async (system: System, change: Change, plan: CopyPlan): Promise<void> => {
  const { dir, files, config } = plan;
  for (const { path, content } of files.writes) await change.write(join(system.cwd, dir, path), content);
  for (const { path, content } of files.conflicts) await change.write(join(system.cwd, dir, `${path}.new`), content);
  await change.write(join(system.cwd, CONFIG_FILE), writeConfigContent(config));
  await runInstall(system, change, plan.workspace, plan.commands);
};

export const reportCopy = (system: System, { dir, files, commands }: CopyPlan, isDryRun: boolean): void => {
  const { writes, conflicts } = files;
  const count = `${writes.length} ${writes.length === 1 ? 'file' : 'files'}`;
  if (isDryRun) {
    system.out(`It would write ${count} in ${dir}.`);
    for (const { path } of writes) system.out(`  ${dir}/${path}`);
  } else {
    system.out(writes.length === 0 ? 'No file had to change.' : `Wrote ${count} in ${dir}.`);
  }
  if (conflicts.length > 0) {
    system.out(
      isDryRun
        ? 'You changed these files. They would be left as they are, with the new one next to them:'
        : 'You changed these files. They were left as they are, with the new one next to them:',
    );
    for (const { path } of conflicts) system.out(`  ${dir}/${path}  →  ${path.split('/').at(-1)}.new`);
  }
  if (isDryRun) for (const [command, args] of commands) system.out(`It would run: ${command} ${args.join(' ')}`);
};

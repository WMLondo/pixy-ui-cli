import { join } from 'node:path';
import type { Flags } from './args.ts';
import { changeApp } from './change.ts';
import { CONFIG_FILE, type PixyConfig, writeConfigContent } from './config.ts';
import { resolveVersion } from './downloads.ts';
import { CliError } from './errors.ts';
import { linkSwift } from './link-swift.ts';
import { type AppTarget, appTargets, compareVersions, pbxprojPath, readPbxproj } from './pbxproj.ts';
import type { SwiftApp } from './swift-app.ts';
import { applySwiftPackage, getSwiftPackage, SWIFT_FOLDER } from './swift-package.ts';
import { canAsk, type System } from './system.ts';

/** How to link it by hand, in each kind of project. */
const STEPS: Record<SwiftApp['kind'], ReadonlyArray<string>> = {
  xcode: [
    'In Xcode, open File › Add Package Dependencies… and press Add Local…',
    `Choose the folder ${SWIFT_FOLDER}. Press Command-Shift-Period to see it: its name starts with a dot.`,
    'Add the product PixyUI to the target of your app.',
  ],
  xcodegen: [
    'In project.yml, add the package:',
    `  packages:\n    PixyUI:\n      path: ${SWIFT_FOLDER}`,
    'In your target, add the dependency:',
    '  dependencies:\n    - package: PixyUI',
    'Run `xcodegen`.',
  ],
  tuist: [
    'In Project.swift, add the package to the project:',
    `  packages: [.package(path: "${SWIFT_FOLDER}")]`,
    'In your target, add the dependency:',
    '  dependencies: [.package(product: "PixyUI")]',
    'Run `tuist generate`.',
  ],
  package: [
    'In Package.swift, add the package:',
    `  dependencies: [.package(path: "${SWIFT_FOLDER}")]`,
    'In your target, add the product:',
    '  dependencies: [.product(name: "PixyUI", package: "PixyUI")]',
  ],
};

type PickOptions = {
  names: ReadonlyArray<string>;
  asked: string | undefined;
  /** What they are, in one word: `project`. Its flag has the same name. */
  word: 'project' | 'target';
};

/** The only one, the one of the flag, or the one that the person chooses. */
const pick = async (system: System, { names, asked, word }: PickOptions): Promise<string> => {
  if (asked !== undefined) {
    const found = names.find((name) => name === asked || name === `${asked}.xcodeproj`);
    if (found === undefined) throw new CliError(`There is no ${word} '${asked}'. There is: ${names.join(', ')}.`);
    return found;
  }
  const [only, ...others] = names;
  if (only !== undefined && others.length === 0) return only;
  if (!canAsk(system)) {
    throw new CliError(`There are several ${word}s: ${names.join(', ')}. Say which one with --${word} <name>.`);
  }
  return system.choose(
    `Which ${word} uses pixy-ui?`,
    names.map((name) => ({ value: name, label: name, hint: '' })),
  );
};

type Chosen = { project: string; target: AppTarget | null };

/** The project and its target. Without a target, the project could not be read. */
const choose = async (system: System, projects: ReadonlyArray<string>, flags: Flags): Promise<Chosen> => {
  const project = await pick(system, { names: projects, asked: flags.project, word: 'project' });
  const read = await readPbxproj(system, join(system.cwd, pbxprojPath(project)));
  const targets = read === null ? [] : appTargets(read);
  if (targets.length === 0) return { project, target: null };
  const name = await pick(system, { names: targets.map((one) => one.name), asked: flags.target, word: 'target' });
  return { project, target: targets.find((one) => one.name === name) ?? null };
};

const checkMinimum = ({ name, minimumIos }: AppTarget, needed: string): void => {
  if (minimumIos === undefined || compareVersions(minimumIos, needed) >= 0) return;
  throw new CliError(
    `The target ${name} is for iOS ${minimumIos}, and PixyUI needs iOS ${needed}. Raise it in Xcode and run the command again. Nothing was written.`,
  );
};

export const initSwift = async (system: System, app: SwiftApp, flags: Flags): Promise<void> => {
  if (flags.mode === 'copy') throw new CliError('Swift only has the mode package. Run `pixy-ui init` without --mode.');
  if (app.kind !== 'xcode' && (flags.project ?? flags.target) !== undefined) {
    throw new CliError('--project and --target are only for an app with an .xcodeproj of its own.');
  }
  system.intro('pixy-ui init');
  const chosen = app.kind === 'xcode' && !flags.noLink ? await choose(system, app.projects, flags) : null;
  const version = await resolveVersion(system, flags.version);
  const found = await getSwiftPackage(system, version);
  const { minimumIos } = found.catalog;

  const target = chosen?.target ?? null;
  if (target !== null) checkMinimum(target, minimumIos);
  const file = chosen === null ? '' : join(system.cwd, pbxprojPath(chosen.project));
  const linked = target === null ? null : await linkSwift(system, file, target);
  const isLinked = target !== null && linked !== null;

  const config: PixyConfig = {
    platform: 'swift',
    mode: 'package',
    version,
    ...(chosen !== null && { project: chosen.project }),
    ...(isLinked && { target: target.name }),
  };
  if (!flags.dryRun) {
    await changeApp(async (change) => {
      await applySwiftPackage(system, change, found);
      if (linked !== null) await change.write(file, linked);
      await change.write(join(system.cwd, CONFIG_FILE), writeConfigContent(config));
    });
  }

  system.out(`${flags.dryRun ? 'It would write' : 'Wrote'} version ${version} of PixyUI in ${SWIFT_FOLDER}/.`);
  if (isLinked) {
    system.out(`${flags.dryRun ? 'It would link' : 'Linked'} it to the target ${target.name} of ${config.project}.`);
    if (target.minimumIos === undefined) {
      system.out(`The version of iOS of ${target.name} could not be read. PixyUI needs iOS ${minimumIos} or later.`);
    }
  } else {
    if (chosen !== null) {
      system.out(`${chosen.project} was not changed: this program cannot read it, or does not know how it is written.`);
    }
    system.out(`Link it by hand. It needs iOS ${minimumIos} or later:`);
    for (const step of STEPS[app.kind]) system.out(step);
  }
  if (flags.dryRun) return;
  system.out('Commit .pixy-ui/ with your app: building it needs no token.');
  system.outro('Ready. Write `import PixyUI` in a view.');
};

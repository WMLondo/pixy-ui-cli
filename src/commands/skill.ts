import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { changeApp } from '../change.ts';
import { readConfig } from '../config.ts';
import { getFile, getManifest, resolveVersion } from '../downloads.ts';
import { CliError } from '../errors.ts';
import { readPackage } from '../project.ts';
import type { Command } from '../run.ts';
import { readSkills, type Skill } from '../skills.ts';
import type { System } from '../system.ts';

const USAGE = 'Say which skill: `pixy-ui skill add migrate`.';

/** Where the agents look for their skills. The second one only if the app already has its folder. */
const targetsOf = (app: string): Array<string> =>
  ['.claude', '.agents'].filter((folder) => folder === '.claude' || existsSync(join(app, folder)));

const getSkill = async (system: System, version: string, name: string): Promise<Skill> => {
  const manifest = await getManifest(system, version);
  if (manifest.files['skills.json'] === undefined) {
    throw new CliError(`Version ${version} of the library has no skills. Run it again with --version and a newer one.`);
  }
  const skills = readSkills((await getFile(system, manifest, 'skills.json')).toString());
  const skill = skills.find((found) => found.name === name);
  if (skill === undefined) {
    throw new CliError(`There is no skill '${name}'. There is: ${skills.map((found) => found.name).join(', ')}.`);
  }
  return skill;
};

type Planned = { path: string; content: string; state: 'new' | 'same' | 'changed' };

/** A file that is there and is not the one of the version is of the app: it is never written over. */
const plan = async (app: string, skill: Skill): Promise<Array<Planned>> => {
  const planned: Array<Planned> = [];
  for (const root of targetsOf(app)) {
    for (const file of skill.files) {
      const path = `${root}/skills/${skill.folder}/${file.path}`;
      const current = await readFile(join(app, path), 'utf8').catch(() => null);
      const state = current === null ? 'new' : current === file.content ? 'same' : 'changed';
      planned.push({ path, content: file.content, state });
    }
  }
  return planned;
};

export const skill: Command = async (system, { positionals, flags }) => {
  const [action, name] = positionals;
  if (action !== 'add' || name === undefined) throw new CliError(USAGE);
  // Only in the folder of an app.
  await readPackage(system.cwd);
  const config = await readConfig(system.cwd);
  // The one of the app, so that the skill says what its components have.
  const version =
    flags.version === undefined && config !== null ? config.version : await resolveVersion(system, flags.version);
  const found = await getSkill(system, version, name);
  const planned = await plan(system.cwd, found);
  const added = planned.filter(({ state }) => state === 'new');

  if (!flags.dryRun) {
    await changeApp(async (change) => {
      for (const { path, content } of added) await change.write(join(system.cwd, path), content);
    });
  }
  for (const { path } of added) system.out(`${flags.dryRun ? 'Would write' : 'Wrote'} ${path}`);
  const kept = planned.filter(({ state }) => state === 'changed');
  for (const { path } of kept) system.out(`Kept ${path}: it is not the one of version ${version}.`);
  if (added.length === 0 && kept.length === 0) system.out('The skill is already there. Nothing to write.');
  else if (added.length > 0 && !flags.dryRun) system.out(`Ask your agent to use the skill ${found.folder}.`);
};

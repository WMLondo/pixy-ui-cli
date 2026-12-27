import { CliError } from './errors.ts';
import { isInside, type RegistryFile } from './registry.ts';

export type Skill = {
  /** What `skill add` takes: `migrate`. */
  name: string;
  /** Its folder in the app. */
  folder: string;
  /** Paths from its folder. */
  files: ReadonlyArray<RegistryFile>;
};

const FOLDER = /^[a-z0-9][a-z0-9-]*$/;

/** `skills.json` of a version. Nothing of it can be written outside the folder of its skill. */
export const readSkills = (content: string): ReadonlyArray<Skill> => {
  const { skills } = JSON.parse(content) as { skills: ReadonlyArray<Skill> };
  const unsafe = skills.find(({ folder, files }) => !FOLDER.test(folder) || !files.every(({ path }) => isInside(path)));
  if (unsafe !== undefined) {
    throw new CliError(`The skill ${unsafe.name} has a file outside its folder. Nothing was written.`);
  }
  return skills;
};

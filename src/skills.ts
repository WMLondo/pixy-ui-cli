import { CliError } from './errors.ts';
import { isInside, type RegistryFile } from './registry.ts';

export type SkillFolder = {
  /** Its folder in the app. */
  folder: string;
  /** Paths from its folder. */
  files: ReadonlyArray<RegistryFile>;
};

/** What `skill add` takes, with one folder, such as `migrate`, or several, such as `design-workspace`. */
export type SkillSet = {
  name: string;
  isSet: boolean;
  folders: ReadonlyArray<SkillFolder>;
};

type SkillsFile = {
  skills: ReadonlyArray<SkillFolder & { name: string }>;
  /** The versions of the library before 1.24.1 do not have it. */
  sets?: ReadonlyArray<{ name: string; skills: ReadonlyArray<SkillFolder> }>;
};

const FOLDER = /^[a-z0-9][a-z0-9-]*$/;

const isSafe = ({ folder, files }: SkillFolder): boolean =>
  FOLDER.test(folder) && files.every(({ path }) => isInside(path));

/** `skills.json` of a version. Nothing of it can be written outside the folder of its skill. */
export const readSkills = (content: string): ReadonlyArray<SkillSet> => {
  const { skills, sets = [] } = JSON.parse(content) as SkillsFile;
  const found = [
    ...skills.map(({ name, folder, files }) => ({ name, isSet: false, folders: [{ folder, files }] })),
    ...sets.map(({ name, skills: folders }) => ({ name, isSet: true, folders })),
  ];
  const unsafe = found.find(({ folders }) => !folders.every(isSafe));
  if (unsafe !== undefined) {
    throw new CliError(`The skill ${unsafe.name} has a file outside its folder. Nothing was written.`);
  }
  return found;
};

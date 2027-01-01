import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { CliError } from './errors.ts';
import { detectFramework, type Framework, hasPackage, type PackageJson, readPackage } from './project.ts';

/** What makes the project of the app. Only the one of Xcode can be linked by this program. */
export type SwiftApp =
  | { kind: 'xcode'; projects: ReadonlyArray<string> }
  | { kind: 'xcodegen' | 'tuist' | 'package'; projects?: never };

export type App =
  | { platform: 'swift'; swift: SwiftApp }
  | { platform: 'code'; framework: Framework; json: PackageJson };

const JS_PACKAGES = ['expo', 'next', 'vite', 'react-native'];

const optionalPackage = async (folder: string): Promise<PackageJson | null> =>
  existsSync(join(folder, 'package.json')) ? readPackage(folder) : null;

const findProject = async (folder: string): Promise<SwiftApp | null> => {
  // They write the `.xcodeproj` again each time, so a link in it would be lost.
  if (existsSync(join(folder, 'project.yml'))) return { kind: 'xcodegen' };
  if (existsSync(join(folder, 'Project.swift'))) return { kind: 'tuist' };
  const projects = (await readdir(folder)).filter((name) => name.endsWith('.xcodeproj')).toSorted();
  if (projects.length > 0) return { kind: 'xcode', projects };
  return existsSync(join(folder, 'Package.swift')) ? { kind: 'package' } : null;
};

/** The Swift app of a folder. `null` if there is none, or if the folder is of an app of JavaScript. */
export const findSwiftApp = async (folder: string): Promise<SwiftApp | null> => {
  const json = await optionalPackage(folder);
  const isJs = json !== null && JS_PACKAGES.some((name) => hasPackage(json, name));
  return isJs ? null : findProject(folder);
};

/** What the app of a folder is made with. */
export const detectApp = async (folder: string): Promise<App> => {
  const swift = await findSwiftApp(folder);
  if (swift === null) {
    const json = await readPackage(folder);
    return { platform: 'code', framework: detectFramework(json), json };
  }
  const parent = basename(folder) === 'ios' ? await optionalPackage(dirname(folder)) : null;
  if (parent !== null && (hasPackage(parent, 'react-native') || hasPackage(parent, 'expo'))) {
    throw new CliError('This is the iOS project of a React Native app. Go up one folder and run the command there.');
  }
  return { platform: 'swift', swift };
};

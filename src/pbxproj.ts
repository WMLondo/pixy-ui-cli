import { join } from 'node:path';
import type { System } from './system.ts';

/** An object of a `project.pbxproj`. Nothing in it is sure until it is read. */
export type PbxObject = Readonly<Record<string, unknown>>;

export type Pbxproj = {
  rootId: string;
  root: PbxObject;
  objects: Readonly<Record<string, PbxObject>>;
};

export type AppTarget = {
  id: string;
  name: string;
  /** The lowest of its configurations. `undefined` if the project does not say it, as with an `.xcconfig`. */
  minimumIos: string | undefined;
};

const isObject = (value: unknown): value is PbxObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const textOf = (object: PbxObject | undefined, key: string): string | undefined => {
  const value = object?.[key];
  return typeof value === 'string' ? value : undefined;
};

/** The identifiers of a list. */
export const idsOf = (object: PbxObject | undefined, key: string): ReadonlyArray<string> => {
  const value = object?.[key];
  return Array.isArray(value) ? value.filter((id) => typeof id === 'string') : [];
};

export const pbxprojPath = (project: string): string => join(project, 'project.pbxproj');

/** Reads a `project.pbxproj` with the `plutil` of macOS. `null` if there is none, or the file is not as expected. */
export const readPbxproj = async (system: System, file: string): Promise<Pbxproj | null> => {
  const json = await system.capture('plutil', ['-convert', 'json', '-o', '-', file], { cwd: system.cwd });
  if (json === null) return null;
  let content: unknown;
  try {
    content = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isObject(content) || !isObject(content['objects'])) return null;
  const rootId = textOf(content, 'rootObject');
  const objects = Object.fromEntries(
    Object.entries(content['objects']).filter((entry): entry is [string, PbxObject] => isObject(entry[1])),
  );
  const root = rootId === undefined ? undefined : objects[rootId];
  return rootId === undefined || textOf(root, 'isa') !== 'PBXProject' || root === undefined
    ? null
    : { rootId, root, objects };
};

const OTHER_SYSTEMS = /^(macosx|watchos|appletvos|xros)/;
const VERSION = /^\d+(\.\d+)*$/;

/** `-1`, `0` or `1`, as `18.0` and `18` are the same. */
export const compareVersions = (a: string, b: string): number => {
  const [first, second] = [a, b].map((version) => version.split('.').map(Number));
  for (let index = 0; index < Math.max(first?.length ?? 0, second?.length ?? 0); index += 1) {
    const difference = (first?.[index] ?? 0) - (second?.[index] ?? 0);
    if (difference !== 0) return Math.sign(difference);
  }
  return 0;
};

const settingsOf = (configuration: PbxObject | undefined): PbxObject => {
  const settings = configuration?.['buildSettings'];
  return isObject(settings) ? settings : {};
};

/** The targets that are an app for iOS. */
export const appTargets = ({ root, objects }: Pbxproj): Array<AppTarget> => {
  const configurations = (owner: PbxObject | undefined) =>
    idsOf(objects[textOf(owner, 'buildConfigurationList') ?? ''], 'buildConfigurations').map((id) => objects[id]);
  const shared = new Map(configurations(root).map((one) => [textOf(one, 'name'), settingsOf(one)]));

  return idsOf(root, 'targets').flatMap((id) => {
    const target = objects[id];
    const name = textOf(target, 'name');
    if (name === undefined || textOf(target, 'productType') !== 'com.apple.product-type.application') return [];
    // A target takes from the project what it does not say.
    const settings = configurations(target).map((one) => ({ ...shared.get(textOf(one, 'name')), ...settingsOf(one) }));
    if (settings.some((one) => OTHER_SYSTEMS.test(textOf(one, 'SDKROOT') ?? ''))) return [];
    const versions = settings
      .map((one) => textOf(one, 'IPHONEOS_DEPLOYMENT_TARGET'))
      .filter((version) => version !== undefined && VERSION.test(version));
    return [{ id, name, minimumIos: versions.toSorted((a, b) => compareVersions(a ?? '', b ?? ''))[0] }];
  });
};

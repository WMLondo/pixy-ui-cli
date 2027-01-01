import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { checkVersion } from './args.ts';
import { CliError } from './errors.ts';
import { type CodePlatform, readRegistry, type Registry } from './registry.ts';
import { download, serviceUrl } from './service.ts';
import type { System } from './system.ts';

export type Versions = { latest: string; versions: ReadonlyArray<string> };

export type Manifest = { version: string; files: Readonly<Record<string, string>> };

const FILE = /^((web|native|swift|skills)\.json|packages\/[a-z0-9][\w.-]*\.tgz)$/i;

export const sha256 = (content: string | Uint8Array): string => createHash('sha256').update(content).digest('hex');

export const getVersions = async (system: System): Promise<Versions> => {
  const url = serviceUrl(system);
  const answer = await download(system, url, '/api/registry/');
  if (answer === null) throw new CliError(`${url} has no published version of the library yet.`);
  return JSON.parse(answer.toString()) as Versions;
};

/** The version that was asked for, the one of the app, or the last one. */
export const resolveVersion = async (system: System, asked: string | undefined): Promise<string> => {
  const { latest, versions } = await getVersions(system);
  if (asked === undefined) return checkVersion(latest);
  if (!versions.includes(asked)) throw new CliError(`There is no version ${asked}. The newest one is ${latest}.`);
  return checkVersion(asked);
};

export const getManifest = async (system: System, version: string): Promise<Manifest> => {
  const answer = await download(system, serviceUrl(system), `/api/registry/${version}/manifest.json`);
  if (answer === null)
    throw new CliError(`There is no version ${version}. Run \`pixy-ui list\` to see the newest one.`);
  return JSON.parse(answer.toString()) as Manifest;
};

const cacheFolder = ({ home }: System, version: string): string => join(home, '.cache', 'pixy-ui', version);

/** One file of a version, from the cache or from the service. It matches the hash of the manifest. */
export const getFile = async (system: System, manifest: Manifest, name: string): Promise<Buffer> => {
  const { version, files } = manifest;
  const hash = files[name];
  if (hash === undefined || !FILE.test(name)) throw new CliError(`Version ${version} has no file '${name}'.`);
  const cached = join(cacheFolder(system, checkVersion(version)), name);
  const kept = await readFile(cached).catch(() => null);
  if (kept !== null && sha256(kept) === hash) return kept;

  const content = await download(system, serviceUrl(system), `/api/registry/${version}/${name}`);
  if (content === null || sha256(content) !== hash) {
    throw new CliError(`${name} of version ${version} does not match its hash. Nothing was written. Try again.`);
  }
  await mkdir(dirname(cached), { recursive: true });
  await writeFile(`${cached}.partial`, content);
  await rename(`${cached}.partial`, cached);
  return content;
};

export const getRegistry = async (system: System, version: string, platform: CodePlatform): Promise<Registry> => {
  const manifest = await getManifest(system, version);
  return readRegistry((await getFile(system, manifest, `${platform}.json`)).toString());
};

export type SwiftCatalog = {
  version: string;
  platform: 'swift';
  /** Such as `18.0`. */
  minimumIos: string;
  components: ReadonlyArray<{
    name: string;
    form: 'style' | 'modifier' | 'view' | 'system';
    product: 'PixyUI' | 'PixyUIPhone';
  }>;
};

const FIRST_SWIFT_VERSION = '1.25.0';

/** `swift.json` of a version, which says what its Swift package has. */
export const getSwiftCatalog = async (system: System, manifest: Manifest): Promise<SwiftCatalog> => {
  if (manifest.files['swift.json'] === undefined) {
    throw new CliError(
      `Version ${manifest.version} of the library has no Swift package. The first one with it is ${FIRST_SWIFT_VERSION}.`,
    );
  }
  return JSON.parse((await getFile(system, manifest, 'swift.json')).toString()) as SwiftCatalog;
};

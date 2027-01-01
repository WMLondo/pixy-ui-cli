import { createHash } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Registry, RegistryItem } from '../registry.ts';
import type { System } from '../system.ts';
import { createTestSystem } from './system.ts';

export const URL = 'https://ui.pixydev.net';
export const TOKEN = 'pixy_pkg_a_token_of_the_tests';

export const item = (name: string, content: string, rest: Partial<RegistryItem> = {}): RegistryItem => ({
  name,
  files: [{ path: `components/${name}/index.ts`, content }],
  uses: [],
  dependencies: {},
  peerDependencies: {},
  ...rest,
});

export const registryOf = (version: string, items: Array<RegistryItem>, rest: Partial<Registry> = {}): Registry => ({
  version,
  platform: 'web',
  base: item('base', '', {
    files: [
      { path: 'styles.css', content: "@import './theme.css';\n@source '.';\n" },
      { path: 'theme.css', content: ':root {}\n' },
    ],
    peerDependencies: { react: '>=19', tailwindcss: '>=4' },
  }),
  items,
  ...rest,
});

export type Published = { version: string; files: Record<string, string | Buffer> };

export const publish = (registry: Registry, extra: Record<string, Buffer> = {}): Published => ({
  version: registry.version,
  files: { [`${registry.platform}.json`]: JSON.stringify(registry), ...extra },
});

const hash = (content: string | Buffer): string => createHash('sha256').update(content).digest('hex');

type Options = {
  published: Array<Published>;
  /** Answers this status to every request. */
  status?: number;
  /** A file that arrives changed. */
  broken?: string;
};

/** The registry of the service, in memory. It keeps each request that it got. */
export const createService = ({ published, status, broken }: Options) => {
  const requests: Array<{ url: string; authorization: string | null }> = [];
  const answer = (path: string): Response => {
    const [version, ...rest] = path.slice('/api/registry/'.length).split('/');
    if (!version) {
      const versions = published.map((one) => one.version);
      return Response.json({ latest: versions.at(-1), versions });
    }
    const found = published.find((one) => one.version === version);
    const name = rest.join('/');
    if (found === undefined) return new Response('Not found.', { status: 404 });
    if (name === 'manifest.json') {
      const files = Object.fromEntries(Object.entries(found.files).map(([file, content]) => [file, hash(content)]));
      return Response.json({ version, files });
    }
    const content = found.files[name];
    if (content === undefined) return new Response('Not found.', { status: 404 });
    return new Response(name === broken ? 'changed' : new Uint8Array(Buffer.from(content)));
  };
  const request: typeof fetch = async (input, init) => {
    const url = String(input);
    const authorization = new Headers(init?.headers).get('authorization');
    requests.push({ url, authorization });
    return status === undefined ? answer(new globalThis.URL(url).pathname) : new Response('No.', { status });
  };
  return { fetch: request, requests };
};

export const temporaryFolder = (): Promise<string> => mkdtemp(join(tmpdir(), 'pixy-cli-'));

/** A system with its own home folder and a token in the variable. */
export const createSignedSystem = async (service: { fetch: typeof fetch }, overrides: Partial<System> = {}) =>
  createTestSystem({
    home: await temporaryFolder(),
    env: { PIXY_UI_TOKEN: TOKEN },
    fetch: service.fetch,
    ...overrides,
  });

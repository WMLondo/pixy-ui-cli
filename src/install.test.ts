import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import type { Flags } from './args.ts';
import { init } from './commands/init.ts';
import { install } from './commands/install.ts';
import { setYamlOverride } from './overrides.ts';
import { createApp, EXPO_APP, NEXT_APP, snapshot } from './testing/app.ts';
import { createService, publish, registryOf } from './testing/service.ts';
import { tarballOf } from './testing/tarball.ts';

const versionOf = (version: string) => {
  const theme = tarballOf({ name: '@pixy-ui/theme', version });
  const library = tarballOf({
    name: '@pixy-ui/react',
    peerDependencies: { '@pixy-ui/theme': version, react: '>=19', nuqs: '^2', 'maplibre-gl': '>=6' },
    peerDependenciesMeta: { 'maplibre-gl': { optional: true } },
  });
  return publish(registryOf(version, []), {
    [`packages/pixy-ui-theme-${version}.tgz`]: theme,
    [`packages/pixy-ui-react-${version}.tgz`]: library,
    [`packages/pixy-ui-react-native-${version}.tgz`]: library,
  });
};

const flags: Flags = { version: undefined, mode: 'package', yes: false, dryRun: false, all: false };
const json = async (app: string, path = 'package.json') => JSON.parse(await readFile(join(app, path), 'utf8'));
const THEME = 'file:.pixy-ui/pixy-ui-theme-1.0.0.tgz';

const setUp = async (lockfile: Record<string, string>, pnpm = '11.0.0') => {
  const published = [versionOf('1.0.0')];
  const made = await createApp({
    files: { ...NEXT_APP, ...lockfile },
    service: createService({ published }),
    system: { capture: async () => pnpm },
  });
  await init(made.system, { positionals: [], flags });
  return { ...made, published };
};

describe('the mode package', () => {
  it('keeps the packages in the app and takes the theme from its file, with npm', async () => {
    const { app, commands } = await setUp({ 'package-lock.json': '{}' });
    const manifest = await json(app);
    assert.equal(manifest.dependencies['@pixy-ui/theme'], THEME);
    assert.equal(manifest.dependencies['@pixy-ui/react'], 'file:.pixy-ui/pixy-ui-react-1.0.0.tgz');
    assert.equal(manifest.overrides['@pixy-ui/theme'], '$@pixy-ui/theme');
    // The peers first, without the optional ones.
    assert.deepEqual(commands, ['npm install nuqs', 'npm install']);
    await stat(join(app, '.pixy-ui/pixy-ui-theme-1.0.0.tgz'));
    assert.deepEqual(await json(app, 'pixy-ui.json'), { platform: 'web', mode: 'package', version: '1.0.0' });
  });

  for (const [manager, lockfile, field] of [
    ['yarn', 'yarn.lock', 'resolutions'],
    ['bun', 'bun.lock', 'overrides'],
  ] as const) {
    it(`overrides the theme with ${manager}`, async () => {
      const { app } = await setUp({ [lockfile]: '' });
      assert.equal((await json(app))[field]['@pixy-ui/theme'], THEME);
    });
  }

  it('overrides the theme in the workspace file of pnpm', async () => {
    const { app, commands } = await setUp({ 'pnpm-lock.yaml': '' });
    assert.equal(
      await readFile(join(app, 'pnpm-workspace.yaml'), 'utf8'),
      `overrides:\n  '@pixy-ui/theme': '${THEME}'\n`,
    );
    assert.equal(commands.at(-1), 'pnpm install --no-frozen-lockfile');
  });

  it('overrides the theme in package.json with an old pnpm', async () => {
    const { app } = await setUp({ 'pnpm-lock.yaml': '' }, '9.15.0');
    assert.equal((await json(app)).pnpm.overrides['@pixy-ui/theme'], THEME);
  });

  it('brings a new version and drops the files of the old one', async () => {
    const { app, system, published } = await setUp({ 'package-lock.json': '{}' });
    published.push(versionOf('1.1.0'));
    await install(system, { positionals: [], flags: { ...flags, mode: undefined } });
    await stat(join(app, '.pixy-ui/pixy-ui-react-1.1.0.tgz'));
    await assert.rejects(stat(join(app, '.pixy-ui/pixy-ui-react-1.0.0.tgz')));
  });

  it('leaves the app as it was when the install fails', async () => {
    const { app, system, published } = await setUp({ 'package-lock.json': '{}' });
    published.push(versionOf('1.1.0'));
    const before = await snapshot(app);
    system.exec = async () => 1;
    await assert.rejects(install(system, { positionals: [], flags: { ...flags, mode: undefined } }), /failed/);
    assert.deepEqual(await snapshot(app), before);
  });

  it('writes nothing with --dry-run', async () => {
    const { app, system } = await setUp({ 'package-lock.json': '{}' });
    const before = await snapshot(app);
    await install(system, { positionals: ['1.0.0'], flags: { ...flags, mode: undefined, dryRun: true } });
    assert.deepEqual(await snapshot(app), before);
  });

  it('sets up an Expo app with expo install', async () => {
    const made = await createApp({ files: EXPO_APP, service: createService({ published: [versionOf('1.0.0')] }) });
    await init(made.system, { positionals: [], flags });
    assert.match(await readFile(join(made.app, 'global.css'), 'utf8'), /@pixy-ui\/theme\/native\.css/);
    assert.match(await readFile(join(made.app, 'app/_layout.tsx'), 'utf8'), /from '@pixy-ui\/react-native'/);
    assert.equal(made.commands[0], 'npx expo install nuqs');
  });

  it('says which command to use in the mode copy', async () => {
    const made = await createApp({
      files: { ...NEXT_APP, 'pixy-ui.json': '{"platform":"web","mode":"copy","version":"1.0.0"}' },
      service: createService({ published: [] }),
    });
    await assert.rejects(install(made.system, { positionals: [], flags }), /`pixy-ui add` and `pixy-ui update`/);
  });
});

describe('setYamlOverride', () => {
  it('keeps the rest of the file', () => {
    const source =
      "packages:\n  - 'apps/*'\noverrides:\n  react: 19.0.0\n  '@pixy-ui/theme': old\nallowBuilds:\n  sharp: true\n";
    assert.equal(
      setYamlOverride(source, 'file:a.tgz'),
      "packages:\n  - 'apps/*'\noverrides:\n  '@pixy-ui/theme': 'file:a.tgz'\n  react: 19.0.0\nallowBuilds:\n  sharp: true\n",
    );
  });
});

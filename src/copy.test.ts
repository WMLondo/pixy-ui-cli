import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import type { Flags } from './args.ts';
import { add } from './commands/add.ts';
import { init } from './commands/init.ts';
import { createApp, EXPO_APP, NEXT_APP, snapshot, writeFiles } from './testing/app.ts';
import { createService, item, publish, registryOf, TOKEN } from './testing/service.ts';

const ITEMS = [
  item('spinner', "export const Spinner = 'spinner';\n", { peerDependencies: { 'lucide-react': '*' } }),
  item('button', "export * from '../spinner';\n", {
    uses: ['spinner'],
    dependencies: { 'tailwind-variants': 'latest' },
  }),
  item('card', "export const Card = 'card';\n"),
];
const WEB = publish(registryOf('1.0.0', ITEMS));
const NATIVE = publish(
  registryOf('1.0.0', ITEMS, {
    platform: 'native',
    base: item('base', '', {
      files: [
        { path: 'styles.css', content: "@source '.';\n" },
        { path: 'theme.css', content: '@variant light {}\n@variant dark {}\n@variant ocean {}\n' },
        { path: 'provider.tsx', content: 'export const UIProvider = null;\n' },
      ],
      peerDependencies: { uniwind: '>=1' },
    }),
  }),
);
const service = () => createService({ published: [{ ...WEB, files: { ...WEB.files, ...NATIVE.files } }] });

const flags: Flags = { version: undefined, mode: undefined, yes: true, dryRun: false, all: false };
const read = (app: string, path: string) => readFile(join(app, path), 'utf8');

describe('init in a Next.js app', () => {
  it('sets up the styles and the font, and keeps no token', async () => {
    const made = await createApp({ files: NEXT_APP, service: service() });
    await init(made.system, { positionals: [], flags });

    assert.match(
      await read(made.app, 'src/app/globals.css'),
      /@import 'tailwindcss';\n@import '..\/components\/pixy\/styles.css';\n/,
    );
    const layout = await read(made.app, 'src/app/layout.tsx');
    assert.match(layout, /import \{ Inter \} from 'next\/font\/google';/);
    assert.match(layout, /<html className=\{inter.variable\} lang="en">/);
    assert.ok(!(await read(made.app, 'pixy-ui.json')).includes(TOKEN));
    assert.ok(![...made.output, ...made.errors].join('\n').includes(TOKEN));
  });

  it('does not run twice', async () => {
    const made = await createApp({ files: NEXT_APP, service: service() });
    await init(made.system, { positionals: [], flags });
    await assert.rejects(init(made.system, { positionals: [], flags }), /already set up, in the mode copy/);
  });

  it('does not wait for an answer without a terminal', async () => {
    const made = await createApp({ files: NEXT_APP, service: service() });
    await assert.rejects(init(made.system, { positionals: [], flags: { ...flags, yes: false } }), /--mode copy/);
    assert.deepEqual(
      await snapshot(made.app),
      await snapshot((await createApp({ files: NEXT_APP, service: service() })).app),
    );
  });
});

describe('init in an Expo app', () => {
  it('writes Metro, the styles and the provider', async () => {
    const made = await createApp({ files: EXPO_APP, service: service() });
    await init(made.system, { positionals: [], flags });

    assert.match(await read(made.app, 'global.css'), /'uniwind';\n@import '.\/components\/pixy\/theme.css';/);
    assert.match(await read(made.app, 'metro.config.js'), /extraThemes: \['ocean'\]/);
    const root = await read(made.app, 'app/_layout.tsx');
    assert.match(root, /import '..\/global.css';/);
    assert.match(root, /import \{ UIProvider \} from '..\/components\/pixy\/provider';/);
    assert.match(root, /<UIProvider>\n\s+<Stack \/>\n\s+<\/UIProvider>/);
    assert.ok(made.commands.includes('npx expo install uniwind'), made.commands.join('; '));
  });
});

const setUp = async () => {
  const made = await createApp({ files: NEXT_APP, service: service() });
  await init(made.system, { positionals: [], flags });
  made.commands.length = 0;
  return made;
};

describe('add', () => {
  it('brings the components that the base needs', async () => {
    const withUse = publish(registryOf('1.0.0', ITEMS, { base: item('base', '', { files: [], uses: ['card'] }) }));
    const made = await createApp({ files: NEXT_APP, service: createService({ published: [withUse] }) });
    await init(made.system, { positionals: [], flags });
    assert.equal(await read(made.app, 'src/components/pixy/components/card/index.ts'), ITEMS[2]?.files[0]?.content);
  });

  it('writes the component and what it uses, and installs their packages', async () => {
    const made = await setUp();
    await add(made.system, { positionals: ['Button'], flags });

    assert.equal(await read(made.app, 'src/components/pixy/components/button/index.ts'), ITEMS[1]?.files[0]?.content);
    assert.equal(await read(made.app, 'src/components/pixy/components/spinner/index.ts'), ITEMS[0]?.files[0]?.content);
    assert.deepEqual(made.commands, ['npm install tailwind-variants@latest lucide-react']);
    const config = JSON.parse(await read(made.app, 'pixy-ui.json'));
    assert.deepEqual(config.components, ['button']);
    assert.ok(config.files['components/spinner/index.ts']);
  });

  it('writes nothing with --dry-run', async () => {
    const made = await setUp();
    const before = await snapshot(made.app);
    await add(made.system, { positionals: ['button'], flags: { ...flags, dryRun: true } });
    assert.deepEqual(await snapshot(made.app), before);
    assert.deepEqual(made.commands, []);
    assert.match(made.output.join('\n'), /It would run: npm install/);
  });

  it('leaves the app as it was when the install fails', async () => {
    const made = await setUp();
    const before = await snapshot(made.app);
    made.system.exec = async () => 1;
    await assert.rejects(add(made.system, { positionals: ['button'], flags }), /failed\. The files of the app/);
    assert.deepEqual(await snapshot(made.app), before);
  });

  it('leaves a file that the app has, with the new one next to it', async () => {
    const made = await setUp();
    const path = join(made.app, 'src/components/pixy/components/card');
    await writeFiles(path, { 'index.ts': 'mine\n' });
    await add(made.system, { positionals: ['card'], flags });
    assert.equal(await read(path, 'index.ts'), 'mine\n');
    assert.equal(await read(path, 'index.ts.new'), ITEMS[2]?.files[0]?.content);
    assert.match(made.output.join('\n'), /components\/card\/index\.ts {2}→ {2}index\.ts\.new/);
  });

  it('asks for a name', async () => {
    const made = await setUp();
    await assert.rejects(add(made.system, { positionals: [], flags }), /or use --all/);
  });

  it('refuses a component that does not exist, and writes nothing', async () => {
    const made = await setUp();
    const before = await snapshot(made.app);
    await assert.rejects(add(made.system, { positionals: ['nothing'], flags }), /no component 'nothing'/);
    assert.deepEqual(await snapshot(made.app), before);
  });

  it('says which command to use in the mode package', async () => {
    const made = await createApp({
      files: { ...NEXT_APP, 'pixy-ui.json': '{"platform":"web","mode":"package","version":"1.0.0"}' },
      service: service(),
    });
    await assert.rejects(add(made.system, { positionals: ['button'], flags }), /mode package\. Use `pixy-ui install`/);
  });
});

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import type { Flags } from './args.ts';
import { add } from './commands/add.ts';
import { init } from './commands/init.ts';
import { update } from './commands/update.ts';
import { createApp, NEXT_APP, snapshot, writeFiles } from './testing/app.ts';
import { createService, item, publish, registryOf } from './testing/service.ts';

const versionOf = (version: string) =>
  publish(
    registryOf(version, [
      item('button', `export const Button = '${version}';\n`),
      item('card', `export const Card = '${version}';\n`),
      item('kbd', "export const Kbd = 'the same';\n"),
    ]),
  );

const flags: Flags = { version: undefined, mode: undefined, yes: true, dryRun: false, all: false };
const DIR = 'src/components/pixy/components';

/** An app with three components of 1.0.0, one of them changed, and a service that now has 1.1.0. */
const setUp = async () => {
  const published = [versionOf('1.0.0')];
  const made = await createApp({ files: NEXT_APP, service: createService({ published }) });
  await init(made.system, { positionals: [], flags });
  await add(made.system, { positionals: ['button', 'card', 'kbd'], flags });
  await writeFiles(made.app, { [`${DIR}/card/index.ts`]: 'mine\n', [`${DIR}/kbd/index.ts`]: 'my kbd\n' });
  published.push(versionOf('1.1.0'));
  made.output.length = 0;
  const read = (path: string) => readFile(join(made.app, DIR, path), 'utf8');
  return { ...made, read };
};

describe('update', () => {
  it('changes an untouched file, and leaves a changed one with a .new beside it', async () => {
    const { system, read, app, output } = await setUp();
    await update(system, { positionals: [], flags });

    assert.equal(await read('button/index.ts'), "export const Button = '1.1.0';\n");
    assert.equal(await read('card/index.ts'), 'mine\n');
    assert.equal(await read('card/index.ts.new'), "export const Card = '1.1.0';\n");
    // The library did not change it: there is nothing new to put next to it.
    assert.equal(await read('kbd/index.ts'), 'my kbd\n');
    await assert.rejects(read('kbd/index.ts.new'));
    assert.match(await readFile(join(app, 'pixy-ui.json'), 'utf8'), /"version": "1\.1\.0"/);
    assert.match(output.join('\n'), /Moved from version 1\.0\.0 to 1\.1\.0/);
  });

  it('brings only the component that was named', async () => {
    const { system, read } = await setUp();
    await update(system, { positionals: ['Button'], flags });
    assert.equal(await read('button/index.ts'), "export const Button = '1.1.0';\n");
    await assert.rejects(read('card/index.ts.new'));
  });

  it('says what it would do with --dry-run', async () => {
    const { system, app } = await setUp();
    const before = await snapshot(app);
    await update(system, { positionals: [], flags: { ...flags, dryRun: true } });
    assert.deepEqual(await snapshot(app), before);
  });

  it('refuses a component that the app does not have', async () => {
    const { system } = await setUp();
    await assert.rejects(update(system, { positionals: ['map'], flags }), /pixy-ui add map/);
  });
});

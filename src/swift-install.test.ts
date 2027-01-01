import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { commands } from './commands/index.ts';
import { run } from './run.ts';
import { createApp, snapshot } from './testing/app.ts';
import { createService, publish, registryOf } from './testing/service.ts';
import { publishSwift } from './testing/swift.ts';
import { tarballWith } from './testing/tarball.ts';

const CONFIG = { platform: 'swift', mode: 'package', version: '1.25.0', project: 'A.xcodeproj', target: 'A' };
const FILES = {
  'pixy-ui.json': JSON.stringify(CONFIG),
  '.pixy-ui/PixyUI/Package.swift': 'old',
  '.pixy-ui/PixyUI/Sources/PixyUI/Old.swift': 'old',
  '.pixy-ui/PixyUI/.swiftpm/state': 'of Xcode',
  'A/App.swift': 'the app',
};

const start = (published = [publish(registryOf('1.24.1', [])), publishSwift('1.25.0'), publishSwift('1.26.0')]) =>
  createApp({ files: FILES, service: createService({ published }) });

describe('a Swift app', () => {
  it('changes only its package and its pixy-ui.json with another version', async () => {
    const { app, system, commands: programs } = await start();
    assert.equal(await run(['install'], system, commands), 0);
    const after = await snapshot(app);
    assert.deepEqual(JSON.parse(after['pixy-ui.json'] ?? ''), { ...CONFIG, version: '1.26.0' });
    assert.deepEqual(Object.keys(after), [
      '.pixy-ui/PixyUI/.swiftpm/state',
      '.pixy-ui/PixyUI/Package.swift',
      '.pixy-ui/PixyUI/Sources/PixyUI/Button.swift',
      'A/App.swift',
      'pixy-ui.json',
    ]);
    assert.equal(after['.pixy-ui/PixyUI/Sources/PixyUI/Button.swift'], '1.26.0');
    assert.deepEqual(programs, []);
  });

  it('writes nothing with --dry-run', async () => {
    const { app, system, output } = await start();
    const before = await snapshot(app);
    assert.equal(await run(['install', '--dry-run'], system, commands), 0);
    assert.deepEqual(await snapshot(app), before);
    assert.match(output.join('\n'), /would replace .*1\.26\.0/);
  });

  it('names the first version with a Swift package', async () => {
    const { app, system, errors } = await start();
    const before = await snapshot(app);
    assert.equal(await run(['install', '1.24.1'], system, commands), 1);
    assert.match(errors.join(), /1\.24\.1 .*no Swift package.*1\.25\.0/);
    assert.deepEqual(await snapshot(app), before);
  });

  it('writes nothing of a package with a path outside its folder', async () => {
    const bad = publishSwift('1.26.0');
    bad.files['packages/pixy-ui-swift-1.26.0.tgz'] = tarballWith([
      { name: 'package/../../../A/App.swift', content: '' },
    ]);
    const { app, system, errors } = await start([bad]);
    const before = await snapshot(app);
    assert.equal(await run(['install'], system, commands), 1);
    assert.match(errors.join(), /outside its folder/);
    assert.deepEqual(await snapshot(app), before);
  });

  it('lists the components of its version', async () => {
    const { system, output } = await start();
    assert.equal(await run(['list'], system, commands), 0);
    assert.deepEqual(output.slice(0, 3), ['2 components for swift, version 1.25.0:', '  button', '  phone-field']);
  });

  for (const command of [['add', 'button'], ['update']]) {
    it(`says to use install instead of ${command[0]}`, async () => {
      const { system, errors } = await start();
      assert.equal(await run(command, system, commands), 1);
      assert.match(errors.join(), /only has the mode package.*`pixy-ui install`/);
    });
  }
});

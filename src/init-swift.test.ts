import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { commands } from './commands/index.ts';
import { run } from './run.ts';
import { createSystem, type System } from './system.ts';
import { createApp, NEXT_APP, snapshot } from './testing/app.ts';
import { createService, publish, registryOf } from './testing/service.ts';
import { publishSwift } from './testing/swift.ts';
import { tarballWith } from './testing/tarball.ts';
import { xcodeProject } from './testing/xcode.ts';

const skip = process.platform !== 'darwin' && 'only macOS has plutil';
const PROJECT = 'MyApp.xcodeproj/project.pbxproj';
const PACKAGE = '.pixy-ui/PixyUI/Package.swift';

const start = (files: Record<string, string>, system: Partial<System> = {}, published = [publishSwift('1.25.0')]) =>
  createApp({
    files,
    service: createService({ published }),
    system: { capture: createSystem().capture, ...system },
  });

const configOf = (files: Record<string, string>) => JSON.parse(files['pixy-ui.json'] ?? 'null');

describe('init in an Xcode app', { skip }, () => {
  it('links the package to the only target, without asking', async () => {
    const { app, system, output, commands: programs } = await start({ [PROJECT]: xcodeProject() });
    assert.equal(await run(['init'], system, commands), 0);
    const after = await snapshot(app);
    assert.deepEqual(configOf(after), {
      platform: 'swift',
      mode: 'package',
      version: '1.25.0',
      project: 'MyApp.xcodeproj',
      target: 'MyApp',
    });
    assert.ok(after[PACKAGE]);
    assert.match(after[PROJECT] ?? '', /relativePath = "\.pixy-ui\/PixyUI"/);
    assert.match(output.join('\n'), /Linked it to the target MyApp of MyApp\.xcodeproj/);
    assert.deepEqual(programs, []);

    assert.equal(await run(['status'], system, commands), 0);
    assert.match(output.join('\n'), /linked to the target MyApp of MyApp\.xcodeproj/);
  });

  it('asks for the target when there are several, or takes the one of the flag', async () => {
    const files = { [PROJECT]: xcodeProject({ targets: [{ name: 'One' }, { name: 'Two' }] }) };
    const choose = (async (_message: string, choices: ReadonlyArray<{ value: string }>) =>
      choices[1]?.value) as System['choose'];
    const asked = await start(files, { isTerminal: true, choose });
    assert.equal(await run(['init'], asked.system, commands), 0);
    assert.equal(configOf(await snapshot(asked.app)).target, 'Two');

    const named = await start(files);
    assert.equal(await run(['init', '--target', 'One'], named.system, commands), 0);
    assert.equal(configOf(await snapshot(named.app)).target, 'One');
  });

  it('links and warns when the version of iOS cannot be read', async () => {
    const { system, output } = await start({ [PROJECT]: xcodeProject({ settings: { SDKROOT: 'iphoneos' } }) });
    assert.equal(await run(['init'], system, commands), 0);
    assert.match(output.join('\n'), /Linked it.*\n.*could not be read\. PixyUI needs iOS 18\.0/);
  });

  it('writes the package and the steps when it does not know the project', async () => {
    const strange = xcodeProject().replaceAll(/^\/\* (Begin|End) .*\n/gm, '');
    const { app, system, output } = await start({ [PROJECT]: strange });
    assert.equal(await run(['init'], system, commands), 0);
    const after = await snapshot(app);
    assert.equal(after[PROJECT], strange);
    assert.ok(after[PACKAGE]);
    assert.equal(configOf(after).target, undefined);
    assert.match(output.join('\n'), /was not changed[\s\S]*Add Package Dependencies/);
  });

  const several = { [PROJECT]: xcodeProject({ targets: [{ name: 'One' }, { name: 'Two' }] }) };
  const old = { [PROJECT]: xcodeProject({ settings: { IPHONEOS_DEPLOYMENT_TARGET: '17.0' } }) };
  const outside = publishSwift('1.25.0');
  outside.files['packages/pixy-ui-swift-1.25.0.tgz'] = tarballWith([{ name: 'package/../../App.swift', content: '' }]);

  for (const [name, files, argv, message, published] of [
    ['several targets', several, [], /One, Two.*--target/, undefined],
    [
      'several projects',
      { ...several, 'Other.xcodeproj/project.pbxproj': '' },
      [],
      /MyApp.*Other.*--project/,
      undefined,
    ],
    ['a target that does not exist', several, ['--target', 'Three'], /no target 'Three'.*One, Two/, undefined],
    ['a target for an old iOS', old, [], /MyApp is for iOS 17\.0.*needs iOS 18\.0.*Nothing was written/, undefined],
    ['the mode copy', several, ['--mode', 'copy'], /only has the mode package/, undefined],
    ['a path outside the package', { [PROJECT]: xcodeProject() }, [], /Nothing was written/, [outside]],
    [
      'an old version',
      { [PROJECT]: xcodeProject() },
      [],
      /1\.24\.1.*no Swift package.*1\.25\.0/,
      [publish(registryOf('1.24.1', []))],
    ],
  ] as const) {
    it(`fails with ${name}, and writes nothing`, async () => {
      const { app, system, errors } = await start(files, {}, published === undefined ? undefined : [...published]);
      const before = await snapshot(app);
      assert.equal(await run(['init', ...argv], system, commands), 1);
      assert.match(errors.join('\n'), message);
      assert.deepEqual(await snapshot(app), before);
    });
  }

  it('writes nothing with --dry-run, and says what it would do', async () => {
    const { app, system, output } = await start({ [PROJECT]: xcodeProject() });
    const before = await snapshot(app);
    assert.equal(await run(['init', '--dry-run'], system, commands), 0);
    assert.deepEqual(await snapshot(app), before);
    assert.match(output.join('\n'), /It would link it to the target MyApp/);
  });
});

describe('init in the other Swift apps', () => {
  for (const [file, step] of [
    ['project.yml', /package: PixyUI[\s\S]*xcodegen/],
    ['Project.swift', /\.package\(product: "PixyUI"\)[\s\S]*tuist generate/],
    ['Package.swift', /\.product\(name: "PixyUI", package: "PixyUI"\)/],
  ] as const) {
    it(`leaves ${file} as it was, and says the steps`, async () => {
      const { app, system, output } = await start({ [file]: 'of the app' });
      assert.equal(await run(['init'], system, commands), 0);
      const after = await snapshot(app);
      assert.equal(after[file], 'of the app');
      assert.ok(after[PACKAGE]);
      assert.deepEqual(configOf(after), { platform: 'swift', mode: 'package', version: '1.25.0' });
      assert.match(output.join('\n'), step);
    });
  }

  for (const [name, argv, system] of [
    ['with --no-link', ['init', '--no-link'], {}],
    ['without plutil', ['init'], { capture: async () => null }],
  ] as const) {
    it(`does not change an Xcode project ${name}`, async () => {
      const made = await start({ [PROJECT]: xcodeProject() }, system);
      assert.equal(await run(argv, made.system, commands), 0);
      const after = await snapshot(made.app);
      assert.equal(after[PROJECT], xcodeProject());
      assert.ok(after[PACKAGE]);
      assert.equal(configOf(after).target, undefined);
      assert.match(made.output.join('\n'), /Add Package Dependencies/);
    });
  }
});

describe('the flags of Swift', () => {
  it('are refused in another app', async () => {
    const { app, system, errors } = await start(NEXT_APP);
    const before = await snapshot(app);
    assert.equal(await run(['init', '--mode', 'copy', '--dry-run'], system, commands), 1);
    assert.match(errors.join(), /only takes --dry-run in a Swift app/);
    assert.deepEqual(await snapshot(app), before);
  });
});

describe('skill add in a Swift app', () => {
  const file = { path: 'SKILL.md', content: '# Skill\n' };
  const skills = JSON.stringify({
    skills: [{ name: 'migrate', folder: 'migrate-to-pixy-ui', files: [file] }],
    sets: [{ name: 'design-workspace', skills: [{ folder: 'page', files: [file] }] }],
  });
  const published = () => {
    const version = publishSwift('1.25.0');
    return [{ ...version, files: { ...version.files, 'skills.json': skills } }];
  };

  it('has the design workspace, and not the migration', async () => {
    const { app, system, errors } = await start({ [PROJECT]: '' }, {}, published());
    assert.equal(await run(['skill', 'add', 'design-workspace'], system, commands), 0);
    assert.equal((await snapshot(app))['.claude/skills/page/SKILL.md'], '# Skill\n');
    assert.equal(await run(['skill', 'add', 'migrate'], system, commands), 1);
    assert.match(errors.join(), /not for Swift/);
  });
});

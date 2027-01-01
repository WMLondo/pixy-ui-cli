import assert from 'node:assert/strict';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { appTargets, compareVersions, readPbxproj } from './pbxproj.ts';
import { createSystem } from './system.ts';
import { writeFiles } from './testing/app.ts';
import { temporaryFolder } from './testing/service.ts';
import { createTestSystem } from './testing/system.ts';
import { xcodeProject } from './testing/xcode.ts';

const isMac = process.platform === 'darwin';

const targetsOf = async (content: string) => {
  const folder = await temporaryFolder();
  await writeFiles(folder, { 'project.pbxproj': content });
  const read = await readPbxproj({ ...createSystem(), cwd: folder }, join(folder, 'project.pbxproj'));
  assert.ok(read);
  return appTargets(read).map(({ name, minimumIos }) => [name, minimumIos]);
};

describe('a project.pbxproj', { skip: !isMac && 'only macOS has plutil' }, () => {
  it('has its app targets, with the version of iOS of the project', async () => {
    const targets = [{ name: 'MyApp' }, { name: 'Tests', type: 'bundle.unit-test' }];
    for (const folders of ['synchronized', 'groups'] as const) {
      assert.deepEqual(await targetsOf(xcodeProject({ targets, folders })), [['MyApp', '18.0']]);
    }
  });

  it('takes the version of the target before the one of the project', async () => {
    const targets = [{ name: 'Old', settings: { IPHONEOS_DEPLOYMENT_TARGET: '16.4' } }, { name: 'New' }];
    assert.deepEqual(await targetsOf(xcodeProject({ targets })), [
      ['Old', '16.4'],
      ['New', '18.0'],
    ]);
  });

  it('does not know the version of an .xcconfig', async () => {
    assert.deepEqual(await targetsOf(xcodeProject({ settings: { SDKROOT: 'iphoneos' } })), [['MyApp', undefined]]);
  });

  it('leaves out the apps of other systems', async () => {
    const targets = [{ name: 'Phone' }, { name: 'Watch', settings: { SDKROOT: 'watchos' } }];
    assert.deepEqual(await targetsOf(xcodeProject({ targets })), [['Phone', '18.0']]);
  });
});

describe('readPbxproj', () => {
  it('gives nothing without plutil, or with something else', async () => {
    for (const json of [null, 'text', '{}', '{"objects":{},"rootObject":"A"}']) {
      const { system } = createTestSystem({ capture: async () => json });
      assert.equal(await readPbxproj(system, 'project.pbxproj'), null);
    }
  });
});

describe('compareVersions', () => {
  it('compares by number', () => {
    assert.equal(compareVersions('18', '18.0'), 0);
    assert.equal(compareVersions('9.0', '18.0'), -1);
    assert.equal(compareVersions('26.2', '18.0'), 1);
  });
});

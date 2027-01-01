import assert from 'node:assert/strict';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { detectApp } from './swift-app.ts';
import { EXPO_APP, NEXT_APP, writeFiles } from './testing/app.ts';
import { temporaryFolder } from './testing/service.ts';

const PROJECT = { 'MyApp.xcodeproj/project.pbxproj': '' };

const detect = async (files: Record<string, string>, folder = '') => {
  const app = await temporaryFolder();
  await writeFiles(app, files);
  return detectApp(join(app, folder));
};

describe('detectApp', () => {
  it('finds an app of JavaScript first', async () => {
    const found = await detect({ ...NEXT_APP, 'Package.swift': '' });
    assert.equal(found.platform === 'code' && found.framework, 'next');
  });

  for (const [name, files, swift] of [
    ['Xcode', PROJECT, { kind: 'xcode', projects: ['MyApp.xcodeproj'] }],
    [
      'Xcode with its own package',
      { ...PROJECT, 'Package.swift': '' },
      { kind: 'xcode', projects: ['MyApp.xcodeproj'] },
    ],
    ['XcodeGen', { 'project.yml': '' }, { kind: 'xcodegen' }],
    ['XcodeGen that already made its project', { ...PROJECT, 'project.yml': '' }, { kind: 'xcodegen' }],
    ['Tuist', { 'Project.swift': '' }, { kind: 'tuist' }],
    ['a package', { 'Package.swift': '' }, { kind: 'package' }],
    [
      'Xcode with tools of Node',
      { ...PROJECT, 'package.json': '{}' },
      { kind: 'xcode', projects: ['MyApp.xcodeproj'] },
    ],
  ] as const) {
    it(`finds ${name}`, async () => {
      assert.deepEqual(await detect(files), { platform: 'swift', swift });
    });
  }

  it('sends to the folder above from the iOS project of an Expo app', async () => {
    const files = { ...EXPO_APP, 'ios/Mobile.xcodeproj/project.pbxproj': '' };
    await assert.rejects(detect(files, 'ios'), /Go up one folder/);
  });

  it('says what is missing in another folder', async () => {
    await assert.rejects(detect({ 'README.md': '' }), /no package\.json/);
    await assert.rejects(detect({ 'package.json': '{}' }), /not an app of Expo/);
  });
});

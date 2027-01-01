import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { linkSwift } from './link-swift.ts';
import { appTargets, idsOf, readPbxproj, textOf } from './pbxproj.ts';
import { createSystem } from './system.ts';
import { temporaryFolder } from './testing/service.ts';
import { createTestSystem } from './testing/system.ts';
import { xcodeProject } from './testing/xcode.ts';

const system = createSystem();

const start = async (content: string) => {
  const file = join(await temporaryFolder(), 'project.pbxproj');
  await writeFile(file, content);
  const read = async () => {
    const project = await readPbxproj(system, file);
    assert.ok(project);
    return project;
  };
  const link = async (name: string) => {
    const target = appTargets(await read()).find((one) => one.name === name);
    assert.ok(target);
    return linkSwift(system, file, target);
  };
  return { file, read, link };
};

/** Every line of the first one, in the same order, is in the second one. */
const hasOnlyNewLines = (before: string, after: string): boolean => {
  const lines = before.split('\n');
  let next = 0;
  for (const line of after.split('\n')) if (line === lines[next]) next += 1;
  return next === lines.length;
};

const TWO = [{ name: 'MyApp' }, { name: 'Other' }, { name: 'Tests', type: 'bundle.unit-test' }];
const PROJECTS = {
  'Xcode 27 with folders that synchronize': xcodeProject({ targets: TWO }),
  'Xcode 26 with folders that synchronize': xcodeProject({ targets: TWO, xcode: '2620' }),
  'Xcode 26 with groups': xcodeProject({ targets: TWO, xcode: '2620', folders: 'groups' }),
  'a target without a list of packages': xcodeProject({ targets: TWO, folders: 'groups', hasProductLists: false }),
  'another local package': xcodeProject({ targets: TWO, localPackage: 'Design' }),
};

describe('linkSwift', { skip: process.platform !== 'darwin' && 'only macOS has plutil' }, () => {
  for (const [name, content] of Object.entries(PROJECTS)) {
    it(`links ${name}, with only new lines`, async () => {
      const { file, read, link } = await start(content);
      const linked = await link('MyApp');
      assert.ok(linked);
      assert.ok(hasOnlyNewLines(content, linked));
      await writeFile(file, linked);

      const { root, objects } = await read();
      const paths = idsOf(root, 'packageReferences').map((id) => textOf(objects[id], 'relativePath'));
      assert.deepEqual(paths, [...(content.includes('Design') ? ['Design'] : []), '.pixy-ui/PixyUI']);
      const users = idsOf(root, 'targets').filter((id) =>
        idsOf(objects[id], 'packageProductDependencies').some(
          (one) => textOf(objects[one], 'productName') === 'PixyUI',
        ),
      );
      assert.deepEqual(
        users.map((id) => textOf(objects[id], 'name')),
        ['MyApp'],
      );
      assert.equal(await link('MyApp'), linked, 'a second time changes nothing');
    });
  }

  it('links a second target with the same package', async () => {
    const { file, read, link } = await start(PROJECTS['Xcode 27 with folders that synchronize']);
    await writeFile(file, (await link('MyApp')) ?? '');
    await writeFile(file, (await link('Other')) ?? '');
    const { root, objects } = await read();
    assert.equal(idsOf(root, 'packageReferences').length, 1);
    const products = Object.values(objects).filter(({ isa }) => isa === 'XCSwiftPackageProductDependency');
    assert.equal(products.length, 2);
  });

  it('writes the sections in the order of Xcode', async () => {
    const { link } = await start(xcodeProject());
    const sections = [...((await link('MyApp')) ?? '').matchAll(/Begin (\w+) section/g)].map(([, name]) => name);
    assert.deepEqual(sections, sections.toSorted());
    assert.equal(sections[0], 'PBXBuildFile');
  });

  for (const [name, content] of [
    ['without comments', xcodeProject().replaceAll(/^\/\* (Begin|End) .*\n/gm, '')],
    ['with a list in one line', xcodeProject().replace(/files = \(\n\t+\);/, 'files = ();')],
    ['with the root in another folder', xcodeProject().replace('projectDirPath = ""', 'projectDirPath = ..')],
    ['with a PixyUI from another place', xcodeProject({ localPackage: 'PixyUI' })],
    ['without a phase of frameworks', xcodeProject().replace(/^\t+\w+ \/\* Frameworks \*\/,\n/m, '')],
  ] as const) {
    it(`does not change a project ${name}`, async () => {
      assert.equal(await (await start(content)).link('MyApp'), null);
    });
  }
});

describe('without plutil', () => {
  it('links nothing', async () => {
    assert.equal(await linkSwift(createTestSystem().system, 'project.pbxproj', { id: 'A' }), null);
  });
});

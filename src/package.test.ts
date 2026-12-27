import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';

const read = async (file: string) => JSON.parse(await readFile(new URL(`../${file}`, import.meta.url), 'utf8'));

describe('the published package', () => {
  it('has only the build of the CLI, and depends only on Clack', async () => {
    const manifest = await read('package.json');
    assert.deepEqual(manifest.files, ['dist']);
    assert.deepEqual(Object.keys(manifest.dependencies), ['@clack/prompts']);
    assert.equal(manifest.peerDependencies, undefined);
    assert.deepEqual((await read('tsconfig.build.json')).compilerOptions.rootDir, 'src');
  });

  it('is built from code only: no component, style or token file', async () => {
    const files = await readdir(new URL('.', import.meta.url), { recursive: true, withFileTypes: true });
    const other = files.filter((entry) => entry.isFile() && !entry.name.endsWith('.ts'));
    assert.deepEqual(
      other.map(({ name }) => name),
      [],
    );
  });
});

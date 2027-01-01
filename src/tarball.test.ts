import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readPackedManifest, unpack } from './tarball.ts';
import { tarballOf, tarballWith } from './testing/tarball.ts';

const filesOf = (tarball: Buffer) => unpack(tarball, 'a.tgz').map(({ path, content }) => [path, content.toString()]);

describe('unpack', () => {
  it('gives every file with its path from the root of the package', () => {
    const tarball = tarballWith([
      { name: 'package/Package.swift', content: 'let package' },
      { name: 'package/Sources/', content: '', kind: '5' },
      { name: 'package/Sources/A.swift', content: 'a'.repeat(700) },
      { name: 'package/Sources/Empty.swift', content: '' },
    ]);
    assert.deepEqual(filesOf(tarball), [
      ['Package.swift', 'let package'],
      ['Sources/A.swift', 'a'.repeat(700)],
      ['Sources/Empty.swift', ''],
    ]);
  });

  it('reads a long path, in both ways of writing it', () => {
    const long = `package/${'folder/'.repeat(20)}A.swift`;
    const tarball = tarballWith([
      { name: 'A.swift', prefix: 'package/Sources/PixyUI', content: 'ustar' },
      { name: 'PaxHeader', kind: 'x', content: `${long.length + 9} path=${long}\n` },
      { name: 'package/short', content: 'pax' },
    ]);
    assert.deepEqual(filesOf(tarball), [
      ['Sources/PixyUI/A.swift', 'ustar'],
      [long.slice('package/'.length), 'pax'],
    ]);
  });

  for (const entry of [
    { name: 'package/../../.zshrc', content: 'bad' },
    { name: '/etc/hosts', content: 'bad' },
    { name: 'other/A.swift', content: 'bad' },
    { name: 'package/link', content: '', kind: '2' },
  ]) {
    it(`refuses ${entry.name}`, () => {
      assert.throws(() => unpack(tarballWith([entry]), 'a.tgz'), /outside its folder.*Nothing was written/);
    });
  }

  it('reads the package.json', () => {
    assert.deepEqual(readPackedManifest(tarballOf({ name: 'a' }), 'a.tgz'), { name: 'a' });
    assert.throws(() => readPackedManifest(tarballWith([]), 'a.tgz'), /no package\.json/);
  });
});

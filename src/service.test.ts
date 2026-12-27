import assert from 'node:assert/strict';
import { stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { status } from './commands/status.ts';
import { credentialsFile, readCredentials, writeCredentials } from './credentials.ts';
import { getRegistry } from './downloads.ts';
import { isInside, itemName } from './registry.ts';
import { serviceUrl } from './service.ts';
import { createService, createSignedSystem, item, publish, registryOf, TOKEN, URL } from './testing/service.ts';
import { createTestSystem } from './testing/system.ts';

const PUBLISHED = [publish(registryOf('1.0.0', [item('button', 'export {};\n')]))];
const flags = { version: undefined, mode: undefined, yes: false, dryRun: false, all: false };
const input = { positionals: [], flags };

const saved = { url: URL, token: TOKEN, email: 'ana@example.com', expiresAt: '2027-03-01T00:00:00.000Z' };

describe('the address of the service', () => {
  for (const address of [
    'http://ui.pixydev.net',
    'ftp://ui.pixydev.net',
    'https://ana:secret@ui.pixydev.net',
    'nothing',
  ]) {
    it(`refuses ${address}`, () => {
      const { system } = createTestSystem({ env: { PIXY_UI_URL: address } });
      assert.throws(() => serviceUrl(system), /has to be an address with https/);
    });
  }

  it('takes http on localhost', () => {
    const { system } = createTestSystem({ env: { PIXY_UI_URL: 'http://localhost:4000/' } });
    assert.equal(serviceUrl(system), 'http://localhost:4000');
  });
});

describe('the saved token', () => {
  it('is only readable by its owner', async () => {
    const { system } = await createSignedSystem(createService({ published: [] }));
    await writeCredentials(system, saved);
    assert.equal((await stat(credentialsFile(system))).mode & 0o777, 0o600);
    assert.deepEqual(await readCredentials(system), saved);
  });

  it('is not sent to another address than its own', async () => {
    const service = createService({ published: PUBLISHED });
    const { system } = await createSignedSystem(service, { env: { PIXY_UI_URL: 'https://other.example.com' } });
    await writeCredentials(system, saved);
    await assert.rejects(getRegistry(system, '1.0.0', 'web'), /only sent there/);
    assert.deepEqual(service.requests, []);
  });

  it('is not quoted when its file is damaged', async () => {
    const { system } = await createSignedSystem(createService({ published: [] }));
    await writeCredentials(system, saved);
    await writeFile(credentialsFile(system), `{ "token": "${TOKEN}`);
    await assert.rejects(readCredentials(system), (error: Error) => !error.message.includes(TOKEN));
  });
});

describe('a failure of the service', () => {
  for (const [code, message] of [
    [401, /expired or was revoked/],
    [403, /documentation token/],
    [429, /Wait a minute/],
    [503, /answered 503/],
  ] as const) {
    it(`says what to do with ${code}`, async () => {
      const { system } = await createSignedSystem(createService({ published: [], status: code }));
      await assert.rejects(getRegistry(system, '1.0.0', 'web'), message);
    });
  }

  it('names the address without a network', async () => {
    const { system } = await createSignedSystem(createTestSystem().system);
    await assert.rejects(getRegistry(system, '1.0.0', 'web'), new RegExp(`Could not reach ${URL}`));
  });

  it('asks to sign in without a token', async () => {
    const { system } = await createSignedSystem(createService({ published: PUBLISHED }), { env: {} });
    await assert.rejects(getRegistry(system, '1.0.0', 'web'), /Run `pixy-ui login`, or set PIXY_UI_TOKEN/);
  });

  it('refuses a file that does not match its hash, and does not keep it', async () => {
    const service = createService({ published: PUBLISHED, broken: 'web.json' });
    const { system } = await createSignedSystem(service);
    await assert.rejects(getRegistry(system, '1.0.0', 'web'), /does not match its hash/);
    await assert.rejects(stat(join(system.home, '.cache/pixy-ui/1.0.0/web.json')));
  });
});

describe('the cache', () => {
  it('downloads a file of a version once', async () => {
    const service = createService({ published: PUBLISHED });
    const { system } = await createSignedSystem(service);
    await getRegistry(system, '1.0.0', 'web');
    await getRegistry(system, '1.0.0', 'web');
    assert.equal(service.requests.filter(({ url }) => url.endsWith('web.json')).length, 1);
  });
});

describe('status', () => {
  it('says who uses the service, and never the token', async () => {
    const service = createService({ published: PUBLISHED });
    const { system, output } = await createSignedSystem(service, { env: {} });
    await writeCredentials(system, saved);
    await status(system, input);
    assert.match(output.join('\n'), /as ana@example\.com\. The token expires on 2027-03-01/);
    assert.ok(!output.join('\n').includes(TOKEN));
  });
});

describe('the names of the registry', () => {
  it('reads a component as it is written', () => {
    assert.deepEqual(['Button', 'AlertDialog', 'InputOTP', 'qr-code'].map(itemName), [
      'button',
      'alert-dialog',
      'input-otp',
      'qr-code',
    ]);
  });

  it('keeps a path inside its folder', () => {
    assert.ok(isInside('components/button/index.ts'));
    for (const path of ['../a', '/a', 'a/../../b', 'C:\\a']) assert.ok(!isInside(path), path);
  });
});

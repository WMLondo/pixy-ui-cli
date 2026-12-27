import assert from 'node:assert/strict';
import { stat } from 'node:fs/promises';
import { describe, it } from 'node:test';
import { login } from './commands/login.ts';
import { logout } from './commands/logout.ts';
import { credentialsFile, readCredentials, writeCredentials } from './credentials.ts';
import { TOKEN, temporaryFolder, URL } from './testing/service.ts';
import { createTestSystem } from './testing/system.ts';

const input = {
  positionals: [],
  flags: { version: undefined, mode: undefined, yes: false, dryRun: false, all: false },
};
const EXPIRES = '2027-04-01T00:00:00.000Z';

/** A service that answers each request for the token with the next of `answers`. */
const serve = (answers: Array<string>) => {
  const requests: Array<{ path: string; method: string; body: string }> = [];
  const request: typeof fetch = async (url, init) => {
    const path = new globalThis.URL(String(url)).pathname;
    requests.push({ path, method: init?.method ?? 'GET', body: String(init?.body ?? '') });
    if (path === '/api/auth/device/code') {
      return Response.json({ device_code: 'secret-device-code', user_code: 'ABCD2345', expires_in: 600, interval: 5 });
    }
    if (init?.method === 'DELETE') return new Response(null, { status: 204 });
    const answer = answers.shift() ?? 'authorization_pending';
    if (answer === 'approved') return Response.json({ token: TOKEN, email: 'ana@example.com', expiresAt: EXPIRES });
    return Response.json({ error: answer }, { status: 400 });
  };
  return { fetch: request, requests };
};

const setUp = async (answers: Array<string>, env: Record<string, string> = {}) => {
  const service = serve(answers);
  const pauses: Array<number> = [];
  const opened: Array<string> = [];
  const made = createTestSystem({
    home: await temporaryFolder(),
    env,
    isTerminal: true,
    fetch: service.fetch,
    sleep: async (time) => {
      pauses.push(time);
    },
    openBrowser: (url) => opened.push(url),
  });
  return { ...made, service, pauses, opened };
};

describe('login', () => {
  it('shows the code, opens the page and saves the token without writing it', async () => {
    const { system, output, service, opened, pauses } = await setUp(['authorization_pending', 'slow_down', 'approved']);
    await login(system, input);

    assert.deepEqual(opened, [`${URL}/device/?user_code=ABCD2345`]);
    assert.match(output.join('\n'), /Your code: ABCD-2345/);
    assert.deepEqual(pauses, [5000, 5000, 10_000]);
    assert.deepEqual(await readCredentials(system), {
      url: URL,
      token: TOKEN,
      email: 'ana@example.com',
      expiresAt: EXPIRES,
    });
    assert.ok(!output.join('\n').includes(TOKEN));
    assert.match(service.requests.at(-1)?.body ?? '', /"name":"ana-laptop"/);
  });

  for (const [answer, message] of [
    ['access_denied', /denied in the browser/],
    ['expired_token', /code expired/],
    ['invalid_grant', /code expired/],
  ] as const) {
    it(`saves nothing after ${answer}`, async () => {
      const { system } = await setUp([answer]);
      await assert.rejects(login(system, input), message);
      await assert.rejects(stat(credentialsFile(system)));
    });
  }

  it('gives up when the code expires', async () => {
    const { system, pauses } = await setUp([]);
    await assert.rejects(login(system, input), /code expired/);
    assert.equal(pauses.length, 120);
  });

  it('does not wait without a terminal or in CI', async () => {
    for (const change of [{ isTerminal: false }, { env: { CI: '1' } }]) {
      const { system, service } = await setUp([]);
      await assert.rejects(login({ ...system, ...change }, input), /PIXY_UI_TOKEN/);
      assert.deepEqual(service.requests, []);
    }
  });
});

describe('logout', () => {
  const saved = { url: URL, token: TOKEN, email: 'ana@example.com', expiresAt: EXPIRES };

  it('revokes the token and deletes its file', async () => {
    const { system, service, output } = await setUp([]);
    await writeCredentials(system, saved);
    await logout(system, input);
    assert.deepEqual(service.requests, [{ path: '/api/cli/token', method: 'DELETE', body: '' }]);
    await assert.rejects(stat(credentialsFile(system)));
    assert.ok(!output.join('\n').includes(TOKEN));
  });

  it('keeps the file when the service cannot be reached', async () => {
    const { system } = await setUp([]);
    await writeCredentials(system, saved);
    system.fetch = async () => {
      throw new TypeError('fetch failed');
    };
    await assert.rejects(logout(system, input), /Could not reach/);
    assert.deepEqual(await readCredentials(system), saved);
  });

  it('says that nobody is signed in', async () => {
    const { system, output } = await setUp([]);
    await logout(system, input);
    assert.match(output.join('\n'), /not signed in/);
  });
});

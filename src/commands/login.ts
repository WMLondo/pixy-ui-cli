import { writeCredentials } from '../credentials.ts';
import { CliError } from '../errors.ts';
import type { Command } from '../run.ts';
import { failureOf, send, serviceUrl } from '../service.ts';
import { canAsk, type System } from '../system.ts';

const CLIENT_ID = 'pixy-ui-cli';
/** How many requests in a row can fail while it waits, before giving up. */
const MAX_FAILURES = 3;
/** Seconds that it adds to its pause when the service asks to slow down. */
const SLOWER = 5;

type Code = { device_code: string; user_code: string; expires_in: number; interval: number };
type Token = { token: string; email: string; expiresAt: string };

const post = (system: System, url: string, path: string, body: unknown) =>
  send(system, url, path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

const EXPIRED = 'The code expired before it was approved. Run `pixy-ui login` again.';

const askCode = async (system: System, url: string): Promise<Code> => {
  const response = await post(system, url, '/api/auth/device/code', { client_id: CLIENT_ID });
  if (response.status === 404) throw new CliError(`${url} has no sign-in for this program. Check PIXY_UI_URL.`);
  if (!response.ok) throw failureOf(response.status);
  return (await response.json()) as Code;
};

/** Asks for the token until the person answers in the browser. */
const waitForToken = async (system: System, url: string, code: Code): Promise<Token> => {
  let pause = Math.max(code.interval, 1);
  let waited = 0;
  let failures = 0;
  const body = { device_code: code.device_code, client_id: CLIENT_ID, name: system.hostname };
  while (waited < code.expires_in) {
    await system.sleep(pause * 1000);
    waited += pause;
    let response: Response;
    try {
      response = await post(system, url, '/api/cli/token', body);
    } catch (error) {
      failures += 1;
      if (failures >= MAX_FAILURES) throw error;
      continue;
    }
    if (response.ok) return (await response.json()) as Token;
    const { error } = (await response.json().catch(() => ({}))) as { error?: string };
    if (error === 'access_denied') throw new CliError('It was denied in the browser. Nothing was saved.');
    if (error === 'expired_token' || error === 'invalid_grant') throw new CliError(EXPIRED);
    if (error === 'slow_down' || response.status === 429) pause += SLOWER;
    else if (error !== 'authorization_pending') {
      failures += 1;
      if (failures >= MAX_FAILURES) throw failureOf(response.status);
      continue;
    }
    failures = 0;
  }
  throw new CliError(EXPIRED);
};

export const login: Command = async (system) => {
  if (!canAsk(system)) {
    throw new CliError('`login` needs a person at a terminal. Set PIXY_UI_TOKEN with a download token instead.');
  }
  const url = serviceUrl(system);
  const code = await askCode(system, url);
  const page = `${url}/device/?user_code=${encodeURIComponent(code.user_code)}`;
  system.intro('pixy-ui login');
  system.out(`Your code: ${code.user_code.match(/.{1,4}/g)?.join('-') ?? code.user_code}`);
  system.out('Approve this computer in your browser:');
  system.print(page);
  system.openBrowser(page);

  const waiting = `Waiting. The code lasts ${Math.round(code.expires_in / 60)} minutes.`;
  const { token, email, expiresAt } = await system.spin(waiting, () => waitForToken(system, url, code));
  await writeCredentials(system, { url, token, email, expiresAt });
  if (system.env['PIXY_UI_TOKEN']) system.out('PIXY_UI_TOKEN is set, and it wins over this sign-in.');
  system.outro(`Signed in as ${email}. The token expires on ${expiresAt.slice(0, 10)}.`);
};

import { type Credentials, readCredentials } from './credentials.ts';
import { CliError } from './errors.ts';
import type { System } from './system.ts';

export const DEFAULT_URL = 'https://ui.pixydev.net';
const LOCAL_HOSTS: ReadonlyArray<string> = ['localhost', '127.0.0.1', '[::1]'];

/** A token only travels to `https`, or to this computer. */
export const isSafeUrl = (address: string): boolean => {
  const url = URL.canParse(address) ? new URL(address) : null;
  if (url === null || url.username !== '' || url.password !== '') return false;
  return url.protocol === 'https:' || (url.protocol === 'http:' && LOCAL_HOSTS.includes(url.hostname));
};

/** The address of the service. */
export const serviceUrl = ({ env }: System): string => {
  const address = env['PIXY_UI_URL'] || DEFAULT_URL;
  if (!isSafeUrl(address))
    throw new CliError('PIXY_UI_URL has to be an address with https, or with http on localhost.');
  return new URL(address).origin;
};

export type Token = { source: 'variable'; value: string } | { source: 'file'; value: string; credentials: Credentials };

/** The token for `url`: the one of the variable, or the saved one if it came from that address. */
export const findToken = async (system: System, url: string): Promise<Token | null> => {
  const variable = system.env['PIXY_UI_TOKEN']?.trim();
  if (variable) {
    // With other characters, the error of `fetch` would quote it.
    if (!/^[\x21-\x7e]+$/.test(variable)) throw new CliError('PIXY_UI_TOKEN is not a token. Set it again.');
    return { source: 'variable', value: variable };
  }
  const credentials = await readCredentials(system);
  if (credentials === null || credentials.url !== url) return null;
  return { source: 'file', value: credentials.token, credentials };
};

export const requireToken = async (system: System, url: string): Promise<Token> => {
  const token = await findToken(system, url);
  if (token !== null) return token;
  const saved = await readCredentials(system);
  const other = saved === null ? '' : ` The saved token is for ${saved.url}, and it is only sent there.`;
  throw new CliError(`You are not signed in to ${url}. Run \`pixy-ui login\`, or set PIXY_UI_TOKEN.${other}`);
};

/** Sends a request and gives the answer whatever its status. Redirects are refused: a token does not follow them. */
export const send = async (system: System, url: string, path: string, init: RequestInit = {}): Promise<Response> => {
  try {
    return await system.fetch(`${url}${path}`, { ...init, redirect: 'error' });
  } catch {
    throw new CliError(`Could not reach ${url}. Check your connection, or PIXY_UI_URL.`);
  }
};

const MESSAGES: Readonly<Record<number, string>> = {
  401: 'The token expired or was revoked. Run `pixy-ui login`, or set a new PIXY_UI_TOKEN.',
  403: 'This is a documentation token, which does not download. Run `pixy-ui login`, or create a download token in the page "Access tokens".',
  429: 'Too many requests. Wait a minute, and try again.',
};

export const failureOf = (status: number): CliError =>
  new CliError(MESSAGES[status] ?? `The service answered ${status}. Try again in a minute.`);

/** A download with the token. `null` if there is no such file. */
export const download = async (system: System, url: string, path: string): Promise<Buffer | null> => {
  const token = await requireToken(system, url);
  const response = await send(system, url, path, { headers: { Authorization: `Bearer ${token.value}` } });
  if (response.status === 404) return null;
  if (!response.ok) throw failureOf(response.status);
  try {
    return Buffer.from(await response.arrayBuffer());
  } catch {
    throw new CliError(`Could not reach ${url}. The download was cut. Try again.`);
  }
};

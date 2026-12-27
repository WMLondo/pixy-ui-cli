import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { CliError } from './errors.ts';
import type { System } from './system.ts';

export type Credentials = { url: string; token: string; email: string; expiresAt: string };

export const credentialsFile = ({ env, home }: System): string =>
  join(env['XDG_CONFIG_HOME'] || join(home, '.config'), 'pixy-ui', 'credentials.json');

const isCredentials = (value: unknown): value is Credentials =>
  typeof value === 'object' &&
  value !== null &&
  ['url', 'token', 'email', 'expiresAt'].every((key) => typeof (value as Record<string, unknown>)[key] === 'string');

export const readCredentials = async (system: System): Promise<Credentials | null> => {
  const file = credentialsFile(system);
  const content = await readFile(file, 'utf8').catch(() => null);
  if (content === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    // The message of `JSON.parse` quotes the file, which has the token.
    value = undefined;
  }
  if (!isCredentials(value)) throw new CliError(`${file} is damaged. Delete it and run \`pixy-ui login\`.`);
  return value;
};

/** Only its owner can read it. It is never there half written. */
export const writeCredentials = async (system: System, credentials: Credentials): Promise<void> => {
  const file = credentialsFile(system);
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  const partial = `${file}.partial`;
  await rm(partial, { force: true });
  await writeFile(partial, `${JSON.stringify(credentials, null, 2)}\n`, { mode: 0o600 });
  await chmod(partial, 0o600);
  await rename(partial, file);
};

export const deleteCredentials = async (system: System): Promise<void> => {
  await rm(credentialsFile(system), { force: true });
};

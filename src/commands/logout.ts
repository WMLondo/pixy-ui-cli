import { deleteCredentials, readCredentials } from '../credentials.ts';
import type { Command } from '../run.ts';
import { failureOf, isSafeUrl, send } from '../service.ts';

export const logout: Command = async (system) => {
  const saved = await readCredentials(system);
  if (saved === null) system.out('You are not signed in on this computer.');
  else {
    // To the address that it came from, and to no other one.
    if (isSafeUrl(saved.url)) {
      const response = await send(system, saved.url, '/api/cli/token', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${saved.token}` },
      });
      // `401`: it already expired or was revoked.
      if (!response.ok && response.status !== 401) throw failureOf(response.status);
    }
    await deleteCredentials(system);
    system.out(`Signed out of ${saved.url}. The token was revoked.`);
  }
  if (system.env['PIXY_UI_TOKEN']) system.out('PIXY_UI_TOKEN is still set. Revoke it in the page "Access tokens".');
};

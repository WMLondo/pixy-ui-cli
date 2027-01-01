import { readConfig } from '../config.ts';
import { getVersions } from '../downloads.ts';
import type { Command } from '../run.ts';
import { requireToken, serviceUrl } from '../service.ts';

export const status: Command = async (system) => {
  const config = await readConfig(system.cwd);
  system.out(
    config === null
      ? 'This folder is not set up: there is no pixy-ui.json.'
      : `This app: ${config.platform}, mode ${config.mode}, version ${config.version}.`,
  );
  if (config?.platform === 'swift') {
    system.out(
      config.target === undefined
        ? 'PixyUI was linked by hand in this app.'
        : `PixyUI is linked to the target ${config.target} of ${config.project}.`,
    );
  }
  const url = serviceUrl(system);
  const token = await requireToken(system, url);
  system.out(
    token.source === 'variable'
      ? `Using the token of PIXY_UI_TOKEN with ${url}.`
      : `Signed in to ${url} as ${token.credentials.email}. The token expires on ${token.credentials.expiresAt.slice(0, 10)}.`,
  );
  // It also says whether the token still works.
  const { latest } = await getVersions(system);
  system.out(`The newest version is ${latest}.`);
};

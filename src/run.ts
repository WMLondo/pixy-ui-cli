import { readFileSync } from 'node:fs';
import { type CommandName, type Flags, parseCommand } from './args.ts';
import { CliError } from './errors.ts';
import { HELP } from './help.ts';
import type { System } from './system.ts';

export type Command = (system: System, input: { positionals: ReadonlyArray<string>; flags: Flags }) => Promise<void>;
export type Commands = Readonly<Record<CommandName, Command>>;

/** `package.json` is one folder up both from `src/` and from `dist/`. */
export const readOwnVersion = (): string =>
  (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }).version;

/** Runs one command. Gives the exit code of the program. */
export const run = async (argv: ReadonlyArray<string>, system: System, commands: Commands): Promise<number> => {
  try {
    const parsed = parseCommand(argv);
    if (parsed.kind === 'help') system.print(HELP);
    else if (parsed.kind === 'version') system.print(readOwnVersion());
    else await commands[parsed.name](system, parsed);
    return 0;
  } catch (error) {
    if (error instanceof CliError) system.err(error.message);
    // Without the stack: it can have data of a request.
    else system.err(`It failed: ${error instanceof Error ? error.message : 'unknown error'}`);
    return 1;
  }
};

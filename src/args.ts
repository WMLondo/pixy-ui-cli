import { parseArgs } from 'node:util';
import { CliError } from './errors.ts';

export const COMMAND_NAMES = [
  'login',
  'logout',
  'status',
  'init',
  'add',
  'update',
  'list',
  'install',
  'skill',
] as const;
export type CommandName = (typeof COMMAND_NAMES)[number];

export type Flags = {
  version: string | undefined;
  mode: 'copy' | 'package' | undefined;
  yes: boolean;
  dryRun: boolean;
  all: boolean;
  /** `init` in a Swift app. They are not there if nobody wrote them. */
  project?: string;
  target?: string;
  noLink?: boolean;
};

export type Parsed =
  | { kind: 'help' }
  | { kind: 'version' }
  | { kind: 'command'; name: CommandName; positionals: ReadonlyArray<string>; flags: Flags };

type FlagName = keyof Flags;

/** The flags that each command takes. Any other one is a mistake, and not something to ignore. */
const ACCEPTED = {
  login: [],
  logout: [],
  status: [],
  init: ['version', 'mode', 'yes', 'dryRun', 'project', 'target', 'noLink'],
  add: ['version', 'yes', 'dryRun', 'all'],
  update: ['yes', 'dryRun'],
  list: [],
  install: ['yes', 'dryRun'],
  skill: ['version', 'dryRun'],
} as const satisfies Record<CommandName, ReadonlyArray<FlagName>>;

/** How many words each command takes after its name. */
const MAX_POSITIONALS = {
  login: 0,
  logout: 0,
  status: 0,
  init: 0,
  add: Number.POSITIVE_INFINITY,
  update: Number.POSITIVE_INFINITY,
  list: 0,
  install: 1,
  skill: 2,
} as const satisfies Record<CommandName, number>;

const VERSION = /^\d+\.\d+\.\d+$/;

const isCommand = (name: string): name is CommandName => (COMMAND_NAMES as ReadonlyArray<string>).includes(name);

const WRITTEN: Partial<Record<FlagName, string>> = { dryRun: '--dry-run', noLink: '--no-link' };

const written = (flag: FlagName): string => WRITTEN[flag] ?? `--${flag}`;

export const checkVersion = (version: string): string => {
  if (!VERSION.test(version)) throw new CliError(`'${version}' is not a version. Write it as 1.2.3.`);
  return version;
};

const read = (argv: ReadonlyArray<string>) => {
  try {
    return parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        help: { type: 'boolean', short: 'h' },
        version: { type: 'string' },
        mode: { type: 'string' },
        yes: { type: 'boolean', short: 'y' },
        'dry-run': { type: 'boolean' },
        all: { type: 'boolean' },
        project: { type: 'string' },
        target: { type: 'string' },
        'no-link': { type: 'boolean' },
      },
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message.split('. ')[0] : 'Wrong arguments';
    throw new CliError(`${reason}. Run \`pixy-ui --help\`.`);
  }
};

export const parseCommand = (argv: ReadonlyArray<string>): Parsed => {
  // Alone it is the version of this program. After a command, it is the one of the library.
  if (argv.length === 1 && (argv[0] === '--version' || argv[0] === '-v')) return { kind: 'version' };
  const { values, positionals } = read(argv);
  const [name, ...rest] = positionals;
  if (values.help || name === undefined) return { kind: 'help' };
  if (!isCommand(name)) throw new CliError(`There is no command '${name}'. Run \`pixy-ui --help\`.`);

  if (values.mode !== undefined && values.mode !== 'copy' && values.mode !== 'package') {
    throw new CliError(`'${values.mode}' is not a mode. Use --mode copy or --mode package.`);
  }
  const flags: Flags = {
    version: values.version === undefined ? undefined : checkVersion(values.version),
    mode: values.mode,
    yes: values.yes ?? false,
    dryRun: values['dry-run'] ?? false,
    all: values.all ?? false,
    ...(values.project !== undefined && { project: values.project }),
    ...(values.target !== undefined && { target: values.target }),
    ...(values['no-link'] && { noLink: true }),
  };
  const accepted: ReadonlyArray<FlagName> = ACCEPTED[name];
  const extra = (Object.keys(flags) as Array<FlagName>).find((flag) => flags[flag] && !accepted.includes(flag));
  if (extra !== undefined) throw new CliError(`\`${name}\` does not take ${written(extra)}. Run \`pixy-ui --help\`.`);
  const word = rest[MAX_POSITIONALS[name]];
  if (word !== undefined) throw new CliError(`\`${name}\` does not take '${word}'. Run \`pixy-ui --help\`.`);

  return { kind: 'command', name, positionals: rest, flags };
};

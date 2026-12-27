import { intro, isCancel, log, outro, select, spinner } from '@clack/prompts';
import { CliError } from './errors.ts';

export type Choice<TValue extends string> = { value: TValue; label: string; hint: string };

/** What the program says and asks. With a person at the terminal it uses Clack; in CI and in a pipe, plain lines. */
export type Terminal = {
  /** As it is: help, version and addresses that have to be copied in one piece. */
  print: (line: string) => void;
  out: (line: string) => void;
  err: (line: string) => void;
  intro: (title: string) => void;
  outro: (line: string) => void;
  choose: <TValue extends string>(message: string, choices: ReadonlyArray<Choice<TValue>>) => Promise<TValue>;
  /** Shows that something is going on while the task runs. */
  spin: <TResult>(message: string, task: () => Promise<TResult>) => Promise<TResult>;
};

const print = (line: string): void => void process.stdout.write(`${line}\n`);

const plain: Terminal = {
  print,
  out: print,
  err: (line) => void process.stderr.write(`${line}\n`),
  intro: () => {},
  outro: print,
  choose: async (message) => {
    throw new CliError(`Nobody can answer: ${message}`);
  },
  spin: (_message, task) => task(),
};

const rich: Terminal = {
  print,
  out: (line) => log.message(line, { spacing: 0 }),
  err: (line) => log.error(line),
  intro: (title) => intro(title),
  outro: (line) => outro(line),
  choose: async <TValue extends string>(message: string, choices: ReadonlyArray<Choice<TValue>>) => {
    const answer = await select<string>({ message, options: [...choices] });
    if (isCancel(answer)) throw new CliError('Cancelled. Nothing was changed.');
    return answer as TValue;
  },
  spin: async (message, task) => {
    const wheel = spinner();
    wheel.start(message);
    try {
      const result = await task();
      wheel.stop(message);
      return result;
    } catch (error) {
      wheel.error(message);
      throw error;
    }
  },
};

export const createTerminal = (isInteractive: boolean): Terminal => (isInteractive ? rich : plain);

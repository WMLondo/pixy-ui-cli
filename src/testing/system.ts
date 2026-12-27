import type { System } from '../system.ts';

/** A system that does nothing outside, and keeps what was written. */
export const createTestSystem = (overrides: Partial<System> = {}) => {
  const output: Array<string> = [];
  const errors: Array<string> = [];
  const system: System = {
    cwd: '/app',
    env: {},
    home: '/home/ana',
    hostname: 'ana-laptop',
    platform: 'linux',
    print: (line) => output.push(line),
    out: (line) => output.push(line),
    err: (line) => errors.push(line),
    isTerminal: false,
    intro: () => {},
    outro: (line) => output.push(line),
    choose: async (message) => {
      throw new Error(`Nobody can answer: ${message}`);
    },
    spin: (_message, task) => task(),
    exec: async () => 0,
    capture: async () => null,
    openBrowser: () => {},
    fetch: async (input) => {
      throw new TypeError(`fetch failed: ${String(input)}`);
    },
    sleep: async () => {},
    ...overrides,
  };
  return { system, output, errors };
};

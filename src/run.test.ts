import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CliError } from './errors.ts';
import { type Command, type Commands, readOwnVersion, run } from './run.ts';
import { createTestSystem } from './testing/system.ts';

const nothing: Command = async () => {};
const commandsWith = (status: Command): Commands => ({
  login: nothing,
  logout: nothing,
  status,
  init: nothing,
  add: nothing,
  update: nothing,
  list: nothing,
  install: nothing,
  skill: nothing,
});

describe('run', () => {
  it('ends with 0 when the command ends', async () => {
    const { system } = createTestSystem();
    assert.equal(await run(['status'], system, commandsWith(nothing)), 0);
  });

  it('writes the message of a failure and ends with another code', async () => {
    const { system, errors } = createTestSystem();
    const fail = commandsWith(async () => {
      throw new CliError('Run `pixy-ui login`.');
    });
    assert.equal(await run(['status'], system, fail), 1);
    assert.deepEqual(errors, ['Run `pixy-ui login`.']);
  });

  it('writes the version of the program', async () => {
    const { system, output } = createTestSystem();
    await run(['--version'], system, commandsWith(nothing));
    assert.deepEqual(output, [readOwnVersion()]);
  });
});

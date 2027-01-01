import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseCommand } from './args.ts';

describe('parseCommand', () => {
  it('reads a command, its words and its flags', () => {
    assert.deepEqual(parseCommand(['add', 'button', 'card', '--dry-run', '--version', '1.2.3']), {
      kind: 'command',
      name: 'add',
      positionals: ['button', 'card'],
      flags: { version: '1.2.3', mode: undefined, yes: false, dryRun: true, all: false },
    });
  });

  it('tells the version of the program from the one of the library', () => {
    assert.deepEqual(parseCommand(['--version']), { kind: 'version' });
    assert.equal(parseCommand(['init', '--version', '1.0.0']).kind, 'command');
  });

  it('gives the help without a command', () => {
    assert.deepEqual(parseCommand([]), { kind: 'help' });
    assert.deepEqual(parseCommand(['add', '-h']), { kind: 'help' });
  });

  for (const [argv, message] of [
    [['remove'], /no command 'remove'/],
    [['status', '--all'], /`status` does not take --all/],
    [['install', '--target', 'App'], /does not take --target/],
    [['add', '--no-link'], /does not take --no-link/],
    [['list', 'button'], /does not take 'button'/],
    [['install', '1.0.0', '2.0.0'], /does not take '2.0.0'/],
    [['init', '--mode', 'link'], /not a mode/],
    [['add', '--version', '../1'], /not a version/],
    [['add', '--nope'], /pixy-ui --help/],
  ] as const) {
    it(`refuses ${argv.join(' ')}`, () => {
      assert.throws(() => parseCommand(argv), message);
    });
  }
});

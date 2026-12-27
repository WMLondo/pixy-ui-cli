#!/usr/bin/env node
import { commands } from './commands/index.ts';
import { run } from './run.ts';
import { createSystem } from './system.ts';

process.exitCode = await run(process.argv.slice(2), createSystem(), commands);

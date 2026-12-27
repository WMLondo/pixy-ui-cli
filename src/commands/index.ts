import type { Commands } from '../run.ts';
import { add } from './add.ts';
import { init } from './init.ts';
import { install } from './install.ts';
import { list } from './list.ts';
import { login } from './login.ts';
import { logout } from './logout.ts';
import { skill } from './skill.ts';
import { status } from './status.ts';
import { update } from './update.ts';

export const commands: Commands = { login, logout, status, init, add, update, list, install, skill };

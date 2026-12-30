import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { commands } from './commands/index.ts';
import { run } from './run.ts';
import { createApp, NEXT_APP, snapshot, writeFiles } from './testing/app.ts';
import { createService, publish, registryOf } from './testing/service.ts';

const SKILL = {
  name: 'migrate',
  folder: 'migrate-to-pixy-ui',
  files: [
    { path: 'SKILL.md', content: '# Migrate\n' },
    { path: 'references/shadcn.md', content: '# shadcn\n' },
  ],
};

const skills = (skill = SKILL) => ({ 'skills.json': Buffer.from(JSON.stringify({ skills: [skill] })) });

const service = (extra = skills()) =>
  createService({ published: [publish(registryOf('1.0.0', [])), publish(registryOf('1.0.1', []), extra)] });

const CLAUDE = '.claude/skills/migrate-to-pixy-ui';
const AGENTS = '.agents/skills/migrate-to-pixy-ui';

const start = (files: Record<string, string> = {}, published = service()) =>
  createApp({ files: { ...NEXT_APP, ...files }, service: published });

const DESIGN = {
  name: 'design-workspace',
  skills: [
    { folder: 'page', files: [{ path: 'SKILL.md', content: '# Page\n' }] },
    { folder: 'moodboard-research', files: [{ path: 'references/process.md', content: '# Process\n' }] },
  ],
};

const withSet = (set = DESIGN) =>
  service({ 'skills.json': Buffer.from(JSON.stringify({ skills: [SKILL], sets: [set] })) });

describe('skill add', () => {
  it('writes the files of the skill where Claude looks for it', async () => {
    const { app, system, output } = await start();
    assert.equal(await run(['skill', 'add', 'migrate'], system, commands), 0);
    const written = await snapshot(app);
    assert.equal(written[`${CLAUDE}/SKILL.md`], '# Migrate\n');
    assert.equal(written[`${CLAUDE}/references/shadcn.md`], '# shadcn\n');
    assert.equal(written[`${AGENTS}/SKILL.md`], undefined);
    assert.ok(output.includes(`Wrote ${CLAUDE}/SKILL.md`));
  });

  it('writes it also in `.agents`, if the app has that folder', async () => {
    const { app, system } = await start({ '.agents/notes.md': 'notes' });
    await run(['skill', 'add', 'migrate'], system, commands);
    assert.equal((await snapshot(app))[`${AGENTS}/SKILL.md`], '# Migrate\n');
  });

  it('does not write over a file that the app changed', async () => {
    const { app, system, output } = await start();
    await run(['skill', 'add', 'migrate'], system, commands);
    await writeFile(join(app, CLAUDE, 'SKILL.md'), 'mine');
    assert.equal(await run(['skill', 'add', 'migrate'], system, commands), 0);
    assert.equal((await snapshot(app))[`${CLAUDE}/SKILL.md`], 'mine');
    assert.ok(output.includes(`Kept ${CLAUDE}/SKILL.md: it is not the one of version 1.0.1.`));
  });

  it('says what it would write, and writes nothing', async () => {
    const { app, system, output } = await start();
    const before = await snapshot(app);
    await run(['skill', 'add', 'migrate', '--dry-run'], system, commands);
    assert.deepEqual(await snapshot(app), before);
    assert.ok(output.includes(`Would write ${CLAUDE}/SKILL.md`));
  });

  it('takes the version of the app, and says when it has no skills', async () => {
    const { app, system, errors } = await start();
    await writeFiles(app, { 'pixy-ui.json': JSON.stringify({ platform: 'web', mode: 'package', version: '1.0.0' }) });
    assert.equal(await run(['skill', 'add', 'migrate'], system, commands), 1);
    assert.match(errors.join('\n'), /1\.0\.0 of the library has no skills/);
    assert.equal(await run(['skill', 'add', 'migrate', '--version', '1.0.1'], system, commands), 0);
  });

  it('fails without a session, and writes nothing', async () => {
    const { app, system, errors } = await start();
    const before = await snapshot(app);
    assert.equal(await run(['skill', 'add', 'migrate'], { ...system, env: {} }, commands), 1);
    assert.match(errors.join('\n'), /not signed in/);
    assert.deepEqual(await snapshot(app), before);
  });

  it('writes nothing outside the folder of the skill', async () => {
    const unsafe = { ...SKILL, files: [{ path: '../../../package.json', content: '{}' }] };
    const { app, system, errors } = await start({}, service(skills(unsafe)));
    const before = await snapshot(app);
    assert.equal(await run(['skill', 'add', 'migrate'], system, commands), 1);
    assert.match(errors.join('\n'), /outside its folder/);
    assert.deepEqual(await snapshot(app), before);
  });

  it('writes every skill of a set, each one in its folder', async () => {
    const { app, system, output } = await start({}, withSet());
    assert.equal(await run(['skill', 'add', 'design-workspace'], system, commands), 0);
    const written = await snapshot(app);
    assert.equal(written['.claude/skills/page/SKILL.md'], '# Page\n');
    assert.equal(written['.claude/skills/moodboard-research/references/process.md'], '# Process\n');
    assert.equal(written[`${CLAUDE}/SKILL.md`], undefined);
    assert.ok(output.includes('Ask your agent to use the skills of design-workspace: page, moodboard-research.'));
  });

  it('adds a set where there is no app yet, but not a skill that changes one', async () => {
    const { app, system, errors } = await createApp({ files: { 'notes.md': 'notes' }, service: withSet() });
    assert.equal(await run(['skill', 'add', 'migrate'], system, commands), 1);
    assert.match(errors.join('\n'), /no package\.json/);
    assert.equal(await run(['skill', 'add', 'design-workspace'], system, commands), 0);
    assert.equal((await snapshot(app))['.claude/skills/page/SKILL.md'], '# Page\n');
  });

  it('writes nothing of a set with a file outside its folder', async () => {
    const unsafe = { ...DESIGN, skills: [{ folder: '../page', files: [] }] };
    const { app, system, errors } = await start({}, withSet(unsafe));
    const before = await snapshot(app);
    assert.equal(await run(['skill', 'add', 'design-workspace'], system, commands), 1);
    assert.match(errors.join('\n'), /outside its folder/);
    assert.deepEqual(await snapshot(app), before);
  });

  for (const argv of [['skill'], ['skill', 'add'], ['skill', 'remove', 'migrate'], ['skill', 'add', 'other']]) {
    it(`says what to do with \`${argv.join(' ')}\``, async () => {
      const { system, errors } = await start();
      assert.equal(await run(argv, system, commands), 1);
      assert.match(errors.join('\n'), /skill/);
    });
  }
});

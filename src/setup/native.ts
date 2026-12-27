import { existsSync } from 'node:fs';
import { join, posix } from 'node:path';
import type { Change } from '../change.ts';
import type { Mode } from '../config.ts';
import { readText } from '../copy.ts';
import { addImports } from './css.ts';
import { wrapRoot } from './wrap-root.ts';

const CSS_FILES = ['global.css', 'src/global.css', 'app/global.css'];
const ROOTS = ['src/app/_layout.tsx', 'app/_layout.tsx', 'App.tsx', 'src/App.tsx'];

const relative = (from: string, to: string): string => {
  const path = posix.relative(posix.dirname(from), to);
  return path.startsWith('.') ? path : `./${path}`;
};

/** The themes of `theme.css` that Uniwind does not know: all but light and dark. */
export const extraThemes = (css: string): Array<string> =>
  [...new Set([...css.matchAll(/@variant\s+([\w-]+)/g)].map(([, name]) => name ?? ''))].filter(
    (name) => name !== 'light' && name !== 'dark',
  );

type Metro = { css: string; themes: ReadonlyArray<string> | null };

/** `themes` is `null` with the packages, which bring their list. */
export const writeMetro = (source: string | null, { css, themes }: Metro): string | null => {
  if (source?.includes('withUniwindConfig')) return source;
  const list = themes === null ? 'extra' : `[${themes.map((name) => `'${name}'`).join(', ')}]`;
  const requires = [
    "const { withUniwindConfig } = require('uniwind/metro');",
    ...(themes === null ? ["const { extra } = require('@pixy-ui/theme/themes.json');"] : []),
  ].join('\n');
  const wrap = (config: string) =>
    `module.exports = withUniwindConfig(${config}, {\n  cssEntryFile: './${css}',\n  extraThemes: ${list},\n});\n`;
  if (source === null) {
    return `const { getDefaultConfig } = require('expo/metro-config');\n${requires}\n\n${wrap('getDefaultConfig(__dirname)')}`;
  }
  const exported = /^module\.exports\s*=\s*([^;]+);?[ \t]*$/m.exec(source);
  if (exported?.[1] === undefined) return null;
  return `${requires}\n${source.slice(0, exported.index)}${wrap(exported[1].trim())}${source.slice(exported.index + exported[0].length).replace(/^\n/, '')}`;
};

type Options = {
  app: string;
  mode: Mode;
  dir: string;
  /** Mode `copy`: the content of `theme.css`. */
  theme: string;
};

/** Styles, Metro and the provider of an Expo app. Gives what the person still has to do by hand. */
export const setUpNative = async (change: Change, { app, mode, dir, theme }: Options): Promise<Array<string>> => {
  const notes: Array<string> = [];
  const css = CSS_FILES.find((file) => existsSync(join(app, file))) ?? 'global.css';
  const own =
    mode === 'copy'
      ? [relative(css, `${dir}/theme.css`), relative(css, `${dir}/styles.css`)]
      : ['@pixy-ui/theme/native.css', '@pixy-ui/react-native/styles.css'];
  const imports = ['tailwindcss', 'uniwind', ...own];
  await change.write(join(app, css), addImports(readText(join(app, css)) ?? '', imports, ['tailwindcss', 'uniwind']));

  const metro = writeMetro(readText(join(app, 'metro.config.js')), {
    css,
    themes: mode === 'copy' ? extraThemes(theme) : null,
  });
  if (metro === null)
    notes.push(`Metro: wrap your config in metro.config.js with \`withUniwindConfig\`, with cssEntryFile './${css}'.`);
  else await change.write(join(app, 'metro.config.js'), metro);

  const root = ROOTS.find((file) => existsSync(join(app, file)));
  const source = root === undefined ? null : readText(join(app, root));
  const from = root === undefined || mode === 'package' ? '@pixy-ui/react-native' : relative(root, `${dir}/provider`);
  const wrapped = root === undefined || source === null ? null : wrapRoot(source, from, relative(root, css));
  if (root !== undefined && wrapped !== null) await change.write(join(app, root), wrapped);
  else notes.push(`Root: import '${css}' and put the app inside <UIProvider>.`);

  notes.push('The app needs a development build: Expo Go does not work. Run `npx expo run:ios` or `run:android`.');
  return notes;
};

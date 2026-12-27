import { existsSync } from 'node:fs';
import { join, posix } from 'node:path';
import type { Change } from '../change.ts';
import type { Mode } from '../config.ts';
import { readText } from '../copy.ts';
import { type Framework, hasPackage, type PackageJson } from '../project.ts';
import type { RegistryItem } from '../registry.ts';
import { addImports } from './css.ts';
import { addNextFont } from './next-font.ts';

const CSS_FILES = [
  'src/app/globals.css',
  'app/globals.css',
  'src/index.css',
  'src/styles.css',
  'styles/globals.css',
  'src/styles/globals.css',
  'src/app.css',
  'src/App.css',
];
const LAYOUTS = ['src/app/layout.tsx', 'app/layout.tsx', 'src/app/layout.jsx', 'app/layout.jsx'];
/** Any of them runs Tailwind CSS in a build. */
const TAILWIND_PLUGINS = ['postcss', 'vite', 'turbopack', 'webpack', 'cli'].map((name) => `@tailwindcss/${name}`);
const FONTSOURCE = '@fontsource-variable/inter';
const FONT_RULE = ":root {\n  --font-inter: 'Inter Variable';\n}\n";

/** The CSS entry of the app: the one that imports Tailwind, or the usual one of the framework. */
export const findCssEntry = (app: string, framework: Framework): string => {
  const found = CSS_FILES.filter((file) => existsSync(join(app, file)));
  const withTailwind = found.find((file) => /@import\s+['"]tailwindcss['"]/.test(readText(join(app, file)) ?? ''));
  const usual =
    framework === 'next' ? (existsSync(join(app, 'src')) ? 'src/app/globals.css' : 'app/globals.css') : 'src/index.css';
  return withTailwind ?? found[0] ?? usual;
};

/** Fontsource is the font tool of React with Vite. Next.js has `next/font`. */
export const webPackages = (framework: Framework): Array<RegistryItem> =>
  framework === 'vite'
    ? [{ name: 'font', files: [], uses: [], dependencies: { [FONTSOURCE]: 'latest' }, peerDependencies: {} }]
    : [];

type Options = {
  app: string;
  framework: Framework;
  json: PackageJson;
  mode: Mode;
  /** Mode `copy`: folder of the copied code. */
  dir: string;
};

/** Styles and font of a web app. Gives what the person still has to do by hand. */
export const setUpWeb = async (
  change: Change,
  { app, framework, json, mode, dir }: Options,
): Promise<Array<string>> => {
  const notes: Array<string> = [];
  const entry = findCssEntry(app, framework);
  const relative = posix.relative(posix.dirname(entry), `${dir}/styles.css`);
  const styles =
    mode === 'copy' ? (relative.startsWith('.') ? relative : `./${relative}`) : '@pixy-ui/react/styles.css';
  const imports = ['tailwindcss', ...(framework === 'vite' ? [FONTSOURCE] : []), styles];
  let css = addImports(readText(join(app, entry)) ?? '', imports, ['tailwindcss', FONTSOURCE]);
  if (framework === 'vite' && !css.includes('--font-inter')) css = `${css}\n${FONT_RULE}`;
  await change.write(join(app, entry), css);
  notes.push(`Styles: ${entry}. Check that your app imports it.`);

  if (framework === 'next') {
    const layout = LAYOUTS.find((file) => existsSync(join(app, file)));
    const source = layout === undefined ? null : readText(join(app, layout));
    const next = source === null ? null : addNextFont(source);
    if (layout !== undefined && next !== null) await change.write(join(app, layout), next);
    else {
      notes.push(
        "Font: load Inter with `next/font/google`, with `variable: '--font-inter'`, and put its `variable` class in <html>.",
      );
    }
  }

  const plugin = framework === 'next' ? '@tailwindcss/postcss' : '@tailwindcss/vite';
  if (!TAILWIND_PLUGINS.some((name) => hasPackage(json, name))) {
    notes.push(`Tailwind CSS 4 is not set up: add ${plugin}. See https://tailwindcss.com/docs/installation.`);
  }
  return notes;
};

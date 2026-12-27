import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import type { System } from '../system.ts';
import { createSignedSystem, temporaryFolder } from './service.ts';

export const writeFiles = async (folder: string, files: Record<string, string>): Promise<void> => {
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), content);
  }
};

/** Every file of the app with its content, to compare it before and after. */
export const snapshot = async (folder: string): Promise<Record<string, string>> => {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  const files = entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
  const read = await Promise.all(
    files.toSorted().map(async (file) => [relative(folder, file), await readFile(file, 'utf8')] as const),
  );
  return Object.fromEntries(read);
};

export const NEXT_APP = {
  'package.json': JSON.stringify({
    name: 'web',
    dependencies: { next: '16', react: '19', 'react-dom': '19' },
    devDependencies: { tailwindcss: '4', '@tailwindcss/postcss': '4' },
  }),
  'src/app/globals.css': "@import 'tailwindcss';\n\nbody {\n  margin: 0;\n}\n",
  'src/app/layout.tsx': [
    "import './globals.css';",
    '',
    'export default function RootLayout({ children }: { children: React.ReactNode }) {',
    '  return (',
    '    <html lang="en">',
    '      <body>{children}</body>',
    '    </html>',
    '  );',
    '}',
    '',
  ].join('\n'),
};

export const EXPO_APP = {
  'package.json': JSON.stringify({ name: 'mobile', dependencies: { expo: '55', react: '19', 'react-native': '0.88' } }),
  'app/_layout.tsx': [
    "import { Stack } from 'expo-router';",
    '',
    'export default function RootLayout() {',
    '  return <Stack />;',
    '}',
    '',
  ].join('\n'),
};

type Options = {
  files: Record<string, string>;
  service: { fetch: typeof fetch };
  system?: Partial<System>;
};

/** An app in a folder of its own, and a system that keeps each command that it was asked to run. */
export const createApp = async ({ files, service, system: overrides = {} }: Options) => {
  const app = await temporaryFolder();
  await writeFiles(app, files);
  const commands: Array<string> = [];
  const made = await createSignedSystem(service, {
    cwd: app,
    exec: async (command, args) => {
      commands.push([command, ...args].join(' '));
      return 0;
    },
    ...overrides,
  });
  return { app, commands, ...made };
};

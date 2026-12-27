import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addImports } from './css.ts';
import { writeMetro } from './native.ts';
import { addNextFont } from './next-font.ts';
import { wrapRoot } from './wrap-root.ts';

const layout = (html: string) =>
  `import './globals.css';\n\nexport default function L() {\n  return (\n    ${html}\n  );\n}\n`;

describe('addNextFont', () => {
  for (const [html, expected] of [
    ['<html lang="en" className="h-full">', 'className={`${inter.variable} h-full`}'],
    [
      '<html lang="en" className={`${geist.variable} antialiased`}>',
      'className={`${inter.variable} ${geist.variable} antialiased`}',
    ],
    ['<html className={cn("a", { b: true })}>', 'className={`${inter.variable} ${cn("a", { b: true })}`}'],
  ] as const) {
    it(`keeps the classes of ${html}`, () => {
      assert.ok(addNextFont(layout(html))?.includes(expected), addNextFont(layout(html)) ?? 'null');
    });
  }

  it('leaves alone a layout that has its own Inter', () => {
    assert.equal(addNextFont(`import { Inter } from 'next/font/google';\n${layout('<html>')}`), null);
  });
});

describe('wrapRoot', () => {
  it('wraps the JSX of the last return, and not an early one', () => {
    const source = [
      'export default function App() {',
      '  if (!ready) return null;',
      '  return (',
      '    <Theme>',
      '      <Tabs />',
      '    </Theme>',
      '  );',
      '}',
      '',
    ].join('\n');
    const wrapped = wrapRoot(source, '@pixy-ui/react-native', './global.css');
    assert.match(wrapped ?? '', /if \(!ready\) return null;/);
    assert.match(wrapped ?? '', /<UIProvider>\n {6}<Theme>\n {8}<Tabs \/>\n {6}<\/Theme>\n {4}<\/UIProvider>/);
  });

  it('gives up on a root that it does not understand', () => {
    assert.equal(wrapRoot('const App = () => <View />;\nexport default App;\n', 'a', './b.css'), null);
  });
});

describe('writeMetro', () => {
  it('wraps the config that there was', () => {
    const source = 'const config = getDefaultConfig(__dirname);\n\nmodule.exports = withOther(config);\n';
    const next = writeMetro(source, { css: 'global.css', themes: null });
    assert.match(next ?? '', /withUniwindConfig\(withOther\(config\), \{/);
    assert.match(next ?? '', /themes\.json/);
  });
});

describe('addImports', () => {
  it('adds only what is missing', () => {
    const css = "@import 'tailwindcss';\n@import 'uniwind';\n";
    assert.equal(
      addImports(css, ['tailwindcss', 'uniwind', './a.css'], ['tailwindcss', 'uniwind']),
      "@import 'tailwindcss';\n@import 'uniwind';\n@import './a.css';\n",
    );
  });
});

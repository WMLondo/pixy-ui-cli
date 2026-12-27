const FONT = "const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });";

/** The position after the brace that closes the one at `start`. */
const closeBrace = (source: string, start: number): number => {
  let depth = 0;
  for (let index = start; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1;
    else if (source[index] === '}') depth -= 1;
    if (depth === 0) return index + 1;
  }
  return -1;
};

/** The class of the font in `<html>`, with the ones that it already had. `null` if there is no `<html>`. */
const addClass = (source: string): string | null => {
  const tag = /<html\b/.exec(source);
  if (tag === null) return null;
  const start = tag.index + tag[0].length;
  const attribute = /^(?:\s+(?!className)[\w-]+(?:=(?:"[^"]*"|'[^']*'|\{[^{}]*\}))?)*\s+className=/.exec(
    source.slice(start),
  );
  if (attribute === null) {
    return `${source.slice(0, start)} className={inter.variable}${source.slice(start)}`;
  }
  const at = start + attribute[0].length;
  if (source[at] === '{') {
    const end = closeBrace(source, at);
    if (end < 0) return null;
    const value = source.slice(at + 1, end - 1).trim();
    // A template takes the font inside, without a second one around it.
    const classes = /^`[\s\S]*`$/.test(value) ? value.slice(1, -1) : `\${${value}}`;
    return `${source.slice(0, at)}{\`\${inter.variable} ${classes}\`}${source.slice(end)}`;
  }
  const text = /^"([^"]*)"|^'([^']*)'/.exec(source.slice(at));
  if (text === null) return null;
  return `${source.slice(0, at)}{\`\${inter.variable} ${text[1] ?? text[2]}\`}${source.slice(at + text[0].length)}`;
};

/** The root layout with Inter of `next/font`. `null` if it cannot be done safely. */
export const addNextFont = (source: string): string | null => {
  if (source.includes('--font-inter')) return source;
  // Another `Inter` of its own would clash.
  if (/\bInter\b\s*[,}(=]/.test(source)) return null;
  const withClass = addClass(source);
  if (withClass === null) return null;
  const imports = [...withClass.matchAll(/^import\s[\s\S]*?['"][^'"\n]+['"];?[ \t]*$/gm)];
  const last = imports.at(-1);
  const at = last === undefined ? 0 : last.index + last[0].length;
  const before = withClass.slice(0, at);
  const rest = withClass.slice(at).replace(/^\n+/, '');
  return `${before}${before === '' ? '' : '\n'}import { Inter } from 'next/font/google';\n\n${FONT}\n\n${rest}`;
};

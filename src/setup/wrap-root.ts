/** Where the JSX of the last `return` of the default component starts and ends. `null` if it is not clear. */
const findReturn = (source: string): { start: number; end: number } | null => {
  const component = /export\s+default\s+(?:async\s+)?function\b[^{]*\([^)]*\)\s*(?::[^{]+)?\{/.exec(source);
  if (component === null) return null;
  let depth = 1;
  let found: { start: number; end: number } | null = null;
  for (let index = component.index + component[0].length; index < source.length && depth > 0; index += 1) {
    const char = source[index];
    if (char === '{') depth += 1;
    else if (char === '}') depth -= 1;
    if (depth !== 1 || !/^return\b/.test(source.slice(index)) || /[\w.]/.test(source[index - 1] ?? '')) continue;
    const match = /^return\s*(\(\s*)?(?=<)/.exec(source.slice(index));
    if (match === null) continue;
    const start = index + match[0].length;
    const end =
      match[1] === undefined
        ? source.indexOf(';\n', start)
        : closeParen(source, index + source.slice(index).indexOf('('));
    if (end > start) found = { start, end: start + source.slice(start, end).trimEnd().length };
  }
  return found;
};

/** The position of the parenthesis that closes the one at `start`. */
const closeParen = (source: string, start: number): number => {
  let depth = 0;
  for (let index = start; index < source.length; index += 1) {
    if (source[index] === '(') depth += 1;
    else if (source[index] === ')') depth -= 1;
    if (depth === 0) return index;
  }
  return -1;
};

/** The root of an Expo app inside `UIProvider`, with the styles imported. `null` if it cannot be done safely. */
export const wrapRoot = (source: string, from: string, css: string): string | null => {
  let next = source;
  if (!/\bUIProvider\b/.test(next)) {
    const found = findReturn(next);
    if (found === null) return null;
    const lineStart = next.lastIndexOf('\n', found.start) + 1;
    const indent = /^[ \t]*/.exec(next.slice(lineStart))?.[0] ?? '';
    const jsx = next.slice(found.start, found.end);
    const isOwnLine = next.slice(lineStart, found.start).trim() === '';
    const inner = isOwnLine ? indent : `${indent}  `;
    const body = jsx.replaceAll('\n', '\n  ');
    const wrapped = `<UIProvider>\n${inner}  ${body}\n${inner}</UIProvider>`;
    const before = next.slice(0, found.start);
    const after = next.slice(found.end);
    // Without parentheses, the lines of the JSX need them.
    next = /return\s*$/.test(before)
      ? `${before}(\n${inner}${wrapped}\n${indent})${after}`
      : `${before}${wrapped}${after}`;
    next = `import { UIProvider } from '${from}';\n${next}`;
  }
  return /import\s+['"][^'"]*global\.css['"]/.test(next) ? next : `import '${css}';\n${next}`;
};

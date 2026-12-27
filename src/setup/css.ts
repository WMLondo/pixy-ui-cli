/** Adds the imports that are not there, after the last one of `after`, or at the start. */
export const addImports = (css: string, imports: ReadonlyArray<string>, after: ReadonlyArray<string>): string => {
  const has = (name: string) => new RegExp(`@import\\s+(url\\()?['"]${escapeRegExp(name)}['"]`).test(css);
  const missing = imports.filter((name) => !has(name));
  if (missing.length === 0) return css;
  const lines = css.split('\n');
  const anchor = lines.findLastIndex((line) =>
    after.some((name) => line.includes(`'${name}'`) || line.includes(`"${name}"`)),
  );
  const added = missing.map((name) => `@import '${name}';`);
  // An `@charset` has to stay first.
  const at = anchor >= 0 ? anchor + 1 : lines[0]?.startsWith('@charset') ? 1 : 0;
  lines.splice(at, 0, ...added);
  return `${lines.join('\n').replace(/\n*$/, '')}\n`;
};

export const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

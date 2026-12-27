const KEY = /^\s+(['"]?)@pixy-ui\/theme\1\s*:/;

/** `pnpm-workspace.yaml` with the override of the theme, and everything else as it was. */
export const setYamlOverride = (source: string | null, value: string): string => {
  const entry = `  '@pixy-ui/theme': '${value}'`;
  if (source === null || source.trim() === '') return `overrides:\n${entry}\n`;
  const lines = source.replace(/\n*$/, '').split('\n');
  const at = lines.findIndex((line) => /^overrides\s*:\s*(\{\s*\})?\s*(#.*)?$/.test(line));
  if (at < 0) return `${lines.join('\n')}\noverrides:\n${entry}\n`;
  let end = at + 1;
  while (end < lines.length && /^(\s|#|$)/.test(lines[end] ?? '')) end += 1;
  const block = lines.slice(at + 1, end).filter((line) => !KEY.test(line));
  const indent = block.map((line) => /^(\s+)[^\s#]/.exec(line)?.[1]).find(Boolean) ?? '  ';
  lines.splice(at, end - at, 'overrides:', `${indent}${entry.trim()}`, ...block);
  return `${lines.join('\n')}\n`;
};

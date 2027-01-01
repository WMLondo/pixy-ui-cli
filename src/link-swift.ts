import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type AppTarget, idsOf, type Pbxproj, readPbxproj, textOf } from './pbxproj.ts';
import { SWIFT_FOLDER } from './swift-package.ts';
import type { System } from './system.ts';

const PRODUCT = 'PixyUI';
const REFERENCE = `XCLocalSwiftPackageReference "${SWIFT_FOLDER}"`;

/** The same path and target always have the same one, as Xcode writes them: 24 hexadecimal digits. */
const idOf = (kind: string, targetId = ''): string =>
  createHash('sha256')
    .update(`${SWIFT_FOLDER}:${PRODUCT}:${kind}:${targetId}`)
    .digest('hex')
    .slice(0, 24)
    .toUpperCase();

const escaped = (text: string): string => text.replaceAll(/[$()*+.?[\\\]^{|}]/g, String.raw`\$&`);

const insertAt = (content: string, index: number, text: string): string =>
  content.slice(0, index) + text + content.slice(index);

/** Where the keys of an object start and end, between its braces. `null` if it is not written as Xcode does. */
const findObject = (content: string, id: string): { start: number; end: number } | null => {
  const open = new RegExp(`^\\t\\t${escaped(id)}(?: /\\*.*?\\*/)? = \\{\\n`, 'm').exec(content);
  if (open === null) return null;
  const start = open.index + open[0].length;
  const end = content.indexOf('\n\t\t};\n', start - 1);
  return end === -1 ? null : { start, end: end + 1 };
};

type Entry = { id: string; key: string; item: string };

/** Adds an item at the end of a list of an object, and the list if it is not there. */
const addToList = (content: string, { id, key, item }: Entry): string | null => {
  const object = findObject(content, id);
  if (object === null) return null;
  const body = content.slice(object.start, object.end);
  const line = `\t\t\t\t${item},\n`;
  const list = new RegExp(`^\\t\\t\\t${key} = \\(\\n(?:\\t\\t\\t\\t.*\\n)*(?=\\t\\t\\t\\);\\n)`, 'm').exec(body);
  if (list !== null) return insertAt(content, object.start + list.index + list[0].length, line);
  // It is there, but written in another way.
  if (new RegExp(`^\\s*${key}\\s*=`, 'm').test(body)) return null;
  // The keys go in alphabetical order, after `isa`.
  const next = [...body.matchAll(/^\t\t\t(\w+) = /gm)].find(([, name = '']) => name !== 'isa' && name > key);
  return insertAt(
    content,
    next === undefined ? object.end : object.start + next.index,
    `\t\t\t${key} = (\n${line}\t\t\t);\n`,
  );
};

/** Adds an object at the end of its section, and the section if it is not there. */
const addObject = (content: string, isa: string, object: string): string | null => {
  const end = content.indexOf(`/* End ${isa} section */\n`);
  if (end !== -1) return insertAt(content, end, object);
  const sections = [...content.matchAll(/^\/\* Begin (\w+) section \*\/\n/gm)];
  const written = `/* Begin ${isa} section */\n${object}/* End ${isa} section */\n`;
  const next = sections.find(([, name = '']) => name > isa);
  if (next !== undefined) return insertAt(content, next.index, `${written}\n`);
  const last = `/* End ${sections.at(-1)?.[1]} section */\n`;
  const index = content.indexOf(last);
  return index === -1 ? null : insertAt(content, index + last.length, `\n${written}`);
};

type Step = (content: string) => string | null;

/** What is missing for the target to use the product. Nothing if it already does. */
const missingSteps = ({ root, rootId, objects }: Pbxproj, targetId: string): Array<Step> | null => {
  const target = objects[targetId];
  const frameworksId = idsOf(target, 'buildPhases').find(
    (id) => textOf(objects[id], 'isa') === 'PBXFrameworksBuildPhase',
  );
  // With another root folder, the path of the package would be another one.
  if (frameworksId === undefined || (textOf(root, 'projectDirPath') ?? '') !== '') return null;

  const steps: Array<Step> = [];
  const isLinked = idsOf(root, 'packageReferences').some((id) => textOf(objects[id], 'relativePath') === SWIFT_FOLDER);
  const products = idsOf(target, 'packageProductDependencies');
  const ownProduct = products.find((id) => textOf(objects[id], 'productName') === PRODUCT);
  // The target already has a PixyUI from somewhere else.
  if (ownProduct !== undefined && !isLinked) return null;

  if (!isLinked) {
    const id = idOf('reference');
    steps.push(
      (text) =>
        addObject(
          text,
          'XCLocalSwiftPackageReference',
          `\t\t${id} /* ${REFERENCE} */ = {\n\t\t\tisa = XCLocalSwiftPackageReference;\n\t\t\trelativePath = "${SWIFT_FOLDER}";\n\t\t};\n`,
        ),
      (text) => addToList(text, { id: rootId, key: 'packageReferences', item: `${id} /* ${REFERENCE} */` }),
    );
  }
  const productId = ownProduct ?? idOf('product', targetId);
  if (ownProduct === undefined) {
    steps.push(
      (text) =>
        addObject(
          text,
          'XCSwiftPackageProductDependency',
          `\t\t${productId} /* ${PRODUCT} */ = {\n\t\t\tisa = XCSwiftPackageProductDependency;\n\t\t\tproductName = ${PRODUCT};\n\t\t};\n`,
        ),
      (text) =>
        addToList(text, { id: targetId, key: 'packageProductDependencies', item: `${productId} /* ${PRODUCT} */` }),
    );
  }
  if (!idsOf(objects[frameworksId], 'files').some((id) => textOf(objects[id], 'productRef') === productId)) {
    const id = idOf('file', targetId);
    steps.push(
      (text) =>
        addObject(
          text,
          'PBXBuildFile',
          `\t\t${id} /* ${PRODUCT} in Frameworks */ = {isa = PBXBuildFile; productRef = ${productId} /* ${PRODUCT} */; };\n`,
        ),
      (text) => addToList(text, { id: frameworksId, key: 'files', item: `${id} /* ${PRODUCT} in Frameworks */` }),
    );
  }
  return steps;
};

/** Reads the result as Xcode would, before it is written in the app. */
const isSound = async (system: System, content: string, targetId: string): Promise<boolean> => {
  const folder = await mkdtemp(join(tmpdir(), 'pixy-ui-'));
  try {
    const file = join(folder, 'project.pbxproj');
    await writeFile(file, content);
    if ((await system.capture('plutil', ['-lint', file], { cwd: folder })) === null) return false;
    const read = await readPbxproj(system, file);
    return read !== null && missingSteps(read, targetId)?.length === 0;
  } finally {
    await rm(folder, { recursive: true });
  }
};

/**
 * The `project.pbxproj` with the package linked to the target. It only has new lines, and it is the same text if the target
 * was already linked. `null` if the project is not written as this program knows.
 */
export const linkSwift = async (
  system: System,
  file: string,
  { id }: Pick<AppTarget, 'id'>,
): Promise<string | null> => {
  const project = await readPbxproj(system, file);
  const original = await readFile(file, 'utf8').catch(() => null);
  const steps = project === null ? null : missingSteps(project, id);
  if (original === null || steps === null) return null;
  let content: string | null = original;
  for (const step of steps) content = content === null ? null : step(content);
  return content !== null && (await isSound(system, content, id)) ? content : null;
};

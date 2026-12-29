import { FileFilter, readBinary } from '../utils/fileUtils';
import { mvmzFormat } from './mvmz';
import { vxaceFormat } from './vxace';
import { vxFormat } from './vx';
import { xpFormat } from './xp';
import { renpyFormat } from './renpy';
import { renpyPersistentFormat } from './renpy/persistent';
import { sugarcubeFormat } from './sugarcube';
import { tyranoFormat } from './tyrano';
import { kirikiriFormat } from './kirikiri';
import { iniFormat } from './ini';
import { gvasFormat } from './gvas';
import { jsonFormat } from './json';
import { rm2kFormat } from './rm2k';
import { wolfFormat } from './wolf';
import { SaveFormat } from './types';

export * from './types';

/**
 * 优先展示的格式 id：视觉小说（VNG）。
 *
 * 项目方向是以视觉小说存档为主，所以这几类排到列表最前，在「打开」对话框里
 * 单独成一组，关于页里也列在最上面。其余格式（RPG Maker 各代、Wolf RPG、
 * rm2k）作为附带支持排在后面，可以随时从 RAW_FORMATS 里摘掉。
 *
 * 一个新格式要进入这一组，只需把自己的 id 加进来，不用改 UI。
 */
export const PRIMARY_FORMAT_IDS: readonly string[] = ['renpy', 'renpy-persistent', 'sugarcube', 'tyrano', 'kirikiri', 'json'];

/** 这一组在「打开」对话框里显示的名字。 */
export const PRIMARY_GROUP_LABEL = '视觉小说存档';

const isPrimary = (format: SaveFormat) => PRIMARY_FORMAT_IDS.includes(format.id);

/** Registry order, before display ordering. */
const RAW_FORMATS: readonly SaveFormat[] = [
  mvmzFormat,
  vxaceFormat,
  vxFormat,
  xpFormat,
  renpyFormat,
  renpyPersistentFormat,
  sugarcubeFormat,
  tyranoFormat,
  kirikiriFormat,
  iniFormat,
  gvasFormat,
  wolfFormat,
  jsonFormat,
  rm2kFormat,
];

/**
 * Every supported save format, in the order the UI shows it.
 *
 * Sorted primary-first with a stable sort, so the inherited formats keep their
 * registry order among themselves. detectFormat() resolves ties by position,
 * so this ordering is also the detection priority.
 */
export const SAVE_FORMATS: readonly SaveFormat[] = [...RAW_FORMATS].sort(
  (a, b) => Number(isPrimary(b)) - Number(isPrimary(a)),
);

export function findFormat(filePath: string): SaveFormat | undefined {
  return SAVE_FORMATS.find((format) => format.matches(filePath));
}

/** Why `filePath` can't be opened when it belongs to a game but isn't a save (see SaveFormat.notASave). */
export function notASaveReason(filePath: string): string | null {
  for (const format of SAVE_FORMATS) {
    const reason = format.notASave?.(filePath);
    if (reason) return reason;
  }
  return null;
}

/**
 * The format of a save file. When several formats use its extension (.save:
 * Ren'Py and SugarCube), the file's content decides. When no format's
 * extension matches at all (a game's own extension for an otherwise plain
 * save), every format's `sniff` gets a chance at the content too, instead
 * of listing every such extension here.
 */
export async function detectFormat(filePath: string): Promise<SaveFormat | undefined> {
  const candidates = SAVE_FORMATS.filter((format) => format.matches(filePath));
  if (candidates.length === 1) return candidates[0];
  const bytes = await readBinary(filePath);
  if (candidates.length > 1) {
    return (
      candidates.find((format) => format.sniff?.(bytes)) ??
      candidates.find((format) => !format.sniff) ??
      candidates[0]
    );
  }
  return SAVE_FORMATS.find((format) => format.sniff?.(bytes));
}

const allExtensions = () => [...new Set(SAVE_FORMATS.flatMap((format) => format.extensions))];

export function supportedExtensionsText(): string {
  return allExtensions().map((ext) => `.${ext}`).join(', ');
}

/**
 * "All supported" first, then a group for the primary formats and one per
 * format, then "All Files": detectFormat() can recognise a plain-JSON save
 * under a game's own extension by its content, but the open dialog still
 * filters by extension, so that file needs "All Files" picked to even show up.
 *
 * Formats whose files have no extension (Ren'Py's "persistent") get no group
 * of their own: a name-based pattern can't be put in an extension filter, so
 * those files are opened through "All Files" (as they are named "persistent",
 * they are easy to spot).
 */
export function saveFileFilters(): FileFilter[] {
  const withExtensions = SAVE_FORMATS.filter((format) => format.extensions.length > 0);
  const primaryExtensions = [...new Set(SAVE_FORMATS.filter(isPrimary).flatMap((format) => format.extensions))];
  return [
    { name: '支持的存档文件', extensions: allExtensions() },
    ...(primaryExtensions.length ? [{ name: PRIMARY_GROUP_LABEL, extensions: primaryExtensions }] : []),
    ...withExtensions.map((format) => ({ name: format.label, extensions: [...format.extensions] })),
    { name: '所有文件', extensions: ['*'] },
  ];
}

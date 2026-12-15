/**
 * The details of a save that Ren'Py keeps next to the pickled game state:
 * the "json" entry (save name, Ren'Py version, playtime, game version),
 * the "renpy_version" entry, and the "signatures" entry of Ren'Py 8.1+.
 *
 * Everything here is best-effort: a game may leave any of it out, and a save
 * whose metadata is unreadable still has to open (the tree is what matters).
 */

export interface RenpyInfo {
  /** Name the player gave the save (Ren'Py's save_name), when the game sets one. */
  saveName: string | null;
  /** The Ren'Py version that wrote the save, e.g. "8.3.0.24082114". */
  renpyVersion: string | null;
  /** The game's own version (config.version), when it sets one. */
  gameVersion: string | null;
  /** Playtime recorded in the save, in seconds. */
  runtimeSeconds: number | null;
  /** Whether the save carries Ren'Py's (8.1+) "signatures" entry. */
  signed: boolean;
  /** The game's extra_info, when it is text (often the same as the save name). */
  extraInfo: string | null;
}

const EMPTY: RenpyInfo = {
  saveName: null,
  renpyVersion: null,
  gameVersion: null,
  runtimeSeconds: null,
  signed: false,
  extraInfo: null,
};

/** A non-empty trimmed string, or null. */
function asText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed || null;
}

/**
 * A version as text. Ren'Py writes `_renpy_version` as a tuple
 * ([8, 3, 0, 24082114]) and the "renpy_version" entry as "8.3.0.24082114";
 * games may set `_version` to a string, a number or a tuple of their own.
 */
export function versionText(value: unknown): string | null {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (Array.isArray(value)) {
    const parts = value.map((part) => (typeof part === 'number' ? String(part) : asText(part))).filter(Boolean);
    return parts.length ? parts.join('.') : null;
  }
  return asText(value);
}

/** Seconds of playtime from the json entry. */
function runtimeSeconds(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value;
  if (typeof value === 'string') {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  return null;
}

/** The save name: what the player typed, else nothing (Ren'Py writes "-Empty-" for none). */
function saveName(value: unknown, extraInfo: string | null): string | null {
  const name = asText(value);
  if (!name || /^-?empty-?$/i.test(name)) return extraInfo;
  return name;
}

/** What the "json" entry holds, parsed. Unknown or broken content gives null. */
interface SaveJson {
  [key: string]: unknown;
}

export function parseSaveJson(raw: string): SaveJson | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as SaveJson) : null;
  } catch {
    return null;
  }
}

export interface RenpyInfoSources {
  /** Content of the "json" entry, as text. */
  json?: string | null;
  /** Content of the "renpy_version" entry, as text. */
  renpyVersion?: string | null;
  /** Content of the "extra_info" entry, as text. */
  extraInfo?: string | null;
  /** Whether the archive has a "signatures" entry. */
  signed?: boolean;
}

export function readRenpyInfo({ json, renpyVersion, extraInfo, signed = false }: RenpyInfoSources): RenpyInfo {
  const info = parseSaveJson(json ?? '') ?? {};
  const extra = asText(extraInfo);
  return {
    ...EMPTY,
    saveName: saveName(info._save_name, extra),
    // The dedicated entry is newer and always full precision; the json one is the fallback.
    // Some builds write the engine's own name into it ("Ren'Py 8.5.2…"), which the info bar shows as a label already.
    renpyVersion: engineVersionText(asText(renpyVersion) ?? versionText(info._renpy_version)),
    gameVersion: versionText(info._version),
    runtimeSeconds: runtimeSeconds(info._game_runtime),
    signed,
    extraInfo: extra,
  };
}

/** "Ren'Py 8.5.2.26010301" -> "8.5.2.26010301"; just "Ren'Py" -> nothing. */
function engineVersionText(value: string | null): string | null {
  if (!value) return null;
  const stripped = value.replace(/^ren['’]?\s*py\b\s*/i, '').trim();
  return stripped || null;
}

/**
 * Playtime as the game's save screen shows it: "3 小时 21 分", "12 分",
 * "不到 1 分". Ranges beyond a day keep counting hours (games are long).
 */
export function formatRuntime(seconds: number | null): string | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return null;
  const total = Math.floor(seconds);
  if (total < 60) return total === 0 ? null : '不到 1 分';
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (!hours) return `${minutes} 分`;
  return minutes ? `${hours} 小时 ${minutes} 分` : `${hours} 小时`;
}

/** "1-1-LT1.save" -> "第 1 页第 1 格"; "auto-1-LT1.save" -> "自动存档 1"; anything else -> null. */
export function slotText(fileName: string | null | undefined): string | null {
  if (!fileName) return null;
  const base = fileName.replace(/\.save$/i, '');
  const match = /^(auto|quick)-(\d+)/i.exec(base);
  if (match) return `${match[1].toLowerCase() === 'auto' ? '自动存档' : '快速存档'} ${Number(match[2])}`;
  const numbered = /^(\d+)-(\d+)/.exec(base);
  if (numbered) return `第 ${Number(numbered[1])} 页第 ${Number(numbered[2])} 格`;
  return null;
}

import { readdirSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';

/**
 * The saves under a corpus folder — one per game unless VNGEDI_CORPUS_ALL=1.
 *
 * A game's saves pile up by the dozen (an autosave every few minutes), and its
 * fifth save proves nothing that its first did, while each one costs time in a
 * test that opens it. So one save per game is the default: the biggest one that
 * is not a "_tracesave" or "auto-" file, because size follows how far the game
 * has been played.
 *
 * `persistent` files are left out unless asked for: they are a separate format
 * with its own test, and a corpus run is about the saves.
 */
export function corpusSaves(dir: string, options: { all?: boolean; persistent?: boolean } = {}): string[] {
  const out: string[] = [];
  const stack = [dir];
  while (stack.length > 0) {
    const at = stack.pop()!;
    let names: string[];
    try {
      names = readdirSync(at);
    } catch {
      continue;
    }
    for (const name of names) {
      const path = join(at, name);
      let isDirectory = false;
      try {
        isDirectory = statSync(path).isDirectory();
      } catch {
        continue;
      }
      if (isDirectory) stack.push(path);
      else if (/\.save$/i.test(name) || (options.persistent && name === 'persistent')) out.push(path);
    }
  }
  out.sort();
  return options.all ? out : onePerGame(out);
}

/** The game a save belongs to: everything above its "game\saves" folder. */
function gameOf(path: string): string {
  const parts = path.split(sep);
  const saves = parts.lastIndexOf('saves');
  if (saves > 0) return parts.slice(0, saves - 1).join(sep);
  return parts.slice(0, -1).join(sep);
}

const isAsyncSave = (path: string) => /(?:^|[\\/])(?:_|auto-|quick-)/i.test(path);

const sizeOf = (path: string): number => {
  try {
    return statSync(path).size;
  } catch {
    return 0;
  }
};

/** The biggest save of a game: it has played the longest, so it holds the most. */
const richest = (list: string[]) => list.sort((a, b) => sizeOf(a) - sizeOf(b) || a.localeCompare(b)).at(-1)!;

function onePerGame(files: string[]): string[] {
  const picked: string[] = [];
  const saves = files.filter((path) => !path.endsWith('persistent'));
  const persistents = files.filter((path) => path.endsWith('persistent'));
  const groups = new Map<string, string[]>();
  for (const path of saves) {
    const key = gameOf(path);
    const list = groups.get(key);
    if (list) list.push(path);
    else groups.set(key, [path]);
  }
  for (const list of groups.values()) {
    const plain = list.filter((path) => !isAsyncSave(path));
    picked.push(richest(plain.length > 0 ? plain : list));
  }
  // A game has one persistent; it is its own save file, so it is kept too.
  picked.push(...persistents);
  return picked.sort();
}

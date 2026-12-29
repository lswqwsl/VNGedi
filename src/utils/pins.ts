import { readSetting, removeSetting, writeSetting } from './storage';

/**
 * Variables the player pinned to the "key values" page, per game.
 *
 * The page picks its rows out of the save by name, so a game that names things
 * its own way shows nothing. Pinning is the way out: whatever you found in the
 * Variables page can be put on that page yourself, and it stays there for every
 * save of that game.
 */

const PREFIX = 'pinnedVariables.';
/** A cap, so a stray loop can't grow the stored list without end. */
const MAX_PINS = 200;

const keyFor = (gameName: string) => `${PREFIX}${gameName}`;

/** The pinned variable names of `gameName`, in the order they were pinned. */
export function getPins(gameName: string): string[] {
  if (!gameName) return [];
  const saved = readSetting(keyFor(gameName));
  if (!saved) return [];
  try {
    const parsed: unknown = JSON.parse(saved);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((name): name is string => typeof name === 'string' && name.length > 0).slice(0, MAX_PINS);
  } catch {
    return [];
  }
}

export const isPinned = (gameName: string, name: string): boolean => getPins(gameName).includes(name);

/** Pins `name`, or unpins it when it is already there. Returns the new list. */
export function togglePin(gameName: string, name: string): string[] {
  if (!gameName || !name) return getPins(gameName);
  const pins = getPins(gameName);
  const next = pins.includes(name) ? pins.filter((pinned) => pinned !== name) : [...pins, name].slice(-MAX_PINS);
  if (next.length === 0) removeSetting(keyFor(gameName));
  else writeSetting(keyFor(gameName), JSON.stringify(next));
  return next;
}

export function clearPins(gameName: string): string[] {
  if (gameName) removeSetting(keyFor(gameName));
  return [];
}

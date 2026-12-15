import { KeyValue, NamedVariable, TreeValue } from '../types';
import { CATEGORIES, CHARACTER_LABELS, FLAG_WORDS, META_WORDS, NOISE_WORDS, Term, TERMS, ValueCategory } from './lexicon';

/**
 * Picks the numbers a player actually opens a save to change (money, how much
 * a character likes them, how far a character has fallen, their own stats) out
 * of the thousands of variables a game stores, and names them in Chinese.
 *
 * All of it is a guess from the variable's name, tuned against the names of 413
 * real saves. Nothing is hidden: a name it doesn't know simply isn't listed
 * here, and the Variables page stays the complete list.
 */

/** Longest first, so "relationship" is tried before "rel". */
const TERM_LIST: { word: string; term: Term }[] = Object.entries(TERMS)
  .map(([word, term]) => ({ word, term }))
  .sort((a, b) => b.word.length - a.word.length);

/**
 * A known word may be found inside a longer one ("judycorrupt") only when it is
 * this long: three-letter words sit inside far too many names — "int" in
 * "interest", "str" in "strike", "dom" in "random", "age" in "page" — and
 * matching those turned percentages into 智力.
 */
const MIN_GLUED = 4;

const termOf = new Map(TERM_LIST.map(({ word, term }) => [word, term]));
const flagWords = new Set(FLAG_WORDS);
const metaWords = new Set(META_WORDS);
const noiseWords = new Set(NOISE_WORDS);
const characterLabels = new Map(Object.entries(CHARACTER_LABELS));

/** One piece of a name: the word, and what it meant (null: not a word we know). */
export interface Piece {
  word: string;
  term: Term | null;
  /** Written in capitals in the game's own name: a constant like a stock ticker, not a value. */
  constant?: boolean;
}

/**
 * "jill_aff" / "player.hp" / "jillAffection2" / "judycorrupt" -> pieces.
 *
 * Games glue words together as often as they separate them (`judycorrupt`,
 * `mcbackstory`), so a run of letters is also split wherever a known word
 * starts: `judycorrupt` -> judy + corrupt.
 */
export function piecesOf(name: string): Piece[] {
  const pieces: Piece[] = [];
  const runs = name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z]+/)
    .filter(Boolean)
    .map((run) => ({ raw: run, lower: run.toLowerCase() }));

  for (const { raw, lower } of runs) {
    const constant = raw.length > 1 && raw === raw.toUpperCase();
    const whole = termOf.get(lower);
    if (whole) {
      pieces.push({ word: lower, term: whole, constant });
      continue;
    }
    // A glued word: find the longest known word inside it.
    const inside = TERM_LIST.find(({ word }) => word.length >= MIN_GLUED && lower.length > word.length && lower.includes(word));
    if (!inside) {
      pieces.push({ word: lower, term: null, constant });
      continue;
    }
    const at = lower.indexOf(inside.word);
    const before = lower.slice(0, at);
    const after = lower.slice(at + inside.word.length);
    if (before) pieces.push({ word: before, term: null, constant });
    pieces.push({ word: inside.word, term: inside.term, constant });
    if (after) pieces.push({ word: after, term: null, constant });
  }
  return pieces;
}

/**
 * A name with a number glued to a short time word is an event, not a counter:
 * "day3_late_night_terrace_affection_2", "d45_rpg_emilie_sex", "ch2quest1".
 */
const NUMBERED_EVENT = /(?:^|[^a-z])(?:day|d|ch|chap|chapter|ep|episode|dia|night|noche)\d/i;

/**
 * Path steps that hold values rather than name someone: "game.characters.kate.
 * stats.love" belongs to kate, not to "game" or "stats".
 */
const CONTAINER_WORDS = new Set([
  'store',
  'game',
  'games',
  'characters',
  'character',
  'chars',
  'char',
  'cast',
  'npc',
  'npcs',
  'people',
  'person',
  'status',
  'stats',
  'stat',
  'stats_order',
  'data',
  'info',
  'values',
  'attr',
  'attributes',
  'props',
  'properties',
  'profile',
  'sheet',
  'vars',
  'variables',
  'inv',
  'inventory',
  'outfit',
  'misc',
  'general',
]);

/** The character one path step names, or null when the step names no one ("stats", "game"). */
function ownerInSegment(segment: string): string | null {
  const lower = segment.toLowerCase();
  if (characterLabels.has(lower)) return lower;
  const words = piecesOf(segment).filter((piece) => !noiseWords.has(piece.word) && !CONTAINER_WORDS.has(piece.word));
  // "mc_inventory" is mc's inventory; "police_officer" is one character, not two.
  if (words.length === 1 && characterLabels.has(words[0].word)) return words[0].word;
  if (words.length === 0) return null;
  return lower;
}

/**
 * Whoever the number belongs to: "jill_aff" -> jill, "aff_jill" -> jill,
 * "game.characters.kate.stats.love[0]" -> kate.
 *
 * A dotted name says it in the path (the step before the value's own step), so
 * that is read first; a name written as one word is read from its pieces.
 */
function subjectOf(name: string, best: Piece, pieces: Piece[]): string | null {
  const segments = name.split('.');
  if (segments.length > 1) {
    for (let i = segments.length - 2; i >= 0; i -= 1) {
      const owner = ownerInSegment(segments[i].replace(/\[\d+\]$/, ''));
      if (owner) return owner;
    }
    return null;
  }
  const words = pieces.filter((piece) => piece !== best && !noiseWords.has(piece.word) && !CONTAINER_WORDS.has(piece.word));
  // The word right before the value names it: "sw_game_alex_hp" is alex's hp,
  // not "sw"'s; "emilie_love_p" is emilie's love.
  const at = pieces.indexOf(best);
  const before = words.filter((piece) => pieces.indexOf(piece) < at);
  return (before[before.length - 1] ?? words[0])?.word ?? null;
}

/** What a name means, or null when it isn't one of the numbers this page shows. */
export function classify(name: string): { term: Term; subject: string | null } | null {
  // Ren'Py keeps its own names behind "_" ("_renpy", "_window", "_preferences"),
  // so a private step *above* the value is engine data, not a number a player
  // changes. The value's own step may be private, though: Another Chance keeps
  // the player's money in "mc._money", and its script reads it as mc.money.
  const segments = name.split('.');
  if (segments.slice(0, -1).some((segment) => segment.startsWith('_'))) return null;
  const pieces = piecesOf(name);
  if (pieces.length === 0) return null;
  if (NUMBERED_EVENT.test(name)) return null;
  // A field of an item catalogue ("inventory_items.cake.value"): its price is
  // not the player's money.
  if (metaWords.has(pieces[pieces.length - 1].word)) return null;
  // A story flag rather than a number: "day32_cass_shooting_succes" mentions a
  // day, "computer_cherry_sub" is a scene that already happened.
  if (pieces.some((piece) => flagWords.has(piece.word))) return null;

  let best: Piece | null = null;
  let bestAt = 0;
  for (let index = 0; index < pieces.length; index += 1) {
    const piece = pieces[index];
    if (!piece.term) continue;
    if (!best) {
      best = piece;
      bestAt = index;
      continue;
    }
    const bestTerm = best.term!;
    // A specific word beats a weak one; between two of the same weight the
    // longer word wins ("relationship" over "rel", "love" over "points").
    const better = bestTerm.weak ? !piece.term.weak || piece.word.length > best.word.length : !piece.term.weak && piece.word.length > best.word.length;
    if (better) {
      best = piece;
      bestAt = index;
    }
  }
  if (!best) return null;
  // A stock ticker, an enum: "stock_market_safe_prices.GOLD" is not the gold a player owns.
  if (best.constant) return null;
  // What it takes to move the value, not the value: "default_energy_costs.go" is
  // a walking cost of 11, not the player's stamina.
  const next = pieces[bestAt + 1];
  if (next && metaWords.has(next.word)) return null;

  return { term: best.term!, subject: subjectOf(name, best, pieces) };
}

/** The Chinese name of a subject ("jill" -> 吉尔), or null when it has none. */
export const subjectLabel = (subject: string | null): string | null =>
  subject ? (characterLabels.get(subject) ?? null) : null;

const categoryOrder = new Map<string, number>(CATEGORIES.map((info, index) => [info.id, index]));
const categoryLabel = new Map<string, string>(CATEGORIES.map((info) => [info.id, info.label]));

/** Money and affection are counts; statistics and progress are counts too. Booleans are flags. */
const isNumber = (value: TreeValue | undefined): boolean => typeof value === 'number' && Number.isFinite(value);

/** "mc.stats.charisma[1]" -> ["mc.stats.charisma", 1]. */
const SLOT_NAME = /^(.*)\[(\d+)\]$/;

/**
 * Games often keep one number as a short list: "mc.stats.charisma" is
 * [value, something else], and both entries are numbers, so both used to be
 * listed as 魅力 — the same row twice, with no way to tell them apart.
 *
 * Siblings are folded into one row here, the first entry leading and the others
 * kept in `slots` so the page can show a box for each of them.
 */
function foldSlots(rows: KeyValue[]): KeyValue[] {
  const groups = new Map<string, KeyValue>();
  const folded: KeyValue[] = [];
  for (const row of rows) {
    const slot = SLOT_NAME.exec(row.name);
    if (!slot) {
      folded.push(row);
      continue;
    }
    const key = `${slot[1]}|${row.subject ?? ''}|${row.category}|${row.label}`;
    const first = groups.get(key);
    if (!first) {
      const lead: KeyValue = { ...row, slots: [{ index: Number(slot[2]), name: row.name, node: row.node }] };
      groups.set(key, lead);
      folded.push(lead);
      continue;
    }
    first.slots!.push({ index: Number(slot[2]), name: row.name, node: row.node });
  }
  for (const row of folded) row.slots?.sort((a, b) => a.index - b.index);
  return folded;
}

/** The player's own names; their row leads each category (their money is the one a player edits). */
const PLAYER_SUBJECTS = new Set(['mc', 'player', 'protagonist', 'hero', 'you']);
export const isPlayerSubject = (subject?: string | null): boolean => !!subject && PLAYER_SUBJECTS.has(subject);
const playerFirst = (subject: string | undefined) => (isPlayerSubject(subject) ? 0 : 1);

/**
 * The key values of a save, grouped the way the page shows them: by category,
 * then the player's own numbers, then by character, then by name.
 */
export function pickKeyValues(variables: NamedVariable[]): KeyValue[] {
  const rows: KeyValue[] = [];
  for (const { name, node } of variables) {
    if (!isNumber(node.value)) continue;
    const found = classify(name);
    if (!found) continue;
    rows.push({
      name,
      node,
      label: found.term.label,
      category: found.term.category,
      categoryLabel: categoryLabel.get(found.term.category) ?? found.term.category,
      subject: found.subject ?? undefined,
      subjectLabel: subjectLabel(found.subject) ?? undefined,
    });
  }
  const byText = (a: string | undefined, b: string | undefined) => (a ?? '').localeCompare(b ?? '', 'en', { numeric: true });
  return foldSlots(rows).sort(
    (a, b) =>
      (categoryOrder.get(a.category) ?? 99) - (categoryOrder.get(b.category) ?? 99) ||
      playerFirst(a.subject) - playerFirst(b.subject) ||
      byText(a.subject, b.subject) ||
      byText(a.name, b.name),
  );
}

export type { ValueCategory };

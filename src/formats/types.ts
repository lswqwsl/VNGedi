import { SystemData } from '../types/System';

export type InventoryKind = 'items' | 'weapons' | 'armors';

/** What the UI needs from an item/weapon/armor database entry (formats may provide more). */
export interface DatabaseEntry {
  id: number;
  name: string;
  description?: string;
}

/** Names/descriptions from the game's database files (null when missing or unreadable). */
export interface GameDatabase {
  items: (DatabaseEntry | null)[] | null;
  weapons: (DatabaseEntry | null)[] | null;
  armors: (DatabaseEntry | null)[] | null;
  system: SystemData | null;
}

export interface ActorView {
  /** Index of the actor in the save's actor list (used to edit it). */
  slot: number;
  name: string;
  /** Bonus params, in the order of `paramLabels` (MV/MZ/VX Ace: HP, MP, ATK, DEF, MAT, MDF, AGI, LUK). */
  paramPlus: number[];
  /** Labels for `paramPlus` when they differ from the MV/MZ order (e.g. XP: MaxHP, MaxSP, STR, DEX, AGI, INT). */
  paramLabels?: string[];
  /** Engine-specific stat names, e.g. XP calls MP "SP". */
  statLabels?: Partial<Record<ActorField, string>>;
  /** Valid ranges; values outside them can crash the game (e.g. RGSS level > 99). */
  limits?: Partial<Record<ActorField, { min: number; max: number }>>;
  hp?: number;
  mp?: number;
  tp?: number;
  level?: number;
  /** EXP for the actor's current class. */
  exp?: number;
}

export type ActorField = 'hp' | 'mp' | 'tp' | 'level' | 'exp';

/**
 * Reads and edits the parts of a save the UI exposes.
 * Setters never mutate their input; they return an updated save. Callers rely
 * on this: the loaded save is shared as the "origin" for change highlighting.
 */
export interface SaveEditor<S = any> {
  getGold(save: S): number;
  setGold(save: S, gold: number): S;

  getInventory(save: S, kind: InventoryKind): Record<number, number>;
  setInventoryCount(save: S, kind: InventoryKind, id: number, count: number): S;

  getActors(save: S): ActorView[];
  setActorField(save: S, slot: number, field: ActorField, value: number): S;
  setActorParamPlus(save: S, slot: number, index: number, value: number): S;

  getSwitches(save: S): (boolean | null)[];
  setSwitch(save: S, id: number, value: boolean): S;

  /** Variable values by id (numbers, or strings/arrays set by plugins). */
  getVariables(save: S): Record<number, any>;
  setVariable(save: S, id: number, value: any): S;
  /** Lowest variable ID shown on the Variables page (default 1: RPG Maker never uses 0). */
  firstVariableId?: number;
  /** Variables hold whole numbers only (e.g. Wolf RPG Editor). */
  integerVariables?: boolean;
}

/** A value shown/edited in the Advanced tree. */
export type TreeValue = number | string | boolean | null;

/** One row of the Advanced tab: a container (object/array/hash...) or a leaf value. */
export interface TreeNode {
  /** Stable path-based id (expansion state, React keys). */
  id: string;
  /** Field name, index or hash key as shown to the user. */
  key: string;
  /** Name of what an ID refers to, from the game's database (e.g. an item ID's item name). */
  label?: string;
  /** Type label: class name, "Array", "Hash", "Integer", "Float", "String", "Boolean", "nil"... */
  type: string;
  /** Short description for containers and read-only values (e.g. "Array(722)", "Table · 1,240 bytes"). */
  summary?: string;
  /** Leaf value (containers have none). */
  value?: TreeValue;
  /** Leaves that may be edited, and with which kind of input. */
  editable?: 'number' | 'string' | 'boolean';
  /** Number values that must stay whole numbers (Ruby Integer, Python int). */
  integer?: boolean;
  hasChildren: boolean;
  /**
   * The underlying container, when the same one can appear at several paths
   * (shared Ruby objects): lets search walk its contents only once.
   */
  identity?: object;
  /** Format-specific locator; opaque to the UI. */
  ref: unknown;
}

/** Generic tree access to a whole save (Advanced tab). Setters never mutate the save. */
export interface SaveTree<S = any> {
  roots(save: S): TreeNode[];
  children(save: S, node: TreeNode): TreeNode[];
  /** Current value of a leaf in `save` (used to compare against the loaded file). */
  valueOf(save: S, node: TreeNode): TreeValue | undefined;
  setValue(save: S, node: TreeNode, value: TreeValue): S;
}

export interface LoadedSave<S = any> {
  data: S;
  /** Format-specific details needed to write the file back (e.g. which codec it used). */
  meta?: unknown;
}

/** Sidebar pages that edit a save. */
export type EditorPage = 'KeyValues' | 'Party' | 'Items' | 'Weapons' | 'Armors' | 'Switches' | 'Variables' | 'Advanced';

/** A variable known by name (e.g. a Ren'Py store variable). */
export interface NamedVariable {
  name: string;
  /** Its leaf in the format's tree; edited with `tree.setValue`. */
  node: TreeNode;
}

/** One entry of a value the game keeps as a short list ("mc.stats.charisma[1]"). */
export interface KeyValueSlot extends NamedVariable {
  /** Position in that list. */
  index: number;
}

/**
 * A number a player usually opens a save to change (money, a character's
 * affection, how far they have fallen, their own stats), recognized by name
 * and named in Chinese.
 */
export interface KeyValue extends NamedVariable {
  /** What it is: "好感度", "金钱", "堕落度"… */
  label: string;
  /** Group id and its Chinese name ("affection" / "好感度"). */
  category: string;
  categoryLabel: string;
  /** Who it belongs to, as the game names it ("jill") and in Chinese when that name is known ("吉尔"). */
  subject?: string;
  subjectLabel?: string;
  /**
   * The value is a list in the save ("mc.stats.charisma" = [3, 0]): every entry,
   * the row's own `name`/`node` first, so the page can show a box for each.
   */
  slots?: KeyValueSlot[];
}

/** A label/value pair in the info bar (save name, playtime, game version...). */
export interface SaveInfoField {
  label: string;
  value: string;
  /** Tooltip explaining the value. */
  title?: string;
}

/** What a format can tell the user about the open save, shown above the pages. */
export interface SaveInfo {
  /** What the save calls itself (Ren'Py's save name, a room or chapter title...). */
  title?: string;
  fields: SaveInfoField[];
  /** The save's own preview image, as a data URL. */
  image?: { src: string; alt: string };
  /** Warnings and hints about this file (e.g. what saving does to a signed save). */
  notes?: string[];
}

export interface DatabaseResult {
  database: GameDatabase;
  warnings: string[];
}

/** Another file of the same game, worth opening from the one that is open. */
export interface RelatedFile {
  /** What it holds, for the button ("画廊与成就数据"). */
  label: string;
  /** Full path of that file. */
  path: string;
  /** One line about what it is, shown on hover. */
  note?: string;
}

export interface SaveFormat<S = any> {
  id: string;
  label: string;
  /** How players recognize these games or get their saves, when the engine name means little to them. */
  hint?: string;
  extensions: readonly string[];
  matches(filePath: string): boolean;
  /**
   * Why a file of this game engine is not a save (game data, settings...),
   * so the user can be told which file to open instead; null otherwise.
   */
  notASave?(filePath: string): string | null;
  /**
   * Whether the file's content is this format: breaks the tie when several
   * formats share an extension (e.g. .save), and is also the fallback when
   * no format's extension matches the file at all (see detectFormat).
   */
  sniff?(bytes: Uint8Array): boolean;
  /** `password` is for saves that are encrypted; such a read throws a PasswordRequiredError when it's missing or wrong. */
  read(filePath: string, options?: { password?: string }): Promise<LoadedSave<S>>;
  write(filePath: string, save: LoadedSave<S>): Promise<void>;
  /**
   * Optional lossless round-trip verification run on open. Returns a human-readable
   * warning string when the file cannot be re-serialized cleanly (putting the editor
   * into read-only protection mode to prevent corruption), or null when safe.
   */
  roundTripCheck?(loaded: LoadedSave<S>): Promise<string | null> | string | null;
  loadDatabase(saveFilePath: string): Promise<DatabaseResult>;
  /** Game folder name derived from the save path, or null if it can't be determined. */
  gameName(saveFilePath: string): string | null;
  editor: SaveEditor<S>;
  /** Raw tree access for the Advanced tab. */
  tree: SaveTree<S>;
  /**
   * Whether two versions of a save would write the same data (e.g. every edit
   * was set back to the value in the file). Without it, any edit counts as a
   * change until the next save.
   */
  sameData?(a: S, b: S): boolean;
  /** Pages that apply to this format (default: all). */
  pages?: readonly EditorPage[];
  /** Variables by name, shown on the Variables page instead of numbered ones. */
  namedVariables?(save: S): NamedVariable[];
  /**
   * The handful of numbers a player usually wants (money, affection, stats),
   * picked out of the named variables and named in Chinese, for the first page.
   * Omit it when the format's values are already named by the game (RPG Maker).
   */
  keyValues?(save: S): KeyValue[];
  /** What the file says about itself (save name, playtime, preview image...), for the info bar. */
  summary?(save: S, filePath?: string): SaveInfo | null;
  /**
   * Other files of the same game that can be opened from this one — Ren'Py
   * keeps a gallery's unlocks in its "persistent" file, next to the saves.
   * Files that aren't there are left out; a slow or failing lookup must not
   * stop the file from opening.
   */
  related?(saveFilePath: string): Promise<RelatedFile[]>;
}

import { PDict, PLeaf, PNode } from '../pickle/model';
import { Ref } from '../pickle/tree';
import { NamedVariable, SaveTree, TreeNode } from '../types';

/**
 * The pieces both Ren'Py formats share for listing variables by name: the
 * store-name views of a save's roots dict, and the walk that flattens the
 * game's own containers into "player.hp" / "flags.visits" / "inventory[0]".
 */

/**
 * The roots dict keys are "store.money", "store.mystore.counter"...; they are
 * shown as a tree of stores (store > money, store > mystore > counter) so
 * paths read like Python and path search works. These dicts are views only.
 */
const storeViews = new WeakMap<PNode, PDict>();
/** The views built above: they are path steps, not levels of nesting. */
export const namespaces = new WeakSet<PNode>();
/** The roots dict key of each variable's value ("store.money"). */
export const rootKeys = new WeakMap<PNode, string>();

export function storeView(roots: PDict): PDict {
  const existing = storeViews.get(roots);
  if (existing) return existing;
  const view: PDict = { kind: 'dict', entries: [] };
  namespaces.add(view);
  const keyNode = (name: string): PLeaf => ({ kind: 'leaf', type: 'str', value: name, site: -1, readOnly: true });

  for (const [key, value] of roots.entries) {
    if (key.kind !== 'leaf' || typeof key.value !== 'string') continue;
    const path = key.value.split('.');
    if (path[0] === 'store') path.shift();
    if (path.length === 0) continue;
    let target = view;
    for (const name of path.slice(0, -1)) {
      let next = target.entries.find(([k, v]) => (k as PLeaf).value === name && namespaces.has(v))?.[1] as PDict | undefined;
      if (!next) {
        next = { kind: 'dict', entries: [] };
        namespaces.add(next);
        target.entries.push([keyNode(name), next]);
      }
      target = next;
    }
    const leafName = path[path.length - 1];
    // Avoid duplicating an existing namespace entry when both `store.foo` and `store.foo.bar` exist.
    if (namespaces.has(value) || target.entries.some(([k, v]) => (k as PLeaf).value === leafName && namespaces.has(v))) {
      rootKeys.set(value, key.value);
      continue;
    }
    target.entries.push([keyNode(leafName), value]);
    rootKeys.set(value, key.value);
  }
  storeViews.set(roots, view);
  return view;
}

const isIdentifier = (name: string) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(name);

/** A path that reads like Python: "player.hp", "flags.visits", "inventory[0]", "flags[\"gold coin\"]". */
export function joinPath(parent: PNode, path: string, key: string): string {
  // List and tuple items are already labelled "[0]", and a list subclass (RevertableList) holds them too.
  if (/^\[\d+\]$/.test(key)) return `${path}${key}`;
  if (parent.kind === 'list' || parent.kind === 'tuple') return `${path}${key}`;
  if (!isIdentifier(key)) return `${path}[${JSON.stringify(key)}]`;
  return path ? `${path}.${key}` : key;
}

export function containerSize(node: PNode): number {
  switch (node.kind) {
    case 'dict':
      return node.entries.length;
    case 'list':
    case 'tuple':
    case 'set':
    case 'frozenset':
      return node.items.length;
    case 'object':
      return node.entries.length + node.items.length + (node.state?.kind === 'dict' ? node.state.entries.length : 0);
    default:
      return 0;
  }
}

/**
 * Whether to look inside `node`: plain containers, and the objects the game
 * itself created. Ren'Py's own objects (characters, styles, displays) are
 * skipped — but its revertable containers (RevertableDict/List) are where a
 * game keeps its flags, so those are followed.
 */
export function isExpandable(node: TreeNode): boolean {
  const target = (node.ref as Ref).node;
  if (target.kind === 'dict' || target.kind === 'list' || target.kind === 'tuple') return true;
  if (target.kind !== 'object') return false;
  const cls = target.cls;
  if (cls.kind === 'global' && (cls.module === 'renpy' || cls.module.startsWith('renpy.'))) {
    return target.entries.length > 0 || target.items.length > 0;
  }
  return target.state?.kind === 'dict' || target.entries.length > 0 || target.items.length > 0;
}

/** Values shown on the Variables page: the ones a game sets from its own script. */
export const SIMPLE_TYPES = ['int', 'float', 'bool', 'str', 'None'];
export const isSimpleValue = (node: TreeNode) => !node.hasChildren && SIMPLE_TYPES.includes(node.type);

export interface WalkOptions {
  /** How deep below the root the walk looks (each container is one level). */
  maxDepth?: number;
  /** A container with more entries than this stays whole (the Advanced page opens it). */
  maxContainerItems?: number;
  /** Rows built at most, so a store with thousands of entries can't stall the page. */
  maxRows?: number;
  /**
   * Names to leave out. `depth` is 0 for the root's own names;
   * `inNamespace` is true for the store views, which are path steps, not levels.
   */
  skip?: (key: string, depth: number, inNamespace: boolean) => boolean;
}

const MAX_DEPTH = 8;
const MAX_CONTAINER_ITEMS = 5000;
/**
 * Rows built at most. Far above anything seen in a real save (the largest one
 * in a 400-save sample is 11,700), so it only stops a pathological file.
 */
export const MAX_ROWS = 50_000;

/**
 * Simple values under `root`, named by their path: "player.name" (an object
 * attribute), "flags.visits" (a dict entry — where Ren'Py games keep their
 * progress flags), "inventory[0]" (a list item). Names are paths, so the same
 * entries stay reachable after an edit and path search works.
 */
export function collectVariables<S>(tree: SaveTree<S>, save: S, root: TreeNode, options: WalkOptions = {}): NamedVariable[] {
  const maxDepth = options.maxDepth ?? MAX_DEPTH;
  const maxContainerItems = options.maxContainerItems ?? MAX_CONTAINER_ITEMS;
  const maxRows = options.maxRows ?? MAX_ROWS;
  const rows: NamedVariable[] = [];
  // A container reachable from two variables is listed under the first one only.
  const walked = new Set<PNode>();

  const walk = (parent: TreeNode, prefix: string, depth: number) => {
    const inNamespace = !!parent.identity && namespaces.has(parent.identity as PNode);
    for (const node of tree.children(save, parent)) {
      if (rows.length >= maxRows) return;
      if (options.skip?.(node.key, depth, inNamespace)) continue;
      const path = joinPath((parent.ref as Ref).node, prefix, node.key);
      if (node.identity && namespaces.has(node.identity as PNode)) {
        walk(node, path, depth);
      } else if (isSimpleValue(node)) {
        rows.push({ name: path, node });
      } else if (node.identity && depth < maxDepth && isExpandable(node)) {
        const container = node.identity as PNode;
        if (walked.has(container) || containerSize(container) > maxContainerItems) continue;
        walked.add(container);
        walk(node, path, depth + 1);
      }
    }
  };
  walk(root, '', 0);
  return rows;
}

import type { ContentType } from '../context/ContentContext';

/**
 * Undo/redo of the edits made since a save was opened. Every change is kept as
 * the whole previous save — formats never mutate one (a setter returns a new
 * save that shares everything it didn't change), so keeping the old one is
 * cheap and putting it back is exact.
 */

/** How many edits can be undone. */
export const HISTORY_LIMIT = 50;

/** Whether `saveData` is the same as the file on disk (an edit set back to the file's own value). */
const matchesFile = (prev: ContentType, saveData: unknown): boolean =>
  !!prev.format?.sameData && !!prev.originSaveData && prev.format.sameData(saveData, prev.originSaveData);

/** The content after `saveData` replaces the current save: "unsaved" until it matches the file again. */
export function withSave(prev: ContentType, saveData: any): ContentType {
  if (!prev.format || !prev.saveData || saveData === prev.saveData) return prev;
  return {
    ...prev,
    saveData,
    dirty: !matchesFile(prev, saveData),
    undo: [...(prev.undo ?? []), prev.saveData].slice(-HISTORY_LIMIT),
    redo: [],
  };
}

/** The content with the last edit put back, if there is one. */
export function withUndo(prev: ContentType): ContentType {
  const undo = prev.undo ?? [];
  const previous = undo[undo.length - 1];
  if (!prev.format || !prev.saveData || previous === undefined) return prev;
  return {
    ...prev,
    saveData: previous,
    dirty: !matchesFile(prev, previous),
    undo: undo.slice(0, -1),
    redo: [prev.saveData, ...(prev.redo ?? [])].slice(0, HISTORY_LIMIT),
  };
}

/** The content with the last undone edit applied again, if there is one. */
export function withRedo(prev: ContentType): ContentType {
  const redo = prev.redo ?? [];
  const next = redo[0];
  if (!prev.format || !prev.saveData || next === undefined) return prev;
  return {
    ...prev,
    saveData: next,
    dirty: !matchesFile(prev, next),
    undo: [...(prev.undo ?? []), prev.saveData].slice(-HISTORY_LIMIT),
    redo: redo.slice(1),
  };
}

export const canUndo = (prev: ContentType) => (prev.undo?.length ?? 0) > 0;
export const canRedo = (prev: ContentType) => (prev.redo?.length ?? 0) > 0;

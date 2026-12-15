import { describe, expect, it } from 'vitest';
import { canRedo, canUndo, HISTORY_LIMIT, withRedo, withSave, withUndo } from './saveHistory';
import type { ContentType } from '../context/ContentContext';
import type { SaveFormat } from '../formats';

/** A format whose saves are simply {v: number}, equal when the value is. */
const format = { id: 'test', sameData: (a: { v: number }, b: { v: number }) => a.v === b.v } as unknown as SaveFormat;

const opened = (v = 0): ContentType => ({
  format,
  saveData: { v },
  originSaveData: { v },
  dirty: false,
  undo: [],
  redo: [],
});

const edit = (content: ContentType, v: number) => withSave(content, { v });

describe('save history', () => {
  it('keeps the previous save so an edit can be put back', () => {
    const first = edit(opened(), 1);
    expect(first.dirty).toBe(true);
    expect(canUndo(first)).toBe(true);
    expect(canRedo(first)).toBe(false);

    const undone = withUndo(first);
    expect(undone.saveData).toEqual({ v: 0 });
    expect(undone.dirty).toBe(false); // back to the file's own value
    expect(canUndo(undone)).toBe(false);
    expect(canRedo(undone)).toBe(true);
  });

  it('redoes an undone edit', () => {
    const redone = withRedo(withUndo(edit(opened(), 7)));
    expect(redone.saveData).toEqual({ v: 7 });
    expect(redone.dirty).toBe(true);
    expect(canRedo(redone)).toBe(false);
  });

  it('drops the redo stack once a new edit is made', () => {
    const content = edit(withUndo(edit(opened(), 1)), 2);
    expect(canRedo(content)).toBe(false);
    // The undone edit is gone from the history; only the file's own version is behind it.
    expect(content.undo?.map((save) => save.v)).toEqual([0]);
  });

  it('stays unsaved while the value still differs from the file', () => {
    const content = withUndo(edit(edit(opened(), 1), 2));
    expect(content.saveData).toEqual({ v: 1 });
    expect(content.dirty).toBe(true);
  });

  it('does nothing when there is nothing to undo or redo', () => {
    const content = opened();
    expect(withUndo(content)).toBe(content);
    expect(withRedo(content)).toBe(content);
    // Setting the same save again isn't an edit.
    expect(withSave(content, content.saveData)).toBe(content);
  });

  it('keeps the history bounded', () => {
    let content = opened();
    for (let i = 1; i <= HISTORY_LIMIT + 10; i++) content = edit(content, i);
    expect(content.undo).toHaveLength(HISTORY_LIMIT);
    expect(content.undo?.[HISTORY_LIMIT - 1]).toEqual({ v: HISTORY_LIMIT + 9 });
  });

  it('still works for formats without a sameData check', () => {
    const plain = { ...opened(), format: { id: 'plain' } as unknown as SaveFormat };
    const saved = withSave(plain, { v: 1 });
    expect(saved.dirty).toBe(true);
    expect(withUndo(saved).dirty).toBe(true);
  });
});

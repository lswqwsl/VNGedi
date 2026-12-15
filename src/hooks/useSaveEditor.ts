import { useCallback } from 'react';
import { useContent } from '../context/ContentContext';
import { SaveEditor, SaveFormat } from '../formats';
import { withSave } from './saveHistory';

export { canRedo, canUndo, HISTORY_LIMIT } from './saveHistory';

/**
 * The open save (current, as loaded, and previous) plus its format's editor.
 * `update` applies an editor setter to the current save.
 */
export const useSaveEditor = () => {
  const { content, setContent } = useContent();
  const editor = content.format?.editor;

  const apply = useCallback(
    (change: (save: any, format: SaveFormat) => any) =>
      setContent((prev) => (prev.format && prev.saveData ? withSave(prev, change(prev.saveData, prev.format)) : prev)),
    [setContent],
  );

  /** Applies any save -> save change (e.g. the Advanced tree's setValue), keeping the old one for undo. */
  const updateSave = useCallback((change: (save: any) => any) => apply((save) => change(save)), [apply]);

  const update = useCallback(
    (change: (editor: SaveEditor, save: any) => any) => apply((save, format) => change(format.editor, save)),
    [apply],
  );

  return {
    format: content.format,
    tree: content.format?.tree,
    editor,
    save: content.saveData,
    origin: content.originSaveData,
    old: content.oldSaveData,
    database: content.database,
    update,
    updateSave,
  };
};

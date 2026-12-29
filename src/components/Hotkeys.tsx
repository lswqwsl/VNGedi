import React, { ReactNode, useEffect, useRef } from 'react';
import { useFileUpload, useReload, useSave } from '../hooks/useActions';
import { useRedo, useUndo } from '../hooks/useHistory';
import { isNotesDialogOpen } from '../utils/dialogs';

/** A text-entry field keeps its own undo (Ctrl+Z); checkboxes/radios use the save's undo. */
const inTextField = () => {
  const element = document.activeElement;
  if (element instanceof HTMLTextAreaElement) return true;
  if (element instanceof HTMLInputElement) {
    const type = element.type.toLowerCase();
    return type !== 'checkbox' && type !== 'radio' && type !== 'button' && type !== 'submit';
  }
  return element instanceof HTMLElement && element.isContentEditable;
};

const Hotkeys: React.FC<{ children: ReactNode }> = ({ children }) => {
  const uploadFile = useFileUpload();
  const reload = useReload();
  const save = useSave();
  const undo = useUndo();
  const redo = useRedo();

  const actionsRef = useRef({ uploadFile, reload, save, undo, redo });
  actionsRef.current = { uploadFile, reload, save, undo, redo };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isNotesDialogOpen()) return;
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      const actions = actionsRef.current;

      if (key === 'o' && !event.shiftKey) {
        event.preventDefault();
        actions.uploadFile();
      } else if (key === 'r' && !event.shiftKey) {
        event.preventDefault();
        actions.reload();
      } else if (key === 's' && !event.shiftKey) {
        event.preventDefault();
        actions.save();
      } else if (key === 'z') {
        if (inTextField()) return;
        event.preventDefault();
        if (event.shiftKey) actions.redo();
        else actions.undo();
      } else if (key === 'y' && !event.shiftKey) {
        if (inTextField()) return;
        event.preventDefault();
        actions.redo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return <>{children}</>;
};

export default Hotkeys;

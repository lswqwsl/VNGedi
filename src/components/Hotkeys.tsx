import React, { ReactNode } from 'react';
import { configure, HotKeys, KeyMap } from 'react-hotkeys';
import { useFileUpload, useReload, useSave } from '../hooks/useActions';
import { useRedo, useUndo } from '../hooks/useHistory';

// Shortcuts also work while typing in a field: edits are committed as they
// are typed, so Ctrl+S from an input saves the value being edited.
configure({ ignoreTags: [] });

const keyMap: KeyMap = {
  UPLOAD_FILE: 'ctrl+o',
  RELOAD: 'ctrl+r',
  SAVE: 'ctrl+s',
  UNDO: 'ctrl+z',
  REDO: 'ctrl+shift+z',
  REDO_ALT: 'ctrl+y',
};

/** A field being typed in keeps its own undo (Ctrl+Z); the save's is for the page. */
const inTextField = () => {
  const element = document.activeElement;
  return (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement ||
    (element instanceof HTMLElement && element.isContentEditable)
  );
};

const Hotkeys: React.FC<{ children: ReactNode }> = ({ children }) => {
  const uploadFile = useFileUpload();
  const reload = useReload();
  const save = useSave();
  const undo = useUndo();
  const redo = useRedo();

  const handlers = {
    UPLOAD_FILE: (event?: KeyboardEvent) => {
      event?.preventDefault();
      uploadFile();
    },
    RELOAD: (event?: KeyboardEvent) => {
      event?.preventDefault();
      reload();
    },
    SAVE: (event?: KeyboardEvent) => {
      event?.preventDefault();
      save();
    },
    UNDO: (event?: KeyboardEvent) => {
      if (inTextField()) return;
      event?.preventDefault();
      undo();
    },
    REDO: (event?: KeyboardEvent) => {
      if (inTextField()) return;
      event?.preventDefault();
      redo();
    },
    REDO_ALT: (event?: KeyboardEvent) => {
      if (inTextField()) return;
      event?.preventDefault();
      redo();
    },
  };

  return (
    <HotKeys keyMap={keyMap} handlers={handlers}>
      {children}
    </HotKeys>
  );
};

export default Hotkeys;

import React, { createContext, useState, ReactNode } from 'react';
import { GameDatabase, RelatedFile, SaveFormat } from '../formats';
import { SaveCodeEncoding } from '../utils/saveCode';

export interface ContentType {
  /** Format of the open file; its `editor` reads/writes the save data below. */
  format?: SaveFormat;
  /** Current, edited save. */
  saveData?: any;
  /** Save as loaded from disk (for "GAP" comparisons and reload). */
  originSaveData?: any;
  /** Previously loaded save of the same game (for "Old" columns). */
  oldSaveData?: any;
  /** Format-specific details needed to write the file back. */
  saveMeta?: unknown;
  /** True when saveData has edits that are not written to the file yet. */
  dirty?: boolean;
  /** Earlier versions of saveData, most recent last (Ctrl+Z). */
  undo?: any[];
  /** Versions undone since the last edit (Ctrl+Y). */
  redo?: any[];
  database?: GameDatabase;
  filePath?: string;
  fileName?: string;
  gameName?: string;
  /**
   * "size:modified time" of the file when it was last read or written here, so a
   * write by the game itself can be told apart from our own (see useExternalChange).
   */
  fileStamp?: string;
  /** Incremented on every open or reload so pages discard stale references even for the same path. */
  loadVersion?: number;
  /** Other files of this game that can be opened from here (Ren'Py's persistent). */
  related?: RelatedFile[];
  /** Non-empty when round-trip verification failed: blocks overwriting the original file. */
  readOnlyReason?: string;
  /** Present when opened from a pasted save code string instead of a disk file. */
  saveCode?: { encoding: SaveCodeEncoding; isSugarCube: boolean };
}

interface ContentContextType {
  content: ContentType;
  setContent: React.Dispatch<React.SetStateAction<ContentType>>;
}

const ContentContext = createContext<ContentContextType | undefined>(undefined);

const ContentProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [content, setContent] = useState<ContentType>({});

  return (
    <ContentContext.Provider value={{ content, setContent }}>
      {children}
    </ContentContext.Provider>
  );
};

const useContent = (): ContentContextType => {
  const context = React.useContext(ContentContext);
  if (context === undefined) {
    throw new Error('useContent must be used within a ContentProvider');
  }
  return context;
};

export { ContentProvider, useContent };

import { useCallback } from 'react';
import { useContent } from '../context/ContentContext';
import { withRedo, withUndo } from './saveHistory';

/** Puts the last edit back (Ctrl+Z); see saveHistory.ts. */
export const useUndo = () => {
  const { setContent } = useContent();
  return useCallback(() => setContent(withUndo), [setContent]);
};

/** Applies the last undone edit again (Ctrl+Y / Ctrl+Shift+Z). */
export const useRedo = () => {
  const { setContent } = useContent();
  return useCallback(() => setContent(withRedo), [setContent]);
};

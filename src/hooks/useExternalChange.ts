import { useCallback, useEffect, useRef, useState } from 'react';
import { toast, ToastOptions } from 'react-toastify';
import { useContent } from '../context/ContentContext';
import { diskState, fileStamp, FileStamp } from '../utils/externalChange';
import { isSaveInFlight, useReloadFromDisk } from './useActions';

const toastOptions: ToastOptions = {
  position: 'bottom-right',
  hideProgressBar: true,
  closeOnClick: true,
  pauseOnHover: true,
  draggable: true,
};
const reloadNotify = (text: string) => toast.info(text, { ...toastOptions, autoClose: 3000 });
const errorNotify = (text: string) => toast.error(text, { ...toastOptions, autoClose: 4000 });
const warnNotify = (text: string) => toast.warn(text, { ...toastOptions, autoClose: 6000 });

/**
 * How often the open file is looked at, in milliseconds — one `stat` call, which
 * reads the file's metadata and never its contents. Slow enough to be free, and
 * the moment that matters (coming back from the game) is caught by the focus
 * listener instead, so waiting five seconds costs the user nothing.
 */
const POLL_MS = 5000;

export interface ExternalChangeState {
  /** The game wrote the file while this one has unsaved edits: the values on screen are stale. */
  waiting: boolean;
  /** Throw the edits away and take what is on disk. */
  reload: () => void;
  /** Keep the edits (and overwrite the game's file on the next save, after asking again). */
  keepMine: () => void;
}

/**
 * Watches the open save for writes made by something else — the game saving over
 * it while it is open here. Without this the page keeps showing the values it
 * read hours ago, and saving them silently undoes that playing session.
 *
 * Nothing of the user's is lost when there are no unsaved edits, so the file is
 * simply read again; with unsaved edits the change is only reported, and the
 * save action asks once more before overwriting.
 */
export const useExternalChange = (): ExternalChangeState => {
  const { content } = useContent();
  const reloadFromDisk = useReloadFromDisk();
  const [waiting, setWaiting] = useState(false);
  const latest = useRef(content);
  latest.current = content;
  /** A change the user chose to keep their edits over; asked about again on save, not every five seconds. */
  const dismissed = useRef<FileStamp | null>(null);
  const reported = useRef<FileStamp | null>(null);
  const busy = useRef(false);
  /** Whether the file has ever been readable, so a broken check can be reported once instead of silently doing nothing. */
  const readable = useRef(false);
  const warned = useRef(false);
  const opened = useRef({ path: '', at: Date.now() });

  // A new baseline (opened, saved, reloaded) starts from a clean slate.
  useEffect(() => {
    dismissed.current = null;
    reported.current = null;
    setWaiting(false);
  }, [content.filePath, content.fileStamp]);

  useEffect(() => {
    if (content.filePath !== opened.current.path) {
      opened.current = { path: content.filePath ?? '', at: Date.now() };
      readable.current = false;
      warned.current = false;
    }
  }, [content.filePath]);

  const clear = useCallback(() => {
    reported.current = null;
    setWaiting(false);
  }, []);

  useEffect(() => {
    const { filePath, format, fileStamp: known } = content;
    if (!filePath || !format || !known) return;
    let stopped = false;

    const check = async () => {
      if (stopped || busy.current || isSaveInFlight(filePath)) return;
      const current = await fileStamp(filePath);
      if (stopped || latest.current.filePath !== filePath || isSaveInFlight(filePath)) return;
      if (current === null) {
        // Gone, locked, or no permission to look: say so once, after a while,
        // rather than quietly never noticing the game's own saves.
        if (!readable.current && !warned.current && Date.now() - opened.current.at > 10_000) {
          warned.current = true;
          warnNotify('读不到这个存档的修改时间，所以无法发现游戏对它的改动。文件被删除/占用时也会这样。');
        }
        return;
      }
      readable.current = true;
      const state = diskState(latest.current.fileStamp, current);
      if (state !== 'changed') {
        if (state === 'same') clear();
        return;
      }
      // Unsaved edits: report, don't touch them.
      if (latest.current.dirty) {
        if (dismissed.current !== current) {
          reported.current = current;
          setWaiting(true);
        }
        return;
      }
      busy.current = true;
      try {
        const applied = await reloadFromDisk(filePath, format, {
          onlyIfClean: true,
          isCurrent: () => ({ sameFile: latest.current.filePath === filePath, dirty: !!latest.current.dirty }),
        });
        if (applied) {
          reloadNotify('磁盘上的存档变了（游戏里存的档？），已经自动刷新成最新的数值。');
          clear();
        }
      } catch {
        // Half-written by the game, or locked for a moment: the next check tries again.
      } finally {
        busy.current = false;
      }
    };

    const tick = () => {
      // A background window costs nothing: the check runs when it comes back.
      if (document.hidden) return;
      void check();
    };
    const onShow = () => {
      if (!document.hidden) void check();
    };
    const timer = window.setInterval(tick, POLL_MS);
    // Coming back from the game is the moment that matters, and it is free to
    // look right then — no need to poll often while the window sits in front.
    window.addEventListener('focus', onShow);
    document.addEventListener('visibilitychange', onShow);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', onShow);
      document.removeEventListener('visibilitychange', onShow);
    };
    // Only the file itself matters here: edits (content.dirty) are read through
    // `latest`, so typing does not restart the watch.
  }, [content.filePath, content.format, content.fileStamp, clear, reloadFromDisk]);

  const reload = useCallback(() => {
    const { filePath, format } = latest.current;
    dismissed.current = null;
    clear();
    if (!filePath || !format || busy.current) return;
    busy.current = true;
    void reloadFromDisk(filePath, format)
      .catch((error) => errorNotify(`重新载入存档时出错！\n${error}`))
      .finally(() => {
        busy.current = false;
      });
  }, [clear, reloadFromDisk]);

  const keepMine = useCallback(() => {
    dismissed.current = reported.current;
    clear();
  }, [clear]);

  return { waiting, reload, keepMine };
};

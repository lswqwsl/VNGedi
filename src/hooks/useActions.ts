import { useCallback } from 'react';
import { toast, ToastOptions } from 'react-toastify';
import { confirm } from '@tauri-apps/plugin-dialog';
import { useContent } from '../context/ContentContext';
import { detectFormat, notASaveReason, saveFileFilters, SaveFormat, supportedExtensionsText } from '../formats';
import { PasswordRequiredError } from '../formats/json/es3crypto';
import { detectGameFolder, findGamePassword, findGamePasswordQuick, findGamePasswordThorough } from '../formats/json/gameScan';
import { askPassword, showProgress } from '../utils/dialogs';
import { backupBeforeWrite } from '../utils/backup';
import { fileStamp } from '../utils/externalChange';
import { restoreBackup, selectFile, selectFolder, selectSaveFile } from '../utils/fileUtils';
import { fileNameFromPath } from '../utils/path';
import { rememberRecentFile } from '../utils/recentFiles';
import { decodeSaveCode, encodeSaveCode, SAVE_CODE_LABELS } from '../utils/saveCode';
import { jsonFormat } from '../formats/json';
import { parseJsonSave, serializeJsonSave } from '../formats/json/save';
import { sugarcubeFormat } from '../formats/sugarcube';
import { parseSugarCubeSave, serializeSugarCubeSave } from '../formats/sugarcube/save';
import { clearRemembered } from './useRemembered';

const toastOptions: ToastOptions = {
  position: 'bottom-right',
  hideProgressBar: true,
  closeOnClick: true,
  pauseOnHover: true,
  draggable: true,
};
const successNotify = (text: string) => toast.success(text, { ...toastOptions, autoClose: 1000 });
const errorNotify = (text: string) => toast.error(text, { ...toastOptions, autoClose: 4000 });
const warningNotify = (text: string) => toast.warn(text, { ...toastOptions, autoClose: 4000 });

/** Monotonic generation counter to drop stale async open/reload results. */
let activeLoadId = 0;
/** Paths currently being written by `useSave`, so `useExternalChange` ignores our own writes. */
const inFlightSaves = new Set<string>();
export const isSaveInFlight = (filePath: string | undefined): boolean => !!filePath && inFlightSaves.has(filePath);

/**
 * Whether a newly opened save is of the same game as the one before it, close
 * enough to compare against ("Different from old save", "Old"/"GAP" columns):
 * the same format too, not just a matching `gameName` — that's only a guess
 * from the file's path, so two different games (or formats) can land on the
 * same name (e.g. two unrelated saves picked from the same folder); comparing
 * across formats crashes a page outright, since each format's functions
 * assume their own save shape, not just wrong-looking values within one format.
 */
export function sameGameAs(format: SaveFormat, gameName: string, prevFormat: SaveFormat | undefined, prevGameName: string | undefined): boolean {
  return format === prevFormat && gameName === prevGameName;
}

async function formatFor(filePath: string): Promise<SaveFormat> {
  const format = await detectFormat(filePath);
  if (!format) {
    const reason = notASaveReason(filePath);
    if (reason) throw new Error(reason);
    throw new Error(`文件类型不正确！请上传 ${supportedExtensionsText()} 格式的文件。`);
  }
  return format;
}

/** Runs a password search under a progress dialog with a Stop button; returns the password found, if any. */
async function runScan(
  message: string,
  scan: (progress: { signal: AbortSignal; onProgress: (progress: { tried: number; file: string; total?: number }) => void }) => Promise<string | null>,
  { silent = false } = {},
): Promise<string | undefined> {
  const progress = showProgress('正在查找密码', '停止', message);
  try {
    const found = await scan({
      signal: progress.signal,
      onProgress: ({ tried, file, total }) =>
        progress.update(`正在查找密码… ${total ? `${Math.floor((tried / total) * 100)}%` : `已试过 ${tried.toLocaleString('zh-CN')} 个候选`}（${file}）。`),
    });
    if (found !== null) successNotify('已找到密码！');
    else if (!silent && !progress.signal.aborted) errorNotify('这些文件里没有密码。如果你知道密码，请手动输入。');
    return found ?? undefined;
  } finally {
    progress.close();
  }
}

/**
 * The fast pass alone (single constants): reads `folder`'s game files once,
 * keeping what it read so a later, slower `thoroughScan` doesn't read them
 * again. Quiet when it finds nothing, since the password dialog explains that.
 */
async function quickScan(savePath: string, folder: string) {
  const progress = showProgress('正在查找密码', '停止', '正在游戏文件中查找密码…');
  try {
    const result = await findGamePasswordQuick(savePath, folder, {
      signal: progress.signal,
      onProgress: ({ tried, file }) => progress.update(`正在查找密码… 已试过 ${tried.toLocaleString('zh-CN')} 个候选（${file}）。`),
    });
    if (result.password !== null) successNotify('已找到密码！');
    return result;
  } finally {
    progress.close();
  }
}

/** The slow pass (combinations of two constants) with what a prior `quickScan` read; no file access, so it's not redone. */
const thoroughScan = (save: Uint8Array, pieces: string[]) => runScan('正在游戏的常量中查找密码…', (progress) => findGamePasswordThorough(save, pieces, progress));

/** Both passes in one folder the user picked (nothing read yet to reuse). */
const folderScan = (savePath: string, folder: string) => runScan('正在游戏文件中查找密码…', (progress) => findGamePassword(savePath, folder, progress));

/** Reads a save; for one protected by a password the app can't find itself, asks for it until it fits or the user cancels. */
async function readAskingPassword(format: SaveFormat, filePath: string) {
  let password: string | undefined;
  // The game's folder, when the save sits inside it: found once, then reused
  // so the user isn't asked to pick it again (nor asked at all, the first time).
  let detectedFolder: string | undefined | null;
  let autoScanned = false;
  // What the quick pass already read, for "Search more thoroughly…" to reuse instead of reading the files again.
  let quickSave: Uint8Array | undefined;
  let quickPieces: string[] | undefined;

  for (;;) {
    try {
      return await format.read(filePath, { password });
    } catch (error) {
      if (!(error instanceof PasswordRequiredError)) throw error;

      if (detectedFolder === undefined) detectedFolder = await detectGameFolder(filePath);
      if (detectedFolder && !autoScanned) {
        autoScanned = true;
        // Runs right away, with its own progress dialog (Stop to type the password instead); no folder to pick.
        const quick = await quickScan(filePath, detectedFolder);
        quickSave = quick.save;
        quickPieces = quick.pieces;
        if (quick.password !== null) {
          password = quick.password;
          continue;
        }
      }

      const answer = await askPassword({
        title: '需要密码',
        message: detectedFolder
          ? `${error.message} 已在游戏自身的文件里找过，但没有找到。请输入密码，或让程序在游戏文件中更彻底地搜索。`
          : `${error.message} 请输入密码以打开 ${fileNameFromPath(filePath)}，也可以让程序在游戏文件里查找。`,
        okLabel: '打开',
        cancelLabel: '取消',
        extraLabel: detectedFolder ? '更彻底地搜索…' : '在游戏文件中查找…',
      });
      if (answer === null) throw new Error('未打开存档：它需要密码。');
      if (!('extra' in answer)) {
        password = answer.password;
      } else if (detectedFolder && quickSave && quickPieces) {
        password = await thoroughScan(quickSave, quickPieces);
      } else {
        const folder = detectedFolder ?? (await selectFolder());
        password = folder ? await folderScan(filePath, folder) : undefined;
      }
    }
  }
}

/**
 * Reads and decodes a save. Editors never mutate a save (setters return a new
 * one), so the loaded data can serve as both the editable save and the origin.
 */
async function readSave(format: SaveFormat, filePath: string) {
  // Stat BEFORE reading so a write happening while we read is detected on the next poll
  // instead of silently masked by pairing stale contents with the newer stamp.
  const stamp = await fileStamp(filePath);
  const { data, meta } = await readAskingPassword(format, filePath);
  let readOnlyReason: string | undefined;
  if (format.roundTripCheck) {
    try {
      const issue = await format.roundTripCheck({ data, meta });
      if (issue) {
        readOnlyReason = issue;
        warningNotify(`已开启只读保护，避免写坏原存档：${issue}`);
      }
    } catch (error) {
      readOnlyReason = `往返校验异常：${error instanceof Error ? error.message : String(error)}`;
      warningNotify(`已开启只读保护，避免写坏原存档：${readOnlyReason}`);
    }
  }
  return { saveData: data, originSaveData: data, saveMeta: meta, dirty: false, fileStamp: stamp ?? undefined, readOnlyReason, saveCode: undefined };
}

/** Asks before throwing away unsaved edits; true when it's fine to continue. */
export async function confirmDiscard(dirty: boolean | undefined, action: string): Promise<boolean> {
  if (!dirty) return true;
  return confirm(`你有未保存的修改。仍要${action}并放弃这些修改吗？`, {
    title: '未保存的修改',
    kind: 'warning',
    okLabel: '放弃修改',
    cancelLabel: '取消',
  });
}

/** Opens a save by path (file dialog, drag & drop, ...), asking first if there are unsaved edits. */
export const useOpenPath = () => {
  const { content, setContent } = useContent();

  return useCallback(async (filePath: string, { alreadyConfirmed = false } = {}) => {
    if (!alreadyConfirmed && !(await confirmDiscard(content.dirty, '打开其他文件'))) return;
    const loadId = ++activeLoadId;
    try {
      const format = await formatFor(filePath);
      if (loadId !== activeLoadId) return;
      const loaded = await readSave(format, filePath);
      if (loadId !== activeLoadId) return;
      const { database, warnings } = await format.loadDatabase(filePath);
      if (loadId !== activeLoadId) return;
      warnings.forEach(warningNotify);
      // A file of the same game worth opening from here (a Ren'Py gallery's
      // unlocks live in "persistent"); a failed lookup just leaves it out.
      const related = format.related ? await format.related(filePath).catch(() => []) : [];
      if (loadId !== activeLoadId) return;

      let gameName = format.gameName(filePath);
      if (!gameName) {
        warningNotify('无法从文件路径判断游戏名称。');
        gameName = '未知游戏';
      }

      rememberRecentFile(filePath);
      // A page's remembered state (search, selection, expanded nodes...) is node references into the
      // previous file's own tree; applied to this one, they can be meaningless or outright crash a page.
      clearRemembered();

      setContent((prev) => ({
        ...prev,
        ...loaded,
        oldSaveData: sameGameAs(format, gameName, prev.format, prev.gameName) ? prev.originSaveData : undefined,
        format,
        database,
        related,
        filePath,
        fileName: fileNameFromPath(filePath),
        gameName,
        loadVersion: (prev.loadVersion ?? 0) + 1,
        undo: [],
        redo: [],
      }));
    } catch (error) {
      if (loadId === activeLoadId) errorNotify(`处理文件时出错！\n${error}`);
    }
  }, [content.dirty, setContent]);
};

export const useFileUpload = () => {
  const { content } = useContent();
  const openPath = useOpenPath();

  return useCallback(async () => {
    // Ask before the dialog so cancelling doesn't need a second prompt.
    if (!(await confirmDiscard(content.dirty, '打开其他文件'))) return;
    const filePath = await selectFile(saveFileFilters());
    if (filePath) {
      await openPath(filePath, { alreadyConfirmed: true });
    }
  }, [content.dirty, openPath]);
};

/**
 * Reads the open file again and swaps it in without asking about unsaved edits —
 * the caller has already decided (the game rewrote the file, or the user said so).
 * Returns true if the reloaded state was actually applied.
 */
export const useReloadFromDisk = () => {
  const { setContent } = useContent();

  return useCallback(
    async (
      filePath: string,
      format: SaveFormat,
      { onlyIfClean = false, isCurrent }: { onlyIfClean?: boolean; isCurrent?: () => { sameFile: boolean; dirty: boolean } } = {},
    ): Promise<boolean> => {
      // Snapshot the active user load ID instead of bumping it, so a background
      // auto-reload never cancels an in-flight `useOpenPath` for another file.
      const loadId = activeLoadId;
      const loaded = await readSave(format, filePath);
      if (loadId !== activeLoadId) return false;
      if (isCurrent) {
        const snap = isCurrent();
        if (!snap.sameFile || (onlyIfClean && snap.dirty)) return false;
      }
      setContent((prev) => {
        if (prev.filePath !== filePath) return prev;
        if (onlyIfClean && prev.dirty) return prev;
        return {
          ...prev,
          ...loaded,
          oldSaveData: prev.originSaveData,
          loadVersion: (prev.loadVersion ?? 0) + 1,
          undo: [],
          redo: [],
        };
      });
      return true;
    },
    [setContent],
  );
};

export const useReload = () => {
  const { content, setContent } = useContent();

  return useCallback(async () => {
    const filePath = content.filePath;
    if (!filePath) return;
    if (!(await confirmDiscard(content.dirty, '重新载入'))) return;
    const loadId = ++activeLoadId;
    try {
      const loaded = await readSave(content.format ?? (await formatFor(filePath)), filePath);
      if (loadId !== activeLoadId) return;
      setContent((prev) => {
        if (prev.filePath !== filePath) return prev;
        return {
          ...prev,
          ...loaded,
          oldSaveData: prev.originSaveData,
          loadVersion: (prev.loadVersion ?? 0) + 1,
          undo: [],
          redo: [],
        };
      });
      successNotify('文件已重新载入！');
    } catch (error) {
      if (loadId === activeLoadId) errorNotify(`重新载入存档时出错！\n${error}`);
    }
  }, [content.filePath, content.format, content.dirty, setContent]);
};

export const useSave = () => {
  const { content, setContent } = useContent();

  return useCallback(async () => {
    const { filePath, format, saveData, saveMeta, readOnlyReason } = content;
    if (!filePath || !format || !saveData) return;
    if (readOnlyReason) {
      errorNotify(`只读保护中，禁止直接覆盖原文件（可用「另存为」导出副本）：${readOnlyReason}`);
      return;
    }
    if (inFlightSaves.has(filePath)) return;
    inFlightSaves.add(filePath);
    try {
      // The game may have saved the same file while this one was open; writing
      // now would throw its progress away, so say so once, plainly.
      const onDisk = await fileStamp(filePath);
      if (onDisk && content.fileStamp && onDisk !== content.fileStamp) {
        const overwrite = await confirm(
          '这个存档在你打开之后又被写过一次（大概是你在游戏里存的档）。现在保存会用这里的内容覆盖它 —— 覆盖前的那一份会自动备份成 .bak。要继续吗？',
          { title: '覆盖游戏刚存的存档？', kind: 'warning', okLabel: '覆盖它', cancelLabel: '取消' },
        );
        if (!overwrite) return;
      }
      // The copy is made before the write, so even a half-written file can be recovered.
      const backup = await backupBeforeWrite(filePath);
      if (backup.failed) {
        const proceed = await confirm(
          `保存前无法备份原文件（${backup.failed}${backup.error ? `：${backup.error}` : ''}）。仍要直接覆盖原存档吗？`,
          { title: '备份失败', kind: 'warning', okLabel: '仍要覆盖', cancelLabel: '取消' },
        );
        if (!proceed) return;
      }
      await format.write(filePath, { data: saveData, meta: saveMeta });
      const stamp = await fileStamp(filePath);
      // The written data is the new baseline; edits made while writing stay unsaved.
      // Only update state if the same file is still open.
      setContent((prev) => {
        if (prev.filePath !== filePath) return prev;
        return {
          ...prev,
          originSaveData: saveData,
          fileStamp: stamp ?? prev.fileStamp,
          dirty: prev.saveData !== saveData,
        };
      });
      const copy = backup.created[0] ? `（${fileNameFromPath(backup.created[0])} 是覆盖前的原文件）` : '';
      successNotify(`文件已保存！${copy}`);
    } catch (error) {
      errorNotify(`保存文件时出错！\n${error}`);
    } finally {
      inFlightSaves.delete(filePath);
    }
  }, [content, setContent]);
};

/** Saves the open save to a new path chosen by the user. */
export const useSaveAs = () => {
  const { content, setContent } = useContent();

  return useCallback(async () => {
    const { format, saveData, saveMeta, filePath } = content;
    if (!format || !saveData) return;
    const filters = format.extensions.length > 0
      ? [{ name: format.label, extensions: [...format.extensions] }, { name: '所有文件', extensions: ['*'] }]
      : [{ name: '所有文件', extensions: ['*'] }];
    const targetPath = await selectSaveFile(filePath, filters);
    if (!targetPath) return;
    if (inFlightSaves.has(targetPath)) return;
    inFlightSaves.add(targetPath);
    try {
      // Best-effort backup if overwriting an existing file at the destination.
      await backupBeforeWrite(targetPath);
      await format.write(targetPath, { data: saveData, meta: saveMeta });
      const stamp = await fileStamp(targetPath);
      const nextGameName = format.gameName(targetPath) ?? undefined;
      rememberRecentFile(targetPath);
      setContent((prev) => {
        if (prev.format !== format || prev.filePath !== filePath) return prev;
        return {
          ...prev,
          filePath: targetPath,
          fileName: fileNameFromPath(targetPath),
          gameName: nextGameName ?? prev.gameName,
          originSaveData: saveData,
          fileStamp: stamp ?? prev.fileStamp,
          dirty: prev.saveData !== saveData,
          saveCode: undefined,
        };
      });
      successNotify(`已另存为 ${fileNameFromPath(targetPath)}！`);
    } catch (error) {
      errorNotify(`另存为失败！\n${error}`);
    } finally {
      inFlightSaves.delete(targetPath);
    }
  }, [content, setContent]);
};

/** Opens a second save of the same format and compares it against the current one. */
export const useCompareWithFile = () => {
  const { content, setContent } = useContent();

  return useCallback(async () => {
    const { format, filePath, loadVersion } = content;
    if (!format) return;
    const otherPath = await selectFile(saveFileFilters());
    if (!otherPath) return;
    try {
      const otherFormat = await formatFor(otherPath);
      if (otherFormat.id !== format.id) {
        errorNotify(`格式不一致：当前是 ${format.label}，所选文件是 ${otherFormat.label}。`);
        return;
      }
      const { data } = await readAskingPassword(otherFormat, otherPath);
      setContent((prev) => {
        if (prev.filePath !== filePath || prev.loadVersion !== loadVersion || prev.format?.id !== format.id) return prev;
        return { ...prev, oldSaveData: data };
      });
      successNotify(`已载入对比存档：${fileNameFromPath(otherPath)}`);
    } catch (error) {
      errorNotify(`读取对比存档失败！\n${error}`);
    }
  }, [content.format, content.filePath, content.loadVersion, setContent]);
};

/** Restores a backup file over the open save and reloads it. */
export const useRestoreBackup = () => {
  const { content, setContent } = useContent();

  return useCallback(async (backupPath: string, label: string) => {
    const { filePath, format } = content;
    if (!filePath || !format) return;
    if (inFlightSaves.has(filePath)) return;
    const ok = await confirm(
      `确定要用「${label}」覆盖当前存档吗？恢复前会自动为当前文件再留一份历史快照。`,
      { title: '恢复备份', kind: 'warning', okLabel: '立即恢复', cancelLabel: '取消' },
    );
    if (!ok) return;
    if (inFlightSaves.has(filePath)) return;
    const loadId = ++activeLoadId;
    inFlightSaves.add(filePath);
    try {
      await restoreBackup(filePath, backupPath);
      const loaded = await readSave(format, filePath);
      if (loadId !== activeLoadId) return;
      setContent((prev) => {
        if (prev.filePath !== filePath) return prev;
        return {
          ...prev,
          ...loaded,
          oldSaveData: prev.originSaveData,
          loadVersion: (prev.loadVersion ?? 0) + 1,
          undo: [],
          redo: [],
        };
      });
      successNotify('已恢复备份并重新载入！');
    } catch (error) {
      errorNotify(`恢复备份失败！\n${error}`);
    } finally {
      inFlightSaves.delete(filePath);
    }
  }, [content.filePath, content.format, setContent]);
};

/** Decodes a pasted save code string into an in-memory SugarCube or JSON save. */
export const useImportSaveCode = () => {
  const { setContent } = useContent();

  return useCallback((rawCode: string) => {
    const decoded = decodeSaveCode(rawCode);
    const useSugarCube = decoded.isSugarCube && !!decoded.rawSugarCubeText;
    const format: SaveFormat = useSugarCube ? sugarcubeFormat : jsonFormat;
    const data = useSugarCube
      ? parseSugarCubeSave(decoded.rawSugarCubeText!)
      : parseJsonSave(decoded.jsonText);
    ++activeLoadId;
    clearRemembered();
    setContent((prev) => ({
      ...prev,
      format,
      saveData: data,
      originSaveData: data,
      oldSaveData: undefined,
      saveMeta: undefined,
      dirty: false,
      database: { items: null, weapons: null, armors: null, system: null },
      related: [],
      filePath: undefined,
      fileName: `剪贴板存档（${SAVE_CODE_LABELS[decoded.encoding]}）`,
      gameName: '存档码',
      fileStamp: undefined,
      readOnlyReason: undefined,
      saveCode: { encoding: decoded.encoding, isSugarCube: useSugarCube },
      loadVersion: (prev.loadVersion ?? 0) + 1,
      undo: [],
      redo: [],
    }));
    successNotify(`已打开${SAVE_CODE_LABELS[decoded.encoding]}存档码！`);
  }, [setContent]);
};

/** Re-encodes the current in-memory save code and copies it to the clipboard. */
export const useCopySaveCode = () => {
  const { content } = useContent();

  return useCallback(async () => {
    const { saveData, saveCode } = content;
    if (!saveData || !saveCode) return;
    try {
      // `serializeSugarCubeSave` already emits LZString-Base64 text.
      const encoded = saveCode.isSugarCube
        ? serializeSugarCubeSave(saveData)
        : encodeSaveCode(serializeJsonSave(saveData), saveCode.encoding);
      await navigator.clipboard.writeText(encoded);
      successNotify('修改后的存档码已复制到剪贴板！');
    } catch (error) {
      errorNotify(`复制存档码失败！\n${error}`);
    }
  }, [content.saveData, content.saveCode]);
};

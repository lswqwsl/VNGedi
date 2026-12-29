import React, { useEffect, useRef } from 'react';
import { toast } from 'react-toastify';
import { getVersion } from '@tauri-apps/api/app';
import { useContent } from '../context/ContentContext';
import { showNotesDialog } from '../utils/dialogs';
import {
  checkForUpdate,
  errorMessage,
  getCheckOnStartup,
  getSkippedVersion,
  installUpdate,
  skipVersion,
  takeWhatsNew,
  Update,
} from '../utils/updater';
import { UPDATES_ENABLED } from '../config';
import { Actions, ActionButton, UPDATE_PROGRESS_TOAST_ID, UPDATE_TOAST_ID } from './ToastActions';

interface UpdateToastProps {
  update: Update;
  onUpdate: () => void;
  closeToast?: () => void;
}

const UpdateToast: React.FC<UpdateToastProps> = ({ update, onUpdate, closeToast }) => (
  <div>
    <strong>发现新版本 {update.version}</strong>
    <Actions>
      <ActionButton
        $primary
        onClick={() => {
          closeToast?.();
          onUpdate();
        }}
      >
        立即更新
      </ActionButton>
      <ActionButton onClick={closeToast}>以后再说</ActionButton>
      <ActionButton
        title="不再提示这个版本"
        onClick={() => {
          skipVersion(update.version);
          closeToast?.();
        }}
      >
        跳过此版本
      </ActionButton>
    </Actions>
  </div>
);

/** Downloads and installs with a progress toast. */
async function runInstall(update: Update, dirty: boolean | undefined) {
  try {
    await installUpdate(update, dirty, {
      onProgress: (downloaded, total) => {
        const text = `正在下载更新… ${total ? Math.round((downloaded / total) * 100) : 0}%`;
        if (toast.isActive(UPDATE_PROGRESS_TOAST_ID)) toast.update(UPDATE_PROGRESS_TOAST_ID, { render: text });
        else toast.loading(text, { toastId: UPDATE_PROGRESS_TOAST_ID, position: 'top-center' });
      },
      onInstalling: () => {
        if (toast.isActive(UPDATE_PROGRESS_TOAST_ID)) toast.update(UPDATE_PROGRESS_TOAST_ID, { render: '正在安装更新…' });
        else toast.loading('正在安装更新…', { toastId: UPDATE_PROGRESS_TOAST_ID, position: 'top-center' });
      },
    });
  } catch (error) {
    toast.dismiss(UPDATE_PROGRESS_TOAST_ID);
    toast.error(`更新失败：${errorMessage(error)}`, { position: 'top-center', autoClose: 6000 });
  }
}

/** After an update: the new version's release notes, once. */
async function showWhatsNew() {
  const notes = takeWhatsNew(await getVersion());
  if (!notes) return;
  await showNotesDialog({
    title: `${notes.version} 新功能`,
    body: notes.body,
    okLabel: '关闭',
  });
}

/** Looks for a new version and offers it in a toast; quiet when offline, turned off, in dev or skipped. */
async function checkOnStartup(dirty: () => boolean | undefined) {
  if (!UPDATES_ENABLED) return;
  if (import.meta.env.DEV || !getCheckOnStartup()) return;
  const update = await checkForUpdate();
  if (!update || update.version === getSkippedVersion()) return;
  toast.info(
    ({ closeToast }) => <UpdateToast update={update} closeToast={closeToast} onUpdate={() => runInstall(update, dirty())} />,
    { toastId: UPDATE_TOAST_ID, position: 'top-center', autoClose: false, closeOnClick: false, draggable: false },
  );
}

/** Startup: "What's new" after an update, then the update check. */
const UpdateNotifier: React.FC = () => {
  const { content } = useContent();
  const dirty = useRef(content.dirty);
  dirty.current = content.dirty;
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // once per app run (StrictMode runs effects twice in dev)
    started.current = true;
    showWhatsNew()
      .catch((error) => console.warn('Showing release notes failed:', error))
      .then(() => checkOnStartup(() => dirty.current))
      .catch((error) => console.warn('Startup update check failed:', error));
  }, []);

  return null;
};

export default UpdateNotifier;

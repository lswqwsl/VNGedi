import React, { useState, useEffect } from 'react';
import styled from 'styled-components';
import appIcon from '../../src-tauri/icons/icon-64.png';
import { getVersion } from '@tauri-apps/api/app';
import ExternalLink from './ExternalLink';
import { useContent } from '../context/ContentContext';
import { SAVE_FORMATS } from '../formats';
import { checkForUpdate, errorMessage, getCheckOnStartup, installUpdate, setCheckOnStartup } from '../utils/updater';
import { APP_NAME, APP_TAGLINE, LICENSE_NAME, PROJECT_REPO, UPDATES_ENABLED } from '../config';

const LINKS: [string, string][] = [
  ['项目主页', PROJECT_REPO],
  ['反馈问题', `${PROJECT_REPO}/issues`],
  ['更新日志', `${PROJECT_REPO}/releases`],
  [`许可证（${LICENSE_NAME}）`, `${PROJECT_REPO}/blob/main/LICENSE`],
];

const SHORTCUTS: [string[], string][] = [
  [['Ctrl', 'O'], '打开存档文件'],
  [['Ctrl', 'S'], '把修改保存到文件'],
  [['Ctrl', 'R'], '从磁盘重新载入文件（放弃修改）'],
  [['Ctrl', 'Z'], '撤销上一步修改'],
  [['Ctrl', 'Y'], '重做已撤销的修改（Ctrl+Shift+Z 同样可用）'],
  [['Enter'], '表格中：跳到下一行（Shift+Enter 为上一行）；↑ / ↓ 同样可用，数字输入框内除外'],
];

const AboutContainer = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
  max-width: 760px;
  padding: 8px 8px 20px;
  font-size: 14px;
  color: ${({ theme }) => theme.color};
`;

const AppHeader = styled.header`
  display: flex;
  align-items: center;
  gap: 14px;
`;

const AppIcon = styled.img`
  width: 56px;
  height: 56px;
`;

const AppName = styled.h2`
  margin: 0;
  font-size: 22px;
  color: ${({ theme }) => theme.primaryColor};
`;

const VersionTag = styled.span`
  display: inline-block;
  margin-top: 4px;
  padding: 1px 8px;
  border-radius: 10px;
  font-size: 12px;
  border: 1px solid ${({ theme }) => theme.borderColor};
`;

const Card = styled.section`
  padding: 14px 16px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => theme.borderColor};
  background-color: ${({ theme }) => theme.itemBackground};
  p {
    margin: 6px 0;
    line-height: 1.5;
  }
`;

const CardTitle = styled.h3`
  margin: 0 0 8px;
  font-size: 15px;
`;

const FormatList = styled.ul`
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 2px 16px;
  margin: 8px 0;
  padding: 0;
  list-style: none;
  li:nth-child(even) {
    opacity: 0.7;
    font-family: Consolas, Menlo, monospace;
  }
`;

const FormatDetails = styled.details`
  margin: 8px 0;
`;

const FormatSummary = styled.summary`
  width: fit-content;
  cursor: pointer;
  font-weight: 600;
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.primaryColor};
    outline-offset: 3px;
    border-radius: 2px;
  }
`;

const FormatHint = styled.span`
  display: block;
  margin: 2px 0 4px;
  font-size: 12px;
  line-height: 1.4;
  opacity: 0.7;
  max-width: 340px;
`;

const Links = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
`;

const Link = styled(ExternalLink)`
  color: ${({ theme }) => theme.primaryColor};
  text-decoration: none;
  &:hover {
    text-decoration: underline;
  }
`;

const Row = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 16px;
`;

const PrimaryButton = styled.button`
  padding: 8px 18px;
  border: none;
  border-radius: 6px;
  font-size: 14px;
  background-color: ${({ theme }) => theme.selectedBackground};
  color: ${({ theme }) => theme.selectedColor};
  cursor: pointer;
  &:hover:not(:disabled) {
    filter: brightness(1.08);
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.primaryColor};
    outline-offset: 2px;
  }
  &:disabled {
    opacity: 0.6;
    cursor: default;
  }
`;

const CheckLabel = styled.label`
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
`;

const StatusText = styled.p<{ $kind: 'ok' | 'info' | 'error' }>`
  color: ${({ $kind, theme }) => ($kind === 'error' ? '#d9534f' : $kind === 'ok' ? '#28a745' : theme.color)};
`;

const ProgressBarContainer = styled.div`
  width: 100%;
  height: 10px;
  margin: 10px 0 4px;
  border-radius: 5px;
  overflow: hidden;
  background-color: ${({ theme }) => theme.hoverBackground};
  border: 1px solid ${({ theme }) => theme.borderColor};
`;

const ProgressBar = styled.div<{ $width: number }>`
  width: ${({ $width }) => $width}%;
  height: 100%;
  background-color: ${({ theme }) => theme.selectedBackground};
  transition: width 0.3s ease;
`;

const ProgressText = styled.div`
  font-size: 12px;
  opacity: 0.8;
`;

const Shortcuts = styled.table`
  border-collapse: collapse;
  td {
    padding: 3px 16px 3px 0;
  }
`;

const Kbd = styled.kbd`
  padding: 1px 6px;
  border: 1px solid ${({ theme }) => theme.borderColor};
  border-radius: 4px;
  font-size: 12px;
`;

const Notice = styled(Card)`
  background-color: ${({ theme }) => theme.changedBackground};
  border-color: ${({ theme }) => theme.changedBorder};
`;

type UpdateStatus = 'checking' | 'downloading' | 'installing' | null;
type StatusMessage = { kind: 'ok' | 'info' | 'error'; text: string } | null;

const megabytes = (bytes: number) => (bytes / 1024 / 1024).toFixed(2);

const About: React.FC = () => {
  const { content } = useContent();
  const [checkOnStartup, setCheckOnStartupState] = useState(getCheckOnStartup);
  const [version, setVersion] = useState<string>('');
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>(null);
  const [message, setMessage] = useState<StatusMessage>(null);
  const [downloadProgress, setDownloadProgress] = useState<{ downloaded: number; total: number } | null>(null);

  useEffect(() => {
    getVersion().then(setVersion).catch(console.error);
  }, []);

  const checkForUpdates = async () => {
    try {
      setUpdateStatus('checking');
      setMessage(null);
      setDownloadProgress(null);

      const update = await checkForUpdate();
      if (!update) {
        setUpdateStatus(null);
        setMessage({ kind: 'ok', text: `✓ 已是最新版本（检查时间：${new Date().toLocaleTimeString('zh-CN')}）。` });
        return;
      }

      setUpdateStatus(null);
      setMessage({ kind: 'info', text: `有新版本 ${update.version} 可用。` });
      const installed = await installUpdate(update, content.dirty, {
        onProgress: (downloaded, total) => {
          setUpdateStatus('downloading');
          setDownloadProgress({ downloaded, total });
        },
        onInstalling: () => setUpdateStatus('installing'),
      });
      if (!installed) setMessage(null);
    } catch (error) {
      console.error('Update error:', error);
      setMessage({ kind: 'error', text: `检查更新失败：${errorMessage(error) || '未知错误'}` });
      setUpdateStatus(null);
      setDownloadProgress(null);
    }
  };

  const percent = downloadProgress?.total ? Math.round((downloadProgress.downloaded / downloadProgress.total) * 100) : 0;

  return (
    <AboutContainer>
      <AppHeader>
        <AppIcon src={appIcon} alt="" />
        <div>
          <AppName>{APP_NAME}</AppName>
          <VersionTag>{version ? `版本 ${version}` : '版本 …'}</VersionTag>
        </div>
      </AppHeader>

      <Card aria-labelledby="about-app">
        <CardTitle id="about-app">关于</CardTitle>
        <p>
          {APP_NAME} —— {APP_TAGLINE}。
        </p>
        <p>可修改存档中的金币、物品、角色属性、开关、变量，以及存档里任何其他数值：</p>
        <FormatDetails>
          <FormatSummary>支持的格式（{SAVE_FORMATS.length}）</FormatSummary>
          <FormatList aria-label="支持的格式">
            {SAVE_FORMATS.map((format) => (
              <React.Fragment key={format.id}>
                <li>
                  {format.label}
                  {format.hint && <FormatHint>{format.hint}</FormatHint>}
                </li>
                <li>
                  {format.extensions.length > 0
                    ? format.extensions.map((ext) => `.${ext}`).join(', ')
                    : '文件名就叫 persistent'}
                </li>
              </React.Fragment>
            ))}
          </FormatList>
        </FormatDetails>
        <Links>
          {LINKS.map(([label, href]) => (
            <Link key={href} href={href}>
              {label}
            </Link>
          ))}
        </Links>
      </Card>

      <Card aria-labelledby="about-updates">
        <CardTitle id="about-updates">更新</CardTitle>
        {UPDATES_ENABLED ? (
          <>
            <Row>
              <PrimaryButton onClick={checkForUpdates} disabled={updateStatus !== null}>
                {updateStatus === 'checking'
                  ? '正在检查更新…'
                  : updateStatus === 'downloading'
                    ? '正在下载更新…'
                    : updateStatus === 'installing'
                      ? '正在安装更新…'
                      : '检查更新'}
              </PrimaryButton>
              <CheckLabel>
                <input
                  type="checkbox"
                  checked={checkOnStartup}
                  onChange={(e) => {
                    setCheckOnStartup(e.target.checked);
                    setCheckOnStartupState(e.target.checked);
                  }}
                />
                启动时自动检查更新
              </CheckLabel>
            </Row>
            {message && (
              <StatusText $kind={message.kind} role={message.kind === 'error' ? 'alert' : 'status'}>
                {message.text}
              </StatusText>
            )}
            {downloadProgress && (
              <>
                <ProgressBarContainer role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
                  <ProgressBar $width={percent} />
                </ProgressBarContainer>
                <ProgressText>
                  已下载 {megabytes(downloadProgress.downloaded)} MB / 共 {megabytes(downloadProgress.total)} MB（{percent}%）
                </ProgressText>
              </>
            )}
          </>
        ) : (
          <p>本程序不联网、也不会自动检查更新。需要新版本时，请到发布页手动下载安装包覆盖安装。</p>
        )}
      </Card>

      <Card aria-labelledby="about-shortcuts">
        <CardTitle id="about-shortcuts">快捷键</CardTitle>
        <Shortcuts>
          <tbody>
            {SHORTCUTS.map(([keys, action]) => (
              <tr key={action}>
                <td>
                  {keys.map((key, i) => (
                    <React.Fragment key={key}>
                      {i > 0 && '+'}
                      <Kbd>{key}</Kbd>
                    </React.Fragment>
                  ))}
                </td>
                <td>{action}</td>
              </tr>
            ))}
          </tbody>
        </Shortcuts>
      </Card>

      <Notice as="section" aria-labelledby="about-notice">
        <CardTitle id="about-notice">修改之前</CardTitle>
        <p>请先备份你的存档文件：写入错误的数值可能损坏存档，或让游戏崩溃。</p>
        <p>本工具是非官方的爱好者作品，与任何游戏开发商、发行商均无隶属关系，也未获其认可。文中出现的游戏、引擎名称是其各自权利人的商标。</p>
      </Notice>

      <Card aria-labelledby="about-license">
        <CardTitle id="about-license">开源许可</CardTitle>
        <p>
          本程序以 {LICENSE_NAME} 分发。许可证全文与上述声明随程序一起分发：<code>LICENSE</code>、<code>NOTICE</code>。
        </p>
      </Card>
    </AboutContainer>
  );
};

export default About;

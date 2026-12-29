import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faClipboard, faFileUpload, faFolderOpen, faXmark } from '@fortawesome/free-solid-svg-icons';
import { useFileUpload, useImportSaveCode, useOpenPath } from '../hooks/useActions';
import { SAVE_FORMATS } from '../formats';
import { EnvPaths, getEnvPaths, openDir } from '../utils/fileUtils';
import { SAVE_LOCATIONS } from '../utils/saveLocations';
import { fileNameFromPath, pathSegments } from '../utils/path';
import { forgetRecentFile, getRecentFiles } from '../utils/recentFiles';
import SaveCodeModal from './SaveCodeModal';
import { toast } from 'react-toastify';

const Wrapper = styled.div`
  margin: 48px auto 0;
  padding-bottom: 32px;
  max-width: 520px;
  text-align: center;
  color: ${({ theme }) => theme.color};
`;

const Title = styled.h2`
  margin: 0 0 8px;
  font-size: 22px;
`;

const Muted = styled.p`
  margin: 8px 0;
  opacity: 0.75;
`;

const ButtonRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
  margin: 20px 0;
`;

const OpenButton = styled.button`
  padding: 12px 24px;
  border: none;
  border-radius: 8px;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  color: #fff;
  background-color: ${({ theme }) => theme.selectedBackground};
  &:hover {
    filter: brightness(1.08);
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.primaryColor};
    outline-offset: 2px;
  }
`;

const SecondaryButton = styled.button`
  padding: 12px 18px;
  border: 1px solid ${({ theme }) => theme.borderColor};
  border-radius: 8px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  color: ${({ theme }) => theme.color};
  background-color: transparent;
  &:hover {
    background-color: ${({ theme }) => theme.hoverBackground};
  }
`;

const LocationsList = styled.ul`
  margin: 12px auto 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
  text-align: left;
  font-size: 12px;
`;

const LocationRow = styled.li`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 6px;
  background: ${({ theme }) => theme.inputBackground};
`;

const DirOpenBtn = styled.button`
  flex-shrink: 0;
  padding: 3px 8px;
  font-size: 11px;
  border-radius: 4px;
  border: 1px solid ${({ theme }) => theme.borderColor};
  background: transparent;
  color: inherit;
  cursor: pointer;
  &:hover {
    background: ${({ theme }) => theme.hoverBackground};
  }
`;

const Formats = styled.ul`
  margin: 12px auto 0;
  padding: 0;
  list-style: none;
  display: inline-grid;
  grid-template-columns: auto auto;
  gap: 4px 16px;
  text-align: left;
  font-size: 14px;
`;

const FormatDetails = styled.details`
  margin-top: 20px;
  font-size: 13px;
  opacity: 0.8;
`;

const FormatSummary = styled.summary`
  display: inline-block;
  cursor: pointer;
  &:hover {
    opacity: 1;
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.primaryColor};
    outline-offset: 3px;
    border-radius: 2px;
  }
`;

const RecentSection = styled.section`
  width: min(100%, 440px);
  margin: 24px auto 0;
  text-align: left;
`;

const RecentDetails = styled.details``;

const RecentSummary = styled.summary`
  margin-bottom: 8px;
  cursor: pointer;
  font-size: 14px;
  font-weight: 600;
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.primaryColor};
    outline-offset: 3px;
    border-radius: 2px;
  }
`;

const RecentList = styled.ul`
  margin: 0;
  padding: 0;
  list-style: none;
`;

const RecentRow = styled.li`
  display: flex;
  align-items: center;
  min-width: 0;
  border-radius: 6px;
  &:hover {
    background: ${({ theme }) => theme.hoverBackground};
  }
`;

const RecentOpenButton = styled.button`
  flex: 1;
  min-width: 0;
  padding: 8px 10px;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.primaryColor};
    outline-offset: -2px;
    border-radius: 6px;
  }
`;

const RecentFileName = styled.span`
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
`;

const RecentFileLocation = styled.span`
  display: block;
  overflow: hidden;
  margin-top: 2px;
  opacity: 0.65;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
`;

const RemoveRecentButton = styled.button`
  flex: 0 0 auto;
  width: 32px;
  height: 32px;
  margin-right: 4px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: inherit;
  opacity: 0.65;
  cursor: pointer;
  &:hover {
    background: ${({ theme }) => theme.contentBackground};
    opacity: 1;
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.primaryColor};
    outline-offset: 1px;
  }
`;

const Kbd = styled.kbd`
  padding: 1px 6px;
  border: 1px solid ${({ theme }) => theme.borderColor};
  border-radius: 4px;
  font-size: 12px;
`;

/** Shown instead of an empty page until a save is opened. */
const EmptyState: React.FC = () => {
  const openFile = useFileUpload();
  const openPath = useOpenPath();
  const importSaveCode = useImportSaveCode();
  const [recentFiles, setRecentFiles] = useState(getRecentFiles);
  const [recentExpanded, setRecentExpanded] = useState(true);
  const [showCodeModal, setShowCodeModal] = useState(false);
  const [envPaths, setEnvPaths] = useState<EnvPaths | null>(null);

  useEffect(() => {
    getEnvPaths().then(setEnvPaths).catch(() => {});
  }, []);

  const removeRecentFile = (filePath: string) => {
    setRecentFiles(forgetRecentFile(filePath));
  };

  const handleOpenDir = async (dirPath: string) => {
    try {
      await openDir(dirPath);
    } catch (error) {
      toast.error(`无法打开目录：${error instanceof Error ? error.message : String(error)}`);
    }
  };

  return (
    <Wrapper>
      <Title>编辑你的游戏存档</Title>
      <Muted>选择一个文件开始，或直接粘贴导出的存档码。</Muted>
      <ButtonRow>
        <OpenButton onClick={openFile}>
          <FontAwesomeIcon icon={faFileUpload} /> 打开存档文件
        </OpenButton>
        <SecondaryButton type="button" onClick={() => setShowCodeModal(true)}>
          <FontAwesomeIcon icon={faClipboard} /> 粘贴存档码
        </SecondaryButton>
      </ButtonRow>
      <Muted>
        或将存档拖到此处 · <Kbd>Ctrl</Kbd>+<Kbd>O</Kbd> · 快速跳转 <Kbd>Ctrl</Kbd>+<Kbd>K</Kbd>
      </Muted>
      {recentFiles.length > 0 && (
        <RecentSection aria-label="最近打开">
          <RecentDetails
            open={recentExpanded}
            onToggle={(event) => setRecentExpanded(event.currentTarget.open)}
          >
            <RecentSummary>最近打开</RecentSummary>
            <RecentList>
              {recentFiles.map((filePath) => {
                const fileName = fileNameFromPath(filePath);
                const segments = pathSegments(filePath);
                const folder = segments.slice(-2, -1)[0] || filePath;

                return (
                  <RecentRow key={filePath}>
                    <RecentOpenButton
                      type="button"
                      title={filePath}
                      onClick={() => void openPath(filePath)}
                    >
                      <RecentFileName>{fileName}</RecentFileName>
                      <RecentFileLocation>{folder}</RecentFileLocation>
                    </RecentOpenButton>
                    <RemoveRecentButton
                      type="button"
                      aria-label={`从最近打开中移除 ${fileName}`}
                      title="从最近打开中移除"
                      onClick={() => removeRecentFile(filePath)}
                    >
                      <FontAwesomeIcon icon={faXmark} />
                    </RemoveRecentButton>
                  </RecentRow>
                );
              })}
            </RecentList>
          </RecentDetails>
        </RecentSection>
      )}
      <FormatDetails>
        <FormatSummary>我的存档在哪？</FormatSummary>
        <LocationsList>
          {SAVE_LOCATIONS.map((loc) => {
            const resolved = envPaths && loc.resolvePath ? loc.resolvePath(envPaths) : null;
            return (
              <LocationRow key={loc.engine}>
                <div>
                  <strong>{loc.engine}</strong>
                  <div>{loc.description}</div>
                </div>
                {resolved && (
                  <DirOpenBtn type="button" onClick={() => void handleOpenDir(resolved)}>
                    <FontAwesomeIcon icon={faFolderOpen} /> 打开目录
                  </DirOpenBtn>
                )}
              </LocationRow>
            );
          })}
        </LocationsList>
      </FormatDetails>
      <FormatDetails>
        <FormatSummary>支持的格式（{SAVE_FORMATS.length}）</FormatSummary>
        <Formats aria-label="支持的格式">
          {SAVE_FORMATS.map((format) => (
            <React.Fragment key={format.id}>
              <li>{format.label}</li>
              <li>{format.extensions.map((ext) => `.${ext}`).join(', ')}</li>
            </React.Fragment>
          ))}
        </Formats>
      </FormatDetails>
      {showCodeModal && (
        <SaveCodeModal
          onClose={() => setShowCodeModal(false)}
          onImport={(code) => {
            importSaveCode(code);
          }}
        />
      )}
    </Wrapper>
  );
};

export default EmptyState;

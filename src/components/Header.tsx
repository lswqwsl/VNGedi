import React from 'react';
import styled from 'styled-components';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowsRotate, faFileUpload, faRotateLeft, faRotateRight, faSave, faSun, faMoon } from '@fortawesome/free-solid-svg-icons';
import { useFileUpload, useReload, useSave } from '../hooks/useActions';
import { canRedo, canUndo } from '../hooks/useSaveEditor';
import { useRedo, useUndo } from '../hooks/useHistory';
import { useContent } from '../context/ContentContext';
import Tooltip from './Tooltip';

const HeaderContainer = styled.div`
  grid-column: 1 / span 2;
  display: flex;
  align-items: center;
  background-color: ${({ theme }) => theme.headerBackground};
  padding: 10px 20px;
  border-bottom: 1px solid ${({ theme }) => theme.primaryColor};
  box-shadow: 0 4px 8px rgba(0, 0, 0, 0.1);
  border-radius: 0 0 8px 8px;
`;

const FileName = styled.span`
  flex: 1;
  text-align: left;
  color: ${({ theme }) => theme.color};
  font-size: 16px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin-left: 16px; /* 文件名与文件按钮之间的间距 */
`;

const Unsaved = styled.span`
  margin-left: 10px;
  padding: 1px 8px;
  border-radius: 10px;
  font-size: 12px;
  font-weight: 600;
  background-color: ${({ theme }) => theme.changedBackground};
  border: 1px solid ${({ theme }) => theme.changedBorder};
`;

const IconButton = styled.button<{ $disabled?: boolean }>`
  all: unset;
  cursor: ${({ $disabled }) => ($disabled ? 'default' : 'pointer')};
  color: ${({ theme }) => theme.color};
  font-size: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: color 0.3s ease, opacity 0.3s ease;
  margin-left: 8px; /* 图标之间的间距 */
  border-radius: 4px;
  opacity: ${({ $disabled }) => ($disabled ? 0.3 : 1)};

  &:first-child {
    margin-left: 0; /* 第一个图标不额外留间距 */
  }

  &:hover {
    color: ${({ theme, $disabled }) => ($disabled ? theme.color : theme.primaryColor)};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.primaryColor};
    outline-offset: 2px;
  }
`;

const SwitchButton = styled(IconButton)`
  margin-left: 16px; /* 主题切换按钮的间距 */
`;

interface HeaderProps {
  isDarkMode: boolean;
  toggleTheme: () => void;
}

const Header: React.FC<HeaderProps> = ({ toggleTheme, isDarkMode }) => {
  const uploadFile = useFileUpload();
  const save = useSave();
  const reload = useReload();
  const undo = useUndo();
  const redo = useRedo();
  const { content } = useContent();
  const undoable = canUndo(content);
  const redoable = canRedo(content);
  const hasFile = !!content.filePath;

  return (
    <HeaderContainer>
      <IconButton onClick={uploadFile} aria-label="打开文件">
        <Tooltip text='打开文件 (Ctrl+O)' width='400%' placement='right' fontSize='12px'>
          <FontAwesomeIcon icon={faFileUpload} />
        </Tooltip>
      </IconButton>
      <FileName title={content.filePath}>
        {content.fileName ? `${content.fileName} | ${content.gameName}` : ''}
        {content.dirty && <Unsaved title="改动尚未保存（按 Ctrl+S 保存）">● 未保存</Unsaved>}
      </FileName>
      <IconButton
        $disabled={!undoable}
        disabled={!undoable}
        onClick={undoable ? undo : undefined}
        aria-label="撤销上一个改动"
      >
        <Tooltip text='撤销 (Ctrl+Z)' width='300%' placement='bottom' fontSize='12px'>
          <FontAwesomeIcon icon={faRotateLeft} />
        </Tooltip>
      </IconButton>
      <IconButton
        $disabled={!redoable}
        disabled={!redoable}
        onClick={redoable ? redo : undefined}
        aria-label="重做下一个改动"
      >
        <Tooltip text='重做 (Ctrl+Y)' width='300%' placement='bottom' fontSize='12px'>
          <FontAwesomeIcon icon={faRotateRight} />
        </Tooltip>
      </IconButton>
      <IconButton
        $disabled={!hasFile}
        disabled={!hasFile}
        onClick={hasFile ? save : undefined}
        aria-label="保存文件"
      >
        <Tooltip text='保存文件 (Ctrl+S)' width='300%' placement='bottom' fontSize='12px'>
          <FontAwesomeIcon icon={faSave} />
        </Tooltip>
      </IconButton>
      <SwitchButton onClick={toggleTheme} aria-label="切换主题">
      <Tooltip text='切换主题' width='300%' placement='bottom' fontSize='12px'>
        <FontAwesomeIcon icon={isDarkMode ? faSun : faMoon} />
      </Tooltip>

      </SwitchButton>

      <IconButton
        $disabled={!hasFile}
        disabled={!hasFile}
        onClick={hasFile ? reload : undefined}
        aria-label="重新载入文件"
      >
        <Tooltip text='重新载入文件 (Ctrl+R)' width='300%' placement='bottom' fontSize='12px'>
          <FontAwesomeIcon icon={faArrowsRotate} />
        </Tooltip>
      </IconButton>
    </HeaderContainer>
  );
};

export default Header;

import React from 'react';
import styled from 'styled-components';
import { useExternalChange } from '../hooks/useExternalChange';

const Bar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
  padding: 10px 14px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => theme.changedBorder};
  background-color: ${({ theme }) => theme.itemBackground};
  font-size: 13px;
  line-height: 1.6;
`;

const Title = styled.strong`
  color: ${({ theme }) => theme.changedBorder};
  white-space: nowrap;
`;

const Text = styled.span`
  flex: 1 1 320px;
  min-width: 0;
  opacity: 0.85;
`;

const Action = styled.button<{ $primary?: boolean }>`
  padding: 5px 12px;
  border-radius: 6px;
  font-size: 13px;
  white-space: nowrap;
  cursor: pointer;
  border: 1px solid ${({ theme, $primary }) => ($primary ? theme.primaryColor : theme.borderColor)};
  background-color: ${({ theme, $primary }) => ($primary ? theme.primaryColor : 'transparent')};
  color: ${({ theme, $primary }) => ($primary ? theme.contentBackground : theme.color)};
  &:hover {
    border-color: ${({ theme }) => theme.primaryColor};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.primaryColor};
    outline-offset: 1px;
  }
`;

/**
 * Says that the file on disk was rewritten (the game saved over it) while this
 * page still holds numbers read earlier, and offers the two ways out. Saving
 * asks again before overwriting, so this bar is a warning, not the only guard.
 */
const DiskChangeNotice: React.FC = () => {
  const { waiting, reload, keepMine } = useExternalChange();
  if (!waiting) return null;
  return (
    <Bar role="alert" aria-label="磁盘上的存档变了">
      <Title>⚠ 磁盘上的存档变了</Title>
      <Text>
        这个文件在你打开之后又被写过一次（大概是你在游戏里存的档），这里的数值已经不是最新的了。
        现在保存会盖掉游戏刚存的那一份 —— 覆盖前的那一版会自动备份成 <code>.bak</code>。
      </Text>
      <Action type="button" $primary onClick={reload}>
        重新载入（用磁盘上的）
      </Action>
      <Action type="button" onClick={keepMine}>
        保留我的修改
      </Action>
    </Bar>
  );
};

export default DiskChangeNotice;

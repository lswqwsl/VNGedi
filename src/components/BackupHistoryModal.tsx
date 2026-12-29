import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import { BackupEntry, listBackups } from '../utils/fileUtils';

const Backdrop = styled.div`
  position: fixed;
  inset: 0;
  z-index: 1200;
  background: rgba(0, 0, 0, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
`;

const Panel = styled.div`
  width: min(560px, 100%);
  max-height: 80vh;
  background: ${({ theme }) => theme.contentBackground};
  color: ${({ theme }) => theme.color};
  border: 1px solid ${({ theme }) => theme.borderColor};
  border-radius: 10px;
  padding: 18px 20px;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35);
  display: flex;
  flex-direction: column;
  gap: 12px;
`;

const Title = styled.h3`
  margin: 0;
  font-size: 16px;
`;

const List = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  overflow-y: auto;
  max-height: 50vh;
`;

const Row = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.borderColor};
  background: ${({ theme }) => theme.inputBackground};
`;

const Meta = styled.div`
  flex: 1;
  min-width: 0;
`;

const Label = styled.div`
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const Sub = styled.div`
  font-size: 11px;
  opacity: 0.72;
`;

const Btn = styled.button<{ $primary?: boolean }>`
  padding: 5px 12px;
  border-radius: 5px;
  font-size: 12px;
  cursor: pointer;
  border: 1px solid ${({ theme, $primary }) => ($primary ? theme.selectedBackground : theme.borderColor)};
  background: ${({ theme, $primary }) => ($primary ? theme.selectedBackground : 'transparent')};
  color: ${({ theme, $primary }) => ($primary ? '#fff' : theme.color)};
`;

const Empty = styled.div`
  font-size: 13px;
  opacity: 0.75;
  padding: 16px 0;
  text-align: center;
`;

const Actions = styled.div`
  display: flex;
  justify-content: flex-end;
`;

const formatBytes = (n: number): string => {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
};

const formatTime = (ms: number | null): string => {
  if (ms === null) return '未知时间';
  try {
    return new Date(ms).toLocaleString('zh-CN');
  } catch {
    return '未知时间';
  }
};

interface BackupHistoryModalProps {
  filePath: string;
  onClose: () => void;
  onRestore: (backupPath: string, label: string) => void;
}

const BackupHistoryModal: React.FC<BackupHistoryModalProps> = ({ filePath, onClose, onRestore }) => {
  const [entries, setEntries] = useState<BackupEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    let alive = true;
    listBackups(filePath)
      .then((list) => {
        if (alive) setEntries(list);
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      alive = false;
    };
  }, [filePath]);

  return (
    <Backdrop onClick={onClose}>
      <Panel role="dialog" aria-modal="true" aria-label="备份历史" onClick={(e) => e.stopPropagation()}>
        <Title>备份历史与恢复</Title>
        {error ? (
          <Empty>读取备份失败：{error}</Empty>
        ) : entries === null ? (
          <Empty>正在读取备份列表…</Empty>
        ) : entries.length === 0 ? (
          <Empty>暂未找到该存档的历史备份。每次保存前都会自动创建 .bak 与滚动快照。</Empty>
        ) : (
          <List>
            {entries.map((entry) => (
              <Row key={entry.path}>
                <Meta>
                  <Label title={entry.path}>{entry.label}</Label>
                  <Sub>
                    {formatTime(entry.mtime)} · {formatBytes(entry.size)}
                  </Sub>
                </Meta>
                <Btn
                  type="button"
                  $primary={entry.kind === 'original'}
                  onClick={() => {
                    onRestore(entry.path, entry.label);
                    onClose();
                  }}
                >
                  恢复
                </Btn>
              </Row>
            ))}
          </List>
        )}
        <Actions>
          <Btn type="button" onClick={onClose}>关闭</Btn>
        </Actions>
      </Panel>
    </Backdrop>
  );
};

export default BackupHistoryModal;

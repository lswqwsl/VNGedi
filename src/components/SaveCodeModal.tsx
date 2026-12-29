import React, { useEffect, useState } from 'react';
import styled from 'styled-components';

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
  width: min(600px, 100%);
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

const Hint = styled.p`
  margin: 0;
  font-size: 12px;
  opacity: 0.78;
`;

const Area = styled.textarea`
  width: 100%;
  min-height: 180px;
  padding: 10px;
  box-sizing: border-box;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.borderColor};
  background: ${({ theme }) => theme.inputBackground};
  color: ${({ theme }) => theme.inputTextColor};
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  resize: vertical;
`;

const ErrorText = styled.div`
  font-size: 12px;
  color: #e05252;
`;

const Actions = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
`;

const Btn = styled.button<{ $primary?: boolean }>`
  padding: 7px 14px;
  border-radius: 6px;
  font-size: 13px;
  cursor: pointer;
  border: 1px solid ${({ theme, $primary }) => ($primary ? theme.selectedBackground : theme.borderColor)};
  background: ${({ theme, $primary }) => ($primary ? theme.selectedBackground : 'transparent')};
  color: ${({ theme, $primary }) => ($primary ? '#fff' : theme.color)};
`;

interface SaveCodeModalProps {
  onClose: () => void;
  onImport: (code: string) => void;
}

const SaveCodeModal: React.FC<SaveCodeModalProps> = ({ onClose, onImport }) => {
  const [text, setText] = useState('');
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

  const handleSubmit = () => {
    try {
      onImport(text);
      setError(null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Backdrop onClick={onClose}>
      <Panel role="dialog" aria-modal="true" aria-label="粘贴存档码" onClick={(e) => e.stopPropagation()}>
        <Title>粘贴存档码编辑</Title>
        <Hint>支持纯 JSON、URL 编码 JSON、SugarCube LZString、Base64 JSON、Hex JSON。修改后可点击顶部「复制存档码」写回。</Hint>
        <Area
          autoFocus
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (error) setError(null);
          }}
          placeholder="将导出的存档字符串粘贴到这里…"
        />
        {error && <ErrorText>{error}</ErrorText>}
        <Actions>
          <Btn type="button" onClick={onClose}>取消</Btn>
          <Btn type="button" $primary onClick={handleSubmit}>解码并打开</Btn>
        </Actions>
      </Panel>
    </Backdrop>
  );
};

export default SaveCodeModal;

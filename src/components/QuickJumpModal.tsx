import React, { useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import { useContent } from '../context/ContentContext';

const Backdrop = styled.div`
  position: fixed;
  inset: 0;
  z-index: 1200;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding-top: 12vh;
`;

const Panel = styled.div`
  width: min(540px, calc(100% - 32px));
  background: ${({ theme }) => theme.contentBackground};
  color: ${({ theme }) => theme.color};
  border: 1px solid ${({ theme }) => theme.borderColor};
  border-radius: 10px;
  overflow: hidden;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35);
`;

const Input = styled.input`
  width: 100%;
  box-sizing: border-box;
  padding: 12px 14px;
  border: 0;
  border-bottom: 1px solid ${({ theme }) => theme.borderColor};
  background: ${({ theme }) => theme.inputBackground};
  color: ${({ theme }) => theme.inputTextColor};
  font-size: 14px;
  outline: none;
`;

const List = styled.div`
  max-height: 52vh;
  overflow-y: auto;
  padding: 6px;
`;

const Item = styled.button`
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
  font-size: 13px;
  &:hover,
  &:focus-visible {
    background: ${({ theme }) => theme.hoverBackground};
    outline: none;
  }
`;

const Badge = styled.span`
  font-size: 11px;
  opacity: 0.65;
  flex-shrink: 0;
`;

const Empty = styled.div`
  padding: 16px;
  text-align: center;
  font-size: 13px;
  opacity: 0.7;
`;

interface JumpEntry {
  id: string;
  label: string;
  page: string;
  badge: string;
}

const PAGE_LABELS: Record<string, string> = {
  KeyValues: '关键数值',
  Party: '队伍',
  Items: '物品',
  Weapons: '武器',
  Armors: '防具',
  Switches: '开关',
  Variables: '变量',
  Advanced: '高级',
  About: '关于',
};

interface QuickJumpModalProps {
  onClose: () => void;
  onJump: (page: string) => void;
}

const QuickJumpModal: React.FC<QuickJumpModalProps> = ({ onClose, onJump }) => {
  const { content } = useContent();
  const [query, setQuery] = useState('');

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

  const items = useMemo<JumpEntry[]>(() => {
    const out: JumpEntry[] = [];
    const pages = content.format?.pages ?? ['KeyValues', 'Party', 'Items', 'Weapons', 'Armors', 'Switches', 'Variables', 'Advanced'];
    for (const p of pages) {
      out.push({ id: `page:${p}`, label: `页面：${PAGE_LABELS[p] ?? p}`, page: p, badge: '页面' });
    }
    out.push({ id: 'page:About', label: '页面：关于', page: 'About', badge: '页面' });
    if (content.format && content.saveData) {
      if (content.format.keyValues) {
        content.format.keyValues(content.saveData).forEach((kv, idx) => {
          const who = kv.subjectLabel ? `${kv.subjectLabel} ` : '';
          out.push({
            id: `kv:${kv.name}:${idx}`,
            label: `${who}${kv.label} (${kv.name})`,
            page: 'KeyValues',
            badge: '关键数值',
          });
        });
      }
      if (content.format.namedVariables) {
        content.format.namedVariables(content.saveData).forEach((nv, idx) => {
          out.push({
            id: `var:${nv.name}:${idx}`,
            label: nv.name,
            page: 'Variables',
            badge: '变量',
          });
        });
      }
    }
    return out;
  }, [content.format, content.saveData]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 40);
    return items.filter((item) => item.label.toLowerCase().includes(q)).slice(0, 60);
  }, [items, query]);

  return (
    <Backdrop onClick={onClose}>
      <Panel role="dialog" aria-modal="true" aria-label="快速跳转" onClick={(e) => e.stopPropagation()}>
        <Input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose();
            else if (e.key === 'Enter' && filtered.length > 0) {
              onJump(filtered[0].page);
              onClose();
            }
          }}
          placeholder="搜索页面、关键数值或变量名…（Ctrl+K）"
        />
        <List>
          {filtered.length === 0 ? (
            <Empty>没有匹配项</Empty>
          ) : (
            filtered.map((item) => (
              <Item
                key={item.id}
                type="button"
                onClick={() => {
                  onJump(item.page);
                  onClose();
                }}
              >
                <span>{item.label}</span>
                <Badge>{item.badge}</Badge>
              </Item>
            ))
          )}
        </List>
      </Panel>
    </Backdrop>
  );
};

export default QuickJumpModal;

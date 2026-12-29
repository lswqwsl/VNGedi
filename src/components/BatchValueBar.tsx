import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import { QuantityInput } from '../styles/ItemsContentStyles';
import { TreeNode, TreeValue } from '../formats';

/** What the setter may write. */
type Kind = 'number' | 'string' | 'boolean';

const Bar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  margin-bottom: 8px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.selectedBackground};
  background-color: ${({ theme }) => theme.inputBackground};
  font-size: 13px;
`;

const Count = styled.span`
  font-weight: 600;
`;

const Hint = styled.span`
  opacity: 0.75;
`;

const Action = styled.button<{ $primary?: boolean }>`
  padding: 4px 12px;
  border-radius: 4px;
  font-size: 12px;
  cursor: pointer;
  border: 1px solid ${({ theme, $primary }) => ($primary ? theme.selectedBackground : theme.borderColor)};
  background-color: ${({ theme, $primary }) => ($primary ? theme.selectedBackground : 'transparent')};
  color: ${({ theme, $primary }) => ($primary ? theme.selectedColor : theme.color)};
  &:disabled {
    opacity: 0.45;
    cursor: default;
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.primaryColor};
    outline-offset: 1px;
  }
`;

const KindSelect = styled.select`
  padding: 2px;
  border-radius: 4px;
  font-size: 12px;
  border: 1px solid ${({ theme }) => theme.borderColor};
  background-color: ${({ theme }) => theme.inputBackground};
  color: ${({ theme }) => theme.inputTextColor};
`;

const INTEGER = /^[-+]?\d+$/;
const NUMBER = /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i;

const KIND_LABEL: Record<Kind, string> = { number: '数字', string: '文本', boolean: '开关' };

/** The kinds the picked rows can take: a None row takes whatever it is given. */
export function kindsOf(nodes: Pick<TreeNode, 'editable' | 'type'>[]): { kinds: Kind[]; convertible: number; locked: number } {
  const kinds = new Set<Kind>();
  let convertible = 0;
  let locked = 0;
  for (const node of nodes) {
    if (node.editable) kinds.add(node.editable);
    else if (node.type === 'None') convertible++;
    else locked++;
  }
  return { kinds: [...kinds], convertible, locked };
}

export type BatchMathOp = 'set' | 'add' | 'sub' | 'mul';

interface BatchValueBarProps {
  /** The picked rows. */
  nodes: TreeNode[];
  /** What these rows are, for the wording ("变量"…). */
  itemName?: string;
  /** Sets every picked row to `value` (rows that can't take it are skipped). */
  onApply: (value: TreeValue) => void;
  /** Optional relative math transform (when `op !== 'set'`). */
  onMath?: (op: Exclude<BatchMathOp, 'set'>, operand: number) => void;
  onClear: () => void;
}

/**
 * The bar above a table with picked rows: shows how many are picked, and takes
 * one value to give them all — the way to unlock a few hundred flags or
 * gallery entries without editing them one by one.
 */
const BatchValueBar: React.FC<BatchValueBarProps> = ({ nodes, itemName = '行', onApply, onMath, onClear }) => {
  const { kinds, convertible, locked } = kindsOf(nodes);
  const [draft, setDraft] = useState('');
  const [mathOp, setMathOp] = useState<BatchMathOp>('set');
  /** The type to give None rows when nothing else is picked. */
  const [noneKind, setNoneKind] = useState<Kind>('boolean');
  const writable = nodes.length - locked;

  const kind: Kind | null = kinds.length === 1 ? kinds[0] : kinds.length === 0 && convertible > 0 ? noneKind : null;
  useEffect(() => {
    if (kind !== 'number' || !onMath) setMathOp('set');
  }, [kind, onMath, nodes.length]);
  const tooManyKinds = kinds.length > 1;
  const nothingWritable = writable === 0;

  const requireInteger = kind === 'number' && mathOp === 'set' && nodes.some((n) => n.editable === 'number' && n.integer);
  const numeric = (text: string) => {
    const trimmed = text.trim();
    if (!(requireInteger ? INTEGER : NUMBER).test(trimmed)) return false;
    const num = Number(trimmed);
    if (!Number.isFinite(num)) return false;
    if (requireInteger && !Number.isSafeInteger(num)) return false;
    return true;
  };
  const valid = kind === 'string' ? draft !== '' : draft.trim() !== '' && numeric(draft);

  const applyText = () => {
    if (!valid || !kind) return;
    if (kind === 'string') onApply(draft);
    else if (mathOp !== 'set' && onMath) onMath(mathOp, Number(draft.trim()));
    else onApply(Number(draft.trim()));
    setDraft('');
  };

  return (
    <Bar role="group" aria-label={`批量修改选中的${itemName}`}>
      <Count>
        已选 {nodes.length} 个{itemName}
      </Count>
      {locked > 0 && <Hint>（{locked} 个只读，会被跳过）</Hint>}
      {nothingWritable && <Hint>选中的都不可改。</Hint>}
      {tooManyKinds && <Hint>选中的类型不同（{kinds.map((k) => KIND_LABEL[k]).join('、')}），只能分批修改。</Hint>}
      {!nothingWritable && !tooManyKinds && kind && (
        <>
          {kinds.length === 0 && (
            <KindSelect
              aria-label="要把这些设为的类型"
              value={noneKind}
              onChange={(event) => setNoneKind(event.target.value as Kind)}
            >
              <option value="boolean">开关</option>
              <option value="number">数字</option>
              <option value="string">文本</option>
            </KindSelect>
          )}
          {kind === 'boolean' ? (
            <>
              <Action type="button" onClick={() => onApply(true)}>
                全部设为 开
              </Action>
              <Action type="button" onClick={() => onApply(false)}>
                全部设为 关
              </Action>
            </>
          ) : (
            <>
              {kind === 'number' && onMath && (
                <KindSelect
                  aria-label="批量计算方式"
                  value={mathOp}
                  onChange={(event) => setMathOp(event.target.value as BatchMathOp)}
                >
                  <option value="set">设为</option>
                  <option value="add">增加 (+)</option>
                  <option value="sub">减少 (-)</option>
                  <option value="mul">乘以 (×)</option>
                </KindSelect>
              )}
              <QuantityInput
                type="text"
                inputMode={kind === 'number' ? 'decimal' : 'text'}
                value={draft}
                $changed={false}
                placeholder={kind === 'number' ? (mathOp === 'set' ? '全部设为…' : '输入数值…') : '全部设为文本…'}
                aria-label={`要把选中的${itemName}设为的值`}
                title={valid || !draft.trim() ? undefined : kind === 'number' ? (requireInteger ? '请输入整数' : '请输入数字') : undefined}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') applyText();
                  if (event.key === 'Escape') onClear();
                }}
              />
              <Action type="button" $primary disabled={!valid} onClick={applyText}>
                应用
              </Action>
            </>
          )}
        </>
      )}
      <Action type="button" onClick={onClear}>
        取消选择
      </Action>
    </Bar>
  );
};

export default BatchValueBar;

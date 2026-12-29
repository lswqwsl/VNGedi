import React, { useCallback, useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import ValueInput from './ValueInput';
import BatchValueBar from './BatchValueBar';
import PinButton from './PinButton';
import { QuantityInput, SwitchInput, Truncate } from '../styles/ItemsContentStyles';
import { getDifferences } from '../utils/textUtils';
import DataTable, { CellValue, Column, display, QuickFilter } from './DataTable';
import { EditorCell, gapColumn, oldColumn } from './tableCells';
import { useContent } from '../context/ContentContext';
import { useSaveEditor } from '../hooks/useSaveEditor';
import { TreeNode, TreeValue } from '../formats';
import { getPins, togglePin } from '../utils/pins';
import { toast } from 'react-toastify';
import { CHANGED_HELP } from './columnHelp';

interface Row {
  name: string;
  type: string;
  node: TreeNode;
  value: TreeValue;
  /** Value when the file was opened. */
  origin: TreeValue | undefined;
  /** Value in the previously opened save of this game; null when there is none. */
  old: CellValue;
  gap: CellValue;
}

const asCell = (value: TreeValue | undefined): CellValue => (value === undefined ? null : value);

/** Numeric difference, "changed" for true/false, or the differing characters for text. */
function gapOf(value: TreeValue | undefined, old: TreeValue | undefined): CellValue {
  if (value === undefined || old === undefined) return null;
  if (typeof value === 'number' && typeof old === 'number') return value - old;
  if (typeof value === 'boolean' || typeof old === 'boolean') return value !== old;
  return getDifferences(String(value ?? ''), String(old ?? ''));
}

/** Name plus its pin star, on one line (the name gives way first). */
const NameCell = styled.span`
  display: flex;
  align-items: center;
  min-width: 0;
`;

const ConvertRow = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
`;

const KindSelect = styled.select`
  padding: 2px 2px;
  border-radius: 4px;
  font-size: 11px;
  border: 1px solid ${({ theme }) => theme.borderColor};
  background-color: ${({ theme }) => theme.inputBackground};
  color: ${({ theme }) => theme.inputTextColor};
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.primaryColor};
  }
`;

const KindButton = styled.button`
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 11px;
  cursor: pointer;
  border: 1px solid ${({ theme }) => theme.borderColor};
  background-color: transparent;
  color: ${({ theme }) => theme.color};
  &:hover {
    border-color: ${({ theme }) => theme.primaryColor};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.primaryColor};
  }
`;

type Kind = 'number' | 'text' | 'boolean';

/**
 * An editor for a variable that is None: Ren'Py's "no value yet". The user
 * picks the type the game expects (a number like money, text like a name, or
 * true/false like a flag), and that value replaces the None.
 */
const DECIMAL = /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i;

const NoneValueInput: React.FC<{ label: string; onCommit: (value: TreeValue) => void }> = ({ label, onCommit }) => {
  const [kind, setKind] = useState<Kind>('number');
  const [draft, setDraft] = useState('');

  const commitText = () => {
    const text = draft.trim();
    if (!text) return;
    if (kind === 'text') {
      setDraft('');
      onCommit(draft);
    } else if (DECIMAL.test(text) && Number.isFinite(Number(text))) {
      setDraft('');
      onCommit(Number(text));
    }
  };

  return (
    <ConvertRow>
      <KindSelect
        aria-label={`${label} 要设为的类型`}
        title="这个变量目前是 None（还没有值）：选一种类型，再给一个值"
        value={kind}
        onChange={(event) => setKind(event.target.value as Kind)}
      >
        <option value="number">数字</option>
        <option value="text">文本</option>
        <option value="boolean">开关</option>
      </KindSelect>
      {kind === 'boolean' ? (
        <>
          <KindButton type="button" onClick={() => onCommit(true)}>
            开
          </KindButton>
          <KindButton type="button" onClick={() => onCommit(false)}>
            关
          </KindButton>
        </>
      ) : (
        <QuantityInput
          type="text"
          inputMode={kind === 'number' ? 'decimal' : 'text'}
          value={draft}
          $changed={false}
          placeholder={kind === 'number' ? '输入数字' : '输入文本'}
          aria-label={`${label} 的新值`}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.stopPropagation();
              commitText();
            }
          }}
          onBlur={commitText}
        />
      )}
    </ConvertRow>
  );
};

/** Variables known by name (Ren'Py store variables), edited through the format's tree. */
const NamedVariablesContent: React.FC = () => {
  const { content } = useContent();
  const { format, tree, save, origin, old, updateSave } = useSaveEditor();
  const gameName = content.gameName ?? '';
  // The star puts a variable on the key-values page, for names the word list
  // doesn't know (and for the ones a player keeps coming back to).
  const [pins, setPins] = useState<string[]>(() => getPins(gameName));
  useEffect(() => setPins(getPins(gameName)), [gameName]);
  const onPin = useCallback((name: string) => setPins(togglePin(gameName, name)), [gameName]);
  const pinning = !!format?.keyValues;

  const loaded = useMemo(() => {
    if (!format?.namedVariables || !origin) return null;
    return new Map(format.namedVariables(origin).map((v) => [v.name, v.node]));
  }, [format, origin]);

  const previous = useMemo(() => {
    if (!format?.namedVariables || !old) return null;
    return new Map(format.namedVariables(old).map((v) => [v.name, v.node]));
  }, [format, old]);

  const rows = useMemo((): Row[] => {
    if (!format?.namedVariables || !tree || !save) return [];
    return format.namedVariables(save).map(({ name, node }) => {
      const originNode = loaded?.get(name);
      const originValue = originNode ? tree.valueOf(origin, originNode) : undefined;
      const oldNode = previous?.get(name);
      const oldValue = oldNode ? tree.valueOf(old, oldNode) : undefined;
      return {
        name,
        type: node.type,
        node,
        value: node.value ?? null,
        origin: originValue,
        old: previous ? asCell(oldValue) : null,
        gap: previous ? gapOf(originValue, oldValue) : null,
      };
    });
  }, [format, tree, save, origin, old, loaded, previous]);

  const onCommit = useCallback(
    (node: TreeNode, value: TreeValue) => updateSave((s) => tree!.setValue(s, node, value)),
    [tree, updateSave],
  );

  const columns = useMemo((): Column<Row>[] => [
    {
      key: 'name',
      label: '名称',
      width: '38%',
      align: 'left',
      // The star only means something where there is a key-values page to pin to.
      title: pinning ? '点前面的 ☆ 把这个变量固定到「关键数值」页' : undefined,
      value: (r) => r.name,
      render: (r) => (
        <NameCell>
          {pinning && <PinButton name={r.name} pinned={pins.includes(r.name)} onToggle={() => onPin(r.name)} />}
          <Truncate title={r.name}>{r.name}</Truncate>
        </NameCell>
      ),
    },
    { key: 'type', label: '类型', width: '8%', value: (r) => r.type },
    {
      key: 'value',
      label: '数值',
      width: '26%',
      title: CHANGED_HELP,
      value: (r) => asCell(r.value),
      render: (r) => {
        const changed = r.origin !== undefined && r.value !== r.origin;
        const revert = changed ? () => onCommit(r.node, r.origin as TreeValue) : undefined;
        const original = r.origin === null ? 'None' : String(r.origin);
        if (r.node.editable === 'boolean') {
          return (
            <EditorCell label={`${r.name} 的数值`} original={original} onRevert={revert}>
              <SwitchInput
                type="checkbox"
                checked={r.value === true}
                $changed={changed}
                aria-label={`${r.name} 的数值`}
                onChange={() => onCommit(r.node, !r.value)}
              />
            </EditorCell>
          );
        }
        if (r.node.editable) {
          return (
            <EditorCell label={`${r.name} 的数值`} original={original} onRevert={revert}>
              <ValueInput
                value={r.value as string | number}
                mode={r.node.editable === 'number' ? 'number' : 'text'}
                integer={r.node.integer}
                changed={changed}
                label={`${r.name} 的数值`}
                onCommit={(value) => onCommit(r.node, value)}
              />
            </EditorCell>
          );
        }
        // Ren'Py leaves a variable None until the game sets it; give it a value.
        if (r.node.type === 'None') {
          return (
            <EditorCell label={`${r.name} 的数值`} original="None" onRevert={revert}>
              <NoneValueInput label={r.name} onCommit={(value) => onCommit(r.node, value)} />
            </EditorCell>
          );
        }
        return <span title="只读">{r.value === null ? 'None' : String(display(r.value))}</span>;
      },
    },
    oldColumn('旧数值', (r) => r.old, '14%'),
    gapColumn((r) => r.gap, '14%'),
  ], [onCommit, onPin, pins, pinning]);

  const changed = (r: Row) => r.origin !== undefined && r.value !== r.origin;
  const filters = useMemo((): QuickFilter<Row>[] => [
    { key: 'set', label: '仅已设置', title: '隐藏仍是 None 的变量', test: (r) => r.value !== null },
    { key: 'changed', label: '仅已修改', title: '打开文件后修改过', test: changed },
    {
      key: 'differs',
      label: '与旧存档不同',
      title: old ? '与上次打开的同游戏存档不同' : '请先打开这款游戏的一个较早存档',
      test: (r) => r.old !== null && asCell(r.origin) !== r.old,
      disabled: !old,
    },
  ], [old]);

  // Picked rows, for changing many at once (a gallery has hundreds of flags).
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const picked = useMemo(() => rows.filter((row) => selected.has(row.name)), [rows, selected]);

  /**
   * Sets every picked row in one step, so undo brings back all of them at
   * once. Rows that can't take the value (read-only, different type) are left
   * as they are.
   */
  const applyToPicked = useCallback(
    (value: TreeValue) => {
      if (!tree || !save) return;
      let applied = 0;
      let skipped = 0;
      const nextSave = picked.reduce((next, row) => {
        try {
          const updated = tree.setValue(next, row.node, value);
          applied++;
          return updated;
        } catch {
          skipped++;
          return next;
        }
      }, save);
      if (applied > 0) updateSave(() => nextSave);
      if (skipped > 0) {
        toast.info(`已修改 ${applied} 项，跳过 ${skipped} 项（只读或类型不匹配）。`, { position: 'bottom-right', autoClose: 3000 });
      }
    },
    [picked, save, tree, updateSave],
  );

  const applyMathToPicked = useCallback(
    (op: 'add' | 'sub' | 'mul', operand: number) => {
      if (!tree || !save) return;
      let applied = 0;
      let skipped = 0;
      const nextSave = picked.reduce((next, row) => {
        if (row.node.editable !== 'number' || typeof row.value !== 'number') {
          skipped++;
          return next;
        }
        const raw = op === 'add' ? row.value + operand : op === 'sub' ? row.value - operand : row.value * operand;
        if (!Number.isFinite(raw)) {
          skipped++;
          return next;
        }
        const val = row.node.integer ? Math.round(raw) : raw;
        if (row.node.integer && !Number.isSafeInteger(val)) {
          skipped++;
          return next;
        }
        try {
          const updated = tree.setValue(next, row.node, val);
          applied++;
          return updated;
        } catch {
          skipped++;
          return next;
        }
      }, save);
      if (applied > 0) updateSave(() => nextSave);
      if (skipped > 0) {
        toast.info(`已修改 ${applied} 项，跳过 ${skipped} 项（非数字、溢出或只读）。`, { position: 'bottom-right', autoClose: 3000 });
      }
    },
    [picked, save, tree, updateSave],
  );

  return (
    <>
      {picked.length > 0 && (
        <BatchValueBar
          nodes={picked.map((row) => row.node)}
          itemName="变量"
          onApply={applyToPicked}
          onMath={applyMathToPicked}
          onClear={() => setSelected(new Set())}
        />
      )}
      <DataTable
        stateKey="named-variables"
        rows={rows}
        columns={columns}
        rowKey={(r) => r.name}
        filters={filters}
        itemName="变量"
        rowChanged={changed}
        selection={{ selected, onChange: setSelected }}
      />
    </>
  );
};

export default NamedVariablesContent;

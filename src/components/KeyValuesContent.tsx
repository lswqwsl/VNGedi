import React, { useCallback, useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import DataTable, { Column } from './DataTable';
import { SwitchInput } from '../styles/ItemsContentStyles';
import ValueInput from './ValueInput';
import BatchValueBar from './BatchValueBar';
import PinButton from './PinButton';
import { EditorCell } from './tableCells';
import { useContent } from '../context/ContentContext';
import { useSaveEditor } from '../hooks/useSaveEditor';
import { KeyValue, TreeValue } from '../formats';
import { toast } from 'react-toastify';
import { CATEGORIES } from '../formats/renpy/lexicon';
import { isPlayerSubject } from '../formats/renpy/stats';
import { getPins, togglePin } from '../utils/pins';

/** Variables the player pinned themselves; they lead the list. */
const PINNED = 'pinned';
const PINNED_LABEL = '我固定的';

const Chips = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
  font-size: 13px;
`;

const Chip = styled.button<{ $on: boolean }>`
  padding: 4px 12px;
  border-radius: 14px;
  font-size: 13px;
  cursor: pointer;
  border: 1px solid ${({ theme, $on }) => ($on ? theme.selectedBackground : theme.borderColor)};
  background-color: ${({ theme, $on }) => ($on ? theme.selectedBackground : 'transparent')};
  color: ${({ theme, $on }) => ($on ? theme.selectedColor : theme.color)};
  &:hover {
    border-color: ${({ theme }) => theme.selectedBackground};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.primaryColor};
    outline-offset: 1px;
  }
`;

const Count = styled.span`
  opacity: 0.6;
  font-size: 12px;
  margin-left: 2px;
`;

const Hint = styled.p`
  margin: 0 0 10px;
  font-size: 12px;
  line-height: 1.5;
  opacity: 0.75;
`;

const Nothing = styled.div`
  max-width: 660px;
  padding: 18px 20px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => theme.borderColor};
  background-color: ${({ theme }) => theme.itemBackground};
  font-size: 14px;
  line-height: 1.7;
  p {
    margin: 0 0 8px;
  }
  code {
    padding: 1px 5px;
    border-radius: 3px;
    background-color: ${({ theme }) => theme.inputBackground};
    font-size: 13px;
  }
`;

const NameCell = styled.span`
  display: flex;
  align-items: center;
  min-width: 0;
`;

const RawName = styled.span`
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: Consolas, Menlo, monospace;
  font-size: 11.5px;
  opacity: 0.72;
`;

const Subject = styled.span`
  font-weight: 600;
`;

const SubjectNote = styled.span`
  margin-left: 4px;
  font-size: 11px;
  opacity: 0.55;
`;

/**
 * A value the game keeps as a short list ("mc.stats.charisma" = [3, 0]) is one
 * row with one box per entry: both numbers are there to read and to change, and
 * the small "[0]" says which entry a box is.
 */
const SlotBoxes = styled.span`
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
`;

const SlotBox = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
`;

const SlotIndex = styled.span`
  font-family: Consolas, Menlo, monospace;
  font-size: 10.5px;
  opacity: 0.55;
`;

/**
 * The page most players need: money, how much each character likes them, how
 * far each character has fallen, their own stats — picked out of the save's
 * thousands of variables by name and labelled in Chinese.
 *
 * A game whose names the word list doesn't know shows nothing here; the star on
 * the Variables page puts any variable of it on this page by hand.
 */
const KeyValuesContent: React.FC = () => {
  const { content } = useContent();
  const { format, tree, save, origin, updateSave } = useSaveEditor();
  const gameName = content.gameName ?? '';
  /** null: every category. */
  const [category, setCategory] = useState<string | null>(null);
  const [pins, setPins] = useState<string[]>(() => getPins(gameName));
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    setPins(getPins(gameName));
    setCategory(null);
    setSelected(new Set());
  }, [gameName]);

  const onPin = useCallback(
    (name: string) => {
      const next = togglePin(gameName, name);
      setPins(next);
      if (!next.includes(name)) setSelected((current) => {
        const copy = new Set(current);
        copy.delete(name);
        return copy;
      });
    },
    [gameName],
  );

  /** Original values from the loaded save, computed once per open/save instead of on every edit. */
  const originValues = useMemo(() => {
    if (!format?.namedVariables || !tree || !origin) return new Map<string, TreeValue | undefined>();
    const map = new Map<string, TreeValue | undefined>();
    for (const v of format.namedVariables(origin)) {
      map.set(v.name, tree.valueOf(origin, v.node));
    }
    return map;
  }, [format, tree, origin]);

  const pinSet = useMemo(() => new Set(pins), [pins]);

  /** What the word list recognized, minus what is pinned (that leads the list instead). */
  const recognized = useMemo((): KeyValue[] => {
    if (!format?.keyValues || !save) return [];
    return format.keyValues(save).filter((row) => !pinSet.has(row.name));
  }, [format, save, pinSet]);

  /** The pinned ones, looked up by name in this save. */
  const pinnedRows = useMemo((): KeyValue[] => {
    if (!format?.namedVariables || !save || pins.length === 0) return [];
    const byName = new Map(format.namedVariables(save).map((variable) => [variable.name, variable.node]));
    const rows: KeyValue[] = [];
    for (const name of pins) {
      const node = byName.get(name);
      if (node) rows.push({ name, node, label: '自选', category: PINNED, categoryLabel: PINNED_LABEL });
    }
    return rows;
  }, [format, save, pins]);

  const all = useMemo(() => [...pinnedRows, ...recognized], [pinnedRows, recognized]);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of all) map.set(row.category, (map.get(row.category) ?? 0) + 1);
    return map;
  }, [all]);

  const rows = useMemo(() => (category ? all.filter((row) => row.category === category) : all), [all, category]);
  const picked = useMemo(() => rows.filter((row) => selected.has(row.name)), [rows, selected]);

  const onCommit = useCallback(
    (node: KeyValue['node'], value: TreeValue) => updateSave((current) => tree!.setValue(current, node, value)),
    [tree, updateSave],
  );

  /** Sets every picked row in one step (undo brings them all back together). */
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

  const columns = useMemo((): Column<KeyValue>[] => {
    /** What the character column shows. */
    const whose = (row: KeyValue) => row.subjectLabel ?? row.subject ?? '-';
    return [
      {
        key: 'subject',
        label: '角色',
        width: '15%',
        align: 'left',
        title: '这个数值属于谁（变量名里的角色，认识的名字会译成中文）',
        // The sort column's value carries a rank so the player's own rows lead
        // (their money is the one being edited, out of 39 characters' money).
        value: (row) => `${isPlayerSubject(row.subject) ? '0' : '1'} ${whose(row)}`,
        matches: (row, query) => {
          const text = query.trim().toLowerCase();
          return whose(row).toLowerCase().includes(text) || (row.subject ?? '').toLowerCase().includes(text);
        },
        render: (row) =>
          row.subject ? (
            <span title={`变量名里的 ${row.subject}`}>
              <Subject>{row.subjectLabel ?? row.subject}</Subject>
              {row.subjectLabel && <SubjectNote>{row.subject}</SubjectNote>}
            </span>
          ) : (
            <span title="不属于某个角色">{row.name.includes('.') ? row.name.split('.')[0] : '-'}</span>
          ),
      },
    {
      key: 'label',
      label: '项目',
      width: '12%',
      align: 'left',
      title: '这个数值是什么（按变量名识别；自己固定的显示为「自选」）',
      value: (row) => row.label,
    },
    {
      key: 'name',
      label: '变量',
      width: '30%',
      align: 'left',
      title: '存档里这个变量的原名。点★把它固定到这一页（认不出的游戏可以这样自己挑）',
      value: (row) => row.name,
      render: (row) => (
        <NameCell>
          <PinButton name={row.name} pinned={pinSet.has(row.name)} onToggle={() => onPin(row.name)} />
          <RawName title={row.name}>{row.name}</RawName>
        </NameCell>
      ),
    },
    {
      key: 'value',
      label: '数值',
      width: '43%',
      value: (row) => (typeof row.node.value === 'number' || typeof row.node.value === 'boolean' ? row.node.value : null),
      render: (row) => {
        const label = `${row.subjectLabel ?? row.subject ?? ''} ${row.label}`.trim();
        // A number the game keeps as a short list: one box per entry, side by side.
        if (row.slots && row.slots.length > 1) {
          return (
            <SlotBoxes role="group" aria-label={`${label} 在存档里存成一串 ${row.slots.length} 个数，每格一个输入框`}>
              {row.slots.map((slot) => {
                const orig = originValues.get(slot.name);
                const slotChanged = orig !== undefined && slot.node.value !== orig;
                return (
                  <SlotBox key={slot.index} title={slot.name}>
                    <SlotIndex aria-hidden="true">[{slot.index}]</SlotIndex>
                    <ValueInput
                      value={slot.node.value as number | string}
                      mode={slot.node.editable === 'string' ? 'text' : 'number'}
                      integer={slot.node.integer}
                      changed={slotChanged}
                      label={`${label}（${slot.name}）`}
                      onCommit={(next) => onCommit(slot.node, next)}
                    />
                  </SlotBox>
                );
              })}
            </SlotBoxes>
          );
        }
        const node = row.node;
        const orig = originValues.get(row.name);
        const changed = orig !== undefined && node.value !== orig;
        const revert = changed ? () => onCommit(node, orig as TreeValue) : undefined;
        const original = orig !== undefined ? (orig === null ? 'None' : String(orig)) : node.value === null ? 'None' : String(node.value);
        if (node.editable === 'boolean') {
          return (
            <EditorCell label={`${label} 的数值`} original={original} onRevert={revert}>
              <SwitchInput
                type="checkbox"
                checked={node.value === true}
                $changed={changed}
                aria-label={`${label}（${row.name}）的数值`}
                onChange={() => onCommit(node, node.value !== true)}
              />
            </EditorCell>
          );
        }
        if (node.editable === 'number' || node.editable === 'string') {
          return (
            <EditorCell label={`${label} 的数值`} original={original} onRevert={revert}>
              <ValueInput
                value={node.value as number | string}
                mode={node.editable === 'number' ? 'number' : 'text'}
                integer={node.integer}
                changed={changed}
                label={`${label}（${row.name}）的数值`}
                onCommit={(next) => onCommit(node, next)}
              />
            </EditorCell>
          );
        }
        return <span title="只读">{original}</span>;
      },
    },
    ];
  }, [onCommit, onPin, pinSet, originValues]);

  const isRowChanged = useCallback(
    (row: KeyValue) => {
      if (row.slots && row.slots.length > 1) {
        return row.slots.some((slot) => {
          const orig = originValues.get(slot.name);
          return orig !== undefined && slot.node.value !== orig;
        });
      }
      const orig = originValues.get(row.name);
      return orig !== undefined && row.node.value !== orig;
    },
    [originValues],
  );

  const applyMathToPicked = useCallback(
    (op: 'add' | 'sub' | 'mul', operand: number) => {
      if (!tree || !save) return;
      let applied = 0;
      let skipped = 0;
      const nextSave = picked.reduce((next, row) => {
        const targets = row.slots && row.slots.length > 0 ? row.slots.map((s) => s.node) : [row.node];
        let acc = next;
        for (const node of targets) {
          if (node.editable !== 'number' || typeof node.value !== 'number') {
            skipped++;
            continue;
          }
          const raw = op === 'add' ? node.value + operand : op === 'sub' ? node.value - operand : node.value * operand;
          if (!Number.isFinite(raw)) {
            skipped++;
            continue;
          }
          const val = node.integer ? Math.round(raw) : raw;
          if (node.integer && !Number.isSafeInteger(val)) {
            skipped++;
            continue;
          }
          try {
            acc = tree.setValue(acc, node, val);
            applied++;
          } catch {
            skipped++;
          }
        }
        return acc;
      }, save);
      if (applied > 0) updateSave(() => nextSave);
      if (skipped > 0) {
        toast.info(`已修改 ${applied} 项，跳过 ${skipped} 项（非数字、溢出或只读）。`, { position: 'bottom-right', autoClose: 3000 });
      }
    },
    [picked, save, tree, updateSave],
  );

  const chips = CATEGORIES.filter((info) => counts.has(info.id));

  if (all.length === 0) {
    return (
      <Nothing>
        <p>
          <strong>这个存档里没认出金钱、好感度这类数值。</strong>
        </p>
        <p>
          这些条目是<em>按变量名</em>认出来的（<code>money</code>、<code>aff</code>、<code>corruption</code>、
          <code>hp</code>……）。这款游戏可能用了自己的命名方式，所以一个都没对上。
        </p>
        <p>
          去左侧的「变量」页：名称列可以搜索（试试 <code>money</code>、<code>love</code>、<code>aff</code>、
          <code>rel</code>、<code>corrupt</code>），找到后点它前面的 <strong>☆</strong> ——
          这个变量就会固定到本页，这款游戏的每个存档都能看到；数值也照样能直接改。
        </p>
      </Nothing>
    );
  }

  return (
    <>
      <Chips role="group" aria-label="按类别筛选">
        <Chip type="button" $on={category === null} aria-pressed={category === null} onClick={() => setCategory(null)}>
          全部<Count>{all.length}</Count>
        </Chip>
        {counts.has(PINNED) && (
          <Chip type="button" $on={category === PINNED} aria-pressed={category === PINNED} title="你自己用★固定的变量" onClick={() => setCategory(category === PINNED ? null : PINNED)}>
            {PINNED_LABEL}
            <Count>{counts.get(PINNED)}</Count>
          </Chip>
        )}
        {chips.map((info) => (
          <Chip
            key={info.id}
            type="button"
            $on={category === info.id}
            aria-pressed={category === info.id}
            title={info.hint}
            onClick={() => setCategory(category === info.id ? null : info.id)}
          >
            {info.label}
            <Count>{counts.get(info.id)}</Count>
          </Chip>
        ))}
      </Chips>
      <Hint>
        按变量名认出来的常用数值，可能不全 —— 完整列表在「变量」页，那里点 <strong>☆</strong> 可以把任意变量固定到本页。
        有的游戏把一个数值存成一小串（<code>mc.stats.charisma[0]</code>、<code>[1]</code>），这里合成一行，
        数值栏里就是每格一个输入框，<code>[0]</code> <code>[1]</code> 标着是第几格，都能直接改。
        改错了按 <kbd>Ctrl</kbd>+<kbd>Z</kbd> 撤销。
      </Hint>
      {picked.length > 0 && (
        <BatchValueBar
          nodes={picked.map((row) => row.node)}
          itemName="数值"
          onApply={applyToPicked}
          onMath={applyMathToPicked}
          onClear={() => setSelected(new Set())}
        />
      )}
      <DataTable
        stateKey="key-values"
        rows={rows}
        columns={columns}
        rowKey={(row) => row.name}
        initialSort={{ key: 'subject', direction: 'asc' }}
        itemName="数值"
        rowChanged={isRowChanged}
        selection={{ selected, onChange: setSelected }}
      />
    </>
  );
};

export default KeyValuesContent;

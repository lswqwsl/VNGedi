import React, { useCallback, useMemo } from 'react';
import { SwitchInput } from '../styles/ItemsContentStyles';
import DataTable, { Column, QuickFilter } from './DataTable';
import { EditorCell, gapColumn, matchesBoolean, oldColumn } from './tableCells';
import { useSaveEditor } from '../hooks/useSaveEditor';
import { CHANGED_HELP } from './columnHelp';

interface Row {
  id: number;
  name: string;
  state: boolean;
  /** State when the file was opened. */
  origin: boolean;
  /** State in the previously opened save of this game; null when there is none. */
  old: boolean | null;
  /** Whether the state changed since that previous save; null when there is none. */
  gap: boolean | null;
}

const SwitchesContent: React.FC = () => {
  const { editor, save, origin, old, database, update } = useSaveEditor();

  const rows = useMemo((): Row[] => {
    if (!editor || !save) return [];
    const current = editor.getSwitches(save);
    const loaded = origin ? editor.getSwitches(origin) : [];
    const previous = old ? editor.getSwitches(old) : null;

    const row = (id: number, name: string): Row => {
      const originState = !!loaded[id];
      const oldState = previous ? !!previous[id] : null;
      return {
        id,
        name,
        state: !!current[id],
        origin: originState,
        old: oldState,
        gap: oldState === null ? null : originState !== oldState,
      };
    };

    // Slot 0 is never used by RPG Maker. With a database, unnamed switches are skipped.
    const names = database?.system?.switches;
    if (names?.length) {
      return names.flatMap((name, id) => (id > 0 && name ? [row(id, name)] : []));
    }
    return current.flatMap((_, id) => (id > 0 ? [row(id, `开关#${id}`)] : []));
  }, [editor, save, origin, old, database]);

  const onToggle = useCallback(
    (id: number, value: boolean) => update((ed, s) => ed.setSwitch(s, id, value)),
    [update],
  );

  const columns = useMemo((): Column<Row>[] => [
    { key: 'id', label: 'ID', width: '7%', placeholder: '#', value: (r) => r.id },
    { key: 'name', label: '名称', width: '51%', align: 'left', value: (r) => r.name },
    {
      key: 'state',
      label: '数值',
      width: '14%',
      title: CHANGED_HELP,
      placeholder: '开 / 关',
      value: (r) => r.state,
      matches: (r, q) => matchesBoolean(r.state, q, ['开', '关']),
      render: (r) => (
        <EditorCell
          label={r.name}
          original={r.origin ? '开' : '关'}
          onRevert={r.state !== r.origin ? () => onToggle(r.id, r.origin) : undefined}
        >
          <SwitchInput
            type="checkbox"
            checked={r.state}
            $changed={r.state !== r.origin}
            aria-label={`${r.name}`}
            onChange={() => onToggle(r.id, !r.state)}
          />
        </EditorCell>
      ),
    },
    oldColumn('旧数值', (r) => r.old, '14%', true),
    gapColumn((r) => r.gap, '14%', true),
  ], [onToggle]);

  const filters = useMemo((): QuickFilter<Row>[] => [
    { key: 'on', label: '仅已开启', test: (r) => r.state },
    { key: 'changed', label: '仅已修改', title: '打开文件后修改过', test: (r) => r.state !== r.origin },
    {
      key: 'differs',
      label: '与旧存档不同',
      title: old ? '与上次打开的同游戏存档不同' : '请先打开这款游戏的一个较早存档',
      test: (r) => r.gap === true,
      disabled: !old,
    },
  ], [old]);

  return (
    <DataTable
      stateKey="switches"
      rows={rows}
      columns={columns}
      rowKey={(r) => r.id}
      filters={filters}
      itemName="开关"
      rowChanged={(r) => r.state !== r.origin}
    />
  );
};

export default SwitchesContent;

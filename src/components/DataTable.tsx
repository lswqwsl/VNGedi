import { KeyboardEvent, ReactNode, useEffect, useMemo, useState } from 'react';
import { useRemembered } from '../hooks/useRemembered';
import styled from 'styled-components';
import {
  ClearSearchButton,
  SearchField,
  SearchInput,
  Table,
  TableCell,
  TableContainer,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Truncate,
} from '../styles/ItemsContentStyles';

/** A sortable/searchable cell value; null is shown as "-" (e.g. no previous save to compare). */
export type CellValue = string | number | boolean | null;

export type CellAlign = 'left' | 'center' | 'right';

export interface Column<Row> {
  key: string;
  label: string;
  width: string;
  /** Text alignment of the column (default center): names left, numbers right. */
  align?: CellAlign;
  /** Tooltip on the header explaining the column. */
  title?: string;
  placeholder?: string;
  value: (row: Row) => CellValue;
  /** Custom cell content (inputs etc.); defaults to the value. */
  render?: (row: Row, index: number, visibleRows: Row[]) => ReactNode;
  /** Custom search; defaults to "value contains query" (case-insensitive). */
  matches?: (row: Row, query: string) => boolean;
}

/** A toggle above the table that keeps only some rows (e.g. "Owned only"). */
export interface QuickFilter<Row> {
  key: string;
  label: string;
  title?: string;
  test: (row: Row) => boolean;
  /** Greyed out, e.g. "Different from old save" with no previous save open. */
  disabled?: boolean;
}

interface DataTableProps<Row> {
  /** Unique per tab: keeps its searches, filters and sorting when switching tabs. */
  stateKey: string;
  rows: Row[];
  columns: Column<Row>[];
  rowKey: (row: Row) => string | number;
  initialSort?: { key: string; direction: 'asc' | 'desc' };
  filters?: QuickFilter<Row>[];
  /** What a row is, for the counter: "items", "switches"... */
  itemName?: string;
  /** Rows edited since the file was opened get a marker. */
  rowChanged?: (row: Row) => boolean;
  /**
   * Picking rows to act on all at once: adds a checkbox column and a "pick
   * all" box above it. The picked rows are the ones the caller's action bar
   * (rendered by the caller) works on.
   */
  selection?: {
    selected: ReadonlySet<string>;
    onChange: (next: ReadonlySet<string>) => void;
  };
}

type SortDirection = 'asc' | 'desc';

/**
 * Rows rendered at first, and added each time the last one scrolls into view.
 * Kept small: rows hold inputs, and rendering hundreds at once (e.g. when a
 * filter is turned off) made the table stall.
 */
const PAGE_SIZE = 100;
/** The next page is added when this many rows from the end come into view, before the end is reached. */
const LOAD_AHEAD = 30;

/** Label + sort arrow on one line above the search box; cut with "…" if the column is narrow. */
const HeaderButton = styled.button<{ $align: CellAlign }>`
  all: unset;
  display: block;
  box-sizing: border-box;
  width: 100%;
  margin-bottom: 4px;
  text-align: ${({ $align }) => $align};
  cursor: pointer;
  user-select: none;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.primaryColor};
    border-radius: 2px;
  }
`;

const SortArrow = styled.span<{ $active: boolean }>`
  display: inline-block;
  width: 1em;
  margin-left: 2px;
  color: ${({ theme, $active }) => ($active ? theme.primaryColor : theme.borderColor)};
`;

const Toolbar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  font-size: 13px;
`;

const FilterChip = styled.button<{ $on: boolean }>`
  padding: 3px 10px;
  border-radius: 12px;
  font-size: 12px;
  cursor: pointer;
  border: 1px solid ${({ theme, $on }) => ($on ? theme.selectedBackground : theme.borderColor)};
  background-color: ${({ theme, $on }) => ($on ? theme.selectedBackground : 'transparent')};
  color: ${({ theme, $on }) => ($on ? theme.selectedColor : theme.color)};
  &:hover:not(:disabled) {
    border-color: ${({ theme }) => theme.selectedBackground};
  }
  &:disabled {
    opacity: 0.45;
    cursor: default;
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.primaryColor};
    outline-offset: 1px;
  }
`;

const Count = styled.span`
  margin-left: auto;
  opacity: 0.75;
  white-space: nowrap;
`;

const EmptyRow = styled.td`
  padding: 24px 8px;
  text-align: center;
  opacity: 0.7;
`;

/** The checkbox that picks a row (or every row in view). */
const PickBox = styled.input.attrs({ type: 'checkbox' })`
  width: 14px;
  height: 14px;
  margin: 0;
  vertical-align: middle;
  cursor: pointer;
  accent-color: ${({ theme }) => theme.primaryColor};
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.primaryColor};
    outline-offset: 2px;
  }
`;

const PickCell = styled(TableCell)`
  width: 30px;
  padding-left: 25px;
`;

export const display = (value: CellValue): ReactNode =>
  value === null ? '-' : typeof value === 'boolean' ? (value ? '1' : '0') : value;

/**
 * Keyboard moves between the editors of one column: Enter / Shift+Enter go to
 * the next / previous row; ↑ / ↓ too, except in number inputs, where they
 * still step the value.
 */
function moveBetweenRows(event: KeyboardEvent<HTMLTableSectionElement>) {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || event.altKey || event.ctrlKey || event.metaKey) return;
  let step = 0;
  if (event.key === 'Enter') step = event.shiftKey ? -1 : 1;
  else if (input.type !== 'number' && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) step = event.key === 'ArrowDown' ? 1 : -1;
  if (!step) return;

  const cell = input.closest('td');
  let row = cell?.parentElement as HTMLTableRowElement | null;
  if (!cell || !row) return;
  event.preventDefault();
  while ((row = (step > 0 ? row.nextElementSibling : row.previousElementSibling) as HTMLTableRowElement | null)) {
    const next = row.cells[cell.cellIndex]?.querySelector('input');
    if (next) {
      next.focus();
      if (next.type !== 'checkbox') next.select();
      return;
    }
  }
}

/** null sorts first, numbers numerically (even when mixed with numeric strings), everything else as text. */
function compare(a: CellValue, b: CellValue): number {
  if (a === b) return 0;
  if (a === null) return -1;
  if (b === null) return 1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  const aStr = String(a);
  const bStr = String(b);
  const aNum = aStr.trim() !== '' && /^[-+]?(\d+\.?\d*|\.\d+)$/.test(aStr.trim()) ? Number(aStr) : NaN;
  const bNum = bStr.trim() !== '' && /^[-+]?(\d+\.?\d*|\.\d+)$/.test(bStr.trim()) ? Number(bStr) : NaN;
  if (Number.isFinite(aNum) && Number.isFinite(bNum)) return aNum - bNum;
  return aStr.localeCompare(bStr, undefined, { numeric: true });
}

function DataTable<Row>({
  stateKey,
  rows,
  columns,
  rowKey,
  initialSort,
  filters = [],
  itemName = '行',
  rowChanged,
  selection,
}: DataTableProps<Row>) {
  const [queries, setQueries] = useRemembered<Record<string, string>>(`${stateKey}.queries`, {});
  const [activeFilters, setActiveFilters] = useRemembered<string[]>(`${stateKey}.filters`, []);
  const [sort, setSort] = useRemembered<{ key: string; direction: SortDirection }>(
    `${stateKey}.sort`,
    initialSort ?? { key: columns[0].key, direction: 'asc' },
  );
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [trigger, setTrigger] = useState<HTMLTableRowElement | null>(null);

  // A new observer for each trigger row (LOAD_AHEAD rows from the end): it
  // reports right away whether that row is in view, so pages keep coming
  // until the view is filled, and the next page is ready before the end.
  useEffect(() => {
    if (!trigger) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setVisibleCount((count) => count + PAGE_SIZE);
    });
    observer.observe(trigger);
    return () => observer.disconnect();
  }, [trigger]);

  // A new search, filter or sort starts from the first page again.
  useEffect(() => setVisibleCount(PAGE_SIZE), [queries, activeFilters, sort]);

  const sortedRows = useMemo(() => {
    const active = columns.filter((column) => queries[column.key]);
    const toggles = filters.filter((filter) => !filter.disabled && activeFilters.includes(filter.key));
    const filtered = rows.filter(
      (row) =>
        toggles.every((filter) => filter.test(row)) &&
        active.every((column) => {
          const query = queries[column.key].trim();
          return column.matches
            ? column.matches(row, query)
            : String(display(column.value(row))).toLowerCase().includes(query.toLowerCase());
        }),
    );
    const sortColumn = columns.find((column) => column.key === sort.key) ?? columns[0];
    const sign = sort.direction === 'asc' ? 1 : -1;
    return filtered.sort((a, b) => sign * compare(sortColumn.value(a), sortColumn.value(b)));
  }, [rows, columns, queries, filters, activeFilters, sort]);

  const onSort = (key: string) =>
    setSort((current) =>
      current.key === key
        ? { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
        : { key, direction: 'asc' },
    );

  const toggleFilter = (key: string) =>
    setActiveFilters((current) => (current.includes(key) ? current.filter((k) => k !== key) : [...current, key]));

  const visibleRows = sortedRows.slice(0, visibleCount);
  const triggerIndex = visibleRows.length < sortedRows.length ? Math.max(0, visibleRows.length - LOAD_AHEAD) : -1;
  const narrowed = sortedRows.length !== rows.length;

  // Whichever rows the current search and filters leave: "pick all" means those.
  const shownKeys = selection ? sortedRows.map((row) => String(rowKey(row))) : [];
  const pickedAll = selection ? shownKeys.length > 0 && shownKeys.every((key) => selection.selected.has(key)) : false;
  const pickedSome = selection ? shownKeys.some((key) => selection.selected.has(key)) : false;
  const toggleAll = () => {
    if (!selection) return;
    const next = new Set(selection.selected);
    for (const key of shownKeys) {
      if (pickedAll) next.delete(key);
      else next.add(key);
    }
    selection.onChange(next);
  };
  const toggleRow = (key: string) => {
    if (!selection) return;
    const next = new Set(selection.selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    selection.onChange(next);
  };

  return (
    <>
      <Toolbar>
        {filters.map((filter) => {
          const on = !filter.disabled && activeFilters.includes(filter.key);
          return (
            <FilterChip
              key={filter.key}
              type="button"
              $on={on}
              aria-pressed={on}
              disabled={filter.disabled}
              title={filter.title}
              onClick={() => toggleFilter(filter.key)}
            >
              {on ? '✓ ' : ''}
              {filter.label}
            </FilterChip>
          );
        })}
        <Count aria-live="polite">
          {narrowed
            ? `显示 ${sortedRows.length.toLocaleString()} / 共 ${rows.length.toLocaleString()} 项`
            : `共 ${rows.length.toLocaleString()} 项`}
        </Count>
      </Toolbar>
      <TableContainer>
        <Table>
          <TableHeader>
            <tr>
              {selection && (
                <TableHeaderCell width="30px" title="勾选多行，一次修改它们">
                  <PickBox
                    aria-label={pickedAll ? '取消全选' : `选中当前 ${sortedRows.length} 行`}
                    title={pickedAll ? '取消全选' : `选中当前显示的 ${sortedRows.length} 行`}
                    checked={pickedAll}
                    ref={(box) => {
                      if (box) box.indeterminate = !pickedAll && pickedSome;
                    }}
                    onChange={toggleAll}
                  />
                </TableHeaderCell>
              )}
              {columns.map((column) => {
                const active = sort.key === column.key;
                const query = queries[column.key] ?? '';
                const align = column.align ?? 'center';
                return (
                  <TableHeaderCell key={column.key} width={column.width} title={column.title}>
                    <HeaderButton
                      $align={align}
                      onClick={() => onSort(column.key)}
                      aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}
                    >
                      {column.label}
                      <SortArrow $active={active} aria-hidden>
                        {active ? (sort.direction === 'asc' ? '▲' : '▼') : '↕'}
                      </SortArrow>
                    </HeaderButton>
                    <SearchField>
                      <SearchInput
                        type="text"
                        placeholder={column.placeholder ?? '搜索'}
                        aria-label={`搜索${column.label}`}
                        value={query}
                        $active={query !== ''}
                        title={query ? `正在筛选${column.label}：“${query}”` : undefined}
                        onChange={(e) => setQueries((q) => ({ ...q, [column.key]: e.target.value }))}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setQueries((q) => ({ ...q, [column.key]: '' }));
                        }}
                      />
                      {query && (
                        <ClearSearchButton
                          type="button"
                          aria-label={`清除${column.label}搜索`}
                          title="清除 (Esc)"
                          onClick={() => setQueries((q) => ({ ...q, [column.key]: '' }))}
                        >
                          ✕
                        </ClearSearchButton>
                      )}
                    </SearchField>
                  </TableHeaderCell>
                );
              })}
            </tr>
          </TableHeader>
          <tbody onKeyDown={moveBetweenRows}>
            {visibleRows.length === 0 && (
              <tr>
                <EmptyRow colSpan={columns.length + (selection ? 1 : 0)}>
                  {rows.length === 0 ? `这里没有${itemName}。` : '无匹配结果，清除搜索或筛选以显示更多。'}
                </EmptyRow>
              </tr>
            )}
            {visibleRows.map((row, index) => (
              <TableRow
                key={rowKey(row)}
                ref={index === triggerIndex ? setTrigger : undefined}
                $changed={rowChanged?.(row) ?? false}
              >
                {selection && (
                  <PickCell>
                    <PickBox
                      aria-label={selection.selected.has(String(rowKey(row))) ? '取消选中这一行' : '选中这一行'}
                      checked={selection.selected.has(String(rowKey(row)))}
                      onChange={() => toggleRow(String(rowKey(row)))}
                    />
                  </PickCell>
                )}
                {columns.map((column) => (
                  <TableCell key={column.key} $align={column.align ?? 'center'}>
                    {column.render ? (
                      column.render(row, index, visibleRows)
                    ) : (
                      <Truncate title={String(display(column.value(row)))}>{display(column.value(row))}</Truncate>
                    )}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </tbody>
        </Table>
      </TableContainer>
    </>
  );
}

export default DataTable;

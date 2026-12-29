import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { useSaveEditor } from '../hooks/useSaveEditor';
import { useRemembered } from '../hooks/useRemembered';
import { TreeNode, TreeValue } from '../formats';
import { activeSearch, SwitchInput } from '../styles/ItemsContentStyles';
import ValueInput from './ValueInput';
import { parseQuery } from './advanced/query';
import { applySuggestion, fieldAtEnd, suggestions, Vocabulary, VocabularyCollector } from './advanced/suggest';
import { EditorCell } from './tableCells';
import { withNames } from './advanced/names';
import { readSetting, writeSetting } from '../utils/storage';
import { ChildCache, CompareMode, SearchResult, SearchSpec, TreeRefine, TreeSearch } from './advanced/searchEngine';

/** Children shown per node before "Show more" (map data arrays can be huge). */
const PAGE_SIZE = 200;
/** Nodes searched (or results refined) per slice before yielding to the UI. */
const SEARCH_SLICE = 4_000;
const REFINE_SLICE = 50;

/** A search or refine that runs in slices. */
interface Job {
  results: SearchResult[];
  visited: number;
  step(budget: number): boolean;
}

/**
 * The tab fills the window: the search and its results stay in place and only
 * the save tree scrolls, so jumping to a result never scrolls the results away.
 * (Very short windows still scroll the page, keeping the tree usable.)
 */
const Wrapper = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  height: 100%;
  min-height: 380px;
  color: ${({ theme }) => theme.color};
`;

const Notice = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px 6px 12px;
  border-radius: 8px;
  font-size: 13px;
  background-color: ${({ theme }) => theme.changedBackground};
  border: 1px solid ${({ theme }) => theme.changedBorder};
`;

const Toolbar = styled.form`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
`;

/** The search box and its suggestion list. */
const SearchWrap = styled.div`
  position: relative;
  flex: 1;
  min-width: 260px;
  max-width: 460px;
`;

const SearchBox = styled.input<{ $active: boolean }>`
  box-sizing: border-box;
  width: 100%;
  padding: 6px 8px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.borderColor};
  background-color: ${({ theme }) => theme.inputBackground};
  color: ${({ theme }) => theme.inputTextColor};
  ${({ $active }) => $active && activeSearch}
`;

const SuggestList = styled.ul`
  position: absolute;
  z-index: 20;
  top: calc(100% + 2px);
  left: 0;
  right: 0;
  max-height: 260px;
  overflow: auto;
  margin: 0;
  padding: 4px;
  list-style: none;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.borderColor};
  background-color: ${({ theme }) => theme.itemBackground};
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.25);
  font-size: 13px;
`;

const SuggestItem = styled.li<{ $active: boolean }>`
  padding: 3px 8px;
  border-radius: 4px;
  cursor: pointer;
  font-family: Consolas, Menlo, monospace;
  background-color: ${({ theme, $active }) => ($active ? theme.hoverBackground : 'transparent')};
  &:hover {
    background-color: ${({ theme }) => theme.hoverBackground};
  }
`;

const SuggestNote = styled.li`
  padding: 3px 8px;
  opacity: 0.7;
`;

const Select = styled.select`
  padding: 5px 6px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.borderColor};
  background-color: ${({ theme }) => theme.inputBackground};
  color: ${({ theme }) => theme.inputTextColor};
`;

const Check = styled.label`
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  white-space: nowrap;
`;

const Button = styled.button`
  padding: 6px 12px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.borderColor};
  background-color: ${({ theme }) => theme.itemBackground};
  color: ${({ theme }) => theme.color};
  cursor: pointer;
  &:hover:not(:disabled) {
    background-color: ${({ theme }) => theme.hoverBackground};
  }
  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
`;

const Chip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 4px 2px 10px;
  border-radius: 12px;
  font-size: 12px;
  border: 1px solid ${({ theme }) => theme.primaryColor};
`;

const ChipClose = styled.button`
  all: unset;
  cursor: pointer;
  padding: 0 6px;
`;

const Help = styled.div`
  padding: 8px 12px;
  border-radius: 8px;
  font-size: 13px;
  border: 1px solid ${({ theme }) => theme.borderColor};
  table {
    border-collapse: collapse;
  }
  td {
    padding: 2px 12px 2px 0;
    vertical-align: top;
  }
  code {
    font-family: Consolas, Menlo, monospace;
    font-weight: 600;
  }
`;

const ErrorText = styled.div`
  font-size: 13px;
  color: #d9534f;
`;

/** A titled box; the search results and the save tree each get one so they read as separate areas. */
const Panel = styled.section<{ $accent?: boolean }>`
  border: 1px solid ${({ theme }) => theme.borderColor};
  border-left: 3px solid ${({ theme, $accent }) => ($accent ? theme.primaryColor : theme.borderColor)};
  border-radius: 8px;
  overflow: hidden;
  background-color: ${({ theme }) => theme.contentBackground};
  /* Keeps its height in the full-window layout; only the tree panel shrinks. */
  flex-shrink: 0;
`;

const PanelHeader = styled.header`
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 10px;
  background-color: ${({ theme }) => theme.headerBackground};
  border-bottom: 1px solid ${({ theme }) => theme.borderColor};
  font-size: 13px;
`;

const PanelTitle = styled.h3`
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
`;

const PanelMeta = styled.span`
  flex: 1;
  min-width: 0;
  font-size: 12px;
  opacity: 0.75;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const SmallButton = styled.button`
  padding: 2px 10px;
  border-radius: 6px;
  font-size: 12px;
  border: 1px solid ${({ theme }) => theme.borderColor};
  background-color: ${({ theme }) => theme.itemBackground};
  color: ${({ theme }) => theme.color};
  cursor: pointer;
  white-space: nowrap;
  &:hover {
    background-color: ${({ theme }) => theme.hoverBackground};
  }
`;

const Results = styled.ul`
  margin: 0;
  padding: 4px;
  overflow: auto;
  list-style: none;
  font-size: 13px;
`;

const ResultItem = styled.li<{ $active: boolean; $withAction?: boolean }>`
  display: grid;
  grid-template-columns: ${({ $withAction }) => ($withAction ? '96px minmax(0, 1fr) auto 22px' : '96px minmax(0, 1fr) auto')};
  align-items: center;
  gap: 10px;
  padding: 3px 8px;
  border-radius: 4px;
  cursor: pointer;
  background-color: ${({ theme, $active }) => ($active ? theme.hoverBackground : 'transparent')};
  box-shadow: ${({ theme, $active }) => ($active ? `inset 3px 0 0 ${theme.primaryColor}` : 'none')};
  &:hover {
    background-color: ${({ theme }) => theme.hoverBackground};
  }
`;

const ResultPath = styled.span`
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const ResultParents = styled.span`
  opacity: 0.6;
`;

const ResultValue = styled.span`
  max-width: 260px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: Consolas, Menlo, monospace;
  text-align: right;
`;

const OldValue = styled.span`
  opacity: 0.6;
  text-decoration: line-through;
`;

/** Undo button in the changes list. */
const UndoButton = styled.button`
  all: unset;
  text-align: center;
  cursor: pointer;
  border-radius: 4px;
  color: ${({ theme }) => theme.changedBorder};
  &:hover {
    background-color: ${({ theme }) => theme.hoverBackground};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.primaryColor};
  }
`;

/** The path of the selected row; each part jumps to that node. */
const Crumbs = styled.nav`
  flex: 1;
  min-width: 0;
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const Crumb = styled.button`
  all: unset;
  cursor: pointer;
  font-family: Consolas, Menlo, monospace;
  color: ${({ theme }) => theme.primaryColor};
  &:hover {
    text-decoration: underline;
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.primaryColor};
  }
`;

/** Drag handle between the results and the tree: sets the height of the results list. */
const Splitter = styled.div`
  flex-shrink: 0;
  height: 8px;
  margin: -6px 0;
  cursor: row-resize;
  display: flex;
  align-items: center;
  justify-content: center;
  touch-action: none;
  &::after {
    content: '';
    width: 48px;
    height: 4px;
    border-radius: 2px;
    background-color: ${({ theme }) => theme.borderColor};
  }
  &:hover::after,
  &:focus-visible::after {
    background-color: ${({ theme }) => theme.primaryColor};
  }
  &:focus-visible {
    outline: none;
  }
`;

const NoticeClose = styled.button`
  all: unset;
  margin-left: auto;
  padding: 0 6px;
  cursor: pointer;
  opacity: 0.7;
  &:hover,
  &:focus-visible {
    opacity: 1;
  }
`;

const TreePanel = styled(Panel)`
  flex: 1;
  min-height: 220px;
  display: flex;
  flex-direction: column;
`;

const TreeBox = styled.div`
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 6px 0;
  font-size: 13px;
`;

const Row = styled.div<{ $depth: number; $highlight: boolean }>`
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 30px;
  padding: 1px 8px 1px ${({ $depth }) => 8 + $depth * 18}px;
  background-color: ${({ theme, $highlight }) => ($highlight ? theme.hoverBackground : 'transparent')};
  box-shadow: ${({ theme, $highlight }) => ($highlight ? `inset 3px 0 0 ${theme.primaryColor}` : 'none')};
  &:hover {
    background-color: ${({ theme }) => theme.hoverBackground};
  }
  &:hover .scope-button {
    visibility: visible;
  }
`;

const Toggle = styled.button`
  all: unset;
  width: 16px;
  text-align: center;
  cursor: pointer;
  opacity: 0.8;
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.primaryColor};
  }
`;

const ScopeButton = styled.button`
  all: unset;
  visibility: hidden;
  cursor: pointer;
  padding: 0 4px;
  opacity: 0.7;
  &:focus-visible {
    visibility: visible;
    outline: 2px solid ${({ theme }) => theme.primaryColor};
  }
`;

/** Database name next to an ID (item, weapon, armor, switch, variable). */
const NameLabel = styled.span`
  font-style: italic;
  white-space: nowrap;
  color: ${({ theme }) => theme.primaryColor};
`;

const Key = styled.span`
  font-family: Consolas, Menlo, monospace;
  font-weight: 600;
  white-space: nowrap;
`;

const Type = styled.span`
  padding: 0 6px;
  border-radius: 8px;
  font-size: 11px;
  white-space: nowrap;
  border: 1px solid ${({ theme }) => theme.borderColor};
  opacity: 0.85;
`;

const ResultType = styled(Type)`
  justify-self: start;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const Muted = styled.span`
  opacity: 0.65;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const ValueEditor = styled(ValueInput)`
  width: 220px;
  text-align: left;
`;

const MoreButton = styled(Button)`
  margin: 2px 0;
  padding: 2px 10px;
  font-size: 12px;
`;

/** `type` names the empty value in the save's own language: nil (Ruby), None (Python), null (JSON). */
const formatValue = (value: TreeValue | undefined, type?: string) =>
  value === null
    ? type === 'None' || type === 'nil' ? type : 'null'
    : typeof value === 'string' ? JSON.stringify(value) : String(value);

/** A key with its database name, e.g. "3 (Potion)". */
const keyText = (node: TreeNode) => (node.label ? `${node.key} (${node.label})` : node.key);
const pathText = (chain: TreeNode[]) => chain.map(keyText).join(' › ');

const COMPARE_LABELS: Record<CompareMode, string> = {
  none: '不比较',
  changed: '与上一个存档相比有变化',
  increased: '增加',
  decreased: '减少',
  unchanged: '没有变化',
};

const SYNTAX: [string, string][] = [
  ['gold', '键、类型或数值中含有 “gold”'],
  ['"Hero"', '键或数值恰好是 Hero'],
  ['/^@stat_/', '正则表达式'],
  ['key:@hp  type:Game_Party  value:99', '只查键、类型或数值其中之一'],
  ['>1000  <=0  =99  !=0  100..200', '数值比较（用 .. 表示区间）'],
  ['party.@gold   actors.**.@hp', '以这些键结尾的路径（* 一层，** 任意层）'],
  ['old:120 =125', '上一个存档中为 120，现在为 125'],
  ['Potion   name:"Hi Potion"', '按游戏数据库中的名称查物品、武器、防具、开关或变量'],
  ['key:@hp >500', '多个条件可组合：必须全部满足'],
];

interface SearchState {
  results: SearchResult[];
  visited: number;
  running: boolean;
  hitLimit: boolean;
  /** "search", "refine" or "changes" (values edited since the file was opened). */
  mode: 'search' | 'refine' | 'changes';
  /** Refine: how many results were re-checked. */
  total?: number;
  /** Stopped (or left by switching tabs) before it finished. */
  interrupted?: boolean;
}

/**
 * Keyboard moves between the value editors of the tree: Enter / Shift+Enter
 * to the next / previous one, and up / down arrows too.
 */
function moveBetweenEditors(event: React.KeyboardEvent<HTMLDivElement>) {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || event.altKey || event.ctrlKey || event.metaKey) return;
  let step = 0;
  if (event.key === 'Enter') step = event.shiftKey ? -1 : 1;
  else if (input.type !== 'number' && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) step = event.key === 'ArrowDown' ? 1 : -1;
  if (!step) return;
  const editors = [...event.currentTarget.querySelectorAll<HTMLInputElement>('[data-node-id] input')];
  const next = editors[editors.indexOf(input) + step];
  event.preventDefault();
  if (!next) return;
  next.focus();
  next.scrollIntoView({ block: 'nearest' });
  if (next.type !== 'checkbox') next.select();
}

/** A search cut off by leaving the tab can't resume; show it as stopped. */
const restoreSearch = (s: SearchState | null) => (s?.running ? { ...s, running: false, interrupted: true } : s);

const RESULTS_HEIGHT_KEY = 'advanced.resultsHeight';
const NOTICE_HIDDEN_KEY = 'advanced.noticeHidden';
const DEFAULT_RESULTS_HEIGHT = 160;
const MIN_RESULTS_HEIGHT = 60;
/** Room the tree keeps when the results are dragged taller. */
const MIN_TREE_HEIGHT = 160;

const AdvancedContent: React.FC = () => {
  const { tree: rawTree, save, origin, old, database, updateSave } = useSaveEditor();
  // IDs labelled with their database names (shown, and found by name).
  const tree = useMemo(() => (rawTree ? withNames(rawTree, database) : undefined), [rawTree, database]);
  const [expanded, setExpanded] = useRemembered<Set<string>>('advanced.expanded', new Set());
  const [pageSizes, setPageSizes] = useRemembered<Record<string, number>>('advanced.pageSizes', {});
  const [highlight, setHighlight] = useRemembered<string | null>('advanced.highlight', null);

  const [query, setQuery] = useRemembered('advanced.query', '');
  const [compare, setCompare] = useRemembered<CompareMode>('advanced.compare', 'none');
  const [editableOnly, setEditableOnly] = useRemembered('advanced.editableOnly', false);
  const [scope, setScope] = useRemembered<Pick<SearchResult, 'chain' | 'indices'> | null>('advanced.scope', null);
  const [showHelp, setShowHelp] = useRemembered('advanced.showHelp', false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useRemembered<SearchState | null>('advanced.search', null, restoreSearch);
  const [selected, setSelected] = useRemembered<Pick<SearchResult, 'chain' | 'indices'> | null>('advanced.selected', null);
  const runner = useRef<{ job: Job; timer?: number } | null>(null);

  // Layout: results list height (dragged, remembered), results collapsed, notice hidden.
  const [resultsHeight, setResultsHeight] = useState(() => Number(readSetting(RESULTS_HEIGHT_KEY)) || DEFAULT_RESULTS_HEIGHT);
  const [resultsCollapsed, setResultsCollapsed] = useRemembered('advanced.resultsCollapsed', false);
  const [noticeHidden, setNoticeHidden] = useState(() => readSetting(NOTICE_HIDDEN_KEY) === 'true');
  const wrapperRef = useRef<HTMLDivElement>(null);
  const resultsRef = useRef<HTMLUListElement>(null);
  const resizeResults = (height: number) => {
    const wrapper = wrapperRef.current;
    const results = resultsRef.current;
    if (!wrapper || !results) return;
    // Everything but the list and the tree box keeps its size; the tree keeps at least MIN_TREE_HEIGHT.
    const tree = wrapper.querySelector<HTMLElement>('[role="tree"]');
    const room = results.clientHeight + (tree?.clientHeight ?? 0) - MIN_TREE_HEIGHT;
    const next = Math.round(Math.max(MIN_RESULTS_HEIGHT, Math.min(height, Math.max(MIN_RESULTS_HEIGHT, room))));
    setResultsHeight(next);
    writeSetting(RESULTS_HEIGHT_KEY, String(next));
  };
  const startResize = (event: React.PointerEvent<HTMLDivElement>) => {
    const startY = event.clientY;
    const startHeight = resultsRef.current?.clientHeight ?? resultsHeight;
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const move = (e: PointerEvent) => resizeResults(startHeight + e.clientY - startY);
    const end = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  };

  // Suggestions for key: / type: from the keys and types in the save (collected once per file).
  const [vocabulary, setVocabulary] = useState<{ source: unknown; tree: unknown; words: Vocabulary } | null>(null);
  const [suggestIndex, setSuggestIndex] = useState(0);
  const [suggestClosed, setSuggestClosed] = useState(false);
  const typing = fieldAtEnd(query);
  const source = origin ?? save;
  useEffect(() => {
    if (!typing || !tree || !source || (vocabulary && vocabulary.source === source && vocabulary.tree === tree)) return;
    const collector = new VocabularyCollector(tree, source);
    let timer = 0;
    const tick = () => {
      if (collector.step(SEARCH_SLICE)) setVocabulary({ source, tree, words: collector.vocabulary });
      else timer = window.setTimeout(tick, 0);
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [typing?.field, tree, source, vocabulary?.source, vocabulary?.tree]);
  const words = vocabulary && vocabulary.source === source && vocabulary.tree === tree ? vocabulary.words : null;
  const suggested =
    typing && words && !suggestClosed
      ? suggestions(typing.field === 'key' ? words.keys : typing.field === 'type' ? words.types : words.names, typing.partial)
      : [];
  const showSuggestions = !!typing && !suggestClosed && (!words || suggested.length > 0);
  const choose = (word: string) => {
    if (!typing) return;
    setQuery(applySuggestion(query, typing.start, word));
    setSuggestIndex(0);
  };

  const stop = useCallback(() => {
    if (runner.current?.timer) window.clearTimeout(runner.current.timer);
    runner.current = null;
    setSearch((s) => (s ? { ...s, running: false, interrupted: s.interrupted || s.running } : s));
  }, []);

  useEffect(() => stop, [stop]);

  const toggle = useCallback((id: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const setValue = useCallback(
    (node: TreeNode, value: TreeValue) => {
      if (!tree) return;
      updateSave((s) => tree.setValue(s, node, value));
    },
    [tree, updateSave],
  );

  const makeSpec = (): SearchSpec | null => {
    if (!tree || !save) return null;
    try {
      const terms = parseQuery(query.trim());
      setError(null);
      if (terms.length === 0 && compare === 'none' && !editableOnly) {
        setError('请输入要搜索的内容，或选择一种比较方式。');
        return null;
      }
      if (compare !== 'none' && !old) {
        setError('没有可比较的旧存档：请先打开这款游戏较早的存档，再打开这一个。');
        return null;
      }
      if (/\bold:/i.test(query) && !old) {
        setError('使用了 old: 条件，但当前没有可比较的旧存档：请先打开这款游戏较早的存档。');
        return null;
      }
      return { tree, save, old: compare !== 'none' || /\bold:/i.test(query) ? old : undefined, terms, compare, editableOnly, scope: scope ?? undefined };
    } catch (e) {
      setError((e as Error).message);
      return null;
    }
  };

  /** Runs a job in slices, publishing progress after each one. */
  const run = (job: Job, slice: number, mode: SearchState['mode'], total?: number) => {
    const tick = () => {
      if (!runner.current || runner.current.job !== job) return;
      const done = job.step(slice);
      setSearch({
        results: [...job.results],
        visited: job.visited,
        running: !done,
        hitLimit: job instanceof TreeSearch && job.hitResultLimit,
        mode,
        total,
      });
      if (!done) runner.current.timer = window.setTimeout(tick, 0);
      else runner.current = null;
    };
    runner.current = { job };
    tick();
  };

  const runSearch = () => {
    stop();
    const spec = makeSpec();
    if (spec) run(new TreeSearch(spec), SEARCH_SLICE, 'search');
  };

  const runRefine = () => {
    const previous = search?.results;
    if (!previous?.length) return;
    stop();
    const spec = makeSpec();
    if (spec) run(new TreeRefine(spec, previous), REFINE_SLICE, 'refine', previous.length);
  };

  const clearSearch = () => {
    stop();
    setSearch(null);
    setHighlight(null);
  };

  const reveal = (result: Pick<SearchResult, 'chain' | 'indices'>) => {
    const ancestors = result.chain.slice(0, -1);
    setExpanded((current) => new Set([...current, ...ancestors.map((n) => n.id)]));
    setPageSizes((current) => {
      const next = { ...current };
      // Make sure each node on the path is within its parent's visible page.
      ancestors.forEach((parent, i) => {
        const needed = result.indices[i + 1] + 1;
        next[parent.id] = Math.max(next[parent.id] ?? PAGE_SIZE, Math.ceil(needed / PAGE_SIZE) * PAGE_SIZE);
      });
      return next;
    });
    setHighlight(result.chain[result.chain.length - 1].id);
    setSelected({ chain: result.chain, indices: result.indices });
  };

  /** Lists every value that differs from the file as opened (edits from any tab). */
  const runChanges = () => {
    if (!tree || !save || !origin) return;
    stop();
    setError(null);
    // Editable values only: Ren'Py's read-only rollback copies follow the edits on their own.
    run(new TreeSearch({ tree, save, old: origin, terms: [], compare: 'changed', editableOnly: true, maxResults: 2000 }), SEARCH_SLICE, 'changes');
  };

  const undoChange = (result: SearchResult) => {
    if (!tree || result.oldValue === undefined) return;
    setValue(result.chain[result.chain.length - 1], result.oldValue);
    setSearch((s) => (s ? { ...s, results: s.results.filter((r) => r !== result) } : s));
  };

  const undoAllChanges = () => {
    if (!tree || !save || !search) return;
    const undoable = search.results.filter((r) => r.oldValue !== undefined);
    const failed = new Set<SearchResult>();
    const nextSave = undoable.reduce((acc, r) => {
      try {
        return tree.setValue(acc, r.chain[r.chain.length - 1], r.oldValue as TreeValue);
      } catch {
        failed.add(r);
        return acc;
      }
    }, save);
    if (nextSave !== save) updateSave(() => nextSave);
    setSearch((current) =>
      current ? { ...current, results: current.results.filter((r) => r.oldValue === undefined || failed.has(r)) } : current,
    );
  };

  useEffect(() => {
    if (!highlight) return;
    const frame = requestAnimationFrame(() =>
      document.querySelector(`[data-node-id="${CSS.escape(highlight)}"]`)?.scrollIntoView({ block: 'center' }),
    );
    return () => cancelAnimationFrame(frame);
  }, [highlight, expanded, pageSizes]);

  // Children lists are cached per save: containers can hold tens of thousands of
  // entries and would otherwise be rebuilt on every render.
  const childCache = useMemo(() => (tree ? new ChildCache(tree) : null), [tree]);
  const roots = useMemo(() => (childCache && save ? childCache.roots(save).nodes : []), [childCache, save]);

  if (!tree || !save) return null;

  const renderEditor = (node: TreeNode) => {
    const loaded = origin ? tree.valueOf(origin, node) : node.value;
    const changed = loaded !== node.value;
    const label = `${node.key} 的数值`;
    const revert = changed && loaded !== undefined ? () => setValue(node, loaded) : undefined;
    if (node.editable === 'boolean') {
      return (
        <EditorCell label={label} original={formatValue(loaded, node.type)} onRevert={revert}>
          <SwitchInput
            type="checkbox"
            checked={node.value === true}
            $changed={changed}
            aria-label={label}
            onChange={() => setValue(node, node.value !== true)}
          />
        </EditorCell>
      );
    }
    if (node.editable === 'number' || node.editable === 'string') {
      return (
        <EditorCell label={label} original={formatValue(loaded, node.type)} onRevert={revert}>
          <ValueEditor
            value={node.value as string | number}
            mode={node.editable === 'number' ? 'number' : 'text'}
            integer={node.integer}
            changed={changed}
            label={label}
            onCommit={(value) => setValue(node, value)}
          />
        </EditorCell>
      );
    }
    return node.value !== undefined ? <Muted>{formatValue(node.value, node.type)}</Muted> : null;
  };

  const renderNodes = (
    nodes: TreeNode[],
    depth: number,
    parent: Pick<SearchResult, 'chain' | 'indices'> | null,
  ): React.ReactNode => {
    const parentId = parent ? parent.chain[parent.chain.length - 1].id : null;
    const limit = parentId ? pageSizes[parentId] ?? PAGE_SIZE : nodes.length;
    const visible = nodes.slice(0, limit);
    return (
      <>
        {visible.map((node, index) => {
          const open = expanded.has(node.id);
          const here = {
            chain: [...(parent?.chain ?? []), node],
            indices: [...(parent?.indices ?? []), index],
          };
          return (
            <React.Fragment key={node.id}>
              <Row
                $depth={depth}
                $highlight={highlight === node.id || selected?.chain[selected.chain.length - 1]?.id === node.id}
                data-node-id={node.id}
                onClick={() => setSelected(here)}
              >
                {node.hasChildren ? (
                  <Toggle onClick={() => toggle(node.id)} aria-expanded={open} aria-label={`${open ? '折叠' : '展开'} ${node.key}`}>
                    {open ? '▾' : '▸'}
                  </Toggle>
                ) : (
                  <Toggle as="span" aria-hidden />
                )}
                <Key title={node.id}>{node.key}</Key>
                {node.label && <NameLabel title="游戏数据库中的名称">{node.label}</NameLabel>}
                <Type>{node.type}</Type>
                {renderEditor(node)}
                {node.summary && <Muted>{node.summary}</Muted>}
                {node.hasChildren && (
                  <ScopeButton
                    className="scope-button"
                    title={`只在 ${node.key} 内搜索`}
                    aria-label={`只在 ${node.key} 内搜索`}
                    onClick={() => setScope(here)}
                  >
                    🔍
                  </ScopeButton>
                )}
              </Row>
              {open && renderNodes(childCache!.children(save, node).nodes, depth + 1, here)}
            </React.Fragment>
          );
        })}
        {nodes.length > limit && parentId && (
          <Row $depth={depth} $highlight={false}>
            <MoreButton
              type="button"
              onClick={() => setPageSizes((s) => ({ ...s, [parentId]: limit + PAGE_SIZE }))}
            >
              再显示 {Math.min(PAGE_SIZE, nodes.length - limit)} 项（还剩 {(nodes.length - limit).toLocaleString()} 项）
            </MoreButton>
          </Row>
        )}
      </>
    );
  };

  const comparing = search?.results.some((r) => r.oldValue !== undefined);

  return (
    <Wrapper ref={wrapperRef}>
      {!noticeHidden && (
        <Notice>
          高级：存档里的每一个数值都在这里。改动你不理解的数值可能导致游戏出错——请先备份。
          <NoticeClose
            type="button"
            aria-label="隐藏这条提示"
            title="隐藏这条提示"
            onClick={() => {
              setNoticeHidden(true);
              writeSetting(NOTICE_HIDDEN_KEY, 'true');
            }}
          >
            ✕
          </NoticeClose>
        </Notice>
      )}
      <Toolbar
        onSubmit={(e) => {
          e.preventDefault();
          runSearch();
        }}
      >
        <SearchWrap>
          <SearchBox
            placeholder='搜索：gold、key:@hp >500、party.@gold、"Hero"、/^@stat_/'
            aria-label="在存档中搜索"
            aria-autocomplete="list"
            aria-expanded={showSuggestions}
            value={query}
            $active={query.trim() !== ''}
            onChange={(e) => {
              setQuery(e.target.value);
              setSuggestIndex(0);
              setSuggestClosed(false);
            }}
            onBlur={() => setSuggestClosed(true)}
            onFocus={() => setSuggestClosed(false)}
            onKeyDown={(e) => {
              if (!suggested.length) return;
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                const step = e.key === 'ArrowDown' ? 1 : -1;
                setSuggestIndex((i) => (i + step + suggested.length) % suggested.length);
              } else if (e.key === 'Tab') {
                e.preventDefault();
                choose(suggested[Math.min(suggestIndex, suggested.length - 1)]);
              } else if (e.key === 'Enter') {
                const current = suggested[Math.min(suggestIndex, suggested.length - 1)];
                // Don't hijack Enter when the user already typed an exact match.
                if (typing && typing.partial.toLowerCase() === current.toLowerCase()) return;
                e.preventDefault();
                choose(current);
              } else if (e.key === 'Escape') {
                setSuggestClosed(true);
              }
            }}
          />
          {showSuggestions && (
            <SuggestList role="listbox" aria-label={`此存档中的${typing?.field === 'name' ? '名称' : typing?.field === 'key' ? '键' : '类型'}`}>
              {!words && <SuggestNote>正在收集此存档中的{typing?.field === 'name' ? '名称' : typing?.field === 'key' ? '键' : '类型'}…</SuggestNote>}
              {suggested.map((word, i) => (
                <SuggestItem
                  key={word}
                  role="option"
                  aria-selected={i === suggestIndex}
                  $active={i === suggestIndex}
                  // mousedown: before the box loses focus and closes the list
                  onMouseDown={(e) => {
                    e.preventDefault();
                    choose(word);
                  }}
                >
                  {word}
                </SuggestItem>
              ))}
            </SuggestList>
          )}
        </SearchWrap>
        <Button type="button" onClick={() => setShowHelp((v) => !v)} aria-expanded={showHelp} title="搜索语法">
          ?
        </Button>
        <Select
          value={compare}
          onChange={(e) => setCompare(e.target.value as CompareMode)}
          aria-label="与上一个存档比较"
          title={old ? '把每个数值与上次打开的同游戏存档对比' : '请先打开这款游戏较早的存档，再打开这一个'}
        >
          {(Object.keys(COMPARE_LABELS) as CompareMode[]).map((mode) => (
            <option key={mode} value={mode} disabled={mode !== 'none' && !old}>
              {COMPARE_LABELS[mode]}
            </option>
          ))}
        </Select>
        <Check>
          <input type="checkbox" checked={editableOnly} onChange={(e) => setEditableOnly(e.target.checked)} />
          仅可编辑项
        </Check>
        <Button type="submit">搜索</Button>
        <Button
          type="button"
          onClick={runChanges}
          disabled={!origin}
          title="列出所有尚未保存的改动（在任何页面里改的都算），便于检查或撤销"
        >
          改动
        </Button>
        <Button
          type="button"
          onClick={runRefine}
          disabled={!search?.results.length || search.running || search.mode === 'changes'}
          title="只对下面的结果再应用一次当前搜索与比较条件（例如打开更新的存档之后）"
        >
          缩小范围
        </Button>
        {search?.running && (
          <Button type="button" onClick={stop}>
            停止
          </Button>
        )}
      </Toolbar>

      {scope && (
        <div>
          <Chip>
            搜索范围：{pathText(scope.chain)}
            <ChipClose onClick={() => setScope(null)} aria-label="在整个存档中搜索">✕</ChipClose>
          </Chip>
        </div>
      )}

      {showHelp && (
        <Help>
          <table>
            <tbody>
              {SYNTAX.map(([example, meaning]) => (
                <tr key={example}>
                  <td><code>{example}</code></td>
                  <td>{meaning}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p style={{ margin: '6px 0 0' }}>
            找未知数值的办法：先打开一个存档，再打开同一款游戏更晚的存档，用“与上一个存档相比有变化”来搜索（或写
            <code>old:120 =125</code>），之后每打开一个更新的存档就点一次<b>缩小范围</b>，逐步筛出目标。把鼠标移到某一节上再点
            🔍，可以只在这一节里搜索。
          </p>
        </Help>
      )}

      {error && <ErrorText role="alert">{error}</ErrorText>}

      {search && (
        <Panel $accent aria-label="搜索结果">
          <PanelHeader>
            <PanelTitle>{search.mode === 'changes' ? '未保存的改动' : '搜索结果'}</PanelTitle>
            <PanelMeta aria-live="polite">
              {search.mode === 'changes'
                ? search.running
                  ? `正在查找改动… 已检查 ${search.visited.toLocaleString()} 个数值，找到 ${search.results.length} 个`
                  : search.results.length
                    ? `${search.results.length} 个值已修改` + (search.hitLimit ? '（已达显示上限 2000 项）' : '')
                    : '没有未保存的改动：内存中的存档与文件一致。'
                : search.running
                ? search.mode === 'refine'
                  ? `正在缩小范围… 已检查 ${search.visited} / ${search.total} 项结果，仍有 ${search.results.length} 项匹配`
                  : `正在搜索… 已检查 ${search.visited.toLocaleString()} 个数值，找到 ${search.results.length} 个`
                : (search.mode === 'refine'
                  ? `${search.results.length} / ${search.total} 项原有结果仍然匹配`
                  : `在 ${search.visited.toLocaleString()} 个数值中找到 ${search.results.length} 个` +
                    (search.hitLimit ? '（已达结果上限，请缩小搜索范围）' : '')) +
                  (search.interrupted ? ' — 未跑完就停了，重新搜索即可完成' : '')}
            </PanelMeta>
            {search.mode === 'changes' && !search.running && search.results.some((r) => r.oldValue !== undefined) && (
              <SmallButton type="button" onClick={undoAllChanges} title="把这里列出的所有数值恢复为文件中的值">
                全部撤销
              </SmallButton>
            )}
            <SmallButton
              type="button"
              onClick={() => setResultsCollapsed((c) => !c)}
              aria-expanded={!resultsCollapsed}
              title={resultsCollapsed ? '显示列表' : '隐藏列表，给存档数据多留些空间'}
            >
              {resultsCollapsed ? '显示' : '隐藏'}
            </SmallButton>
            <SmallButton type="button" onClick={clearSearch} title="关闭结果列表">
              清除
            </SmallButton>
          </PanelHeader>
          {!resultsCollapsed && <Results ref={resultsRef} style={{ maxHeight: resultsHeight }}>
            {search.results.length === 0 && !search.running && <li style={{ padding: '3px 8px' }}>无匹配结果。</li>}
            {search.results.map((result) => {
              const last = result.chain[result.chain.length - 1];
              const parents = result.chain.slice(0, -1);
              return (
                <ResultItem
                  key={last.id}
                  $withAction={search.mode === 'changes'}
                  $active={highlight === last.id}
                  onClick={() => reveal(result)}
                  title={`${pathText(result.chain)} (${last.type}) — 点击可在存档数据中定位`}
                >
                  <ResultType>{last.type}</ResultType>
                  <ResultPath>
                    {parents.length > 0 && <ResultParents>{pathText(parents)} › </ResultParents>}
                    <Key>{last.key}</Key>
                    {last.label && <NameLabel> {last.label}</NameLabel>}
                  </ResultPath>
                  <ResultValue>
                    {last.value !== undefined && (
                      <>
                        {comparing && result.oldValue !== undefined && (
                          <>
                            <OldValue>{formatValue(result.oldValue, last.type)}</OldValue>
                            {' → '}
                          </>
                        )}
                        {formatValue(last.value, last.type)}
                      </>
                    )}
                  </ResultValue>
                  {search.mode === 'changes' &&
                    (result.oldValue !== undefined ? (
                      <UndoButton
                        type="button"
                        aria-label={`撤销对 ${last.key} 的修改`}
                        title={`撤销：恢复为文件中的 ${formatValue(result.oldValue, last.type)}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          undoChange(result);
                        }}
                      >
                        ↺
                      </UndoButton>
                    ) : (
                      <span />
                    ))}
                </ResultItem>
              );
            })}
          </Results>}
        </Panel>
      )}

      {search && !resultsCollapsed && (
        <Splitter
          role="separator"
          aria-orientation="horizontal"
          aria-label="调整结果列表高度"
          title="拖动可调整结果列表高度（也可用键盘 ↑ / ↓）"
          tabIndex={0}
          onPointerDown={startResize}
          onDoubleClick={() => resizeResults(DEFAULT_RESULTS_HEIGHT)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault();
              resizeResults(resultsHeight + (e.key === 'ArrowDown' ? 24 : -24));
            }
          }}
        />
      )}

      <TreePanel aria-label="存档数据">
        <PanelHeader>
          <PanelTitle>存档数据</PanelTitle>
          {selected ? (
            <Crumbs aria-label="当前选中的数值">
              {selected.chain.map((node, i) => (
                <React.Fragment key={node.id}>
                  {i > 0 && ' › '}
                  <Crumb
                    type="button"
                    title={`显示 ${node.key}`}
                    onClick={() => reveal({ chain: selected.chain.slice(0, i + 1), indices: selected.indices.slice(0, i + 1) })}
                  >
                    {keyText(node)}
                  </Crumb>
                </React.Fragment>
              ))}
            </Crumbs>
          ) : (
            <PanelMeta>存档里的全部数值 · 点击搜索结果可直接跳转</PanelMeta>
          )}
          <SmallButton type="button" onClick={() => { setExpanded(new Set()); setHighlight(null); setSelected(null); }}>
            全部折叠
          </SmallButton>
        </PanelHeader>
        <TreeBox role="tree" onKeyDown={moveBetweenEditors}>
          {renderNodes(roots, 0, null)}
        </TreeBox>
      </TreePanel>
    </Wrapper>
  );
};

export default AdvancedContent;

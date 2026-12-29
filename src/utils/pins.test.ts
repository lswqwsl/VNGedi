import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();

vi.mock('./storage', () => ({
  readSetting: (key: string) => store.get(key) ?? null,
  writeSetting: (key: string, value: string) => store.set(key, value),
  removeSetting: (key: string) => store.delete(key),
}));

const { clearPins, getPins, isPinned, togglePin } = await import('./pins');

describe('variables pinned to the key-values page', () => {
  beforeEach(() => store.clear());

  it('keeps a list per game', () => {
    togglePin('Game A', 'money');
    togglePin('Game B', 'dinero');
    expect(getPins('Game A')).toEqual(['money']);
    expect(getPins('Game B')).toEqual(['dinero']);
    expect(getPins('Game C')).toEqual([]);
  });

  it('pins in order, and unpins on the second try', () => {
    togglePin('Game A', 'money');
    togglePin('Game A', 'jill_aff');
    expect(getPins('Game A')).toEqual(['money', 'jill_aff']);
    expect(isPinned('Game A', 'jill_aff')).toBe(true);

    togglePin('Game A', 'money');
    expect(getPins('Game A')).toEqual(['jill_aff']);
    expect(isPinned('Game A', 'money')).toBe(false);
  });

  it('survives broken saved data', () => {
    store.set('pinnedVariables.Game A', 'not json');
    expect(getPins('Game A')).toEqual([]);
    store.set('pinnedVariables.Game A', '{"a":1}');
    expect(getPins('Game A')).toEqual([]);
    store.set('pinnedVariables.Game A', '["money", 7, "", null]');
    expect(getPins('Game A')).toEqual(['money']);
  });

  it('has nothing to pin without a game name', () => {
    expect(togglePin('', 'money')).toEqual([]);
    expect(getPins('')).toEqual([]);
    expect(isPinned('', 'money')).toBe(false);
  });

  it('drops the oldest once there are more than the cap', () => {
    for (let i = 0; i < 205; i++) togglePin('Game A', `v${i}`);
    const pins = getPins('Game A');
    expect(pins).toHaveLength(200);
    expect(pins[0]).toBe('v5');
    expect(pins[199]).toBe('v204');
  });

  it('can be cleared', () => {
    togglePin('Game A', 'money');
    expect(clearPins('Game A')).toEqual([]);
    expect(getPins('Game A')).toEqual([]);
  });
});

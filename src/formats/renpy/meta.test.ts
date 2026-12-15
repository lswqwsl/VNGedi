import { describe, expect, it } from 'vitest';
import { formatRuntime, parseSaveJson, readRenpyInfo, slotText, versionText } from './meta';

describe("Ren'Py save metadata", () => {
  it('reads the save name, versions and playtime from the json entry', () => {
    const info = readRenpyInfo({
      json: JSON.stringify({
        _save_name: 'Day 3 — the rooftop',
        _renpy_version: [8, 2, 1, 24082114],
        _game_runtime: 3725.4,
        _version: '1.4.2',
      }),
      renpyVersion: '8.3.0.24082114',
      extraInfo: 'Day 3',
      signed: true,
    });
    expect(info).toEqual({
      saveName: 'Day 3 — the rooftop',
      renpyVersion: '8.3.0.24082114', // the dedicated entry wins: it keeps every part
      gameVersion: '1.4.2',
      runtimeSeconds: 3725.4,
      signed: true,
      extraInfo: 'Day 3',
    });
  });

  it('falls back to the json version when the renpy_version entry is missing', () => {
    const info = readRenpyInfo({ json: JSON.stringify({ _renpy_version: [7, 4, 11] }) });
    expect(info.renpyVersion).toBe('7.4.11');
  });

  it("drops the engine's own name when a build writes it into the version", () => {
    // Seen in real saves: "Ren'Py 8.5.2.26010301" twice in the info bar otherwise.
    expect(readRenpyInfo({ renpyVersion: "Ren'Py 8.5.2.26010301" }).renpyVersion).toBe('8.5.2.26010301');
    expect(readRenpyInfo({ renpyVersion: 'Renpy 7.4.11' }).renpyVersion).toBe('7.4.11');
    expect(readRenpyInfo({ renpyVersion: "Ren'Py" }).renpyVersion).toBeNull();
  });

  it('uses extra_info as the name when the save has none', () => {
    // Ren'Py writes "-Empty-" when the player didn't name the save.
    expect(readRenpyInfo({ json: JSON.stringify({ _save_name: '-Empty-' }), extraInfo: 'Chapter 2' }).saveName).toBe('Chapter 2');
    expect(readRenpyInfo({ json: JSON.stringify({ _save_name: '' }), extraInfo: 'Chapter 2' }).saveName).toBe('Chapter 2');
  });

  it('opens a save whose metadata is missing or broken', () => {
    const empty = { saveName: null, renpyVersion: null, gameVersion: null, runtimeSeconds: null, signed: false, extraInfo: null };
    expect(readRenpyInfo({})).toEqual(empty);
    expect(readRenpyInfo({ json: 'not json at all' })).toEqual(empty);
    expect(readRenpyInfo({ json: '[1, 2, 3]' })).toEqual(empty);
    expect(readRenpyInfo({ json: JSON.stringify({ _game_runtime: -5 }) }).runtimeSeconds).toBeNull();
  });

  it('accepts the several shapes a version can take', () => {
    expect(versionText([8, 3, 0, 24082114])).toBe('8.3.0.24082114');
    expect(versionText('1.0')).toBe('1.0');
    expect(versionText(1.5)).toBe('1.5');
    expect(versionText(['1', '2'])).toBe('1.2');
    expect(versionText('')).toBeNull();
    expect(versionText(null)).toBeNull();
    expect(versionText([])).toBeNull();
  });

  it('parses a json entry only when it is an object', () => {
    expect(parseSaveJson('{"a": 1}')).toEqual({ a: 1 });
    expect(parseSaveJson('[]')).toBeNull();
    expect(parseSaveJson('null')).toBeNull();
    expect(parseSaveJson('')).toBeNull();
  });

  it('shows playtime the way a save screen does', () => {
    expect(formatRuntime(0)).toBeNull();
    expect(formatRuntime(30)).toBe('不到 1 分');
    expect(formatRuntime(59)).toBe('不到 1 分');
    expect(formatRuntime(60)).toBe('1 分');
    expect(formatRuntime(725)).toBe('12 分');
    expect(formatRuntime(3600)).toBe('1 小时');
    expect(formatRuntime(3725)).toBe('1 小时 2 分');
    expect(formatRuntime(93840)).toBe('26 小时 4 分');
    expect(formatRuntime(null)).toBeNull();
    expect(formatRuntime(-1)).toBeNull();
  });

  it('names the slot from the file name', () => {
    expect(slotText('1-1-LT1.save')).toBe('第 1 页第 1 格');
    expect(slotText('2-7-LT1.save')).toBe('第 2 页第 7 格');
    expect(slotText('auto-1-LT1.save')).toBe('自动存档 1');
    expect(slotText('quick-3-LT1.save')).toBe('快速存档 3');
    expect(slotText('saves.save')).toBeNull();
    expect(slotText(null)).toBeNull();
  });
});

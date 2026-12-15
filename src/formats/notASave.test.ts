import { describe, expect, it } from 'vitest';
import { findFormat, notASaveReason } from '.';

describe('files of a game that are not saves', () => {
  it.each([
    ['C:\\Game\\save\\config.rmmzsave', "config.rmmzsave 存放的是游戏设置，不是存档。请打开存档槽位（file1.rmmzsave、file2.rmmzsave…）。"],
    ['C:\\Game\\www\\save\\global.rpgsave', "global.rpgsave 存放的是游戏设置，不是存档。请打开存档槽位（file1.rpgsave、file2.rpgsave…）。"],
    ['C:\\Game\\Data\\Items.rvdata2', "Items.rvdata2 属于游戏数据，不是存档。存档通常命名为 Save01.rvdata2, Save02.rvdata2..."],
    ['/game/Data/Map001.rvdata', "Map001.rvdata 属于游戏数据，不是存档。存档通常命名为 Save1.rvdata, Save2.rvdata..."],
    ['/game/Data/Scripts.rxdata', "Scripts.rxdata 属于游戏数据，不是存档。存档通常命名为 Save1.rxdata, Save2.rxdata..."],
  ])('%s is explained', (path, reason) => {
    expect(findFormat(path)).toBeUndefined();
    expect(notASaveReason(path)).toBe(reason);
  });

  it('leaves saves and unrelated files alone', () => {
    // Ren'Py's "persistent" is opened as its own file (see renpy/persistent.ts).
    for (const path of ['/game/save/file1.rmmzsave', '/game/Save01.rvdata2', '/game/Save1.rxdata', '/game/saves/1-1-LT1.save', '/game/saves/persistent']) {
      expect(findFormat(path)).toBeDefined();
      expect(notASaveReason(path)).toBeNull();
    }
    expect(notASaveReason('/home/me/notes.txt')).toBeNull();
  });
});

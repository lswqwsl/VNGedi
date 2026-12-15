import { describe, expect, it } from 'vitest';
import { diskState, stampOf } from './externalChange';

describe('是否要因为磁盘上的文件变了而刷新', () => {
  it('同一份文件返回不变', () => {
    expect(diskState('100:1700000000000', '100:1700000000000')).toBe('same');
  });

  it('大小或修改时间任一不同就算变了', () => {
    expect(diskState('100:1700000000000', '120:1700000000000')).toBe('changed');
    expect(diskState('100:1700000000000', '100:1700000005000')).toBe('changed');
  });

  it('没有记号或读不到文件时不下判断', () => {
    // No stamp remembered (a format that was opened before this existed).
    expect(diskState(undefined, '100:1700000000000')).toBe('unknown');
    // Deleted, locked, permission denied: not evidence that the game rewrote it.
    expect(diskState('100:1700000000000', null)).toBe('unknown');
  });

  it('记号是大小加修改时间的毫秒数', () => {
    expect(stampOf(413037, 1700000000000)).toBe('413037:1700000000000');
  });
});

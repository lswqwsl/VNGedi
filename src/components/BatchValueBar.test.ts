import { describe, expect, it } from 'vitest';
import { kindsOf } from './BatchValueBar';

const row = (editable: 'number' | 'string' | 'boolean' | undefined, type = 'bool') => ({ editable, type });

describe('batch edit of picked rows', () => {
  it('finds the one kind a selection shares', () => {
    expect(kindsOf([row('boolean'), row('boolean')])).toEqual({ kinds: ['boolean'], convertible: 0, locked: 0 });
  });

  it('refuses a selection of mixed kinds', () => {
    expect(kindsOf([row('number'), row('string')]).kinds).toEqual(['number', 'string']);
  });

  it('counts the None rows it can turn into anything, and the read-only ones', () => {
    const result = kindsOf([row('boolean'), row(undefined, 'None'), row(undefined, 'bytes')]);
    expect(result).toEqual({ kinds: ['boolean'], convertible: 1, locked: 1 });
  });

  it('keeps the None rows apart when nothing else is picked', () => {
    expect(kindsOf([row(undefined, 'None'), row(undefined, 'None')])).toEqual({ kinds: [], convertible: 2, locked: 0 });
  });

  it('has nothing to offer when every row is read-only', () => {
    expect(kindsOf([row(undefined, 'bytes'), row(undefined, 'class')])).toEqual({ kinds: [], convertible: 0, locked: 2 });
  });
});

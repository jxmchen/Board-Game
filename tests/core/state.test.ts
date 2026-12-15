import { describe, expect, it } from 'vitest';
import { bit, hasBit, occupied, popcount, squaresOf, stateFromKey, stateKey } from '../../src/core';

describe('bit helpers', () => {
  it('bit() is unsigned, including square 31', () => {
    expect(bit(0)).toBe(1);
    expect(bit(31)).toBe(2 ** 31);
    expect(hasBit(bit(31), 31)).toBe(true);
    expect(hasBit(bit(31), 30)).toBe(false);
  });

  it('popcount matches a naive count', () => {
    for (const m of [0, 1, 0xff, 0x80000000, 0xffffffff, 0x12345678, 0xdeadbeef]) {
      const naive = m.toString(2).split('').filter((c) => c === '1').length;
      expect(popcount(m)).toBe(naive);
    }
  });

  it('squaresOf lists set bits in order', () => {
    expect(squaresOf(0)).toEqual([]);
    expect(squaresOf(0b1011)).toEqual([0, 1, 3]);
    expect(squaresOf(0x80000001)).toEqual([0, 31]);
  });

  it('occupied includes the fox and the geese', () => {
    expect(occupied({ fox: 31, geese: 0b11, toMove: 'fox', ply: 0 })).toBe((2 ** 31 + 3));
  });
});

describe('stateKey', () => {
  it('round-trips, including extreme masks', () => {
    const states = [
      { fox: 0, geese: 0, toMove: 'geese' as const, ply: 0 },
      { fox: 31, geese: 0x7fffffff, toMove: 'fox' as const, ply: 0 },
      { fox: 4, geese: 0xf0000000, toMove: 'fox' as const, ply: 0 },
    ];
    for (const s of states) expect(stateFromKey(stateKey(s))).toEqual(s);
  });

  it('ignores ply but separates side to move', () => {
    const a = { fox: 3, geese: 0xf0, toMove: 'fox' as const, ply: 1 };
    expect(stateKey(a)).toBe(stateKey({ ...a, ply: 9 }));
    expect(stateKey(a)).not.toBe(stateKey({ ...a, toMove: 'geese' }));
  });
});

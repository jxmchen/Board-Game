import { describe, expect, it } from 'vitest';
import { CLASSIC, ConfigError, DIRECTIONS, createGeometry, validateConfig, type GameConfig } from '../../src/core';

const g = createGeometry(CLASSIC);

describe('geometry (classic 8x8)', () => {
  it('has 32 playable squares, 4 per row', () => {
    expect(g.squareCount).toBe(32);
    for (let r = 0; r < 8; r++) {
      expect(Array.from(g.rowOf).filter((x) => x === r)).toHaveLength(4);
    }
  });

  it('uses chess-style names with the fox start on e8 and geese on rank 1', () => {
    expect(g.name(g.indexOf(0, 4))).toBe('e8');
    expect(['b1', 'd1', 'f1', 'h1'].map((n) => g.parse(n))).toEqual(
      CLASSIC.geeseStart.map((c) => g.indexOf(c.row, c.col)),
    );
  });

  it('round-trips every square through name/parse and coord/indexOf', () => {
    for (let sq = 0; sq < g.squareCount; sq++) {
      expect(g.parse(g.name(sq))).toBe(sq);
      const { row, col } = g.coordOf(sq);
      expect(g.indexOf(row, col)).toBe(sq);
    }
  });

  it('rejects light squares, off-board and malformed input', () => {
    expect(g.parse('a1')).toBe(-1); // light square
    expect(g.parse('i1')).toBe(-1);
    expect(g.parse('a9')).toBe(-1);
    expect(g.parse('a0')).toBe(-1);
    expect(g.parse('')).toBe(-1);
    expect(g.parse('e8e8')).toBe(-1);
    expect(g.parse(' E8 ')).toBe(g.parse('e8'));
    expect(g.indexOf(-1, 0)).toBe(-1);
    expect(g.indexOf(0, 8)).toBe(-1);
    expect(g.indexOf(0.5, 0)).toBe(-1);
    expect(g.indexOf(0, 1)).toBe(-1); // light square
  });

  it('throws on invalid square indices', () => {
    expect(() => g.name(-1)).toThrow(RangeError);
    expect(() => g.name(32)).toThrow(RangeError);
    expect(() => g.coordOf(1.5)).toThrow(RangeError);
  });

  it('has symmetric neighbor tables that never leave the board', () => {
    const opposite = { NW: 'SE', NE: 'SW', SW: 'NE', SE: 'NW' } as const;
    for (const d of DIRECTIONS) {
      for (let sq = 0; sq < g.squareCount; sq++) {
        const n = g.neighbor[d][sq]!;
        if (n >= 0) {
          expect(g.neighbor[opposite[d]][n]).toBe(sq);
          expect(Math.abs(g.rowOf[n]! - g.rowOf[sq]!)).toBe(1);
          expect(Math.abs(g.colOf[n]! - g.colOf[sq]!)).toBe(1);
        }
      }
    }
    // a8 (top-left corner) has exactly one neighbor: b7.
    const a8 = g.parse('a8');
    const ns = DIRECTIONS.map((d) => g.neighbor[d][a8]!).filter((n) => n >= 0);
    expect(ns.map((n) => g.name(n))).toEqual(['b7']);
  });
});

describe('validateConfig', () => {
  const bad = (patch: Partial<GameConfig>): (() => void) => () => {
    validateConfig({ ...CLASSIC, ...patch });
  };

  it('accepts the classic config', () => {
    expect(() => { validateConfig(CLASSIC); }).not.toThrow();
  });

  it.each([
    ['too few rows', { rows: 1 }],
    ['non-integer cols', { cols: 7.5 }],
    ['too many playable squares', { rows: 10, cols: 10 }],
    ['fox off board', { foxStart: { row: 9, col: 0 } }],
    ['fox on light square', { foxStart: { row: 0, col: 1 } }],
    ['no geese', { geeseStart: [] }],
    ['goose on fox square', { geeseStart: [{ row: 0, col: 4 }] }],
    ['duplicate geese', { geeseStart: [{ row: 7, col: 1 }, { row: 7, col: 1 }] }],
    ['goose on light square', { geeseStart: [{ row: 7, col: 0 }] }],
    ['no fox directions', { foxDirections: [] }],
    ['unknown direction', { geeseDirections: ['UP' as never] }],
    ['goal row off board', { foxGoalRow: 8 }],
    ['bad first mover', { firstToMove: 'nobody' as never }],
  ])('rejects %s', (_label, patch) => {
    expect(bad(patch)).toThrow(ConfigError);
  });
});

/**
 * Board geometry: maps between playable-square indices (0..n-1), board
 * coordinates and square names, and precomputes diagonal neighbors.
 *
 * Squares are numbered row by row, left to right, over playable squares only.
 * Names follow chess style: column letter + rank, with rank 1 at the bottom
 * (so on the classic board the fox starts on e8 and the geese on b1, d1, f1, h1).
 */
import { DIRECTIONS, validateConfig, type Coord, type Direction, type GameConfig } from './config';

export interface Geometry {
  readonly config: GameConfig;
  readonly squareCount: number;
  /** Row of each square index. */
  readonly rowOf: Int8Array;
  /** Column of each square index. */
  readonly colOf: Int8Array;
  /** Neighbor square in each direction, or -1 if off the board. */
  readonly neighbor: Readonly<Record<Direction, Int8Array>>;
  /** Square index at (row, col), or -1 if off the board or not playable. */
  indexOf(row: number, col: number): number;
  coordOf(square: number): Coord;
  name(square: number): string;
  /** Parses a name such as "e8". Returns -1 if it is not a playable square. */
  parse(name: string): number;
}

const DELTA: Readonly<Record<Direction, readonly [number, number]>> = {
  NW: [-1, -1],
  NE: [-1, 1],
  SW: [1, -1],
  SE: [1, 1],
};

const A = 'a'.charCodeAt(0);

export function createGeometry(config: GameConfig): Geometry {
  validateConfig(config);
  const { rows, cols } = config;

  const lookup = new Int8Array(rows * cols).fill(-1);
  const rowList: number[] = [];
  const colList: number[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if ((r + c) % 2 === config.darkParity) {
        lookup[r * cols + c] = rowList.length;
        rowList.push(r);
        colList.push(c);
      }
    }
  }
  const squareCount = rowList.length;
  const rowOf = Int8Array.from(rowList);
  const colOf = Int8Array.from(colList);

  const indexOf = (row: number, col: number): number => {
    if (!Number.isInteger(row) || !Number.isInteger(col)) return -1;
    if (row < 0 || row >= rows || col < 0 || col >= cols) return -1;
    return lookup[row * cols + col] ?? -1;
  };

  const neighbor = {} as Record<Direction, Int8Array>;
  for (const dir of DIRECTIONS) {
    const [dr, dc] = DELTA[dir];
    const table = new Int8Array(squareCount);
    for (let sq = 0; sq < squareCount; sq++) {
      table[sq] = indexOf(rowList[sq]! + dr, colList[sq]! + dc);
    }
    neighbor[dir] = table;
  }

  const assertSquare = (square: number): void => {
    if (!Number.isInteger(square) || square < 0 || square >= squareCount) {
      throw new RangeError(`not a square index: ${square}`);
    }
  };

  return {
    config,
    squareCount,
    rowOf,
    colOf,
    neighbor,
    indexOf,
    coordOf(square) {
      assertSquare(square);
      return { row: rowOf[square]!, col: colOf[square]! };
    },
    name(square) {
      assertSquare(square);
      return String.fromCharCode(A + colOf[square]!) + String(rows - rowOf[square]!);
    },
    parse(name) {
      const m = /^([a-z])([1-9][0-9]?)$/.exec(name.trim().toLowerCase());
      if (!m) return -1;
      const col = m[1]!.charCodeAt(0) - A;
      const row = rows - Number(m[2]);
      return indexOf(row, col);
    },
  };
}

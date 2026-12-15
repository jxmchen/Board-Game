/**
 * Game configuration: everything that defines a Fox and Geese variant.
 * The engine reads only this object, so a new variant is a new config
 * (plus tests), not new code.
 */

export type Side = 'fox' | 'geese';

/** Diagonal directions. "N" is toward row 0 (the top of the board). */
export type Direction = 'NW' | 'NE' | 'SW' | 'SE';

export const DIRECTIONS: readonly Direction[] = ['NW', 'NE', 'SW', 'SE'];

export interface Coord {
  readonly row: number;
  readonly col: number;
}

export interface GameConfig {
  /** Stable identifier, stored with saved games. */
  readonly id: string;
  readonly rows: number;
  readonly cols: number;
  /** Playable squares are those where (row + col) % 2 === darkParity. */
  readonly darkParity: 0 | 1;
  readonly foxStart: Coord;
  readonly geeseStart: readonly Coord[];
  readonly firstToMove: Side;
  readonly foxDirections: readonly Direction[];
  readonly geeseDirections: readonly Direction[];
  /** The fox wins as soon as it stands on this row. */
  readonly foxGoalRow: number;
}

/** The classic game: 8x8 board, fox at the top, four geese on the bottom row, geese move first. */
export const CLASSIC: GameConfig = Object.freeze<GameConfig>({
  id: 'classic-8x8',
  rows: 8,
  cols: 8,
  darkParity: 0,
  foxStart: { row: 0, col: 4 },
  geeseStart: [
    { row: 7, col: 1 },
    { row: 7, col: 3 },
    { row: 7, col: 5 },
    { row: 7, col: 7 },
  ],
  firstToMove: 'geese',
  foxDirections: DIRECTIONS,
  geeseDirections: ['NW', 'NE'],
  foxGoalRow: 7,
});

/** The bitboard representation holds at most 32 playable squares. */
export const MAX_PLAYABLE_SQUARES = 32;

export class ConfigError extends Error {
  override readonly name = 'ConfigError';
}

const isInt = (n: number, min: number, max: number): boolean =>
  Number.isInteger(n) && n >= min && n <= max;

/** Throws ConfigError if the config cannot describe a playable game. */
export function validateConfig(config: GameConfig): void {
  const { rows, cols } = config;
  if (!isInt(rows, 2, 26) || !isInt(cols, 2, 26)) {
    throw new ConfigError('rows and cols must be integers from 2 to 26');
  }
  let playable = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if ((r + c) % 2 === config.darkParity) playable++;
    }
  }
  if (playable > MAX_PLAYABLE_SQUARES) {
    throw new ConfigError(`at most ${MAX_PLAYABLE_SQUARES} playable squares are supported (got ${playable})`);
  }
  const checkCoord = (coord: Coord, what: string): void => {
    if (!isInt(coord.row, 0, rows - 1) || !isInt(coord.col, 0, cols - 1)) {
      throw new ConfigError(`${what} is off the board`);
    }
    if ((coord.row + coord.col) % 2 !== config.darkParity) {
      throw new ConfigError(`${what} is not on a playable square`);
    }
  };
  checkCoord(config.foxStart, 'fox start');
  if (config.geeseStart.length === 0) throw new ConfigError('there must be at least one goose');
  const seen = new Set<string>([`${config.foxStart.row},${config.foxStart.col}`]);
  config.geeseStart.forEach((g, i) => {
    checkCoord(g, `goose ${i + 1} start`);
    const key = `${g.row},${g.col}`;
    if (seen.has(key)) throw new ConfigError(`goose ${i + 1} starts on an occupied square`);
    seen.add(key);
  });
  if (config.foxDirections.length === 0 || config.geeseDirections.length === 0) {
    throw new ConfigError('both sides need at least one move direction');
  }
  // Configs could be built from data later, so check runtime values, not just types.
  for (const d of [...config.foxDirections, ...config.geeseDirections] as unknown[]) {
    if (!DIRECTIONS.includes(d as Direction)) throw new ConfigError(`unknown direction ${String(d)}`);
  }
  if (!isInt(config.foxGoalRow, 0, rows - 1)) throw new ConfigError('fox goal row is off the board');
  const first: unknown = config.firstToMove;
  if (first !== 'fox' && first !== 'geese') {
    throw new ConfigError('firstToMove must be "fox" or "geese"');
  }
}

export const otherSide = (side: Side): Side => (side === 'fox' ? 'geese' : 'fox');

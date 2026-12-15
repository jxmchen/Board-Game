/**
 * The rules of Fox and Geese, as pure functions over GameState.
 *
 * - Sides alternate turns. A move steps one piece one square diagonally onto
 *   an empty square, in one of that side's allowed directions.
 * - The fox wins by reaching its goal row.
 * - A side that has no legal move on its turn loses (fox trapped / geese stuck).
 */
import { CLASSIC, otherSide, type Direction, type GameConfig, type Side } from './config';
import { createGeometry, type Geometry } from './geometry';
import { bit, hasBit, occupied, popcount, squaresOf, type GameState } from './state';

export interface Move {
  readonly from: number;
  readonly to: number;
}

export type WinReason = 'fox-reached-goal' | 'fox-trapped' | 'geese-stuck';

export type GameStatus =
  | { readonly kind: 'ongoing' }
  | { readonly kind: 'won'; readonly winner: Side; readonly reason: WinReason };

export class IllegalMoveError extends Error {
  override readonly name = 'IllegalMoveError';
}

export interface Ruleset {
  readonly config: GameConfig;
  readonly geometry: Geometry;
  /** Upper bound on game length in plies (Infinity if the variant is unbounded). */
  readonly maxPlies: number;
  initialState(): GameState;
  /** Legal moves for the side to move; empty once the game is over. */
  legalMoves(state: GameState): Move[];
  /** Legal moves of the piece on `square`, if it belongs to the side to move. */
  movesFrom(state: GameState, square: number): Move[];
  isLegal(state: GameState, move: Move): boolean;
  /** Returns the next state. Throws IllegalMoveError for an illegal move. */
  applyMove(state: GameState, move: Move): GameState;
  status(state: GameState): GameStatus;
  pieceAt(state: GameState, square: number): Side | null;
  /** E.g. "G b1–a2" or "F e8–d7". */
  describeMove(state: GameState, move: Move): string;
  /** Checks that a state is structurally valid for this ruleset (used when loading saved data). */
  isValidState(state: GameState): boolean;
}

/** Target squares from each square, for a list of directions. */
function buildTargets(geometry: Geometry, dirs: readonly Direction[]): Int8Array[] {
  const targets: Int8Array[] = [];
  for (let sq = 0; sq < geometry.squareCount; sq++) {
    const list: number[] = [];
    for (const d of dirs) {
      const n = geometry.neighbor[d][sq]!;
      if (n >= 0) list.push(n);
    }
    targets.push(Int8Array.from(list));
  }
  return targets;
}

function computeMaxPlies(config: GameConfig): number {
  const vertical = new Set(config.geeseDirections.map((d) => d[0]));
  if (vertical.size !== 1) return Infinity;
  // Each goose can advance at most rows-1 times; the fox moves at most once between goose moves.
  const gooseMoves = config.geeseStart.length * (config.rows - 1);
  return gooseMoves * 2 + 1;
}

export function createRuleset(config: GameConfig = CLASSIC): Ruleset {
  const geometry = createGeometry(config);
  const foxTargets = buildTargets(geometry, config.foxDirections);
  const gooseTargets = buildTargets(geometry, config.geeseDirections);
  const geeseCount = config.geeseStart.length;
  const foxStart = geometry.indexOf(config.foxStart.row, config.foxStart.col);
  let geeseStart = 0;
  for (const g of config.geeseStart) geeseStart |= bit(geometry.indexOf(g.row, g.col));
  geeseStart >>>= 0;

  const foxOnGoal = (s: GameState): boolean => geometry.rowOf[s.fox] === config.foxGoalRow;

  const generate = (s: GameState, side: Side, out: Move[] | null): number => {
    const occ = occupied(s);
    let count = 0;
    const emit = (from: number, targets: Int8Array): void => {
      for (const to of targets) {
        if (!hasBit(occ, to)) {
          count++;
          out?.push({ from, to });
        }
      }
    };
    if (side === 'fox') {
      emit(s.fox, foxTargets[s.fox]!);
    } else {
      for (const g of squaresOf(s.geese)) emit(g, gooseTargets[g]!);
    }
    return count;
  };

  const status = (s: GameState): GameStatus => {
    if (foxOnGoal(s)) return { kind: 'won', winner: 'fox', reason: 'fox-reached-goal' };
    if (generate(s, s.toMove, null) === 0) {
      return s.toMove === 'fox'
        ? { kind: 'won', winner: 'geese', reason: 'fox-trapped' }
        : { kind: 'won', winner: 'fox', reason: 'geese-stuck' };
    }
    return { kind: 'ongoing' };
  };

  const legalMoves = (s: GameState): Move[] => {
    if (foxOnGoal(s)) return [];
    const out: Move[] = [];
    generate(s, s.toMove, out);
    return out;
  };

  const pieceAt = (s: GameState, square: number): Side | null => {
    if (square === s.fox) return 'fox';
    return square >= 0 && square < 32 && hasBit(s.geese, square) ? 'geese' : null;
  };

  const isLegal = (s: GameState, move: Move): boolean => {
    const { from, to } = move;
    const n = geometry.squareCount;
    if (!Number.isInteger(from) || !Number.isInteger(to)) return false;
    if (from < 0 || from >= n || to < 0 || to >= n) return false;
    if (foxOnGoal(s)) return false;
    if (pieceAt(s, from) !== s.toMove) return false;
    if (hasBit(occupied(s), to)) return false;
    const targets = s.toMove === 'fox' ? foxTargets[from]! : gooseTargets[from]!;
    return targets.includes(to);
  };

  const isValidState = (s: GameState): boolean => {
    const n = geometry.squareCount;
    if (!Number.isInteger(s.fox) || s.fox < 0 || s.fox >= n) return false;
    if (!Number.isInteger(s.geese) || s.geese < 0 || s.geese > 0xffffffff) return false;
    if (n < 32 && s.geese >>> n !== 0) return false;
    if (popcount(s.geese) !== geeseCount) return false;
    if (hasBit(s.geese, s.fox)) return false;
    // States may come from untrusted sources, so check the runtime value too.
    const side: unknown = s.toMove;
    if (side !== 'fox' && side !== 'geese') return false;
    return Number.isInteger(s.ply) && s.ply >= 0;
  };

  return {
    config,
    geometry,
    maxPlies: computeMaxPlies(config),
    initialState: () => ({ fox: foxStart, geese: geeseStart, toMove: config.firstToMove, ply: 0 }),
    legalMoves,
    movesFrom: (s, square) => legalMoves(s).filter((m) => m.from === square),
    isLegal,
    applyMove(s, move) {
      if (!isLegal(s, move)) {
        throw new IllegalMoveError(`illegal move ${String(move.from)}→${String(move.to)} for ${s.toMove}`);
      }
      const next = otherSide(s.toMove);
      if (s.toMove === 'fox') {
        return { fox: move.to, geese: s.geese, toMove: next, ply: s.ply + 1 };
      }
      const geese = ((s.geese & ~bit(move.from)) | bit(move.to)) >>> 0;
      return { fox: s.fox, geese, toMove: next, ply: s.ply + 1 };
    },
    status,
    pieceAt,
    describeMove(s, move) {
      const who = pieceAt(s, move.from) === 'fox' ? 'F' : 'G';
      return `${who} ${geometry.name(move.from)}–${geometry.name(move.to)}`;
    },
    isValidState,
  };
}

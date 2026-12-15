/**
 * Static evaluation of a position, used by the search engine at its depth limit.
 *
 * The key idea: flood-fill from the fox through empty squares (ignoring that
 * geese will move). If the fox can still reach its goal row, the geese line has
 * a hole and the fox is doing well; the shorter the path, the better. If it
 * can't, the geese have built a wall, and the smaller the fox's pocket, the
 * closer it is to being trapped.
 */
import { hasBit, occupied, type GameState, type Ruleset } from '../core';

/** Scores stay well inside ±EVAL_LIMIT so they never look like a forced win. */
export const EVAL_LIMIT = 1000;

export interface Evaluator {
  /** Score from the fox's point of view (higher = better for the fox). */
  foxScore(state: GameState): number;
  /** Score from the point of view of the side to move. */
  evaluate(state: GameState): number;
}

export function createEvaluator(rules: Ruleset): Evaluator {
  const { geometry, config } = rules;
  const n = geometry.squareCount;
  const foxNeighbors: number[][] = [];
  for (let sq = 0; sq < n; sq++) {
    foxNeighbors.push(config.foxDirections.map((d) => geometry.neighbor[d][sq]!).filter((x) => x >= 0));
  }
  const goalDistanceRows = (sq: number): number => Math.abs(config.foxGoalRow - geometry.rowOf[sq]!);

  // Reused buffers: evaluation runs millions of times, so avoid allocations.
  const queue = new Int8Array(n);
  const dist = new Int8Array(n);

  const foxScore = (s: GameState): number => {
    const occ = occupied(s);
    dist.fill(-1);
    let head = 0;
    let tail = 0;
    queue[tail++] = s.fox;
    dist[s.fox] = 0;
    let goalDist = -1;
    while (head < tail) {
      const sq = queue[head++]!;
      if (geometry.rowOf[sq] === config.foxGoalRow) {
        goalDist = dist[sq]!;
        break;
      }
      for (const nb of foxNeighbors[sq]!) {
        if (dist[nb] === -1 && !hasBit(occ, nb)) {
          dist[nb] = dist[sq]! + 1;
          queue[tail++] = nb;
        }
      }
    }
    let mobility = 0;
    for (const nb of foxNeighbors[s.fox]!) if (!hasBit(occ, nb)) mobility++;

    if (goalDist >= 0) {
      // Open path: closer is better, and freedom of movement helps.
      return 400 - goalDist * 40 + mobility * 15;
    }
    // Walled in: tail === number of squares the fox can still reach.
    return -400 + tail * 12 + mobility * 15 - goalDistanceRows(s.fox) * 5;
  };

  return {
    foxScore,
    evaluate: (s) => (s.toMove === 'fox' ? foxScore(s) : -foxScore(s)),
  };
}

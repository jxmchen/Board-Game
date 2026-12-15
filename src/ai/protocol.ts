/**
 * Messages between the page and the AI worker, plus the handler that answers
 * them. The handler is plain code, so it also runs on the page when Web
 * Workers are unavailable, and it can be tested without a browser.
 */
import type { GameState, Move, Ruleset } from '../core';
import { createEngineSet } from './engines';
import { isDifficulty, type Analysis, type Difficulty, type Random } from './types';

export type AiRequest =
  | {
      readonly id: number;
      readonly type: 'move';
      readonly state: GameState;
      readonly difficulty: Difficulty;
      readonly timeBudgetMs?: number;
    }
  | { readonly id: number; readonly type: 'hint'; readonly state: GameState };

export type AiResponse =
  | { readonly id: number; readonly type: 'move'; readonly move: Move | null; readonly ms: number }
  | {
      readonly id: number;
      readonly type: 'hint';
      readonly move: Move | null;
      readonly analysis: Analysis;
      readonly ms: number;
    }
  | { readonly id: number; readonly type: 'error'; readonly message: string };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Validates an incoming message. Messages only come from our own page, but
 * checking them keeps a bug elsewhere from turning into a confusing AI crash.
 */
export function parseRequest(rules: Ruleset, data: unknown): AiRequest | null {
  if (!isRecord(data)) return null;
  const { id, type, state: raw } = data;
  if (typeof id !== 'number' || !Number.isSafeInteger(id)) return null;
  if (!isRecord(raw)) return null;
  const state = { fox: raw['fox'], geese: raw['geese'], toMove: raw['toMove'], ply: raw['ply'] } as GameState;
  if (!rules.isValidState(state)) return null;
  if (type === 'hint') return { id, type, state };
  if (type !== 'move' || !isDifficulty(data['difficulty'])) return null;
  const budget = data['timeBudgetMs'];
  if (budget === undefined) return { id, type, state, difficulty: data['difficulty'] };
  if (typeof budget !== 'number' || !Number.isFinite(budget) || budget < 1 || budget > 10_000) return null;
  return { id, type, state, difficulty: data['difficulty'], timeBudgetMs: budget };
}

export type RequestHandler = (request: AiRequest) => AiResponse;

export function createRequestHandler(
  rules: Ruleset,
  random: Random,
  clock: () => number = () => performance.now(),
): RequestHandler {
  const engines = createEngineSet(rules, random);
  return (req) => {
    const t0 = clock();
    try {
      if (req.type === 'hint') {
        const solver = engines.solver();
        const best = solver.bestMoves(req.state);
        return {
          id: req.id,
          type: 'hint',
          move: best.length > 0 ? best[Math.floor(random() * best.length)]! : null,
          analysis: solver.analyze(req.state),
          ms: clock() - t0,
        };
      }
      const options = req.timeBudgetMs === undefined ? {} : { timeBudgetMs: req.timeBudgetMs };
      const move = engines.get(req.difficulty).chooseMove(req.state, options);
      return { id: req.id, type: 'move', move, ms: clock() - t0 };
    } catch (e) {
      return { id: req.id, type: 'error', message: e instanceof Error ? e.message : 'AI error' };
    }
  };
}

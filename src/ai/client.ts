/**
 * The page's handle on the AI. Returns promises, supports cancellation, starts
 * the worker only when first needed, and falls back to running on the page if
 * workers are unavailable or the worker fails.
 */
import type { GameState, Move, Ruleset } from '../core';
import type { AiRequest, AiResponse, RequestHandler } from './protocol';
import type { Analysis, Difficulty } from './types';

/** The parts of the Worker API we use (lets tests supply a fake). */
export interface WorkerLike {
  postMessage(message: AiRequest): void;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  terminate(): void;
}

export interface Hint {
  readonly move: Move | null;
  readonly analysis: Analysis;
}

export interface AiClient {
  chooseMove(state: GameState, difficulty: Difficulty, signal?: AbortSignal): Promise<Move | null>;
  hint(state: GameState, signal?: AbortSignal): Promise<Hint>;
  /** True once the client has fallen back to running on the page. */
  readonly usingFallback: boolean;
  dispose(): void;
}

export interface AiClientOptions {
  /** Returns a worker, or null if workers are unavailable. */
  readonly createWorker?: () => WorkerLike | null;
  /** Builds the in-page handler used as a fallback (loaded lazily by default). */
  readonly loadFallback?: () => Promise<RequestHandler>;
}

/** On the main thread, keep Hard's thinking short so the page stays responsive. */
const FALLBACK_TIME_BUDGET_MS = 120;

const defaultCreateWorker = (): WorkerLike | null => {
  if (typeof Worker === 'undefined') return null;
  try {
    return new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLike;
  } catch {
    return null;
  }
};

const abortError = (): Error => new DOMException('The AI request was cancelled.', 'AbortError');

interface Pending {
  readonly request: AiRequest;
  resolve(response: AiResponse): void;
  reject(error: Error): void;
}

export function createAiClient(rules: Ruleset, options: AiClientOptions = {}): AiClient {
  const createWorker = options.createWorker ?? defaultCreateWorker;
  const loadFallback =
    options.loadFallback ??
    (async () => {
      const { createRequestHandler } = await import('./protocol');
      return createRequestHandler(rules, Math.random);
    });

  let nextId = 1;
  let worker: WorkerLike | null = null;
  let workerStarted = false;
  let fallback: Promise<RequestHandler> | null = null;
  let disposed = false;
  const pending = new Map<number, Pending>();

  const runInPage = (request: AiRequest): void => {
    fallback ??= loadFallback();
    const req: AiRequest =
      request.type === 'move'
        ? { ...request, timeBudgetMs: Math.min(request.timeBudgetMs ?? Infinity, FALLBACK_TIME_BUDGET_MS) }
        : request;
    fallback.then(
      (handle) => {
        // Yield first so the page can paint "thinking…" before the work starts.
        setTimeout(() => {
          if (pending.has(req.id)) settle(handle(req));
        }, 0);
      },
      (e: unknown) => {
        pending.get(req.id)?.reject(e instanceof Error ? e : new Error('AI failed to load'));
        pending.delete(req.id);
      },
    );
  };

  const settle = (response: AiResponse): void => {
    const p = pending.get(response.id);
    if (!p) return; // cancelled or stale: ignore
    pending.delete(response.id);
    p.resolve(response);
  };

  const failOverToPage = (): void => {
    worker?.terminate();
    worker = null;
    for (const p of pending.values()) runInPage(p.request);
  };

  const getWorker = (): WorkerLike | null => {
    if (workerStarted) return worker;
    workerStarted = true;
    worker = createWorker();
    if (worker) {
      worker.onmessage = (event) => {
        const data = event.data as AiResponse;
        if (typeof data !== 'object' || typeof data.id !== 'number') return;
        settle(data);
      };
      worker.onerror = () => {
        failOverToPage();
      };
    }
    return worker;
  };

  const send = (request: AiRequest, signal?: AbortSignal): Promise<AiResponse> => {
    if (disposed) return Promise.reject(new Error('AI client was disposed'));
    if (signal?.aborted) return Promise.reject(abortError());
    return new Promise<AiResponse>((resolve, reject) => {
      pending.set(request.id, { request, resolve, reject });
      signal?.addEventListener(
        'abort',
        () => {
          if (pending.delete(request.id)) reject(abortError());
        },
        { once: true },
      );
      const w = getWorker();
      if (w) w.postMessage(request);
      else runInPage(request);
    });
  };

  const unwrap = (r: AiResponse): AiResponse => {
    if (r.type === 'error') throw new Error(r.message);
    return r;
  };

  return {
    async chooseMove(state, difficulty, signal) {
      const r = unwrap(await send({ id: nextId++, type: 'move', state, difficulty }, signal));
      return r.type === 'move' ? r.move : null;
    },
    async hint(state, signal) {
      const r = unwrap(await send({ id: nextId++, type: 'hint', state }, signal));
      if (r.type !== 'hint') throw new Error('unexpected AI response');
      return { move: r.move, analysis: r.analysis };
    },
    get usingFallback() {
      return workerStarted && worker === null;
    },
    dispose() {
      disposed = true;
      worker?.terminate();
      worker = null;
      for (const p of pending.values()) p.reject(abortError());
      pending.clear();
    },
  };
}

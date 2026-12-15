import { describe, expect, it } from 'vitest';
import { createRuleset } from '../../src/core';
import { createAiClient, type WorkerLike } from '../../src/ai/client';
import { createRequestHandler, parseRequest, type AiRequest, type RequestHandler } from '../../src/ai/protocol';
import { seededRandom } from '../../src/ai/rng';

const rules = createRuleset();
const handler: RequestHandler = createRequestHandler(rules, seededRandom(1));
const start = rules.initialState();

/** A fake worker that answers asynchronously with the real handler. */
function fakeWorker(opts: { delayMs?: number; failOnPost?: boolean } = {}) {
  const posted: AiRequest[] = [];
  const w: WorkerLike & { posted: AiRequest[]; terminated: boolean } = {
    posted,
    terminated: false,
    onmessage: null,
    onerror: null,
    postMessage(req) {
      posted.push(req);
      if (opts.failOnPost) {
        setTimeout(() => w.onerror?.(new Error('boom')), 0);
        return;
      }
      setTimeout(() => w.onmessage?.({ data: handler(req) }), opts.delayMs ?? 0);
    },
    terminate() {
      w.terminated = true;
    },
  };
  return w;
}

describe('parseRequest', () => {
  const ok = { id: 1, type: 'move', difficulty: 'easy', state: start };

  it('accepts valid move and hint requests', () => {
    expect(parseRequest(rules, ok)).toEqual(ok);
    expect(parseRequest(rules, { id: 2, type: 'hint', state: start })).toEqual({ id: 2, type: 'hint', state: start });
    expect(parseRequest(rules, { ...ok, timeBudgetMs: 100 })).toEqual({ ...ok, timeBudgetMs: 100 });
  });

  it.each<[string, unknown]>([
    ['null', null],
    ['no id', { ...ok, id: undefined }],
    ['fractional id', { ...ok, id: 1.5 }],
    ['unknown type', { ...ok, type: 'resign' }],
    ['unknown difficulty', { ...ok, difficulty: 'godlike' }],
    ['missing state', { ...ok, state: undefined }],
    ['impossible state', { ...ok, state: { ...start, geese: 0b111 } }],
    ['negative budget', { ...ok, timeBudgetMs: -5 }],
    ['huge budget', { ...ok, timeBudgetMs: 1e9 }],
    ['string budget', { ...ok, timeBudgetMs: '100' }],
  ])('rejects %s', (_label, data) => {
    expect(parseRequest(rules, data)).toBeNull();
  });

  it('drops unknown extra fields from the state', () => {
    const r = parseRequest(rules, { ...ok, state: { ...start, extra: 'x' } });
    expect(r?.state).toEqual(start);
  });
});

describe('request handler', () => {
  it('answers move requests with a legal move and timing', () => {
    const r = handler({ id: 7, type: 'move', difficulty: 'medium', state: start });
    expect(r.type).toBe('move');
    if (r.type === 'move') {
      expect(r.id).toBe(7);
      expect(rules.isLegal(start, r.move!)).toBe(true);
      expect(r.ms).toBeGreaterThanOrEqual(0);
    }
  });

  it('answers hint requests with an exact analysis and a best move', () => {
    const r = handler({ id: 8, type: 'hint', state: start });
    expect(r.type).toBe('hint');
    if (r.type === 'hint') {
      expect(r.analysis).toEqual({ winner: 'geese', plies: 43 });
      expect(rules.isLegal(start, r.move!)).toBe(true);
    }
  });
});

describe('AI client', () => {
  it('starts the worker lazily, on the first request', async () => {
    let created = 0;
    const w = fakeWorker();
    const client = createAiClient(rules, { createWorker: () => (created++, w) });
    expect(created).toBe(0);
    const move = await client.chooseMove(start, 'easy');
    expect(created).toBe(1);
    expect(rules.isLegal(start, move!)).toBe(true);
    await client.chooseMove(start, 'easy');
    expect(created).toBe(1);
    expect(client.usingFallback).toBe(false);
  });

  it('returns hints', async () => {
    const client = createAiClient(rules, { createWorker: () => fakeWorker() });
    const hint = await client.hint(start);
    expect(hint.analysis.winner).toBe('geese');
  });

  it('falls back to running on the page when workers are unavailable', async () => {
    const client = createAiClient(rules, { createWorker: () => null, loadFallback: () => Promise.resolve(handler) });
    const move = await client.chooseMove(start, 'hard');
    expect(rules.isLegal(start, move!)).toBe(true);
    expect(client.usingFallback).toBe(true);
  });

  it('loads the real in-page fallback on demand by default', async () => {
    const client = createAiClient(rules, { createWorker: () => null });
    const move = await client.chooseMove(start, 'easy');
    expect(rules.isLegal(start, move!)).toBe(true);
  });

  it('rejects requests if the fallback fails to load', async () => {
    const client = createAiClient(rules, {
      createWorker: () => null,
      loadFallback: () => Promise.reject(new Error('offline')),
    });
    await expect(client.chooseMove(start, 'easy')).rejects.toThrow('offline');
  });

  it('caps the thinking time when running on the page', async () => {
    const seen: AiRequest[] = [];
    const spy: RequestHandler = (req) => (seen.push(req), handler(req));
    const client = createAiClient(rules, { createWorker: () => null, loadFallback: () => Promise.resolve(spy) });
    await client.chooseMove(start, 'hard');
    const req = seen[0]!;
    expect(req.type === 'move' && req.timeBudgetMs).toBeLessThanOrEqual(120);
  });

  it('fails over to the page if the worker crashes, and still answers pending requests', async () => {
    const w = fakeWorker({ failOnPost: true });
    const client = createAiClient(rules, { createWorker: () => w, loadFallback: () => Promise.resolve(handler) });
    const move = await client.chooseMove(start, 'easy');
    expect(rules.isLegal(start, move!)).toBe(true);
    expect(w.terminated).toBe(true);
    expect(client.usingFallback).toBe(true);
  });

  it('cancels a request with an AbortSignal and ignores its late answer', async () => {
    const w = fakeWorker({ delayMs: 30 });
    const client = createAiClient(rules, { createWorker: () => w });
    const controller = new AbortController();
    const p = client.chooseMove(start, 'easy', controller.signal);
    controller.abort();
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    // A new request still works and gets its own answer, not the stale one.
    const move = await client.chooseMove(start, 'easy');
    expect(rules.isLegal(start, move!)).toBe(true);
  });

  it('rejects immediately if the signal is already aborted', async () => {
    const client = createAiClient(rules, { createWorker: () => fakeWorker() });
    const controller = new AbortController();
    controller.abort();
    await expect(client.chooseMove(start, 'easy', controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('dispose rejects pending requests, terminates the worker and refuses new ones', async () => {
    const w = fakeWorker({ delayMs: 50 });
    const client = createAiClient(rules, { createWorker: () => w });
    const p = client.chooseMove(start, 'easy');
    client.dispose();
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    expect(w.terminated).toBe(true);
    await expect(client.chooseMove(start, 'easy')).rejects.toThrow(/disposed/);
  });

  it('turns error responses into rejected promises', async () => {
    const failing: WorkerLike = {
      onmessage: null,
      onerror: null,
      postMessage(req) {
        setTimeout(() => this.onmessage?.({ data: { id: req.id, type: 'error', message: 'bad' } }), 0);
      },
      terminate() {
        /* nothing to clean up */
      },
    };
    const client = createAiClient(rules, { createWorker: () => failing });
    await expect(client.chooseMove(start, 'easy')).rejects.toThrow('bad');
  });
});

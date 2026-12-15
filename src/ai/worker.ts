/**
 * Web Worker entry: runs the AI off the page's main thread so the board
 * never freezes while the AI thinks or the solver builds its table.
 */
import { createRuleset } from '../core';
import { createRequestHandler, parseRequest, type AiResponse } from './protocol';

interface WorkerScope {
  onmessage: ((event: MessageEvent) => void) | null;
  postMessage(message: AiResponse): void;
}

const scope = self as unknown as WorkerScope;
const rules = createRuleset();
const handle = createRequestHandler(rules, Math.random);

scope.onmessage = (event) => {
  const data: unknown = event.data;
  const request = parseRequest(rules, data);
  if (!request) {
    const id = typeof data === 'object' && data !== null ? (data as { id?: unknown }).id : undefined;
    scope.postMessage({ id: typeof id === 'number' ? id : -1, type: 'error', message: 'invalid request' });
    return;
  }
  scope.postMessage(handle(request));
};

/**
 * Public API of the AI layer for the app. Only the client and types are
 * exported here, so the engines stay out of the main bundle and load in the worker.
 */
export { createAiClient, type AiClient, type Hint } from './client';
export { DIFFICULTIES, isDifficulty, type Analysis, type Difficulty } from './types';

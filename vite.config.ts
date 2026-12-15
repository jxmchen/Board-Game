import { defineConfig, type Plugin } from 'vitest/config';

/**
 * The dev server injects CSS as inline <style> tags for hot reload, which the
 * strict Content Security Policy blocks. Relax style-src in dev only; the
 * production build serves CSS as a file and keeps the strict policy.
 */
function devCsp(): Plugin {
  return {
    name: 'dev-csp',
    apply: 'serve',
    transformIndexHtml: (html) => html.replace("style-src 'self'", "style-src 'self' 'unsafe-inline'"),
  };
}

export default defineConfig({
  // Served from https://jxmchen.github.io/Board-Game/
  base: '/Board-Game/',
  plugins: [devCsp()],
  build: {
    target: 'es2022',
    sourcemap: true,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/core/**', 'src/ai/**', 'src/app/**'],
      exclude: ['src/ai/worker.ts'],
      thresholds: { lines: 95, functions: 95, branches: 90, statements: 95 },
    },
  },
});

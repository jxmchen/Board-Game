#!/usr/bin/env node
/**
 * Checks the production build in dist/ (run after `npm run build`):
 *  - size budgets (gzipped), from the project plan;
 *  - the Content Security Policy is present and strict;
 *  - no inline scripts, inline styles or inline event handlers in the HTML;
 *  - no eval-like code in the JavaScript.
 * Exits with an error listing every problem found.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const DIST = fileURLToPath(new URL('../dist/', import.meta.url)); // handles spaces in paths
const ASSETS = join(DIST, 'assets');
const KB = 1024;
/** Gzipped budgets. The page's own JS and CSS; the AI worker loads separately, later. */
const BUDGETS = { pageJs: 30 * KB, css: 8 * KB, worker: 30 * KB };
const REQUIRED_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
];

const problems = [];
const gz = (file) => gzipSync(readFileSync(join(ASSETS, file))).length;
const files = readdirSync(ASSETS);
const html = readFileSync(join(DIST, 'index.html'), 'utf8');

// ---- sizes ----
const entry = /src="[^"]*\/assets\/([^"]+\.js)"/.exec(html)?.[1];
if (!entry) problems.push('could not find the entry script in index.html');
const css = files.filter((f) => f.endsWith('.css'));
const workerFiles = files.filter((f) => f.endsWith('.js') && f !== entry);
const sizes = {
  pageJs: entry ? gz(entry) : 0,
  css: css.reduce((n, f) => n + gz(f), 0),
  worker: workerFiles.reduce((n, f) => n + gz(f), 0),
};
for (const [name, size] of Object.entries(sizes)) {
  const budget = BUDGETS[name];
  const line = `${name.padEnd(7)} ${(size / KB).toFixed(1).padStart(5)} KB gzipped (budget ${budget / KB} KB)`;
  console.log(size > budget ? `✗ ${line}` : `✓ ${line}`);
  if (size > budget) problems.push(`${name} is over budget`);
}

// ---- HTML: CSP and inline code ----
const csp = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(html)?.[1] ?? '';
for (const directive of REQUIRED_CSP) {
  if (!csp.includes(directive)) problems.push(`CSP is missing: ${directive}`);
}
if (/unsafe-(inline|eval)/.test(csp)) problems.push("CSP allows 'unsafe-inline' or 'unsafe-eval'");
if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html)) problems.push('index.html contains an inline <script>');
if (/\sstyle=|<style/i.test(html)) problems.push('index.html contains inline styles');
if (/\son[a-z]+=/i.test(html)) problems.push('index.html contains an inline event handler');

// ---- JS: no eval-like code ----
for (const f of files.filter((name) => name.endsWith('.js'))) {
  const code = readFileSync(join(ASSETS, f), 'utf8');
  if (/\beval\(|new Function\(|\.innerHTML\s*=|document\.write\(/.test(code)) {
    problems.push(`${f} contains eval, new Function, innerHTML or document.write`);
  }
}

if (problems.length > 0) {
  console.error(`\nBuild check failed:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log('✓ CSP strict, no inline code, no eval-like code');

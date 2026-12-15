import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['dist/', 'coverage/', 'node_modules/', 'original-java/', 'test-results/', 'playwright-report/'] },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      globals: globals.browser,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      // Security: never build code or HTML from strings.
      'no-eval': 'error',
      'no-implied-eval': 'off',
      '@typescript-eslint/no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-script-url': 'error',
      'no-restricted-properties': [
        'error',
        { property: 'innerHTML', message: 'Use textContent or DOM methods (XSS safety).' },
        { property: 'outerHTML', message: 'Use DOM methods (XSS safety).' },
        { property: 'insertAdjacentHTML', message: 'Use DOM methods (XSS safety).' },
        { object: 'document', property: 'write', message: 'Not allowed.' },
      ],
      // Core logic uses bit operations on purpose.
      'no-bitwise': 'off',
      // With noUncheckedIndexedAccess, every array read is already flagged by the
      // compiler; `!` marks reads whose index is validated at the API boundary.
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    files: ['src/core/**'],
    rules: {
      // The core layer must stay free of browser APIs so it can run anywhere.
      'no-restricted-globals': ['error', 'window', 'document', 'localStorage', 'navigator', 'self'],
    },
  },
  {
    files: ['eslint.config.js'],
    ...tseslint.configs.disableTypeChecked,
  },
  {
    // Build scripts: plain JavaScript run by Node.
    files: ['scripts/**/*.mjs'],
    ...tseslint.configs.disableTypeChecked,
    languageOptions: { ...tseslint.configs.disableTypeChecked.languageOptions, globals: globals.node },
  },
);

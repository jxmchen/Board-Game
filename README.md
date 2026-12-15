# Fox & Geese

A classic chase on a checkerboard, in your browser. One fox against four geese, with an AI that ranges from friendly to perfect.

**[▶ Play now](https://jxmchen.github.io/Board-Game/)** · works on phones, tablets and computers · no sign-up, no ads, no tracking

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshot-dark.png">
  <img src="docs/screenshot.png" alt="The game board with the fox in the middle, four geese below, and a hint highlighting the fox's best move. A side panel shows the turn, the hint text, and the move list.">
</picture>

## Rules

- **Setup:** the fox starts at the top of the board, and four geese start along the bottom row.
- **Moving:** the geese move first. Each turn, one piece moves one square diagonally onto an empty square. There is no jumping or capturing.
  - The **fox** can move diagonally in any direction.
  - A **goose** can only move diagonally upward.
- **Winning:**
  - The **fox wins** by reaching the bottom row, or if the geese can't move.
  - The **geese win** by trapping the fox so it has no move.

**Good to know:** this game is solved. With perfect play the geese always win, in 43 moves. So the fox can't beat the Hard or Perfect AI, but the geese can beat every level.

## Features

- **Play as the fox, the geese, or two players** on one device.
- **Four AI levels:** Easy, Medium, Hard (a timed search), and Perfect (an exact solver that knows every position).
- **Hints** from the perfect solver, explaining who is winning and in how many moves.
- **Undo and redo, a move list, and game review:** step through a finished game, or play on from any earlier position.
- **Resumes where you left off** after a reload.
- **Tap, drag, or keyboard:** arrow keys move around the board, Enter moves, U undoes, Shift+U redoes, H gives a hint, ? opens help.
- **Accessible:** works with screen readers, which announce every move; pieces differ in shape, not only color; respects reduced-motion settings.
- **Light and dark themes**, following your system setting or chosen by hand.

## Development

You need [Node.js](https://nodejs.org/) 22.13 or newer.

```bash
npm ci            # install exact dependency versions
npm run dev       # start the dev server with hot reload
npm test          # unit and property tests
npm run e2e       # browser tests (first: npx playwright install)
npm run check     # types, lint, tests, build, and build checks
```

| Script | What it does |
|---|---|
| `npm run build` | Type-checks and builds the site into `dist/` |
| `npm run preview` | Serves the built site locally |
| `npm run coverage` | Unit tests with a coverage report (thresholds enforced) |
| `npm run check:dist` | Checks size budgets, the security policy, and that there is no inline or `eval`-like code |

## How it's built

TypeScript with no runtime dependencies, built with Vite. The code is split into layers, and each layer only uses the ones below it:

| Folder | Purpose |
|---|---|
| `src/core/` | Rules, board geometry and move history. Pure functions with no browser code; a variant is just a different config. |
| `src/ai/` | Evaluation, alpha-beta search, and the perfect solver. Runs in a background Web Worker so the page never freezes, with an on-page fallback. |
| `src/app/` | The game controller (turns, undo, hints, review), saving and loading, and all player-facing text. No DOM, so it is fully unit-tested. |
| `src/ui/` | The board, side panel, dialogs and input handling. |

**The solver:** the game can't repeat a position (geese only move up), so a memoized depth-first search gives exact results. It solves all 892,689 reachable positions in about 0.3 seconds in the browser, storing them in a compact 2.3 MB table, and only loads when Perfect or a hint is first used.

**Testing:**
- 227 unit and property tests, at about 98% line coverage.
- 24 browser tests, each run in Chromium, Firefox and WebKit, plus Android and iPhone screen sizes.
- Automated accessibility checks (axe, WCAG 2.2 AA).
- Every push runs all of it in [CI](.github/workflows/ci.yml).

**Security:**
- A strict Content Security Policy: no inline scripts or styles, and nothing loaded from other sites.
- The page never builds HTML from strings.
- Saved games are untrusted input: they are validated by replaying every move.
- CI uses a read-only token, and its actions are pinned to exact commits.

**Size:** about 13 KB of JavaScript and 4 KB of CSS (gzipped) for the page, plus 7 KB for the AI, loaded later. Lighthouse scores 100 in every category.

## Background

This started as a pair-programming school project in an introductory Java course in 2013. The original Java Swing version is kept in [`original-java/`](original-java/).

- **Course staff provided:** the user interface (`GameWindow`), the AI framework and goose AIs, and the two launcher classes.
- **Students implemented:** the game model and rules (`Position`, `GamePiece`, `Board`, `Game`).

In 2026 the game was rebuilt for the web from scratch, keeping the same rules.

### Running the Java version

You need a Java JDK (8 or newer).

```bash
cd original-java
javac *.java
java FoxAndGeeseAi   # you play the fox against a goose AI
java FoxAndGeese     # two players on one computer
```

## License

[MIT](LICENSE)

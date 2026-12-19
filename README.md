# Gambit Chess Academy — PDF to PGN/FEN

Standalone PDF to FEN and PGN puzzle compiler for Gambit Chess Academy.

**Live site:** https://gambitacademy-karthik.github.io/pdf-to-pgn-fen/

## Features

- Extract chess positions from PDF pages or screenshots.
- Edit positions on the setup board and run the bundled Stockfish 10.0.2 engine to record answers and variations.
- Compile multi-variation PGN puzzle collections and export FEN/PGN files locally.
- Save directly to Supabase Student Portal admin tables using a verified Coach Portal staff account:
  - Puzzle Admin → `puzzles`
  - Studies Admin → `studies` (choose a study title + level, add a new title, and auto-continue the next position/chapter number)
  - Training Admin → `opening_studies`

## Local development

From the repository root:

```sh
npm ci
npm run dev
```

Then open the local Vite URL.

## Build and verification

```sh
npm run lint
npm run build
```

## GitHub Pages deployment

Pushing to `main` runs `.github/workflows/deploy-pages.yml` and publishes `dist` to:

https://gambitacademy-karthik.github.io/pdf-to-pgn-fen/

The app bundles the reusable board editor from `Shared Libraries/editor-board/` and the shared Stockfish engine from `Shared Libraries/engine/` (GPLv3 — see its `LICENSE` and `README.md`).

# Gambit Chess Academy — PDF to PGN/FEN

Standalone PDF to FEN and PGN puzzle compiler for Gambit Chess Academy.

**Live site:** https://gambitacademy-karthik.github.io/pdf-to-pgn-fen/

## Features

- Extract chess positions from PDF pages or screenshots. PDF.js and its worker are bundled locally for reliable loading.
- Edit positions on the setup board and run the bundled Stockfish 10.0.2 engine to record answers and variations.
- Start/stop engine analysis from the **Record Answer & Variations / Stop Analysis** toggle. Timeout/worker errors recover automatically, and partial analysis is returned when available.
- Step through answer moves with **◀ Back / Forward ▶** to verify the main line on the board.
- Compile multi-variation PGN puzzle collections and export FEN/PGN files locally.
- Duplicate guard: `+ Save Puzzle to PGN` compares the current position (FEN placement, side to move, castling, en passant) against the Compiled PGN Collection and skips it if the position is already saved, highlighting the existing puzzle. The same check also applies when updating an edited puzzle.
- Compile every puzzle locally first (`+ Save Puzzle to PGN`), then upload the **entire compiled PGN collection in one click** (`☁ Upload All PGN to …`) through the admin uploader — no sign-in required. There is no per-puzzle upload:
  - Puzzle Admin → `puzzles`
  - Studies Admin → `studies` (choose a study title + level, add a new title, and auto-continue the next position/chapter number)
  - Training Admin → `opening_studies`
- Live refresh: after each upload the app re-fetches the destination's data from Supabase (puzzle categories, study titles, or training modules) and reads the saved study back to confirm the stored position count. Destination data is also refreshed when you switch the destination.
- Separate PGN Compiler page (`/pgn-compiler.html`, linked from **PGN Compiler** in the top bar):
  - Use **Choose Folder** to load every `.pgn` and `.txt` file in a folder and its subfolders, or browse/drop individual files. Files are sorted naturally (`1, 2, 3…`) and a single file may contain multiple games.
  - Output is normalized to the same PDF-to-FEN format used above: `Event, Site, Date, Round, White, Black, Result, PlyCount, Setup, FEN` tag order, `[Setup "1"]`, comments/annotations cleaned, optional variation stripping, and standard movetext terminators. A missing FEN uses the standard starting position.
  - The same **Upload All PGN to Supabase** panel (Puzzle Admin, Studies Admin, Training Admin) is available below the compiled PGN preview.

## Supabase setup

Apply `supabase/migrations/20261221000000_pdf_to_pgn_fen_anonymous_restore.sql` in Supabase SQL Editor (or execute it with the Supabase CLI). It disables the staff gate added in `20261220000000_pdf_to_pgn_fen_staff_import.sql` and re-grants the scoped `portal_pdf_*` read/import functions to `anon`, so the uploader works without signing in (same permissions as `20261219220000_pdf_to_pgn_fen_anonymous_import.sql`).

Note: if only the staff-only migration has been applied, the uploader will fail with `permission denied for function portal_pdf_*` until the anonymous-restore migration is applied.

## Local development

From the repository root:

```sh
npm ci
npm run dev
```

Then open the local Vite URL. The standalone PGN Compiler page is at `/pgn-compiler.html` (for example `http://localhost:5174/pgn-compiler.html`).

## Build and verification

```sh
npm test
npm run lint
npm run build
```

## GitHub Pages deployment

Pushing to `main` runs `.github/workflows/deploy-pages.yml` and publishes `dist` to:

https://gambitacademy-karthik.github.io/pdf-to-pgn-fen/

The app bundles the reusable board editor from `Shared Libraries/editor-board/` and the shared Stockfish engine from `Shared Libraries/engine/` (GPLv3 — see its `LICENSE` and `README.md`).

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
- Compile every puzzle locally first (`+ Save Puzzle to PGN`), then sign in with your academy staff account and upload the **entire compiled PGN collection in one click** (`☁ Upload All PGN to …`) through the staff-only admin uploader. There is no per-puzzle upload:
  - Puzzle Admin → `puzzles`
  - Studies Admin → `studies` (choose a study title + level, add a new title, and auto-continue the next position/chapter number)
  - Training Admin → `opening_studies`
- Live refresh: after each upload the app re-fetches the destination's data from Supabase (puzzle categories, study titles, or training modules) and reads the saved study back to confirm the stored position count. Destination data is also refreshed when you switch the destination.

## Supabase setup

Apply `supabase/migrations/20261220000000_pdf_to_pgn_fen_staff_import.sql` in Supabase SQL Editor (or execute it with the Supabase CLI). It creates the scoped `portal_pdf_*` read/import functions, which require a signed-in Supabase Auth account that passes `public.portal_is_staff()`. `anon` has no access to these functions, so the uploader cannot be used without a staff login. Re-running the file also revokes any `anon` grants left by the earlier login-free version.

Staff accounts live in `portal_staff_accounts` (see `supabase/migrations/20261215021500_coach_analytics_access.sql`). The uploader signs in with the staff member's email and password through Supabase Auth; non-staff accounts are rejected and signed out.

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

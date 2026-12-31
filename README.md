# Gambit Chess Academy — PDF to PGN/FEN

Standalone PDF to FEN and PGN puzzle compiler for Gambit Chess Academy.

**Live site:** https://gambitacademy-karthik.github.io/pdf-to-pgn-fen/

The **← Coach Portal** button in the top bar of every page (PDF → FEN, PGN Compiler, Lichess Import) returns to the Coach Portal at https://gambitacademy-karthik.github.io/coach-portal/ (override for local development with `VITE_COACH_PORTAL_URL`).

## Features

- Extract chess positions from PDF pages or screenshots. PDF.js and its worker are bundled locally for reliable loading.
- Edit positions on the setup board and run the bundled Stockfish 10.0.2 engine to record answers and variations.
- Start/stop engine analysis from the **Record Answer & Variations / Stop Analysis** toggle. Timeout/worker errors recover automatically, and partial analysis is returned when available.
- Or press **Record Answer Manually / Stop Manual Recording** to play the answer yourself: click a piece then its destination square to record the main line, jump back to an earlier move (or **Start**) and play a different move to add a `(variation)`, attach comments / `[%tqu]` tags, and press **Done** or **Stop Manual Recording** to finish. Switching between engine and manual recording mid-analysis cancels the running engine cleanly and replaces the answer.
- While manually recording or stepping through an answer with **◀ Back / Forward ▶**, the FEN bar, **Copy FEN**, **Download FEN** and **+ Save Puzzle to PGN** keep using the puzzle's starting FEN (the board only previews the moves).
- Step through answer moves with **◀ Back / Forward ▶** to verify the main line on the board.
- **Import Ans** (Setup Position header): reads the **"Answers:"** page of ChessGo-generated PDFs (chessgo.in, answers printed as `1. Ba6#`, `2. Rxc6+, bxc6, Bxa6#`, …) and fills the **Answer Movetext** for the current puzzle as PGN movetext (`1. Rxc6+ bxc6 2. Bxa6#`). The answer is matched by the puzzle's caption number and verified with chess.js against the board (falls back to the answer that legally replays from the FEN if the numbering is off). Selecting or stepping to a position with **Next → / ← Previous** or the detected list auto-fills its answer; positions with no answer stay empty for manual entry. The imported answer is a normal editable answer: review it and press **+ Save Puzzle to PGN** as usual. Older image-only ChessGo PDFs without a text answers page leave the answer empty and show a warning.
- Printed side & board orientation: puzzle captions (`2. Black to play`) are read straight from the PDF text layer, so side to move is exact even when OCR misreads a caption (scanned books without a text layer still use OCR). Puzzles printed from Black's side (ChessGo's "Black at bottom" badge) open in Setup Position with **Black at bottom**, matching the PDF; White-to-play puzzles open with White at bottom. The **Flip** button still overrides the view manually.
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
  - **Clear All** in the **Loaded Files Queue** removes only the loaded `.pgn`/`.txt` files (the compiled preview empties as a result); chapter name, study level, output file name and format checkboxes are kept.
  - The **Select Standard Chapter** dropdown lists `studies` titles live from Supabase for the chosen **Study level** (Level 1/2/3), refreshed on focus and every 15 seconds while the page is visible. Choose **+ Add a new chapter / title…** to create a new chapter immediately: it is saved to Supabase as an empty `studies` row for that level (next chapter number) and selected for both the chapter name and the Studies Admin upload.
  - The same **Upload All PGN to Supabase** panel (Puzzle Admin, Studies Admin, Training Admin) is available below the compiled PGN preview.
- Separate Lichess Import page (`/import-studies.html`, linked from **Lichess Import** on the PDF → FEN and PGN Compiler pages):
  - **Import from Lichess** opens the **Bulk import from Lichess** dialog. Paste a study link (`https://lichess.org/study/…`), a username / `@user`, or a profile link (`lichess.org/@/…`) and press **Browse**:
    - A study link loads that study (all chapters) straight from `https://lichess.org/api/study/{id}.pgn`.
    - A username lists that user's public studies from `https://lichess.org/api/study/by/{username}`; search, select the studies you want and press **Import N studies**.
  - **Connect Lichess** runs Lichess OAuth (PKCE, scope `study:read`), so the same input also finds private/unlisted studies of the connected account. After **Authorize**, the dialog shows **Signed in as @…** with **Switch account** (disconnect). Public studies work without connecting.
  - Each Lichess study becomes **one Studies Admin study**; every chapter with moves becomes **one position** named after the chapter (`[Event "Chapter name"]`) with its chapter start FEN and the **full movetext** (comments and variations kept). Chapters without moves (intro pages) are skipped and listed with the study.
  - Imported studies appear in the **Imported Studies Queue** with a **Compiled Study PGN** preview (Copy / Download), then the same **☁ Upload All PGN to Supabase** panel uploads everything:
    - Studies Admin → choose the **Study level** and the **Study title** (pick an existing title, or **+ Add a new title…** and type the name) exactly like the PGN Compiler. All imported positions are saved to that title with their chapter names kept as `[Event "…"]` (`portal_pdf_save_study` creates a missing title or appends to an existing one).
    - Puzzle Admin / Training Admin → same behaviour as the PGN Compiler page.

### Lichess OAuth setup (for "Connect Lichess")

1. Create a Lichess OAuth app at https://lichess.org/account/oauth/app with redirect URI `https://gambitacademy-karthik.github.io/pdf-to-pgn-fen/lichess-callback.html` for the live site (and `http://127.0.0.1:5174/lichess-callback.html` for local development).
2. Set `VITE_LICHESS_CLIENT_ID` to the app's client ID: in `.env.local` for local development (see `.env.example`) and in `.github/workflows/deploy-pages.yml` (Build site env) for GitHub Pages.

Without `VITE_LICHESS_CLIENT_ID`, **Connect Lichess** shows a notice with the redirect URI to register; public study links and usernames still work.

## Supabase setup

Apply `supabase/migrations/20261221000000_pdf_to_pgn_fen_anonymous_restore.sql` in Supabase SQL Editor (or execute it with the Supabase CLI). It disables the staff gate added in `20261220000000_pdf_to_pgn_fen_staff_import.sql` and re-grants the scoped `portal_pdf_*` read/import functions to `anon`, so the uploader works without signing in (same permissions as `20261219220000_pdf_to_pgn_fen_anonymous_import.sql`).

Note: if only the staff-only migration has been applied, the uploader will fail with `permission denied for function portal_pdf_*` until the anonymous-restore migration is applied.

Also apply `supabase/migrations/20261223000000_pdf_to_study_title_create.sql`. It adds `portal_pdf_create_study_title(p_level, p_title)` (granted to `anon` and `authenticated`), which the PGN Compiler uses for **+ Add a new chapter / title…**: it inserts an empty `studies` row (`Studies/Level N`, next `chapter_number`) or returns the existing title when the chapter already exists. Until this migration is applied, creating a chapter shows a "Could not create chapter in Supabase" notice in the Chapter card.

## Local development

From the repository root:

```sh
npm ci
npm run dev
```

Then open the local Vite URL. The standalone PGN Compiler page is at `/pgn-compiler.html` (for example `http://localhost:5174/pgn-compiler.html`). The Lichess Import page is at `/import-studies.html` (for example `http://localhost:5174/import-studies.html`), and its OAuth callback page is `/lichess-callback.html`.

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

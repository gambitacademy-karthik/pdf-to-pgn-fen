# Gambit Shared Editor Board

Reusable "Setup Position" board editor + multi-variation answer recorder, extracted from `Pdf to FEN V1.4.html` so any page in the project can mount the same editor with a couple of lines.

## Files

| File | Purpose |
| --- | --- |
| `editor-board.js` | Self-contained ES module. Exports `createEditorBoard(container, options)`, plus `INITIAL_FEN` and `EMPTY_FEN`. Renders the full Setup Position card into the container. |
| `editor-board.css` | All styles, scoped under `.editor-board` so they do not clash with host pages. Light theme matching the PDF to FEN tool. |
| `demo.html` | Standalone demo — open through any local static server. |

## Quick start

```html
<link rel="stylesheet" href="../Shared Libraries/editor-board/editor-board.css" />

<div id="editor"></div>

<script type="module">
  import { createEditorBoard, INITIAL_FEN, EMPTY_FEN } from '../Shared Libraries/editor-board/editor-board.js';

  const editor = createEditorBoard(document.getElementById('editor'), {
    initialFen: EMPTY_FEN,               // default: empty board
    orientation: 'white',                // 'white' | 'black'
    recordAnswers: true,                 // shows "Record Answer & Variations"
    onChange(fen) { /* board / FEN changed */ },
    onAnswerChange(movetext) { /* recorded answer PGN changed */ },
  });

  editor.getFen();          // current FEN
  editor.getAnswer();       // recorded multi-variation movetext ('' if none)
</script>
```

Serve the page over HTTP (e.g. `python -m http.server`); ES modules do not load from `file://`.

## Features

- 8×8 board with coordinates; click or drag-and-drop piece placement; right-click removes a piece.
- White/black piece palettes with eraser; selected tool stays active.
- Castling rights (K/Q/k/q), "To Play" side, Reset / Clear / Initial presets.
- Live FEN bar — paste a FEN and press **Load** or Enter; invalid FEN gets a red flash.
- Flip board view (White/Black at the bottom).
- Low-confidence square highlighting (`setLowConfidenceSquares`) — the amber boxes used when verifying OCR/PDF extraction results.
- **Record Answer & Variations**: record legal moves on the board into a main line with variations (`(...)`), comments (`{ ... }`) and ChessBase `[%tqu]` tags; outputs PGN movetext.
- **Record Answer Manually** (shown when an `engineSolver` is supplied): the main **Record Answer & Variations** button runs the engine solver, while this second button starts the same manual move recorder (click piece → destination, add variations/comments). It toggles to **Stop Manual Recording**. Pressing one while the other is active switches cleanly (a running engine analysis is cancelled).

## Options

| Option | Default | Description |
| --- | --- | --- |
| `initialFen` | `EMPTY_FEN` | FEN loaded when the editor is created. |
| `orientation` | `'white'` | Which side is at the bottom initially. |
| `theme` | `'light'` | `'light'` (Pdf to FEN tool) or `'dark'` (Student Portal look). |
| `recordAnswers` | `true` | Show the "Record Answer & Variations" button/panel. |
| `onChange(fen, editor)` | `null` | Called whenever the position changes (placement, castling, side to move, FEN load, presets). Not called during initial mount. |
| `onAnswerChange(movetext, editor)` | `null` | Called when the recorded/engine answer changes. |
| `onError(message)` | `window.alert` | Called for recorder / engine errors. |
| `engineSolver(fen, { onProgress })` | `null` | If provided, pressing **Record Answer & Variations** runs this async function (e.g. Stockfish analysis) and stores its returned `{ movetext, lines, depth }` as the answer, showing the candidate lines in the panel. Each candidate line has an **× delete button**; pressing it removes that variation from the list and from the answer movetext immediately (the first remaining line becomes the main line). Requires each line to include `sanMoves`. When provided, a separate **Record Answer Manually / Stop Manual Recording** button is shown so users can still record moves on the board themselves. |
| `onEngineStatus(status, editor)` | `null` | Called with `{ state: 'analysing' \| 'done' \| 'error', depth, lines, error }` while the engine solver runs. |
| `chessUrl` | `https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm` | Where to lazily load `chess.js` from for move recording. |
| `Chess` | `null` | Supply your own `Chess` constructor to avoid the CDN import. |
| `headerActions` | `null` | Extra buttons appended to the Setup Position header: `[{ id, label, title, className, onClick(editor) }]`. Used by Pdf to FEN to add **Import Ans**. |

## API (returned controller)

| Method | Description |
| --- | --- |
| `getFen()` | Current puzzle FEN string. While manually recording or stepping through answer moves with the replay controls, returns the puzzle's starting position FEN (the board only previews the move). |
| `loadFen(fen, opts?)` | Load a FEN. `opts`: `{ rememberAsReset, clearLowConf, keepRecording }`. Returns `true/false`. |
| `setLowConfidenceSquares(list)` | Mark squares with amber boxes. Accepts `['r,c', ...]` (row/col indexes, as used by the PDF extractor) or algebraic names like `['e4', 'd5']`. |
| `clearLowConfidenceSquares()` | Remove all amber markers. |
| `flip()` / `setFlipped(bool)` | Flip the board view. |
| `isRecording()` / `isSolving()` | Whether manual move recording / engine analysis is active. |
| `startRecording()` / `stopRecording(restoreStartFen?)` | Start/stop manual recording; `stopRecording` restores the starting position by default. |
| `setAnswer(movetext)` | Set the answer movetext programmatically (e.g. when loading a saved puzzle for editing). |
| `getAnswer()` / `clearAnswer()` | Read/clear the recorded or engine-generated multi-variation movetext. |
| `destroy()` | Remove the editor from the container. |
| `root` | The container element. |

## Dependencies

- No framework. Pure DOM + CSS.
- `chess.js` is only loaded lazily the first time **Record Answer & Variations** is used (needs internet unless `options.Chess` is supplied). Place/keyboard editing and FEN handling work fully offline.

## Provenance

Extracted from `Pdf to FEN V1.4.html` (Setup Position card — HTML markup, CSS and vanilla JS logic). The original page is left intact; this kit is a refactored, instance-scoped version of the same code (page-specific PDF detection hooks replaced by `onChange` / `setLowConfidenceSquares`, and the external answer textarea replaced by `onAnswerChange` / `getAnswer`).

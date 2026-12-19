# Gambit Shared Chess Engine

Single shared copy of the chess engine used by the Student Portal pages (Computer, Practice, Online game review).

## Files

| File | Purpose |
| --- | --- |
| `stockfish.js` | Stockfish 10.0.2 compiled to JavaScript (asm.js single-file build, no companion `.wasm`). Runs in a Web Worker and speaks UCI. |
| `LICENSE` | GNU General Public License v3 text, from the Stockfish `sf_10` release. |

## Provenance

- Engine: Stockfish 10.0.2 (`stockfish.js` npm/cdnjs build)
- Downloaded from: https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js
- Size: 1,579,948 bytes
- SHA-256: `723FDA70117BFA8D5053A7BC4AE50CDC96DC9E3FD41B57627E4DFA0A0025957A`
- File is unmodified; its original copyright header is kept intact.

## How the portal loads it

`Student portal/src/App.jsx` imports this file with Vite's `?url` suffix and injects `window.__GAMBIT_ENGINE_URL__` (an absolute same-origin URL) into every legacy page iframe. Pages that need the engine create a Blob Web Worker that calls `importScripts(window.__GAMBIT_ENGINE_URL__)`. If that global is missing (for example when a legacy page is opened directly on its own), the pages fall back to the original cdnjs URL.

## License

Stockfish is free software, released under the GNU General Public License v3.

- Copyright T. Romstad, M. Costalba, J. Kiiski, G. Linscott and other contributors.
- Multi-variant support by Daniel Dugovic and contributors.
- Compiled to JavaScript and WebAssembly by Niklas Fiekas (https://github.com/niklasf/stockfish.js).
- Upstream source: https://github.com/official-stockfish/Stockfish (release tag `sf_10`).

See `LICENSE` for the full GPLv3 terms and the header of `stockfish.js` for the original notice.

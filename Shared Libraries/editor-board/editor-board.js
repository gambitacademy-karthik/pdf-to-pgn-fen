/*!
 * Gambit Chess Academy — Shared Editor Board
 * Extracted from "Pdf to FEN V1.4.html" (Setup Position card).
 *
 * Self-contained position editor + multi-variation move recorder.
 * Usage:
 *   import { createEditorBoard } from './editor-board.js'
 *   const editor = createEditorBoard(document.getElementById('editor'), { onChange(fen) { ... } })
 *
 * See README.md and demo.html for details.
 */

export const INITIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const EMPTY_FEN = '8/8/8/8/8/8/8/8 w - - 0 1';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const DEFAULT_CHESS_URL = 'https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm';

const PIECE_SVGS = {
  wK: `<svg viewBox="0 0 45 45"><g fill="none" fill-rule="evenodd" stroke="#000" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M22.5 11.63V6M20 8h5" stroke-linejoin="miter"/><path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" fill="#fff" stroke-linecap="butt" stroke-linejoin="miter"/><path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" fill="#fff"/><path d="M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0"/></g></svg>`,
  wQ: `<svg viewBox="0 0 45 45"><g fill="#fff" fill-rule="evenodd" stroke="#000" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0zM24.5 7.5a2 2 0 1 1-4 0 2 2 0 1 1 4 0zM41 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0zM16 8.5a2 2 0 1 1-4 0 2 2 0 1 1 4 0zM33 9a2 2 0 1 1-4 0 2 2 0 1 1 4 0z"/><path d="M9 26c8.5-1.5 21-1.5 27 0l2-12-7 11V11l-5.5 13.5-3-15-3 15-5.5-14V25L7 14l2 12z" stroke-linecap="butt"/><path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" stroke-linecap="butt"/><path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" fill="none"/></g></svg>`,
  wR: `<svg viewBox="0 0 45 45"><g fill="#fff" fill-rule="evenodd" stroke="#000" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" stroke-linecap="butt"/><path d="M34 14l-3 3H14l-3-3"/><path d="M31 17v12.5H14V17" stroke-linecap="butt" stroke-linejoin="miter"/><path d="M31 29.5l1.5 2.5h-20l1.5-2.5"/><path d="M11 14h23" fill="none" stroke-linejoin="miter"/></g></svg>`,
  wB: `<svg viewBox="0 0 45 45"><g fill="none" fill-rule="evenodd" stroke="#000" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><g fill="#fff" stroke-linecap="butt"><path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z"/><path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"/><path d="M25 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0z"/></g><path d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5" stroke-linejoin="miter"/></g></svg>`,
  wN: `<svg viewBox="0 0 45 45"><g fill="none" fill-rule="evenodd" stroke="#000" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" fill="#fff"/><path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" fill="#fff"/><path d="M9.5 25.5a.5.5 0 1 1-1 0 .5.5 0 1 1 1 0z" fill="#000"/><path d="M14.933 15.75a.5 1.5 30 1 1-.866-.5.5 1.5 30 1 1 .866.5z" fill="#000" stroke-width="1.49997"/></g></svg>`,
  wP: `<svg viewBox="0 0 45 45"><path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z" fill="#fff" stroke="#000" stroke-width="1.5" stroke-linecap="round"/></svg>`,
  bK: `<svg viewBox="0 0 45 45"><g fill="none" fill-rule="evenodd" stroke="#000" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M22.5 11.63V6" stroke-linejoin="miter"/><path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" fill="#000" stroke-linecap="butt" stroke-linejoin="miter"/><path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" fill="#000"/><path d="M20 8h5" stroke-linejoin="miter"/><path d="M32 29.5s8.5-4 6.03-9.65C34.15 14 25 18 22.5 24.5l.01 2.1-.01-2.1C20 18 9.906 14 6.997 19.85c-2.497 5.65 4.853 9 4.853 9M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0" stroke="#fff"/></g></svg>`,
  bQ: `<svg viewBox="0 0 45 45"><g fill-rule="evenodd" stroke="#000" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><g fill="#000" stroke="none"><circle cx="6" cy="12" r="2.75"/><circle cx="14" cy="9" r="2.75"/><circle cx="22.5" cy="8" r="2.75"/><circle cx="31" cy="9" r="2.75"/><circle cx="39" cy="12" r="2.75"/></g><path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z" stroke-linecap="butt"/><path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" stroke-linecap="butt"/><path d="M11 38.5a35 35 1 0 0 23 0" fill="none" stroke-linecap="butt"/><path d="M11 29a35 35 1 0 1 23 0m-21.5 2.5h20m-21 3a35 35 1 0 0 22 0m-23 3a35 35 1 0 0 24 0" fill="none" stroke="#fff"/></g></svg>`,
  bR: `<svg viewBox="0 0 45 45"><g fill-rule="evenodd" stroke="#000" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 39h27v-3H9v3zM12.5 32l1.5-2.5h17l1.5 2.5h-20zM12 36v-4h21v4H12z" stroke-linecap="butt"/><path d="M14 29.5v-13h17v13H14z" stroke-linecap="butt" stroke-linejoin="miter"/><path d="M14 16.5L11 14h23l-3 2.5H14zM11 14V9h4v2h5V9h5v2h5V9h4v5H11z" stroke-linecap="butt"/><path d="M12 35.5h21m-20-4h19m-18-2h17m-17-13h17M11 14h23" fill="none" stroke="#fff" stroke-width="1" stroke-linejoin="miter"/></g></svg>`,
  bB: `<svg viewBox="0 0 45 45"><g fill="none" fill-rule="evenodd" stroke="#000" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><g fill="#000" stroke-linecap="butt"><path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z"/><path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"/><path d="M25 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0z"/></g><path d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5" stroke="#fff" stroke-linejoin="miter"/></g></svg>`,
  bN: `<svg viewBox="0 0 45 45"><g fill="none" fill-rule="evenodd" stroke="#000" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" fill="#000"/><path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" fill="#000"/><path d="M9.5 25.5a.5.5 0 1 1-1 0 .5.5 0 1 1 1 0z" fill="#fff" stroke="#fff"/><path d="M14.933 15.75a.5 1.5 30 1 1-.866-.5.5 1.5 30 1 1 .866.5z" fill="#fff" stroke="#fff" stroke-width="1.49997"/><path d="M24.55 10.4l-.45 1.45.5.15c3.15 1 5.65 2.49 7.9 6.75S35.75 29.06 35.25 39l-.05.5h2.25l.05-.5c.5-10.06-.88-16.85-3.25-21.34-2.37-4.49-5.79-6.64-9.19-7.16l-.51-.1z" fill="#fff" stroke="none"/></g></svg>`,
  bP: `<svg viewBox="0 0 45 45"><path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z" fill="#000" stroke="#000" stroke-width="1.5" stroke-linecap="round"/></svg>`
};

const TEMPLATE = `
<div class="card">
  <div class="card-header">
    <h2 class="card-title">Setup Position</h2>
    <div class="eb-header-actions">
      <button type="button" class="btn btn-sm eb-record-btn" data-eb="record" title="Click pieces on board to record main line and variations">
        Record Answer &amp; Variations
      </button>
      <button type="button" class="btn btn-sm eb-manual-btn" data-eb="record-manual" aria-pressed="false" title="Click pieces on the board yourself to record the answer and variations">
        Record Answer Manually
      </button>
      <button type="button" class="btn btn-sm" data-eb="flip">
        Flip (<span data-eb="orientation-label">White bottom</span>)
      </button>
    </div>
  </div>

  <div class="setup-body">
    <!-- Interactive Multi-Variation Recorder Panel -->
    <div class="record-panel" data-eb="record-panel">
      <div class="record-top">
        <span><b>Recording Moves:</b> Click piece &rarr; destination. Click an earlier move (or Start) and play a different move to create a <code>(variation)</code>.</span>
        <button type="button" class="btn btn-sm btn-primary" data-eb="stop-record">Done</button>
      </div>

      <div class="move-tree" data-eb="move-tree"></div>

      <div class="record-node-tools">
        <input type="text" class="text-input" data-eb="node-comment" placeholder="Comment for selected move (e.g. 2)" style="max-width:200px; padding:4px 8px; font-size:12px;" />
        <button type="button" class="btn btn-sm" data-eb="apply-comment">Set Comment</button>
        <button type="button" class="btn btn-sm" data-eb="add-tqu" title="Add ChessBase [%tqu] training annotation on selected move">+ [%tqu]</button>
        <button type="button" class="btn btn-sm btn-danger" data-eb="delete-node">Delete Move</button>
        <button type="button" class="btn btn-sm" data-eb="clear-tree">Clear Tree</button>
      </div>
    </div>

    <div class="setup-main">
      <div class="palette" data-eb="white-palette"></div>
      <div class="board-container" data-eb="board"></div>
      <div class="palette" data-eb="black-palette"></div>

      <div class="setup-side">
        <div>
          <div class="side-group-label">White:</div>
          <div class="castling-row">
            <label><input type="checkbox" data-eb="cWK" /> O-O</label>
            <label><input type="checkbox" data-eb="cWQ" /> O-O-O</label>
          </div>
        </div>

        <div>
          <div class="side-group-label">Black:</div>
          <div class="castling-row">
            <label><input type="checkbox" data-eb="cBK" /> O-O</label>
            <label><input type="checkbox" data-eb="cBQ" /> O-O-O</label>
          </div>
        </div>

        <div>
          <div class="side-group-label">Presets:</div>
          <div class="presets-stack">
            <button type="button" class="preset-btn" data-eb="preset-reset">Reset</button>
            <button type="button" class="preset-btn" data-eb="preset-clear">Clear</button>
            <button type="button" class="preset-btn" data-eb="preset-initial">Initial</button>
          </div>
        </div>

        <div>
          <div class="side-group-label">To Play:</div>
          <select class="to-play-select" data-eb="to-play">
            <option value="w">White</option>
            <option value="b">Black</option>
          </select>
        </div>
      </div>
    </div>

    <div class="fen-bar">
      <div class="fen-row">
        <span class="fen-label">FEN:</span>
        <input type="text" class="fen-input" data-eb="fen-input" spellcheck="false" />
        <button type="button" class="fen-load-btn" data-eb="fen-load">Load</button>
      </div>
      <div class="fen-hint">Type or paste FEN and press 'Enter'</div>
    </div>

    <div class="eb-replay-bar">
      <span class="eb-replay-label">Check move order:</span>
      <button type="button" class="btn btn-sm" data-eb="replay-back" disabled title="Go back one move">&#9664; Back</button>
      <button type="button" class="btn btn-sm" data-eb="replay-forward" disabled title="Go forward one move">Forward &#9654;</button>
      <span class="eb-replay-status" data-eb="replay-status" aria-live="polite">Move 0 / 0</span>
    </div>
  </div>
</div>
`;

export function createEditorBoard(container, options = {}) {
  const root = typeof container === 'string' ? document.querySelector(container) : container;
  if (!root) throw new Error('createEditorBoard: container not found');

  const opts = {
    initialFen: EMPTY_FEN,
    recordAnswers: true,
    orientation: 'white',
    theme: 'light',
    chessUrl: DEFAULT_CHESS_URL,
    onChange: null,
    onAnswerChange: null,
    onError: null,
    engineSolver: null,
    onEngineStatus: null,
    ...options,
  };

  root.classList.add('editor-board');
  if (opts.theme === 'dark') root.classList.add('eb-theme-dark');
  if (opts.recordAnswers === false) root.classList.add('eb-no-recorder');
  if (typeof opts.engineSolver === 'function') root.classList.add('eb-has-engine');
  root.innerHTML = TEMPLATE;

  if (Array.isArray(opts.headerActions)) {
    const actionsEl = root.querySelector('.eb-header-actions');
    for (const action of opts.headerActions) {
      if (!action || !action.label || typeof action.onClick !== 'function') continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `btn btn-sm${action.className ? ` ${action.className}` : ''}`;
      if (action.id) btn.id = action.id;
      btn.textContent = action.label;
      if (action.title) btn.title = action.title;
      btn.addEventListener('click', () => action.onClick(api));
      if (actionsEl) actionsEl.appendChild(btn);
    }
  }

  const ref = (name) => root.querySelector(`[data-eb="${name}"]`);

  const boardEl = ref('board');
  const whitePaletteEl = ref('white-palette');
  const blackPaletteEl = ref('black-palette');
  const fenInputEl = ref('fen-input');
  const cWK = ref('cWK');
  const cWQ = ref('cWQ');
  const cBK = ref('cBK');
  const cBQ = ref('cBQ');
  const selToPlay = ref('to-play');
  const viewOrientationLabel = ref('orientation-label');
  const btnRecordMoves = ref('record');
  const btnRecordManual = ref('record-manual');
  const btnStopRecord = ref('stop-record');
  const btnReplayBack = ref('replay-back');
  const btnReplayForward = ref('replay-forward');
  const replayStatusEl = ref('replay-status');
  const recordPanel = ref('record-panel');
  const moveTreeEl = ref('move-tree');
  const nodeCommentInput = ref('node-comment');
  const recordTopTextEl = root.querySelector('.record-top > span');
  const recordTopDefaultHtml = recordTopTextEl ? recordTopTextEl.innerHTML : '';

  // -------------------------------------------------------------------------
  // State
  // -------------------------------------------------------------------------
  let boardGrid = Array.from({ length: 8 }, () => Array(8).fill(null));
  let lowConfSquares = new Set();
  let activeTool = null;
  let flipped = opts.orientation === 'black';
  let toPlay = 'w';
  let castling = { K: false, Q: false, k: false, q: false };
  let epSquare = '-';
  let halfMove = 0;
  let fullMove = 1;
  let lastResetFen = EMPTY_FEN;
  let dragSourceSquare = null;

  // Multi-Variation Move Tree Recorder State
  let recordingMode = false;
  let recStartFen = EMPTY_FEN;
  let recRootHead = null;
  let recSelectedNode = null;
  let recParentMap = new Map();
  let recNextId = 1;
  let recFromSq = null;

  // Engine-generated answer (when options.engineSolver is provided)
  let engineAnswer = null;
  let engineSolving = false;
  let engineResult = null;
  let selectedEngineLines = new Set();
  let engineAbortController = null;
  let engineRunSeq = 0;

  // Replay controls for stepping through the main answer line on the board.
  let replayBaseFen = null;
  let replayIndex = 0;

  // chess.js is only needed for the move recorder; load it lazily.
  let ChessCtor = opts.Chess || null;
  let chessLoadPromise = null;
  let ready = false;
  let api = null;

  function resolveChess() {
    if (ChessCtor) return Promise.resolve(ChessCtor);
    if (!chessLoadPromise) {
      chessLoadPromise = import(opts.chessUrl)
        .then((mod) => {
          const Ctor = mod.Chess || (mod.default && mod.default.Chess) || mod.default;
          if (typeof Ctor !== 'function') throw new Error('chess.js did not export a Chess constructor');
          ChessCtor = Ctor;
          return Ctor;
        })
        .catch((err) => {
          chessLoadPromise = null;
          throw err;
        });
    }
    return chessLoadPromise;
  }

  function notifyError(message) {
    if (typeof opts.onError === 'function') opts.onError(message);
    else if (typeof window !== 'undefined' && typeof window.alert === 'function') window.alert(message);
  }

  function notifyFenChange() {
    if (ready && typeof opts.onChange === 'function') opts.onChange(getPositionFen(), api);
  }

  function getAnswerText() {
    return engineAnswer !== null ? engineAnswer : (recRootHead ? serializeMoveLine(recRootHead) : '');
  }

  function notifyAnswerChange(baseFen = replayBaseFen) {
    const wasAtReplayMove = replayIndex > 0;
    const nextBaseFen = baseFen || replayBaseFen || lastResetFen || null;
    replayBaseFen = nextBaseFen;
    replayIndex = 0;
    if (wasAtReplayMove && nextBaseFen) {
      loadFen(nextBaseFen, { keepRecording: true, preserveReplay: true });
    }
    updateReplayControls();
    if (typeof opts.onAnswerChange === 'function') opts.onAnswerChange(getAnswerText(), api);
  }

  function parseMainlineSan(movetext) {
    let text = String(movetext || '')
      .replace(/\{[^}]*\}/g, ' ')
      .replace(/;[^\r\n]*/g, ' ');
    let previous;
    do {
      previous = text;
      text = text.replace(/\([^()]*\)/g, ' ');
    } while (text !== previous);
    return text
      .replace(/\$\d+/g, ' ')
      .split(/\s+/)
      .map((token) => token.replace(/^\d+\.+/, '').replace(/[!?]+$/, '').trim())
      .filter((token) => token && !/^(?:\*|1-0|0-1|1\/2-1\/2)$/.test(token));
  }

  function buildReplayTimeline() {
    const rawMoves = parseMainlineSan(getAnswerText());
    if (!rawMoves.length || typeof ChessCtor !== 'function') return null;
    const baseFen = replayBaseFen || lastResetFen || buildCurrentFen();
    let chess;
    try {
      chess = new ChessCtor(baseFen);
    } catch {
      return null;
    }
    const sans = [];
    const fens = [baseFen];
    for (const san of rawMoves) {
      try {
        const move = chess.move(san);
        if (!move) break;
        sans.push(move.san);
        fens.push(chess.fen());
      } catch {
        break;
      }
    }
    return sans.length ? { baseFen, sans, fens } : null;
  }

  function updateReplayControls(timeline = null) {
    const total = timeline ? timeline.sans.length : (() => {
      const rawCount = parseMainlineSan(getAnswerText()).length;
      if (!rawCount) return 0;
      if (typeof ChessCtor === 'function') {
        const built = buildReplayTimeline();
        return built ? built.sans.length : 0;
      }
      return rawCount;
    })();
    replayIndex = Math.max(0, Math.min(replayIndex, total));
    if (btnReplayBack) btnReplayBack.disabled = replayIndex <= 0;
    if (btnReplayForward) btnReplayForward.disabled = total === 0 || replayIndex >= total;
    if (replayStatusEl) {
      if (!total) {
        replayStatusEl.textContent = 'Move 0 / 0';
      } else {
        const built = timeline || (typeof ChessCtor === 'function' ? buildReplayTimeline() : null);
        const current = built && replayIndex > 0 ? ` · ${built.sans[replayIndex - 1]}` : '';
        replayStatusEl.textContent = `Move ${replayIndex} / ${total}${current}`;
      }
    }
  }

  async function stepReplay(delta) {
    if (typeof ChessCtor !== 'function') {
      try {
        await resolveChess();
      } catch (err) {
        notifyError('Could not load the chess rules library needed to replay moves: ' + (err && err.message ? err.message : err));
        return;
      }
    }
    if (recordingMode) stopRecordingMoves(true);
    if (engineSolving) stopEngineAnalysis();
    const timeline = buildReplayTimeline();
    if (!timeline) {
      updateReplayControls();
      return;
    }
    if (delta > 0) {
      if (replayIndex < timeline.sans.length && loadFen(timeline.fens[replayIndex + 1], { keepRecording: true, preserveReplay: true })) {
        replayIndex += 1;
      }
    } else if (delta < 0 && replayIndex > 0) {
      if (loadFen(timeline.fens[replayIndex - 1], { keepRecording: true, preserveReplay: true })) {
        replayIndex -= 1;
      }
    }
    fenInputEl.value = getPositionFen();
    updateReplayControls(timeline);
  }

  // Return the board to the puzzle's starting position when a replayed answer move is shown.
  function resetReplayToBase() {
    if (replayIndex <= 0 || !replayBaseFen) return;
    replayIndex = 0;
    loadFen(replayBaseFen, { keepRecording: true, preserveReplay: true });
    updateReplayControls();
  }

  function markBoardEdited() {
    if (engineSolving) stopEngineAnalysis();
    replayBaseFen = buildCurrentFen();
    replayIndex = 0;
    updateReplayControls();
  }

  function notifyEngineStatus(payload) {
    if (typeof opts.onEngineStatus === 'function') opts.onEngineStatus(payload, api);
  }

  // -------------------------------------------------------------------------
  // FEN helpers
  // -------------------------------------------------------------------------
  function fenCharToCode(ch) {
    if (!ch) return null;
    return (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toUpperCase();
  }

  function codeToFenChar(code) {
    if (!code) return '';
    return code[0] === 'w' ? code[1].toUpperCase() : code[1].toLowerCase();
  }

  function gridToPlacement(grid) {
    const ranks = [];
    for (let r = 0; r < 8; r++) {
      let row = '';
      let empty = 0;
      for (let c = 0; c < 8; c++) {
        const p = grid[r][c];
        if (!p) {
          empty++;
        } else {
          if (empty > 0) { row += empty; empty = 0; }
          row += codeToFenChar(p);
        }
      }
      if (empty > 0) row += empty;
      ranks.push(row);
    }
    return ranks.join('/');
  }

  function buildCurrentFen() {
    const placement = gridToPlacement(boardGrid);
    const castStr =
      (castling.K ? 'K' : '') +
      (castling.Q ? 'Q' : '') +
      (castling.k ? 'k' : '') +
      (castling.q ? 'q' : '') || '-';
    return `${placement} ${toPlay} ${castStr} ${epSquare || '-'} ${halfMove} ${fullMove}`;
  }

  // While the board is temporarily showing a recorded/replayed answer move, the puzzle
  // position itself is still the base FEN (so saving, copying and PDF sync use it).
  function getPositionFen() {
    if (replayBaseFen && (recordingMode || replayIndex > 0)) return replayBaseFen;
    return buildCurrentFen();
  }

  function syncControlsToFen({ notify = true } = {}) {
    cWK.checked = castling.K;
    cWQ.checked = castling.Q;
    cBK.checked = castling.k;
    cBQ.checked = castling.q;
    selToPlay.value = toPlay;
    fenInputEl.value = buildCurrentFen();
    if (notify) notifyFenChange();
  }

  function loadFen(fenStr, { rememberAsReset = false, clearLowConf = true, keepRecording = false, preserveReplay = false } = {}) {
    const parts = String(fenStr || '').trim().split(/\s+/);
    if (!parts[0]) return false;
    const ranks = parts[0].split('/');
    if (ranks.length !== 8) return false;

    const nextGrid = Array.from({ length: 8 }, () => Array(8).fill(null));
    for (let r = 0; r < 8; r++) {
      let c = 0;
      for (const ch of ranks[r]) {
        if (ch >= '1' && ch <= '8') {
          c += parseInt(ch, 10);
        } else if ('pnbrqkPNBRQK'.includes(ch)) {
          if (c >= 8) return false;
          nextGrid[r][c] = fenCharToCode(ch);
          c++;
        } else {
          return false;
        }
      }
      if (c !== 8) return false;
    }

    if (!keepRecording && recordingMode) stopRecordingMoves(false);
    if (!keepRecording && engineSolving) stopEngineAnalysis();

    boardGrid = nextGrid;
    toPlay = parts[1] === 'b' ? 'b' : 'w';
    const castPart = parts[2] || '-';
    castling = {
      K: castPart.includes('K'),
      Q: castPart.includes('Q'),
      k: castPart.includes('k'),
      q: castPart.includes('q'),
    };
    epSquare = parts[3] || '-';
    halfMove = Number.isFinite(parseInt(parts[4], 10)) ? parseInt(parts[4], 10) : 0;
    fullMove = Number.isFinite(parseInt(parts[5], 10)) ? parseInt(parts[5], 10) : 1;

    if (clearLowConf) lowConfSquares.clear();
    if (rememberAsReset) lastResetFen = buildCurrentFen();
    if (!preserveReplay) {
      replayBaseFen = buildCurrentFen();
      replayIndex = 0;
    }

    syncControlsToFen({ notify: !preserveReplay });
    renderBoard();
    updateReplayControls();
    return true;
  }

  // -------------------------------------------------------------------------
  // Board rendering + palettes
  // -------------------------------------------------------------------------
  function buildPalettes() {
    const whiteItems = ['wP', 'wN', 'wB', 'wR', 'wQ', 'wK', 'ERASE'];
    const blackItems = ['bP', 'bN', 'bB', 'bR', 'bQ', 'bK', 'ERASE'];

    function createPalette(container, items) {
      container.innerHTML = '';
      items.forEach((item) => {
        const btn = document.createElement('div');
        btn.className = 'palette-item';
        btn.dataset.tool = item;
        btn.title = item === 'ERASE' ? 'Eraser (Click square to clear)' : `Place ${item}`;
        if (item === 'ERASE') {
          btn.innerHTML = `<span class="erase-x">&times;</span>`;
        } else {
          btn.innerHTML = PIECE_SVGS[item];
          btn.draggable = true;
          btn.addEventListener('dragstart', (e) => {
            if (recordingMode) { e.preventDefault(); return; }
            dragSourceSquare = null;
            e.dataTransfer.setData('text/plain', `PALETTE:${item}`);
          });
        }
        btn.addEventListener('click', () => {
          if (recordingMode) stopRecordingMoves(true);
          activeTool = activeTool === item ? null : item;
          root.querySelectorAll('.palette-item').forEach((el) => {
            el.classList.toggle('selected', el.dataset.tool === activeTool);
          });
        });
        container.appendChild(btn);
      });
    }

    createPalette(whitePaletteEl, whiteItems);
    createPalette(blackPaletteEl, blackItems);
  }

  function sqName(r, c) {
    return `${FILES[c]}${8 - r}`;
  }

  function renderBoard() {
    boardEl.innerHTML = '';
    viewOrientationLabel.textContent = flipped ? 'Black bottom' : 'White bottom';

    for (let vr = 0; vr < 8; vr++) {
      for (let vc = 0; vc < 8; vc++) {
        const r = flipped ? 7 - vr : vr;
        const c = flipped ? 7 - vc : vc;
        const sqId = sqName(r, c);

        const sq = document.createElement('div');
        const isLight = (r + c) % 2 === 0;
        sq.className = `square ${isLight ? 'light' : 'dark'}`;
        if (lowConfSquares.has(`${r},${c}`)) sq.classList.add('low-conf');
        if (recordingMode && recFromSq === sqId) sq.classList.add('rec-selected');

        if (vc === 0) {
          const rankLbl = document.createElement('span');
          rankLbl.className = 'coord-rank';
          rankLbl.textContent = 8 - r;
          sq.appendChild(rankLbl);
        }
        if (vr === 7) {
          const fileLbl = document.createElement('span');
          fileLbl.className = 'coord-file';
          fileLbl.textContent = FILES[c];
          sq.appendChild(fileLbl);
        }

        const piece = boardGrid[r][c];
        if (piece) {
          const wrap = document.createElement('div');
          wrap.style.display = 'contents';
          wrap.innerHTML = PIECE_SVGS[piece];
          const svg = wrap.querySelector('svg');
          svg.classList.add('piece');
          sq.appendChild(svg);
          sq.draggable = !recordingMode;
        }

        sq.addEventListener('click', () => {
          if (recordingMode) {
            handleRecordClick(r, c, sqId);
            return;
          }
          lowConfSquares.delete(`${r},${c}`);
          if (activeTool === 'ERASE') {
            boardGrid[r][c] = null;
          } else if (activeTool) {
            boardGrid[r][c] = boardGrid[r][c] === activeTool ? null : activeTool;
          } else {
            return;
          }
          markBoardEdited();
          syncControlsToFen();
          renderBoard();
        });

        sq.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          if (recordingMode) return;
          lowConfSquares.delete(`${r},${c}`);
          boardGrid[r][c] = null;
          markBoardEdited();
          syncControlsToFen();
          renderBoard();
        });

        sq.addEventListener('dragstart', (e) => {
          if (recordingMode || !boardGrid[r][c]) { e.preventDefault(); return; }
          dragSourceSquare = { r, c };
          e.dataTransfer.setData('text/plain', `SQ:${r},${c}`);
        });
        sq.addEventListener('dragover', (e) => e.preventDefault());
        sq.addEventListener('drop', (e) => {
          e.preventDefault();
          if (recordingMode) return;
          const payload = e.dataTransfer.getData('text/plain');
          lowConfSquares.delete(`${r},${c}`);
          if (payload.startsWith('PALETTE:')) {
            boardGrid[r][c] = payload.slice(8);
          } else if (payload.startsWith('SQ:') && dragSourceSquare) {
            const { r: sr, c: sc } = dragSourceSquare;
            if (sr !== r || sc !== c) {
              boardGrid[r][c] = boardGrid[sr][sc];
              boardGrid[sr][sc] = null;
              lowConfSquares.delete(`${sr},${sc}`);
            }
          }
          dragSourceSquare = null;
          markBoardEdited();
          syncControlsToFen();
          renderBoard();
        });

        boardEl.appendChild(sq);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Multi-Variation Move Tree Recorder
  // -------------------------------------------------------------------------
  function setManualRecordingUi(active) {
    if (!btnRecordManual) return;
    btnRecordManual.classList.toggle('btn-active', active);
    btnRecordManual.textContent = active ? 'Stop Manual Recording' : 'Record Answer Manually';
    btnRecordManual.title = active
      ? 'Finish recording manually and return to the starting position'
      : 'Click pieces on the board yourself to record the answer and variations';
    btnRecordManual.setAttribute('aria-pressed', active ? 'true' : 'false');
  }

  async function startRecordingMoves() {
    let Ctor;
    try {
      Ctor = await resolveChess();
    } catch (err) {
      notifyError('Could not load the chess rules library needed for move recording: ' + (err && err.message ? err.message : err));
      return false;
    }
    resetReplayToBase();
    const fen = buildCurrentFen();
    try {
      new Ctor(fen);
    } catch (err) {
      notifyError('Cannot record legal moves on this position: ' + err.message + '\nMake sure both Kings are on the board, or type the movetext manually below.');
      return false;
    }

    const wasSolving = engineSolving;
    if (wasSolving) cancelEngineRunForManual();
    recordingMode = true;
    recStartFen = fen;
    recRootHead = null;
    recSelectedNode = null;
    recParentMap.clear();
    recFromSq = null;
    activeTool = null;
    engineAnswer = null;
    engineResult = null;
    selectedEngineLines.clear();
    notifyAnswerChange(recStartFen);
    recordPanel.classList.remove('engine-mode');
    if (recordTopTextEl) recordTopTextEl.innerHTML = recordTopDefaultHtml;
    root.querySelectorAll('.palette-item').forEach((el) => el.classList.remove('selected'));
    if (typeof opts.engineSolver === 'function') {
      setManualRecordingUi(true);
      notifyEngineStatus({
        state: 'stopped',
        message: wasSolving
          ? 'Engine analysis stopped — recording the answer manually'
          : 'Recording manually — click piece → destination on the board',
      });
    } else {
      btnRecordMoves.classList.add('btn-active');
    }
    recordPanel.classList.add('active');
    renderMoveTree();
    renderBoard();
    return true;
  }

  function stopRecordingMoves(restoreStartFen = true) {
    const wasRecording = recordingMode;
    recordingMode = false;
    recFromSq = null;
    if (typeof opts.engineSolver === 'function') setManualRecordingUi(false);
    else btnRecordMoves.classList.remove('btn-active');
    recordPanel.classList.remove('active', 'engine-mode');
    if (restoreStartFen && recStartFen) {
      loadFen(recStartFen, { keepRecording: true, preserveReplay: true });
      fenInputEl.value = getPositionFen();
    } else {
      renderBoard();
    }
    updateReplayControls();
    if (wasRecording && typeof opts.engineSolver === 'function') {
      notifyEngineStatus({ state: 'stopped', message: 'Manual recording finished — the answer is in the Answer Movetext box' });
    }
  }

  function serializeMoveLine(headNode) {
    const tokens = [];
    let cur = headNode;
    let needMoveNum = true;

    while (cur) {
      if (cur.turn === 'w') {
        tokens.push(`${cur.fullMove}. ${cur.san}`);
      } else if (needMoveNum) {
        tokens.push(`${cur.fullMove}... ${cur.san}`);
      } else {
        tokens.push(cur.san);
      }

      if (cur.comment && cur.comment.trim()) {
        tokens.push(`{ ${cur.comment.trim()} }`);
      }

      if (cur.variations && cur.variations.length > 0) {
        for (const varHead of cur.variations) {
          tokens.push(`(${serializeMoveLine(varHead)})`);
        }
        needMoveNum = true;
      } else {
        needMoveNum = false;
      }

      cur = cur.next;
    }

    return tokens.join(' ');
  }

  function syncTreeToAnswerBox() {
    notifyAnswerChange(recStartFen);
  }

  function selectTreeNode(node) {
    recSelectedNode = node;
    recFromSq = null;
    const targetFen = node ? node.fenAfter : recStartFen;
    loadFen(targetFen, { keepRecording: true, preserveReplay: true });
    fenInputEl.value = recStartFen;
    nodeCommentInput.value = node && node.comment ? node.comment : '';
    renderMoveTree();
  }

  function renderMoveTree() {
    moveTreeEl.innerHTML = '';

    const startChip = document.createElement('span');
    startChip.className = `tree-chip ${recSelectedNode === null ? 'active' : ''}`;
    startChip.textContent = 'Start';
    startChip.addEventListener('click', () => selectTreeNode(null));
    moveTreeEl.appendChild(startChip);

    function renderLine(headNode, isVar) {
      let cur = headNode;
      let needNum = true;
      while (cur) {
        const nodeRef = cur;
        const label =
          cur.turn === 'w'
            ? `${cur.fullMove}. ${cur.san}`
            : needNum
              ? `${cur.fullMove}... ${cur.san}`
              : cur.san;

        const chip = document.createElement('span');
        chip.className = `tree-chip ${isVar ? 'var-chip' : ''} ${recSelectedNode === cur ? 'active' : ''}`;
        chip.textContent = label;
        chip.addEventListener('click', () => selectTreeNode(nodeRef));
        moveTreeEl.appendChild(chip);

        if (cur.comment && cur.comment.trim()) {
          const cTag = document.createElement('span');
          cTag.className = 'tree-comment-tag';
          cTag.textContent = cur.comment.length > 18 ? '{…}' : `{${cur.comment}}`;
          cTag.title = cur.comment;
          moveTreeEl.appendChild(cTag);
        }

        if (cur.variations && cur.variations.length > 0) {
          for (const vHead of cur.variations) {
            const openP = document.createElement('span');
            openP.className = 'tree-paren';
            openP.textContent = '(';
            moveTreeEl.appendChild(openP);

            renderLine(vHead, true);

            const closeP = document.createElement('span');
            closeP.className = 'tree-paren';
            closeP.textContent = ')';
            moveTreeEl.appendChild(closeP);
          }
          needNum = true;
        } else {
          needNum = false;
        }
        cur = cur.next;
      }
    }

    if (recRootHead) renderLine(recRootHead, false);
  }

  function handleRecordClick(r, c, sqId) {
    if (typeof ChessCtor !== 'function') return;
    const curFen = recSelectedNode ? recSelectedNode.fenAfter : recStartFen;
    let chess;
    try {
      chess = new ChessCtor(curFen);
    } catch {
      return;
    }

    const turn = chess.turn();
    const piece = boardGrid[r][c];

    if (!recFromSq) {
      if (piece && piece[0] === turn) {
        recFromSq = sqId;
        renderBoard();
      }
      return;
    }

    if (recFromSq === sqId) {
      recFromSq = null;
      renderBoard();
      return;
    }

    if (piece && piece[0] === turn) {
      recFromSq = sqId;
      renderBoard();
      return;
    }

    const fullMoveNum = parseInt(curFen.split(' ')[5] || '1', 10) || 1;
    const fromPiece = chess.get(recFromSq);
    let promotion;
    if (fromPiece && fromPiece.type === 'p' && (r === 0 || r === 7)) {
      const p = (window.prompt('Promote pawn to (q, r, b, n):', 'q') || 'q').trim().toLowerCase();
      promotion = ['q', 'r', 'b', 'n'].includes(p) ? p : 'q';
    }

    let move;
    try {
      move = chess.move({ from: recFromSq, to: sqId, promotion });
    } catch {
      recFromSq = null;
      renderBoard();
      return;
    }

    const uci = `${move.from}${move.to}${move.promotion || ''}`;
    const existingFirst = recSelectedNode ? recSelectedNode.next : recRootHead;

    if (existingFirst) {
      if (existingFirst.san === move.san) {
        selectTreeNode(existingFirst);
        return;
      }
      const matchVar = existingFirst.variations.find((v) => v.san === move.san);
      if (matchVar) {
        selectTreeNode(matchVar);
        return;
      }
    }

    const newNode = {
      id: recNextId++,
      san: move.san,
      uci,
      turn,
      fullMove: fullMoveNum,
      fenBefore: curFen,
      fenAfter: chess.fen(),
      comment: '',
      next: null,
      variations: [],
    };

    if (!existingFirst) {
      if (recSelectedNode) {
        recSelectedNode.next = newNode;
        recParentMap.set(newNode.id, { prevNode: recSelectedNode, branchOwner: null });
      } else {
        recRootHead = newNode;
        recParentMap.set(newNode.id, { prevNode: null, branchOwner: null });
      }
    } else {
      existingFirst.variations.push(newNode);
      recParentMap.set(newNode.id, { prevNode: null, branchOwner: existingFirst });
    }

    syncTreeToAnswerBox();
    selectTreeNode(newNode);
  }

  // -------------------------------------------------------------------------
  // Engine-assisted answer (optional: options.engineSolver)
  // -------------------------------------------------------------------------
  function setEngineStatusText(text) {
    let el = moveTreeEl.querySelector('.engine-status');
    if (!el) {
      moveTreeEl.innerHTML = '';
      el = document.createElement('span');
      el.className = 'engine-status';
      moveTreeEl.appendChild(el);
    }
    el.textContent = text;
  }

  function tokenizeEngineLine(fen, sanMoves) {
    const parts = String(fen || '').trim().split(/\s+/);
    let side = parts[1] === 'b' ? 'b' : 'w';
    let num = parseInt(parts[5] || '1', 10) || 1;
    const tokens = [];
    sanMoves.forEach((san, idx) => {
      if (side === 'w') {
        tokens.push(`${num}. ${san}`);
      } else if (idx === 0) {
        tokens.push(`${num}... ${san}`);
      } else {
        tokens.push(san);
      }
      if (side === 'w') {
        side = 'b';
      } else {
        side = 'w';
        num++;
      }
    });
    return tokens;
  }

  function buildEngineMovetext(fen, linesSan) {
    const mainSans = linesSan[0] || [];
    if (!mainSans.length) return '';
    const mainTokens = tokenizeEngineLine(fen, mainSans);
    if (!mainTokens.length) return '';
    const altBlocks = linesSan
      .slice(1)
      .filter((sans) => sans && sans.length)
      .map((sans) => `(${tokenizeEngineLine(fen, sans).join(' ')})`);
    return [mainTokens[0], ...altBlocks, ...mainTokens.slice(1)].join(' ');
  }

  function computeEngineAnswerFromSelection() {
    if (!engineResult || !Array.isArray(engineResult.lines)) return '';
    const chosen = engineResult.lines
      .map((line, idx) => ({ line, idx }))
      .filter(({ idx }) => selectedEngineLines.has(idx))
      .map(({ line }) => line.sanMoves)
      .filter((sans) => Array.isArray(sans) && sans.length > 0);
    return buildEngineMovetext(engineResult.fen, chosen);
  }

  function renderEngineLines(lines, meta = {}) {
    moveTreeEl.innerHTML = '';
    if (!lines || lines.length === 0) {
      const span = document.createElement('span');
      span.className = 'engine-status';
      span.textContent = 'No engine lines returned for this position.';
      moveTreeEl.appendChild(span);
      return;
    }
    const selectable = lines.some((line) => Array.isArray(line.sanMoves) && line.sanMoves.length > 0);
    const kept = lines
      .map((line, idx) => ({ line, idx }))
      .filter(({ idx }) => !selectable || selectedEngineLines.has(idx));

    const header = document.createElement('div');
    header.className = 'engine-line engine-header';
    const depthText = meta.depth ? ` · depth ${meta.depth}` : '';
    if (selectable) {
      header.textContent = kept.length
        ? `Stockfish${depthText} · ${kept.length} of ${lines.length} line${lines.length === 1 ? '' : 's'} kept`
        : `Stockfish${depthText} · all ${lines.length} line${lines.length === 1 ? '' : 's'} deleted`;
    } else {
      header.textContent = `Stockfish${depthText} · ${lines.length} candidate line${lines.length === 1 ? '' : 's'}`;
    }
    moveTreeEl.appendChild(header);

    if (selectable && kept.length === 0) {
      const span = document.createElement('span');
      span.className = 'engine-status';
      span.textContent = 'No variations left in the answer. Press “Record Answer & Variations” again to analyse, or type an answer manually.';
      moveTreeEl.appendChild(span);
      return;
    }

    kept.forEach(({ line, idx }) => {
      const row = document.createElement('div');
      row.className = 'engine-line';
      const lineSelectable = Array.isArray(line.sanMoves) && line.sanMoves.length > 0;

      if (selectable && lineSelectable) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'engine-del-btn';
        delBtn.title = 'Delete this variation from the answer';
        delBtn.setAttribute('aria-label', `Delete line ${idx + 1} from answer`);
        delBtn.textContent = '×';
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          selectedEngineLines.delete(idx);
          engineAnswer = computeEngineAnswerFromSelection();
          renderEngineLines(lines, meta);
          notifyAnswerChange();
          if (engineResult) {
            const remaining = lines.filter((_, i) => selectedEngineLines.has(i));
            notifyEngineStatus({ state: 'done', depth: engineResult.depth, lines: remaining });
          }
        });
        row.appendChild(delBtn);
      }

      const evalEl = document.createElement('span');
      evalEl.className = 'engine-eval';
      evalEl.textContent = line.evalText || '';
      const moves = document.createElement('span');
      moves.className = 'engine-moves';
      moves.textContent = line.lineText || (line.sanMoves || []).join(' ');
      row.appendChild(evalEl);
      row.appendChild(moves);
      moveTreeEl.appendChild(row);
    });
  }

  function closeEnginePanel() {
    recordPanel.classList.remove('active', 'engine-mode');
    btnRecordMoves.classList.remove('btn-active');
    if (recordTopTextEl) recordTopTextEl.innerHTML = recordTopDefaultHtml;
  }

  function setEngineSolvingUi(solving) {
    engineSolving = solving;
    btnRecordMoves.classList.toggle('btn-active', solving);
    btnRecordMoves.classList.toggle('btn-stop', solving);
    btnRecordMoves.textContent = solving ? 'Stop Analysis' : 'Record Answer & Variations';
    btnRecordMoves.title = solving
      ? 'Click again to stop Stockfish analysis'
      : typeof opts.engineSolver === 'function'
        ? 'Let Stockfish analyse this position and fill in the best answer with variations'
        : 'Click pieces on board to record main line and variations';
    btnRecordMoves.setAttribute('aria-pressed', solving ? 'true' : 'false');
    if (btnStopRecord) btnStopRecord.textContent = solving ? 'Stop' : 'Done';
  }

  // Switching to manual recording mid-analysis: invalidate the in-flight engine run so its
  // abort handler cannot overwrite the manual recorder UI or the answer being recorded.
  function cancelEngineRunForManual() {
    engineRunSeq += 1;
    if (engineAbortController) {
      try {
        engineAbortController.abort();
      } catch {
        /* ignore */
      }
      engineAbortController = null;
    }
    setEngineSolvingUi(false);
  }

  function stopEngineAnalysis() {
    if (!engineSolving) return false;
    if (engineAbortController) {
      try {
        engineAbortController.abort();
      } catch {
        /* ignore */
      }
    }
    return true;
  }

  async function runEngineAnalysis() {
    if (typeof opts.engineSolver !== 'function' || engineSolving) return;
    if (recordingMode) stopRecordingMoves(true);
    resetReplayToBase();
    const runId = ++engineRunSeq;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    engineAbortController = controller;
    setEngineSolvingUi(true);
    recordPanel.classList.add('active', 'engine-mode');
    if (recordTopTextEl) {
      recordTopTextEl.innerHTML = '<b>Engine Analysis:</b> Stockfish is finding the best answer and variations for this position. Press <b>Stop Analysis</b> again anytime to cancel.';
    }
    setEngineStatusText('Starting Stockfish engine…');
    notifyEngineStatus({ state: 'analysing' });
    const startFen = buildCurrentFen();

    try {
      const result = await opts.engineSolver(startFen, {
        signal: controller ? controller.signal : undefined,
        onProgress: (progress) => {
          if (runId !== engineRunSeq) return;
          const bits = ['Analysing with Stockfish…'];
          if (progress && progress.depth) bits.push(`depth ${progress.depth}`);
          if (progress && progress.multipv) bits.push(`line ${progress.multipv}`);
          setEngineStatusText(bits.join(' · '));
          notifyEngineStatus({ state: 'analysing', ...(progress || {}) });
        },
      });
      if (runId !== engineRunSeq) return;
      if (controller && controller.signal.aborted) throw Object.assign(new Error('Analysis stopped.'), { name: 'AbortError' });

      const movetext = typeof result === 'string' ? result : (result && result.movetext) || '';
      const lines = result && Array.isArray(result.lines) ? result.lines : [];
      const depth = result && typeof result.depth === 'number' ? result.depth : null;

      engineResult = lines.length ? { fen: startFen, depth, lines } : null;
      selectedEngineLines = new Set(lines.map((_, idx) => idx));
      const selectable = lines.some((line) => Array.isArray(line.sanMoves) && line.sanMoves.length > 0);
      engineAnswer = (selectable && computeEngineAnswerFromSelection()) || movetext;
      recRootHead = null;
      recSelectedNode = null;
      recParentMap.clear();
      if (recordTopTextEl) {
        recordTopTextEl.innerHTML = '<b>Engine Answer Found:</b> Press <b>×</b> to delete any variation you do not need — the first remaining line becomes the main answer. Click Done to close.';
      }
      renderEngineLines(lines, { depth });
      notifyAnswerChange(startFen);
      notifyEngineStatus({ state: 'done', depth, lines });
    } catch (err) {
      if (runId !== engineRunSeq) return;
      const aborted = (controller && controller.signal.aborted) || (err && (err.name === 'AbortError' || err.name === 'EngineCancelledError'));
      if (aborted) {
        if (recordTopTextEl) {
          recordTopTextEl.innerHTML = '<b>Engine analysis stopped.</b> Press <b>Record Answer &amp; Variations</b> to start again.';
        }
        if (engineResult) {
          renderEngineLines(engineResult.lines, { depth: engineResult.depth });
        } else {
          moveTreeEl.innerHTML = '';
          const span = document.createElement('span');
          span.className = 'engine-status';
          span.textContent = 'Analysis stopped.';
          moveTreeEl.appendChild(span);
        }
        notifyEngineStatus({ state: 'stopped', message: 'Analysis stopped' });
      } else {
        engineAnswer = null;
        engineResult = null;
        selectedEngineLines.clear();
        moveTreeEl.innerHTML = '';
        const span = document.createElement('span');
        span.className = 'engine-status engine-status-error';
        span.textContent = 'Engine analysis failed: ' + (err && err.message ? err.message : err);
        moveTreeEl.appendChild(span);
        notifyAnswerChange(startFen);
        notifyEngineStatus({ state: 'error', error: err });
        notifyError('Engine analysis failed: ' + (err && err.message ? err.message : err));
      }
    } finally {
      if (runId === engineRunSeq) {
        engineAbortController = null;
        setEngineSolvingUi(false);
      }
    }
  }

  btnRecordMoves.addEventListener('click', () => {
    if (opts.engineSolver) {
      if (engineSolving) {
        stopEngineAnalysis();
        return;
      }
      runEngineAnalysis();
      return;
    }
    if (recordingMode) stopRecordingMoves(true);
    else startRecordingMoves();
  });
  if (btnRecordManual) {
    btnRecordManual.addEventListener('click', () => {
      if (recordingMode) stopRecordingMoves(true);
      else startRecordingMoves();
    });
  }
  if (typeof opts.engineSolver === 'function') {
    btnRecordMoves.title = 'Let Stockfish analyse this position and fill in the best answer with variations';
  }
  btnStopRecord.addEventListener('click', () => {
    if (recordingMode) {
      stopRecordingMoves(true);
      return;
    }
    if (engineSolving) {
      stopEngineAnalysis();
      return;
    }
    closeEnginePanel();
  });
  btnReplayBack.addEventListener('click', () => { stepReplay(-1); });
  btnReplayForward.addEventListener('click', () => { stepReplay(1); });

  ref('apply-comment').addEventListener('click', () => {
    if (!recSelectedNode) return;
    recSelectedNode.comment = nodeCommentInput.value.trim();
    syncTreeToAnswerBox();
    renderMoveTree();
  });

  ref('add-tqu').addEventListener('click', () => {
    if (!recSelectedNode) {
      notifyError('Select a move in the tree first to attach a [%tqu] training tag.');
      return;
    }
    const wrongUci = recSelectedNode.variations && recSelectedNode.variations[0] ? recSelectedNode.variations[0].uci : '';
    recSelectedNode.comment = `[%tqu "En","","","","${recSelectedNode.uci}","",5,"${wrongUci}","",0]`;
    nodeCommentInput.value = recSelectedNode.comment;
    syncTreeToAnswerBox();
    renderMoveTree();
  });

  ref('delete-node').addEventListener('click', () => {
    if (!recSelectedNode) return;
    const info = recParentMap.get(recSelectedNode.id);
    if (info && info.branchOwner) {
      info.branchOwner.variations = info.branchOwner.variations.filter((v) => v !== recSelectedNode);
      selectTreeNode(info.branchOwner);
    } else if (info && info.prevNode) {
      info.prevNode.next = null;
      selectTreeNode(info.prevNode);
    } else {
      recRootHead = null;
      selectTreeNode(null);
    }
    syncTreeToAnswerBox();
    renderMoveTree();
  });

  ref('clear-tree').addEventListener('click', () => {
    recRootHead = null;
    recParentMap.clear();
    selectTreeNode(null);
    syncTreeToAnswerBox();
  });

  // -------------------------------------------------------------------------
  // Setup Controls & FEN Bar
  // -------------------------------------------------------------------------
  [cWK, cWQ, cBK, cBQ].forEach((chk) => {
    chk.addEventListener('change', () => {
      if (recordingMode) stopRecordingMoves(true);
      castling = { K: cWK.checked, Q: cWQ.checked, k: cBK.checked, q: cBQ.checked };
      markBoardEdited();
      fenInputEl.value = buildCurrentFen();
      notifyFenChange();
    });
  });

  selToPlay.addEventListener('change', () => {
    if (recordingMode) stopRecordingMoves(true);
    toPlay = selToPlay.value;
    markBoardEdited();
    fenInputEl.value = buildCurrentFen();
    notifyFenChange();
  });

  ref('preset-reset').addEventListener('click', () => loadFen(lastResetFen));
  ref('preset-clear').addEventListener('click', () => loadFen(EMPTY_FEN));
  ref('preset-initial').addEventListener('click', () => loadFen(INITIAL_FEN));
  ref('flip').addEventListener('click', () => {
    flipped = !flipped;
    renderBoard();
  });

  function handleLoadFenInput() {
    const ok = loadFen(fenInputEl.value, { rememberAsReset: true });
    if (!ok) {
      fenInputEl.style.borderColor = '#dc2626';
      setTimeout(() => (fenInputEl.style.borderColor = ''), 1200);
    }
  }

  ref('fen-load').addEventListener('click', handleLoadFenInput);
  fenInputEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') handleLoadFenInput(); });

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------
  api = {
    root,
    /**
     * Puzzle position as a FEN string (includes "To Play" and castling state).
     * While manually recording or replaying answer moves, returns the starting position FEN.
     */
    getFen: () => getPositionFen(),
    /** Load a FEN into the editor. Returns true on success. */
    loadFen: (fen, loadOptions = {}) => loadFen(fen, loadOptions),
    /** Highlight low-confidence squares (accepts "r,c" or algebraic like "e4"). */
    setLowConfidenceSquares(squares = []) {
      lowConfSquares = new Set(
        (squares || []).map((s) => {
          const str = String(s).trim();
          if (/^[a-h][1-8]$/.test(str)) {
            const c = FILES.indexOf(str[0]);
            const r = 8 - parseInt(str[1], 10);
            return `${r},${c}`;
          }
          return str;
        }),
      );
      renderBoard();
    },
    clearLowConfidenceSquares() {
      lowConfSquares.clear();
      renderBoard();
    },
    /** Flip the board view (White bottom <-> Black bottom). */
    flip() {
      flipped = !flipped;
      renderBoard();
    },
    setFlipped(value) {
      flipped = !!value;
      renderBoard();
    },
    isRecording: () => recordingMode,
    isSolving: () => engineSolving,
    stopAnalysis: () => stopEngineAnalysis(),
    /** Requires internet (or options.Chess) the first time, to load chess.js. */
    startRecording: () => startRecordingMoves(),
    stopRecording: (restoreStartFen = true) => stopRecordingMoves(restoreStartFen),
    /** Set the answer movetext programmatically (e.g. from an external solver or when editing). */
    setAnswer(movetext) {
      if (engineSolving) stopEngineAnalysis();
      if (recordingMode) stopRecordingMoves(true);
      engineAnswer = movetext == null ? '' : String(movetext);
      engineResult = null;
      selectedEngineLines.clear();
      recRootHead = null;
      recSelectedNode = null;
      recParentMap.clear();
      const wasAtReplayMove = replayIndex > 0;
      const baseFen = wasAtReplayMove ? (lastResetFen || replayBaseFen) : (replayBaseFen || lastResetFen || buildCurrentFen());
      if (wasAtReplayMove && baseFen) loadFen(baseFen, { keepRecording: true, preserveReplay: true });
      renderMoveTree();
      notifyAnswerChange(baseFen);
      return engineAnswer;
    },
    /** Answer movetext (multi-variation PGN) recorded on the board or produced by the engine. */
    getAnswer: () => getAnswerText(),
    clearAnswer() {
      if (engineSolving) stopEngineAnalysis();
      if (recordingMode) stopRecordingMoves(true);
      engineAnswer = null;
      engineResult = null;
      selectedEngineLines.clear();
      recRootHead = null;
      recSelectedNode = null;
      recParentMap.clear();
      const wasAtReplayMove = replayIndex > 0;
      const baseFen = wasAtReplayMove ? (lastResetFen || replayBaseFen) : (replayBaseFen || lastResetFen || buildCurrentFen());
      if (wasAtReplayMove && baseFen) loadFen(baseFen, { keepRecording: true, preserveReplay: true });
      closeEnginePanel();
      renderMoveTree();
      notifyAnswerChange(baseFen);
    },
    destroy() {
      if (engineSolving) {
        engineRunSeq += 1;
        stopEngineAnalysis();
      }
      root.classList.remove('editor-board', 'eb-no-recorder', 'eb-theme-dark', 'eb-has-engine');
      root.innerHTML = '';
    },
  };

  buildPalettes();
  if (!loadFen(opts.initialFen || EMPTY_FEN, { rememberAsReset: true })) {
    loadFen(EMPTY_FEN, { rememberAsReset: true });
  }
  ready = true;

  return api;
}

export default createEditorBoard;

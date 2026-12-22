import test from 'node:test'
import assert from 'node:assert/strict'
import {
  STANDARD_START_FEN,
  cleanCompilerMoves,
  compilePgnFiles,
  formatCompiledPgn,
  isSupportedPgnFile,
  parsePgnGames,
} from './pgnCompiler.js'

const TRAINING_PGN = `[Event "Hanging Pawns - Chess Endgames"]
[Site "YouTube"]
[Date "2020.07.02"]
[Round "10"]
[White "Exchanges in the Endgame"]
[Black "Evaluating Simplification"]
[Result "1-0"]
[SetUp "1"]
[FEN "8/5k2/4p3/3pP3/3P4/4K3/8/8 w - - 0 1"]

{Strategy note with (parentheses) inside.} 1. Kf4 Kg6 (1... Kf6 2. Kg4) 2. Kg4 Kh6 3. Kh4 1-0`

test('compiles txt PGNs into PDF-to-FEN tag order and formatting', () => {
  const file = { id: 'one', name: '10. Exchanges in the Endgame.txt', path: 'End games/10. Exchanges in the Endgame.txt', rawText: TRAINING_PGN }
  const { entries, errors } = compilePgnFiles([file], { chapterName: 'Endgames' })

  assert.equal(errors.length, 0)
  assert.equal(entries.length, 1)
  assert.equal(entries[0].event, 'Endgames #1')
  assert.equal(entries[0].plyCount, 5)
  assert.equal(entries[0].result, '1-0')
  assert.equal(entries[0].moves, '1. Kf4 Kg6 2. Kg4 Kh6 3. Kh4 1-0')
  assert.equal(
    formatCompiledPgn(entries),
    `[Event "Endgames #1"]
[Site "YouTube"]
[Date "2020.07.02"]
[Round "10"]
[White "Exchanges in the Endgame"]
[Black "Evaluating Simplification"]
[Result "1-0"]
[PlyCount "5"]
[Setup "1"]
[FEN "8/5k2/4p3/3pP3/3P4/4K3/8/8 w - - 0 1"]

1. Kf4 Kg6 2. Kg4 Kh6 3. Kh4 1-0
`,
  )
})

test('uses the standard start FEN for txt opening lines without a FEN tag', () => {
  const raw = `[Event "Catalan Opening Theory"]
[Site "YouTube"]
[White "Introduction to the Catalan"]
[Black "Overview"]
[Result "*"]
[ECO "E00"]

1. d4 Nf6 2. c4 e6 {comment} 2... e6 *`
  const { entries } = compilePgnFiles([{ id: 'cat', name: 'Catalan.txt', rawText: raw }], { chapterName: 'Catalan' })

  assert.equal(entries[0].fen, STANDARD_START_FEN)
  assert.equal(entries[0].site, 'YouTube')
  assert.equal(entries[0].date, '????.??.??')
  assert.equal(entries[0].moves, '1. d4 Nf6 2. c4 e6 2... e6 *')
})

test('parses multiple games from one file and numbers chapters across files', () => {
  const raw = `[Event "#1"]
[Site "?"]
[Date "1994.??.??"]
[Round "-"]
[White "Mate in one"]
[Black "White to move"]
[Result "*"]
[Setup "1"]
[FEN "3q1rk1/5pbp/5Qp1/8/8/2B5/5PPP/6K1 w - - 0 1"]

1. Qxg7#

[Event "#2"]
[Site "?"]
[Date "1994.??.??"]
[Round "-"]
[White "Mate in one"]
[Black "White to move"]
[Result "*"]
[Setup "1"]
[FEN "2r2rk1/2q2p1p/6pQ/4P1N1/8/8/PPP5/2KR4 w - - 0 1"]

1. Qxh7#`

  const parsed = parsePgnGames(raw)
  assert.equal(parsed.length, 2)

  const firstFile = { id: 'a', name: '1 Tactics.pgn', rawText: raw }
  const secondFile = { id: 'b', name: '2 Tactics.txt', rawText: TRAINING_PGN }
  const { entries, errors } = compilePgnFiles([firstFile, secondFile], { chapterName: 'Tactics' })

  assert.equal(errors.length, 0)
  assert.deepEqual(entries.map((entry) => entry.event), ['Tactics #1', 'Tactics #2', 'Tactics #3'])
  assert.deepEqual(entries.map((entry) => entry.moves), ['1. Qxg7# *', '1. Qxh7# *', '1. Kf4 Kg6 2. Kg4 Kh6 3. Kh4 1-0'])
  assert.deepEqual(entries.map((entry) => entry.plyCount), [1, 1, 5])
})

test('keeps explicit result headers in sync with movetext and preserves original titles when requested', () => {
  const raw = `[Event "Original Event"]
[White "White Player"]
[Black "Black Player"]
[Result "1-0"]
[FEN "8/8/8/8/8/8/4K3/7k w - - 3 42"]

42. Kf2 1-0`
  const { entries } = compilePgnFiles([{ id: 'r', name: 'Line PGN.pgn', rawText: raw }], {
    titleMode: 'original',
    addTerminator: true,
  })

  assert.equal(entries[0].event, 'Original Event')
  assert.equal(entries[0].moves, '42. Kf2 1-0')
  assert.equal(entries[0].result, '1-0')
})

test('optionally keeps variations and omits PlyCount and automatic terminators', () => {
  const raw = `[Event "Test"]
[Result "1-0"]
[FEN "8/8/8/8/8/8/4K3/7k w - - 0 1"]

1. Kf2 (1. Kd2) 1-0`
  const { entries } = compilePgnFiles([{ id: 'v', name: 'line.pgn', rawText: raw }], {
    stripVariations: false,
    addTerminator: false,
    includePlyCount: false,
  })

  assert.equal(entries[0].moves, '1. Kf2 (1. Kd2) 1-0')
  assert.equal(entries[0].plyCount, null)
  assert.ok(!formatCompiledPgn(entries).includes('[PlyCount'))
})

test('adds the FEN fullmove number for black-to-move positions without move numbering', () => {
  const { moves, result, hasMoves } = cleanCompilerMoves('e5 Nf6', {
    fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
  })

  assert.equal(hasMoves, true)
  assert.equal(result, '*')
  assert.equal(moves, '1... e5 Nf6 *')
})

test('accepts pgn and txt extensions case-insensitively and skips empty files', () => {
  assert.equal(isSupportedPgnFile('Folder/Game.PGN'), true)
  assert.equal(isSupportedPgnFile('Folder/Game.TxT'), true)
  assert.equal(isSupportedPgnFile('Folder/Game.pdf'), false)

  const { entries, errors } = compilePgnFiles([
    { id: 'empty', name: 'notes.txt', rawText: '{not a game}' },
  ])
  assert.equal(entries.length, 0)
  assert.equal(errors.length, 1)
  assert.match(errors[0].message, /No moves found/)
})

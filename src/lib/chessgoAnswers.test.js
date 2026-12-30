import test from 'node:test'
import assert from 'node:assert/strict'
import {
  formatImportedMovetext,
  parseChessGoAnswers,
  parseSanTokens,
  replaySanTokens,
  resolveChessGoAnswer,
} from './chessgoAnswers.js'
import { countMainlinePlies } from './pgn.js'

const item = (str, x, y) => ({ str, x, y })

// Same coordinates as the answers page of a ChessGo PDF (chessgo.in): heading on the left,
// two columns below it (odd numbers left, even numbers right), board labels above.
function sampleAnswersPageItems() {
  return [
    item('a', 53.7, 551.8),
    item('Generated on:', 250.1, 524.1),
    item('chessgo.in', 305.0, 524.1),
    item('Answers:', 28.5, 507.9),
    item('1.', 28.5, 493.5),
    item('Ba6#', 34.1, 493.5),
    item('2.', 302.5, 493.5),
    item('Rxc6+, bxc6, Bxa6#', 309.6, 493.5),
    item('3.', 28.5, 475.0),
    item('Qxc6+, bxc6, Ba6#', 35.5, 475.0),
    item('4.', 302.5, 475.0),
    item('Ba6#', 309.6, 475.0),
    item('5.', 28.5, 456.5),
    item('Qxc3+, bxc3, Ba3#', 35.7, 456.5),
    item('6.', 302.5, 456.5),
    item('Ba6#', 310.0, 456.5),
    item('7.', 28.5, 438.0),
    item('Qxc3+, bxc3, Ba3#', 34.7, 438.0),
    item('8.', 302.5, 438.0),
    item('Bxg6#', 309.7, 438.0),
    item('9.', 28.5, 419.6),
    item('Bxg6#', 35.8, 419.6),
  ]
}

test('parses the ChessGo two-column Answers page into numbered SAN lines', () => {
  const answers = parseChessGoAnswers(sampleAnswersPageItems().reverse())

  assert.deepEqual(answers, {
    1: 'Ba6#',
    2: 'Rxc6+ bxc6 Bxa6#',
    3: 'Qxc6+ bxc6 Ba6#',
    4: 'Ba6#',
    5: 'Qxc3+ bxc3 Ba3#',
    6: 'Ba6#',
    7: 'Qxc3+ bxc3 Ba3#',
    8: 'Bxg6#',
    9: 'Bxg6#',
  })
})

test('keeps wrapped answer lines with the entry above them in the same column', () => {
  const answers = parseChessGoAnswers([
    item('Answers:', 28.5, 507.9),
    item('1.', 28.5, 493.5),
    item('Rd2+, Ke4, Rxd7, Qh5+,', 34.1, 493.5),
    item('2.', 302.5, 493.5),
    item('Bxf7+, Ke7, Bg5+,', 309.6, 493.5),
    item('Kd3, Nxe4', 34.1, 475.0),
    item('Kd6, Bxd8', 309.6, 475.0),
    item('3.', 28.5, 456.5),
    item('Nf6#', 34.1, 456.5),
  ])

  assert.deepEqual(answers, {
    1: 'Rd2+ Ke4 Rxd7 Qh5+ Kd3 Nxe4',
    2: 'Bxf7+ Ke7 Bg5+ Kd6 Bxd8',
    3: 'Nf6#',
  })
})

test('returns no answers for pages without an "Answers:" heading', () => {
  const answers = parseChessGoAnswers([
    item('1.', 491.8, 125.6),
    item('White to play', 491.8, 134.0),
    item('Bodens Mate Easiest', 799.0, 232.5),
  ])

  assert.deepEqual(answers, {})
})

test('ignores footer text printed below the last answer', () => {
  const answers = parseChessGoAnswers([
    item('Answers:', 28.5, 507.9),
    item('1.', 28.5, 493.5),
    item('Ba6#', 34.1, 493.5),
    item('Generated on:', 250.1, 419.6),
    item('chessgo.in', 305.0, 419.6),
  ])

  assert.deepEqual(answers, { 1: 'Ba6#' })
})

test('normalises commas, castling zeros, annotations and move numbers', () => {
  assert.deepEqual(parseSanTokens('Rxc6+, bxc6, Bxa6#'), ['Rxc6+', 'bxc6', 'Bxa6#'])
  assert.deepEqual(parseSanTokens('0-0, 0-0-0+'), ['O-O', 'O-O-O+'])
  assert.deepEqual(parseSanTokens('Nf3!? e5?!'), ['Nf3', 'e5'])
  assert.deepEqual(parseSanTokens('1. e4 e5 2. Nf3'), ['e4', 'e5', 'Nf3'])
  assert.deepEqual(parseSanTokens(''), [])
})

test('formats imported answers as PGN movetext for the side to move', () => {
  const whiteFen = '6k1/5ppp/8/8/8/8/8/4R1K1 w - - 0 1'
  const blackFen = '6k1/5ppp/8/8/8/8/8/4R1K1 b - - 0 1'

  assert.equal(formatImportedMovetext(['Ba6#'], whiteFen), '1. Ba6#')
  assert.equal(formatImportedMovetext(['Rxc6+', 'bxc6', 'Bxa6#'], whiteFen), '1. Rxc6+ bxc6 2. Bxa6#')
  assert.equal(formatImportedMovetext(['Rxc6+', 'bxc6', 'Bxa6#'], blackFen), '1... Rxc6+ 2. bxc6 Bxa6#')

  const formatted = formatImportedMovetext(['Rxc6+', 'bxc6', 'Bxa6#'], whiteFen)
  assert.equal(countMainlinePlies(formatted), 3)
  assert.equal(formatImportedMovetext([], whiteFen), '')
})

test('rejects SAN lines that are not legal from the FEN', () => {
  const mateInOne = '6k1/5ppp/8/8/8/8/8/4R1K1 w - - 0 1'

  assert.deepEqual(replaySanTokens(mateInOne, ['Re8#']), { legal: true, played: 1, total: 1 })
  assert.deepEqual(replaySanTokens(mateInOne, ['Qa1#']), { legal: false, played: 0, total: 1 })
  assert.equal(replaySanTokens(mateInOne, ['Re8#', 'Re8#']).legal, false)
  assert.equal(replaySanTokens('not a fen', ['Re8#']).legal, false)
})

test('resolves answers by puzzle number first, then by legal replay when numbering is off', () => {
  const mateInOne = '6k1/5ppp/8/8/8/8/8/4R1K1 w - - 0 1'
  const rookCheck = '7k/8/8/8/8/8/8/R6K w - - 0 1'
  const answers = { 2: 'Re8#', 9: 'Ra8+', 5: 'Qa1#' }

  assert.deepEqual(resolveChessGoAnswer(answers, mateInOne, [2, 1]), {
    number: 2,
    tokens: ['Re8#'],
    legal: true,
    matchedBy: 'number',
  })

  // Caption number misread / off by one: answer 9 is illegal here, answer 2 replays legally.
  const shifted = resolveChessGoAnswer(answers, mateInOne, [9, 4])
  assert.equal(shifted.number, 2)
  assert.equal(shifted.matchedBy, 'legality')
  assert.equal(shifted.legal, true)

  // Preferred answer does not fit the board and no other answer replays: still imported, flagged.
  assert.deepEqual(resolveChessGoAnswer({ 5: 'Qa1#' }, mateInOne, [5]), {
    number: 5,
    tokens: ['Qa1#'],
    legal: false,
    matchedBy: 'number',
  })

  // Preferred answer exists but belongs to another board: the legal answer wins.
  const swapped = resolveChessGoAnswer(answers, mateInOne, [5, 4])
  assert.equal(swapped.number, 2)
  assert.equal(swapped.matchedBy, 'legality')

  assert.equal(resolveChessGoAnswer(answers, rookCheck, [9]).legal, true)
  assert.equal(resolveChessGoAnswer(answers, rookCheck, [7]), null)
  assert.equal(resolveChessGoAnswer({}, mateInOne, [1]), null)
  assert.equal(resolveChessGoAnswer(answers, mateInOne, []), null)
})

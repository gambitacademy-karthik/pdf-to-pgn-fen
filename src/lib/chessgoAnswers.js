// ChessGo-generated workbook PDFs (chessgo.in) print a numbered answer key on a page
// headed "Answers:" (usually the last page), with SAN moves separated by commas,
// e.g. "2. Rxc6+, bxc6, Bxa6#".

import { Chess } from 'chess.js'

const ANSWERS_HEADING_RE = /^answers\s*:?$/i
const ANSWERS_INLINE_RE = /^answers\s*:\s*(.+)$/i
const ENTRY_START_RE = /^(\d{1,3})\.\s*(.*)$/
const SAN_TOKEN_RE = /^(?:[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?|[O0]-[O0](?:-[O0])?[+#]?)$/i

/** Convert pdf.js getTextContent() items into the minimal { str, x, y } shape used below. */
export function pdfTextContentToItems(textContent) {
  return (textContent?.items || []).map((item) => ({
    str: item?.str,
    x: Array.isArray(item?.transform) ? item.transform[4] : 0,
    y: Array.isArray(item?.transform) ? item.transform[5] : 0,
  }))
}

/** Group text items into visual rows, top-to-bottom, each row left-to-right. */
export function groupTextItemsIntoRows(items, tolerance = 2.5) {
  const rows = []
  const list = []
  for (const item of items || []) {
    const text = String(item?.str ?? item?.text ?? '').replace(/\s+/g, ' ').trim()
    if (!text) continue
    list.push({ text, x: Number(item.x) || 0, y: Number(item.y) || 0 })
  }
  list.sort((a, b) => b.y - a.y || a.x - b.x)
  for (const entry of list) {
    const row = rows.find((r) => Math.abs(r.y - entry.y) <= tolerance)
    if (row) row.items.push(entry)
    else rows.push({ y: entry.y, items: [entry] })
  }
  rows.sort((a, b) => b.y - a.y)
  for (const row of rows) row.items.sort((a, b) => a.x - b.x)
  return rows
}

function cleanSanToken(token) {
  return String(token || '')
    .trim()
    .replace(/^\d+\.+/, '')
    .replace(/[!?]+$/, '')
    .replace(/^0-0-0/, 'O-O-O')
    .replace(/^0-0/, 'O-O')
}

/** "Rxc6+, bxc6, Bxa6#" -> ['Rxc6+', 'bxc6', 'Bxa6#'] */
export function parseSanTokens(raw) {
  return String(raw || '')
    .replace(/[,;]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map(cleanSanToken)
    .filter((tok) => tok && !/^(?:\*|1-0|0-1|1\/2-1\/2)$/.test(tok))
}

function isSanLikeText(text) {
  const tokens = parseSanTokens(text)
  return tokens.length > 0 && tokens.every((tok) => SAN_TOKEN_RE.test(tok))
}

/**
 * Parse the answer key of a ChessGo PDF page. Returns a map of puzzle number -> SAN moves
 * joined by spaces, e.g. { 1: 'Ba6#', 2: 'Rxc6+ bxc6 Bxa6#' }. Returns {} when the page
 * has no "Answers:" heading (older image-only ChessGo PDFs).
 */
export function parseChessGoAnswers(items) {
  const rows = groupTextItemsIntoRows(items)
  let headingRow = -1
  let headingIndex = -1
  let inlineFirst = ''

  for (let r = 0; r < rows.length && headingRow < 0; r++) {
    const rowItems = rows[r].items
    for (let i = 0; i < rowItems.length; i++) {
      const text = rowItems[i].text
      if (ANSWERS_HEADING_RE.test(text)) {
        headingRow = r
        headingIndex = i
        break
      }
      const inline = text.match(ANSWERS_INLINE_RE)
      if (inline) {
        headingRow = r
        headingIndex = i
        inlineFirst = inline[1].trim()
        break
      }
    }
  }
  if (headingRow < 0) return {}

  const headingItem = rows[headingRow].items[headingIndex]
  const contentItems = []
  if (inlineFirst) contentItems.push({ text: inlineFirst, x: headingItem.x, y: headingItem.y })
  for (let i = headingIndex + 1; i < rows[headingRow].items.length; i++) contentItems.push(rows[headingRow].items[i])
  for (let r = headingRow + 1; r < rows.length; r++) contentItems.push(...rows[r].items)

  // Answers are printed in two columns: odd numbers on the left, even numbers on the right.
  // Split columns at the midpoint of the numbered entry markers so wrapped lines attach
  // to the entry above them in the same column.
  const numberXs = contentItems.filter((it) => /^\d{1,3}\.$/.test(it.text)).map((it) => it.x)
  let splitX = Infinity
  if (numberXs.length) {
    const minX = Math.min(...numberXs)
    const maxX = Math.max(...numberXs)
    splitX = maxX - minX > 40 ? (minX + maxX) / 2 : maxX + 150
  }

  const entries = new Map()
  const lastByColumn = { left: null, right: null }
  for (const item of contentItems) {
    const column = item.x >= splitX ? 'right' : 'left'
    const start = item.text.match(ENTRY_START_RE)
    if (start) {
      const number = parseInt(start[1], 10)
      const entry = { number, parts: [] }
      const rest = start[2].trim()
      if (rest) entry.parts.push(rest)
      entries.set(number, entry)
      lastByColumn[column] = entry
      continue
    }
    const target = lastByColumn[column]
    if (target && isSanLikeText(item.text)) target.parts.push(item.text)
  }

  const result = {}
  for (const [number, entry] of entries) {
    const tokens = parseSanTokens(entry.parts.join(' '))
    if (tokens.length) result[number] = tokens.join(' ')
  }
  return result
}

/** Replay SAN tokens from a FEN with chess.js to check the answer actually belongs to the board. */
export function replaySanTokens(fen, tokens) {
  const list = Array.isArray(tokens) ? tokens : []
  if (!list.length) return { legal: false, played: 0, total: 0 }
  let chess
  try {
    chess = new Chess(fen)
  } catch {
    return { legal: false, played: 0, total: list.length }
  }
  let played = 0
  for (const san of list) {
    try {
      const move = chess.move(san)
      if (!move) break
      played += 1
    } catch {
      break
    }
  }
  return { legal: played === list.length, played, total: list.length }
}

/** Number SAN tokens as PGN movetext starting from the side to move / fullmove in the FEN. */
export function formatImportedMovetext(tokens, fen) {
  const list = Array.isArray(tokens) ? tokens : []
  if (!list.length) return ''
  const parts = String(fen || '').trim().split(/\s+/)
  let side = parts[1] === 'b' ? 'b' : 'w'
  let moveNumber = parseInt(parts[5], 10) || 1
  const out = []
  for (const san of list) {
    if (side === 'w') {
      out.push(`${moveNumber}.`)
      out.push(san)
      side = 'b'
    } else {
      if (!out.length) out.push(`${moveNumber}...`)
      out.push(san)
      side = 'w'
      moveNumber += 1
    }
  }
  return out.join(' ')
}

/**
 * Choose the answer for the puzzle currently on the board.
 * `preferredNumbers` is tried first (caption number, then list position). When none of those
 * replays legally from the FEN, the answer key is searched for the line that does, which
 * recovers from offset / OCR-misread puzzle numbers. Returns null when nothing matches.
 */
export function resolveChessGoAnswer(answers, fen, preferredNumbers = []) {
  const map = answers || {}
  const numbers = Object.keys(map)
    .map((key) => Number(key))
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b)
  if (!numbers.length) return null

  const tokensByNumber = new Map(numbers.map((n) => [n, parseSanTokens(map[n])]))
  const preferred = []
  for (const n of preferredNumbers) {
    if (Number.isFinite(n) && tokensByNumber.has(n) && !preferred.includes(n)) preferred.push(n)
  }
  if (!preferred.length) return null

  for (const n of preferred) {
    const tokens = tokensByNumber.get(n)
    if (tokens.length && replaySanTokens(fen, tokens).legal) {
      return { number: n, tokens, legal: true, matchedBy: 'number' }
    }
  }

  const base = preferred[0]
  const legalCandidate = numbers
    .filter((n) => !preferred.includes(n))
    .map((n) => ({ n, tokens: tokensByNumber.get(n) }))
    .filter((c) => c.tokens.length && replaySanTokens(fen, c.tokens).legal)
    .sort((a, b) => Math.abs(a.n - base) - Math.abs(b.n - base) || a.n - b.n)[0]
  if (legalCandidate) {
    return { number: legalCandidate.n, tokens: legalCandidate.tokens, legal: true, matchedBy: 'legality' }
  }

  const fallback = tokensByNumber.get(base)
  if (!fallback.length) return null
  return { number: base, tokens: fallback, legal: false, matchedBy: 'number' }
}

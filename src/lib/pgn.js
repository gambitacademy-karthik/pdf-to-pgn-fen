// PGN compiler helpers — ported from Pdf to FEN V1.4 "PlyCount & Multi-Variation PGN Compiler".

export function countMainlinePlies(movetext) {
  let s = (movetext || '').replace(/\{[^}]*\}/g, ' ')
  let prev
  do {
    prev = s
    s = s.replace(/\([^()]*\)/g, ' ')
  } while (s !== prev)

  const tokens = s.trim().split(/\s+/).filter(Boolean)
  let count = 0
  for (const tok of tokens) {
    if (/^\d+\.+$/.test(tok)) continue
    if (/^\$\d+$/.test(tok)) continue
    if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(tok)) continue
    const stripped = tok.replace(/^\d+\.+/, '')
    if (stripped) count++
  }
  return count
}

export function normalizeMovesForPgn(rawMoves, fen) {
  const text = String(rawMoves || '').trim()
  if (!text) return '*'
  if (/^\d+\./.test(text)) return text
  const active = (String(fen || '').split(/\s+/)[1] || 'w') === 'b' ? 'b' : 'w'
  const fullMoveNum = parseInt(String(fen || '').split(/\s+/)[5] || '1', 10) || 1
  return active === 'b' ? `${fullMoveNum}... ${text}` : `${fullMoveNum}. ${text}`
}

/** Position identity for duplicate checks: placement, side to move, castling rights, en passant. Move counters are ignored. */
export function positionKey(fen) {
  const parts = String(fen || '').trim().split(/\s+/)
  if (parts.length < 2) return ''
  return parts.slice(0, 4).join(' ')
}

function movetextKey(moves) {
  return String(moves || '')
    .replace(/\s+/g, ' ')
    .replace(/\s*(?:\*|1-0|0-1|1\/2-1\/2)\s*$/, '')
    .trim()
}

/** Index of the compiled puzzle that already holds this position, or -1. `ignoreIndex` skips the puzzle currently being edited. */
export function findDuplicatePuzzle(savedPuzzles, entry, ignoreIndex = -1) {
  const key = positionKey(entry && entry.fen)
  if (!key) return -1
  return (savedPuzzles || []).findIndex((p, i) => i !== ignoreIndex && p && positionKey(p.fen) === key)
}

export function answersMatch(a, b) {
  const key = movetextKey(a)
  return key !== '' && key === movetextKey(b)
}

export function formatSinglePgn(p) {
  const active = (String(p.fen || '').split(/\s+/)[1] || 'w') === 'b' ? 'Black to move' : 'White to move'
  const esc = (s) => String(s ?? '').replace(/"/g, '\\"')
  const lines = [
    `[Event "${esc(p.event)}"]`,
    `[Site "${esc(p.site)}"]`,
    `[Date "${esc(p.date)}"]`,
    `[Round "${esc(p.round)}"]`,
    `[White "${esc(p.white)}"]`,
    `[Black "${esc(p.black || active)}"]`,
    `[Result "${esc(p.result)}"]`,
  ]

  if (p.plyCount !== undefined && p.plyCount !== null && p.plyCount !== '') {
    lines.push(`[PlyCount "${esc(p.plyCount)}"]`)
  }

  lines.push(`[Setup "1"]`)
  lines.push(`[FEN "${esc(p.fen)}"]`)

  if (p.eventdate) lines.push(`[eventdate "${esc(p.eventdate)}"]`)
  if (p.sourcetitle) lines.push(`[sourcetitle "${esc(p.sourcetitle)}"]`)

  lines.push('')
  lines.push(`${p.moves}`)
  return lines.join('\n')
}

export function formatStudyPgn({ title, entry }) {
  const event = String(title || '').replace(/"/g, "'")
  const moves = String(entry.moves || '').trim()
  const withResult = /(?:^|\s)(?:\*|1-0|0-1|1\/2-1\/2)\s*$/.test(moves) ? moves : `${moves} *`
  return `[Event "${event}"]\n[FEN "${entry.fen}"]\n\n${withResult}\n`
}

/** Study PGN where each position keeps its own [Event] name (e.g. imported Lichess chapter names). */
export function formatEventStudyPgn(entries) {
  return (entries || []).map((entry) => {
    const event = String(entry.event || 'Position').replace(/"/g, "'")
    const moves = String(entry.moves || '').trim()
    const withResult = /(?:^|\s)(?:\*|1-0|0-1|1\/2-1\/2)\s*$/.test(moves) ? moves : `${moves} *`
    return `[Event "${event}"]\n[FEN "${entry.fen}"]\n\n${withResult}\n`
  }).join('\n\n')
}

export function sanitizeFileBase(name) {
  const base = String(name || 'chess-positions')
    .replace(/\.[^.]+$/, '')
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
  return base || 'chess-positions'
}

export function stripExtension(name) {
  return String(name || '').replace(/\.[^.]+$/, '').trim()
}

export function downloadTextFile(filename, text, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([text], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Build a compiled-puzzle entry from the save form. */
export function buildPuzzleEntry({ form, fen, answer }) {
  const activeColorLabel = (String(fen || '').split(/\s+/)[1] || 'w') === 'b' ? 'Black to move' : 'White to move'
  const customBlack = String(form.black || '').trim()
  const formattedMoves = normalizeMovesForPgn(answer, fen)
  const plyCount = form.includePlyCount ? countMainlinePlies(formattedMoves) : null
  return {
    event: String(form.event || '').trim() || '?',
    site: String(form.site || '').trim() || '?',
    date: String(form.date || '').trim() || '????.??.??',
    round: String(form.round || '').trim() || '?',
    white: String(form.white || '').trim() || 'Puzzle',
    black: customBlack || activeColorLabel,
    blackCustom: customBlack,
    result: form.result || '*',
    plyCount,
    fen,
    eventdate: String(form.eventdate || '').trim(),
    sourcetitle: String(form.sourcetitle || '').trim(),
    moves: formattedMoves,
  }
}

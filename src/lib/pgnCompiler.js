import { countMainlinePlies, formatSinglePgn, normalizeMovesForPgn, stripExtension } from './pgn.js'

export const STANDARD_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

const RESULT_TOKENS = new Set(['*', '1-0', '0-1', '1/2-1/2'])
const TRAILING_RESULT_RE = /(?:^|\s)(\*|1-0|0-1|1\/2-1\/2)\s*$/
const TAG_LINE_RE = /^\[([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/

export function isSupportedPgnFile(fileOrName) {
  const name = typeof fileOrName === 'string' ? fileOrName : (fileOrName && (fileOrName.name || fileOrName.path)) || ''
  return /\.(?:pgn|txt)$/i.test(name)
}

export function getPgnFilePath(file) {
  if (!file) return ''
  return String(file.webkitRelativePath || file.path || file.name || '')
}

export function comparePgnFiles(a, b) {
  const aName = getPgnFilePath(a)
  const bName = getPgnFilePath(b)
  return (
    aName.localeCompare(bName, undefined, { numeric: true, sensitivity: 'base' }) ||
    String(a.id || '').localeCompare(String(b.id || ''))
  )
}

export function normalizeFen(fen) {
  const value = String(fen || '').trim().replace(/\s+/g, ' ')
  if (!value) return ''
  const parts = value.split(' ')
  if (parts.length === 4) return `${value} 0 1`
  if (parts.length === 5) return `${value} 1`
  return value
}

function decodeTagValue(value) {
  return String(value || '').replace(/\\(["\\])/g, '$1')
}

function updateBraceDepth(line, depth) {
  let next = depth
  for (const char of line) {
    if (char === '{') next += 1
    else if (char === '}' && next > 0) next -= 1
  }
  return next
}

export function parsePgnGames(text) {
  const lines = String(text ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')

  const games = []
  let current = { tags: [], bodyLines: [] }
  let hasBodyContent = false
  let braceDepth = 0

  const flush = () => {
    const body = current.bodyLines.join('\n').trim()
    if (current.tags.length || body) games.push({ tags: current.tags, body })
    current = { tags: [], bodyLines: [] }
    hasBodyContent = false
  }

  for (const line of lines) {
    const trimmed = line.trim()
    const tagMatch = braceDepth === 0 ? trimmed.match(TAG_LINE_RE) : null

    if (tagMatch) {
      const tagName = tagMatch[1]
      const duplicateTag = current.tags.some((tag) => tag.name.toLowerCase() === tagName.toLowerCase())
      const hasLeadingPreamble = hasBodyContent && current.tags.length === 0

      if (hasLeadingPreamble) {
        // Header tags start a PGN game; any leading comments before the first tag are not moves.
        current = { tags: [], bodyLines: [] }
        hasBodyContent = false
      } else if (hasBodyContent || duplicateTag) {
        flush()
      }

      current.tags.push({ name: tagName, value: decodeTagValue(tagMatch[2]) })
    } else {
      current.bodyLines.push(line)
      braceDepth = updateBraceDepth(line, braceDepth)
      if (trimmed) hasBodyContent = true
    }
  }

  flush()
  return games
}

function stripComments(text) {
  return String(text || '')
    .replace(/\{[^}]*(?:\}|$)/g, ' ')
    .replace(/;[^\r\n]*/g, ' ')
    .replace(/^%[^\r\n]*$/gm, ' ')
}

function stripParenthesizedVariations(text) {
  const openIndexes = []
  let result = ''

  for (const char of text) {
    if (char === '(') {
      openIndexes.push(result.length)
    } else if (char === ')') {
      if (openIndexes.length) {
        const start = openIndexes.pop()
        if (openIndexes.length === 0) result = `${result.slice(0, start)} `
      }
    } else if (openIndexes.length === 0) {
      result += char
    }
  }

  if (openIndexes.length) result = result.slice(0, openIndexes[0])
  return result
}

function normalizeMoveNumbering(moves, fen) {
  const text = String(moves || '').trim()
  if (!text) return ''
  if (/^\d+\./.test(text)) return text
  if (/^\.\.\./.test(text)) {
    const fullMoveNumber = parseInt(String(fen || '').split(/\s+/)[5] || '1', 10) || 1
    return `${fullMoveNumber}${text}`
  }
  return normalizeMovesForPgn(text, fen)
}

export function cleanCompilerMoves(rawMoves, {
  fen = STANDARD_START_FEN,
  stripVariations = true,
  addTerminator = true,
  result = '*',
} = {}) {
  let working = stripComments(rawMoves)
    .replace(/\$\d+/g, ' ')
    .replace(/[!?]+/g, '')

  if (stripVariations) working = stripParenthesizedVariations(working)

  let bodyResult = ''
  const resultMatch = working.match(TRAILING_RESULT_RE)
  if (resultMatch) {
    bodyResult = resultMatch[1]
    working = working.slice(0, resultMatch.index)
  }

  const cleaned = working.replace(/\s+/g, ' ').trim()
  const headerResult = RESULT_TOKENS.has(result) ? result : '*'
  const resolvedResult = bodyResult || headerResult
  const baseMoves = normalizeMoveNumbering(cleaned, fen)

  let moves = ''
  if (baseMoves) {
    if (addTerminator) moves = `${baseMoves} ${resolvedResult}`
    else if (bodyResult) moves = `${baseMoves} ${bodyResult}`
    else moves = baseMoves
  } else if (bodyResult || addTerminator) {
    moves = resolvedResult
  }

  return {
    moves,
    result: resolvedResult,
    hasMoves: !!cleaned && cleaned !== resolvedResult,
  }
}

function tagsToMap(tags) {
  const map = new Map()
  for (const tag of tags || []) {
    map.set(String(tag.name || '').toLowerCase(), String(tag.value ?? '').trim())
  }
  return map
}

export function buildCompiledEntry({ game, file, gameNumber, options = {} }) {
  const {
    titleMode = 'custom',
    chapterName = 'Puzzle',
    stripVariations = true,
    addTerminator = true,
    includePlyCount = true,
  } = options

  const tags = tagsToMap(game.tags)
  const fileName = String((file && file.name) || '')
  const rawFen = tags.get('fen')
  const fen = rawFen ? normalizeFen(rawFen) : STANDARD_START_FEN
  const prefix = String(chapterName || '').trim() || 'Puzzle'
  const originalEvent = tags.get('event') || ''
  const fallbackTitle = `${prefix} #${gameNumber}`

  let event = fallbackTitle
  if (titleMode === 'original') event = originalEvent || fallbackTitle
  else if (titleMode === 'filename') event = stripExtension(fileName) || fallbackTitle

  const headerResult = tags.get('result') || ''
  const cleaned = cleanCompilerMoves(game.body, {
    fen,
    stripVariations,
    addTerminator,
    result: headerResult,
  })

  if (!cleaned.hasMoves) return null

  const activeColorLabel = (fen.split(/\s+/)[1] || 'w') === 'b' ? 'Black to move' : 'White to move'
  const originalBlack = tags.get('black') || ''

  return {
    event,
    site: tags.get('site') || '?',
    date: tags.get('date') || '????.??.??',
    round: tags.get('round') || '?',
    white: tags.get('white') || stripExtension(fileName) || 'Puzzle',
    black: originalBlack || activeColorLabel,
    blackCustom: originalBlack,
    result: cleaned.result,
    plyCount: includePlyCount ? countMainlinePlies(cleaned.moves) : null,
    fen,
    eventdate: tags.get('eventdate') || '',
    sourcetitle: tags.get('sourcetitle') || '',
    moves: cleaned.moves,
    sourceId: (file && file.id) || '',
    sourcePath: getPgnFilePath(file),
    sourceGame: gameNumber,
  }
}

export function compilePgnFiles(files, options = {}) {
  const entries = []
  const errors = []
  let gameNumber = 0

  for (const file of files || []) {
    const filePath = getPgnFilePath(file)
    const games = parsePgnGames(file.rawText)

    if (!games.length) {
      errors.push({ fileId: file.id || '', filePath, message: 'No PGN content found.' })
      continue
    }

    games.forEach((game, index) => {
      gameNumber += 1
      const entry = buildCompiledEntry({ game, file, gameNumber, options })
      if (entry) entries.push(entry)
      else errors.push({ fileId: file.id || '', filePath, game: index + 1, message: 'No moves found in this game.' })
    })
  }

  return { entries, errors }
}

export function formatCompiledPgn(entries) {
  if (!entries || !entries.length) return ''
  return `${entries.map(formatSinglePgn).join('\n\n\n')}\n`
}

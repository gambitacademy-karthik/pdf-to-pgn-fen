// Lichess study import helpers — URL/username parsing, study PGN parsing,
// conversion to our study positions, OAuth PKCE helpers and API fetchers.
import { countMainlinePlies } from './pgn.js'

export const LICHESS_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
export const LICHESS_API_ORIGIN = 'https://lichess.org'
export const LICHESS_OAUTH_SCOPE = 'study:read'
export const LICHESS_AUTH_STORAGE_KEY = 'gambit_lichess_auth_v1'
export const LICHESS_PKCE_STORAGE_KEY = 'gambit_lichess_pkce_v1'

const STUDY_URL_PATTERN = /^(?:https?:\/\/)?(?:www\.)?lichess\.org\/study\/([A-Za-z0-9]{8})(?:\/([A-Za-z0-9]{8}))?\/?(?:[?#].*)?$/i
const PROFILE_URL_PATTERN = /^(?:https?:\/\/)?(?:www\.)?lichess\.org\/@\/([A-Za-z0-9_-]{2,30})\/?$/i
const SEARCH_URL_PATTERN = /^(?:https?:\/\/)?(?:www\.)?lichess\.org\/study\/search/i
const USERNAME_PATTERN = /^[A-Za-z0-9_-]{2,30}$/

/** Classify what the user typed: a study link, a username / profile link, a Lichess search link, or unknown. */
export function parseLichessInput(raw) {
  const value = String(raw ?? '').trim()
  if (!value) return { type: 'empty' }

  if (value.startsWith('@')) {
    const username = value.slice(1).trim()
    return USERNAME_PATTERN.test(username) ? { type: 'user', username } : { type: 'unknown' }
  }

  const studyMatch = value.match(STUDY_URL_PATTERN)
  if (studyMatch) return { type: 'study', id: studyMatch[1], chapterId: studyMatch[2] || '' }

  const profileMatch = value.match(PROFILE_URL_PATTERN)
  if (profileMatch) return { type: 'user', username: profileMatch[1] }

  if (SEARCH_URL_PATTERN.test(value)) return { type: 'search' }

  if (USERNAME_PATTERN.test(value)) return { type: 'user', username: value }

  return { type: 'unknown' }
}

/** Lichess OAuth redirect target: the lichess-callback.html page next to the current app. */
export function getLichessRedirectUri(origin = globalThis.location?.origin, baseUrl = '/') {
  const base = String(baseUrl || '/').replace(/\/?$/, '/')
  return new URL(`${base}lichess-callback.html`, origin).toString()
}

export function parseStudyListNdjson(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      try {
        const row = JSON.parse(line)
        const id = String(row.id || '').trim()
        if (!id) return null
        return {
          id,
          name: String(row.name || 'Untitled study').trim() || 'Untitled study',
          createdAt: Number(row.createdAt) || 0,
          updatedAt: Number(row.updatedAt) || 0,
        }
      } catch {
        return null
      }
    })
    .filter(Boolean)
}

function unescapeHeaderValue(value) {
  return String(value).replace(/\\(["\\])/g, '$1')
}

/** Split a Lichess study PGN export into chapters (one PGN game per chapter). */
export function parseStudyPgn(pgnText) {
  const text = String(pgnText || '').replace(/\r\n?/g, '\n').trim()
  if (!text) return { name: '', chapters: [] }

  const chunks = text.split(/(?=\[Event\s+")/).map((chunk) => chunk.trim()).filter(Boolean)
  const chapters = []
  for (const chunk of chunks) {
    const separator = chunk.search(/\n\s*\n/)
    const headersPart = separator >= 0 ? chunk.slice(0, separator) : chunk
    const movetext = separator >= 0 ? chunk.slice(separator).trim() : ''
    const headers = {}
    for (const match of headersPart.matchAll(/^\[([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/gm)) {
      headers[match[1]] = unescapeHeaderValue(match[2])
    }
    if (!headers.Event && !headers.FEN && !headers.ChapterName) continue

    const event = (headers.Event || '').trim()
    const fallbackName = event.includes(':') ? event.slice(event.indexOf(':') + 1).trim() : event
    chapters.push({
      event,
      chapterName: (headers.ChapterName || fallbackName || `Chapter ${chapters.length + 1}`).trim(),
      studyName: (headers.StudyName || '').trim(),
      chapterUrl: (headers.ChapterURL || '').trim(),
      fen: (headers.FEN || '').trim() || LICHESS_START_FEN,
      hasCustomFen: Boolean((headers.FEN || '').trim()),
      orientation: (headers.Orientation || '').trim(),
      chapterMode: (headers.ChapterMode || '').trim(),
      date: (headers.Date || '').trim(),
      movetext,
    })
  }

  const name = (chapters.find((chapter) => chapter.studyName)?.studyName || '').trim()
  return { name, chapters }
}

/** Mainline move tokens of a movetext (comments, variations, NAGs and move numbers removed). */
export function mainlineTokens(movetext) {
  let text = String(movetext || '').replace(/\{[^}]*\}/g, ' ').replace(/;[^\r\n]*/g, ' ')
  let previous
  do {
    previous = text
    text = text.replace(/\([^()]*\)/g, ' ')
  } while (text !== previous)

  return text
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean)
    .filter((token) => !/^\d+\.+$/.test(token))
    .filter((token) => !/^\$\d+$/.test(token))
    .filter((token) => !['*', '1-0', '0-1', '1/2-1/2'].includes(token))
    .map((token) => token.replace(/^\d+\.+/, '').trim())
    .filter(Boolean)
}

export function chapterHasMoves(movetext) {
  return mainlineTokens(movetext).length > 0
}

export function ensureResultTerminator(movetext) {
  const trimmed = String(movetext || '').trim()
  if (!trimmed) return '*'
  if (/(?:^|\s)(?:\*|1-0|0-1|1\/2-1\/2)\s*$/.test(trimmed)) return trimmed
  return `${trimmed} *`
}

function normalizePgnDate(value) {
  const text = String(value || '').trim()
  return /^\d{4}\.\d{2}\.\d{2}$/.test(text) ? text : '????.??.??'
}

/** Build a compiled-puzzle entry for one Lichess chapter (full movetext: comments and variations kept). */
export function studyChapterToEntry(chapter, studyName = '') {
  const moves = ensureResultTerminator(chapter.movetext)
  const activeBlack = (String(chapter.fen || '').split(/\s+/)[1] || 'w') === 'b'
  const title = studyName || chapter.chapterName
  return {
    event: chapter.chapterName,
    site: 'Lichess',
    date: normalizePgnDate(chapter.date),
    round: '?',
    white: title,
    black: activeBlack ? 'Black to move' : 'White to move',
    blackCustom: '',
    result: '*',
    plyCount: countMainlinePlies(moves),
    fen: chapter.fen,
    eventdate: '',
    sourcetitle: title,
    moves,
    chapterName: chapter.chapterName,
    chapterUrl: chapter.chapterUrl,
  }
}

/** Convert a Lichess study PGN export into the queue item our page and uploader use. */
export function buildImportedStudy({ id = '', name = '', pgnText = '', author = '', source = 'url' }) {
  const parsed = parseStudyPgn(pgnText)
  const studyName = (parsed.name || name || 'Lichess Study').trim() || 'Lichess Study'
  const entries = []
  const skipped = []
  for (const chapter of parsed.chapters) {
    if (!chapterHasMoves(chapter.movetext)) {
      skipped.push({ chapterName: chapter.chapterName, reason: 'No moves in this chapter' })
      continue
    }
    entries.push(studyChapterToEntry(chapter, studyName))
  }
  return {
    id,
    name: studyName,
    author: String(author || '').trim(),
    source,
    totalChapters: parsed.chapters.length,
    entries,
    skipped,
  }
}

export function findStudyAuthor(pgnText) {
  const match = String(pgnText || '').match(/\[Annotator\s+"https?:\/\/lichess\.org\/@\/([A-Za-z0-9_-]+)"\]/i)
  return match ? match[1] : ''
}

// ---------- OAuth (PKCE, S256) ----------

function base64Url(bytes) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function randomToken(byteLength = 32) {
  const bytes = new Uint8Array(byteLength)
  globalThis.crypto.getRandomValues(bytes)
  return base64Url(bytes)
}

export async function createCodeChallenge(codeVerifier) {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(codeVerifier))
  return base64Url(new Uint8Array(digest))
}

export async function createLichessPkce() {
  const verifier = randomToken(48)
  const challenge = await createCodeChallenge(verifier)
  return { verifier, challenge }
}

export function buildLichessAuthorizeUrl({ clientId, redirectUri, state, codeChallenge, scope = LICHESS_OAUTH_SCOPE }) {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    scope,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  })
  if (state) params.set('state', state)
  return `${LICHESS_API_ORIGIN}/oauth?${params.toString()}`
}

function getStorage(storage) {
  if (storage) return storage
  try {
    return globalThis.localStorage || null
  } catch {
    return null
  }
}

export function saveLichessAuth(auth, storage) {
  const store = getStorage(storage)
  if (!store) return
  try {
    store.setItem(LICHESS_AUTH_STORAGE_KEY, JSON.stringify(auth))
  } catch {
    /* ignore storage errors */
  }
}

export function loadLichessAuth(storage) {
  const store = getStorage(storage)
  if (!store) return null
  try {
    const raw = store.getItem(LICHESS_AUTH_STORAGE_KEY)
    if (!raw) return null
    const data = JSON.parse(raw)
    if (!data || !data.accessToken) return null
    return {
      accessToken: String(data.accessToken),
      username: String(data.username || ''),
      scope: String(data.scope || ''),
      connectedAt: Number(data.connectedAt) || 0,
    }
  } catch {
    return null
  }
}

export function clearLichessAuth(storage) {
  const store = getStorage(storage)
  if (!store) return
  try {
    store.removeItem(LICHESS_AUTH_STORAGE_KEY)
  } catch {
    /* ignore storage errors */
  }
}

export function saveLichessPkce(pending, storage) {
  const store = getStorage(storage)
  if (!store) return
  try {
    store.setItem(LICHESS_PKCE_STORAGE_KEY, JSON.stringify({ ...pending, createdAt: Date.now() }))
  } catch {
    /* ignore storage errors */
  }
}

/** Reads and removes the pending PKCE state saved before the Lichess redirect. */
export function takeLichessPkce(storage) {
  const store = getStorage(storage)
  if (!store) return null
  try {
    const raw = store.getItem(LICHESS_PKCE_STORAGE_KEY)
    store.removeItem(LICHESS_PKCE_STORAGE_KEY)
    if (!raw) return null
    const data = JSON.parse(raw)
    if (!data || !data.verifier) return null
    return { verifier: String(data.verifier), state: String(data.state || ''), createdAt: Number(data.createdAt) || 0 }
  } catch {
    return null
  }
}

// ---------- Lichess API (browser fetch, CORS enabled on lichess.org) ----------

async function lichessErrorDetail(response) {
  try {
    const text = (await response.text()).trim()
    if (!text) return ''
    try {
      const json = JSON.parse(text)
      return String(json.error || json.message || text).slice(0, 160)
    } catch {
      return text.slice(0, 160)
    }
  } catch {
    return ''
  }
}

export async function fetchLichessUserStudies(username, options = {}) {
  const headers = { Accept: 'application/x-ndjson' }
  if (options.token) headers.Authorization = `Bearer ${options.token}`
  const response = await fetch(`${LICHESS_API_ORIGIN}/api/study/by/${encodeURIComponent(username)}`, { headers })
  if (response.status === 404) throw new Error(`Lichess user "@${username}" was not found.`)
  if (!response.ok) {
    const detail = await lichessErrorDetail(response)
    throw new Error(`Lichess returned ${response.status}${detail ? `: ${detail}` : ''}`)
  }
  return parseStudyListNdjson(await response.text())
}

export async function fetchLichessStudyPgn(studyId, options = {}) {
  const headers = { Accept: 'application/x-chess-pgn' }
  if (options.token) headers.Authorization = `Bearer ${options.token}`
  const response = await fetch(`${LICHESS_API_ORIGIN}/api/study/${encodeURIComponent(studyId)}.pgn`, { headers })
  if (response.status === 404 || response.status === 403) {
    throw new Error('Study not found or private. Connect the Lichess account that owns it, then try again.')
  }
  if (!response.ok) {
    const detail = await lichessErrorDetail(response)
    throw new Error(`Lichess returned ${response.status}${detail ? `: ${detail}` : ''}`)
  }
  return response.text()
}

export async function fetchLichessAccount(token) {
  const response = await fetch(`${LICHESS_API_ORIGIN}/api/account`, {
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
  })
  if (!response.ok) throw new Error(`Could not read the connected Lichess account (HTTP ${response.status}).`)
  const data = await response.json()
  return { username: String(data.username || ''), id: String(data.id || '') }
}

export async function exchangeLichessCode({ code, codeVerifier, clientId, redirectUri }) {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    code_verifier: codeVerifier,
    redirect_uri: redirectUri,
    client_id: clientId,
  })
  const response = await fetch(`${LICHESS_API_ORIGIN}/api/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body,
  })
  if (!response.ok) {
    const detail = await lichessErrorDetail(response)
    throw new Error(`Lichess token exchange failed (HTTP ${response.status})${detail ? `: ${detail}` : ''}`)
  }
  const data = await response.json()
  const accessToken = data.access_token || data.token
  if (!accessToken) throw new Error('Lichess did not return an access token.')
  return { accessToken: String(accessToken), scope: String(data.scope || LICHESS_OAUTH_SCOPE) }
}

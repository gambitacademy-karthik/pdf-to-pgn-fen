import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatEventStudyPgn } from './pgn.js'
import {
  LICHESS_AUTH_STORAGE_KEY,
  LICHESS_START_FEN,
  buildImportedStudy,
  buildLichessAuthorizeUrl,
  clearLichessAuth,
  createCodeChallenge,
  exchangeLichessCode,
  fetchLichessStudyPgn,
  fetchLichessUserStudies,
  findStudyAuthor,
  getLichessRedirectUri,
  loadLichessAuth,
  parseLichessInput,
  parseStudyListNdjson,
  parseStudyPgn,
  saveLichessAuth,
  takeLichessPkce,
  saveLichessPkce,
} from './lichess.js'

const STUDY_PGN = `[Event "Skewers: Chapter 1"]
[Date "2026.12.28"]
[Result "*"]
[StudyName "Skewers"]
[ChapterName "Chapter 1"]
[ChapterURL "https://lichess.org/study/rPZgfVfv/6eS6uVuU"]
[Annotator "https://lichess.org/@/LuckyWolfLV19"]
[FEN "8/8/4k3/8/8/pq6/6QP/7K w - - 0 1"]
[SetUp "1"]
[Orientation "white"]
[ChapterMode "gamebook"]

{ A skewer occurs when one piece attacks an opposing piece. } *


[Event "Skewers: Chapter 2"]
[Date "2026.12.28"]
[Result "*"]
[StudyName "Skewers"]
[ChapterName "Chapter 2"]
[ChapterURL "https://lichess.org/study/rPZgfVfv/MJ1OfUwf"]
[FEN "8/8/4k3/8/8/pq6/6QP/7K w - - 0 1"]
[SetUp "1"]
[Orientation "white"]
[ChapterMode "gamebook"]

{ Can you find the game winning skewer for white? } 1. Qg8+ { White skewers the Black King. } 1... Ke7 (1... Kd7 2. Qxb3) 2. Qxb3 *


[Event "Skewers: Chapter 3"]
[Date "2026.12.28"]
[Result "*"]
[StudyName "Skewers"]
[ChapterName "Chapter 3"]
[ChapterMode "gamebook"]

1. e4 e5 2. Nf3
`

function memoryStorage() {
  const map = new Map()
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  }
}

test('parseLichessInput recognises study links, users and rejects search links', () => {
  assert.deepEqual(parseLichessInput('https://lichess.org/study/PqUtGLlU'), { type: 'study', id: 'PqUtGLlU', chapterId: '' })
  assert.deepEqual(parseLichessInput('lichess.org/study/rPZgfVfv/MJ1OfUwf'), { type: 'study', id: 'rPZgfVfv', chapterId: 'MJ1OfUwf' })
  assert.deepEqual(parseLichessInput('  http://www.lichess.org/study/rPZgfVfv  '), { type: 'study', id: 'rPZgfVfv', chapterId: '' })
  assert.deepEqual(parseLichessInput('@ArjunAshwin'), { type: 'user', username: 'ArjunAshwin' })
  assert.deepEqual(parseLichessInput('ArjunAshwin'), { type: 'user', username: 'ArjunAshwin' })
  assert.deepEqual(parseLichessInput('https://lichess.org/@/LuckyWolfLV19'), { type: 'user', username: 'LuckyWolfLV19' })
  assert.deepEqual(parseLichessInput('https://lichess.org/study/search?order=hot&q=skewer'), { type: 'search' })
  assert.deepEqual(parseLichessInput(''), { type: 'empty' })
  assert.deepEqual(parseLichessInput('not a lichess thing!'), { type: 'unknown' })
})

test('parseStudyPgn splits chapters and reads study/chapter headers', () => {
  const parsed = parseStudyPgn(STUDY_PGN)
  assert.equal(parsed.name, 'Skewers')
  assert.equal(parsed.chapters.length, 3)
  assert.equal(parsed.chapters[1].chapterName, 'Chapter 2')
  assert.equal(parsed.chapters[0].chapterUrl, 'https://lichess.org/study/rPZgfVfv/6eS6uVuU')
  assert.equal(parsed.chapters[0].orientation, 'white')
  assert.equal(parsed.chapters[0].chapterMode, 'gamebook')
  assert.equal(parsed.chapters[2].hasCustomFen, false)
  assert.equal(parsed.chapters[2].fen, LICHESS_START_FEN)
  assert.equal(findStudyAuthor(STUDY_PGN), 'LuckyWolfLV19')
})

test('buildImportedStudy skips move-less intro chapters and keeps the full movetext', () => {
  const study = buildImportedStudy({ id: 'rPZgfVfv', name: 'Skewers', pgnText: STUDY_PGN, source: 'url' })
  assert.equal(study.name, 'Skewers')
  assert.equal(study.totalChapters, 3)
  assert.deepEqual(study.skipped.map((item) => item.chapterName), ['Chapter 1'])
  assert.equal(study.entries.length, 2)

  const [chapter2, chapter3] = study.entries
  assert.equal(chapter2.event, 'Chapter 2')
  assert.equal(chapter2.fen, '8/8/4k3/8/8/pq6/6QP/7K w - - 0 1')
  assert.match(chapter2.moves, /\{ Can you find the game winning skewer for white\? \} 1\. Qg8\+/)
  assert.match(chapter2.moves, /\(1\.\.\. Kd7 2\. Qxb3\)/)
  assert.ok(chapter2.moves.endsWith('*'))
  assert.equal(chapter2.date, '2026.12.28')
  assert.equal(chapter2.white, 'Skewers')

  // The last chapter has no FEN and no result terminator in the source.
  assert.equal(chapter3.fen, LICHESS_START_FEN)
  assert.equal(chapter3.moves, '1. e4 e5 2. Nf3 *')
})

test('formatEventStudyPgn keeps chapter names as [Event] and is valid for multiple positions', () => {
  const study = buildImportedStudy({ id: 'rPZgfVfv', pgnText: STUDY_PGN })
  const pgn = formatEventStudyPgn(study.entries)
  assert.match(pgn, /^\[Event "Chapter 2"\]\n\[FEN "8\/8\/4k3\/8\/8\/pq6\/6QP\/7K w - - 0 1"\]\n\n\{ Can you find/)
  assert.equal((pgn.match(/\[FEN "/g) || []).length, 2)
  assert.match(pgn, /\[Event "Chapter 3"\]\n\[FEN "rnbqkbnr\/pppppppp\/8\/8\/8\/8\/PPPPPPPP\/RNBQKBNR w KQkq - 0 1"\]/)
})

test('parseStudyListNdjson parses the Lichess study list and ignores junk lines', () => {
  const text = [
    '{"id":"oVkfWIkT","name":"List - mate Patterns/tactics","createdAt":1793086083796,"updatedAt":1798710096202}',
    'not json',
    '',
    '{"id":"2t2of4Mr","name":"Ponziani Igor practice","createdAt":1781333172524,"updatedAt":1798636900645}',
  ].join('\n')
  const list = parseStudyListNdjson(text)
  assert.equal(list.length, 2)
  assert.deepEqual(list[0], { id: 'oVkfWIkT', name: 'List - mate Patterns/tactics', createdAt: 1793086083796, updatedAt: 1798710096202 })
})

test('PKCE challenge matches the RFC 7636 S256 vector and the authorize URL is well-formed', async () => {
  const challenge = await createCodeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')
  assert.equal(challenge, 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')

  const url = new URL(buildLichessAuthorizeUrl({
    clientId: 'gambit-portal',
    redirectUri: 'http://127.0.0.1:5174/lichess-callback.html',
    state: 'abc123',
    codeChallenge: challenge,
  }))
  assert.equal(url.origin + url.pathname, 'https://lichess.org/oauth')
  assert.equal(url.searchParams.get('response_type'), 'code')
  assert.equal(url.searchParams.get('client_id'), 'gambit-portal')
  assert.equal(url.searchParams.get('redirect_uri'), 'http://127.0.0.1:5174/lichess-callback.html')
  assert.equal(url.searchParams.get('scope'), 'study:read')
  assert.equal(url.searchParams.get('code_challenge'), challenge)
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256')
  assert.equal(url.searchParams.get('state'), 'abc123')
})

test('OAuth auth and PKCE storage round-trip', () => {
  const storage = memoryStorage()
  assert.equal(loadLichessAuth(storage), null)
  saveLichessAuth({ accessToken: 'tok', username: 'Gambit_Academy-2020', scope: 'study:read', connectedAt: 1 }, storage)
  assert.equal(storage.getItem(LICHESS_AUTH_STORAGE_KEY).includes('Gambit_Academy-2020'), true)
  assert.deepEqual(loadLichessAuth(storage), { accessToken: 'tok', username: 'Gambit_Academy-2020', scope: 'study:read', connectedAt: 1 })
  clearLichessAuth(storage)
  assert.equal(loadLichessAuth(storage), null)

  saveLichessPkce({ verifier: 'v', state: 's' }, storage)
  const pending = takeLichessPkce(storage)
  assert.equal(pending.verifier, 'v')
  assert.equal(pending.state, 's')
  assert.equal(takeLichessPkce(storage), null)
})

test('getLichessRedirectUri follows the deploy base path', () => {
  assert.equal(getLichessRedirectUri('http://127.0.0.1:5174', '/'), 'http://127.0.0.1:5174/lichess-callback.html')
  assert.equal(getLichessRedirectUri('https://gambitacademy-karthik.github.io', '/pdf-to-fen/'), 'https://gambitacademy-karthik.github.io/pdf-to-fen/lichess-callback.html')
})

test('Lichess fetchers send auth headers and map private-study failures to a helpful message', async () => {
  const originalFetch = globalThis.fetch
  const calls = []
  try {
    globalThis.fetch = async (url, init) => {
      calls.push({ url, init })
      if (String(url).includes('/api/study/PRIVATE1.pgn')) return new Response('Not found', { status: 404 })
      if (String(url).includes('/api/study/by/')) return new Response('{"id":"abc","name":"Skewers"}\n', { status: 200 })
      if (String(url).includes('/api/token')) return new Response(JSON.stringify({ access_token: 'new-token', scope: 'study:read' }), { status: 200 })
      return new Response('', { status: 500 })
    }

    const list = await fetchLichessUserStudies('ArjunAshwin', { token: 't0' })
    assert.equal(list[0].name, 'Skewers')
    assert.equal(calls[0].init.headers.Authorization, 'Bearer t0')

    await assert.rejects(() => fetchLichessStudyPgn('PRIVATE1', { token: 't0' }), /private/i)

    const token = await exchangeLichessCode({ code: 'c1', codeVerifier: 'v1', clientId: 'cid', redirectUri: 'http://127.0.0.1:5174/lichess-callback.html' })
    assert.deepEqual(token, { accessToken: 'new-token', scope: 'study:read' })
    const tokenCall = calls.find((call) => call.url.includes('/api/token'))
    assert.equal(tokenCall.init.method, 'POST')
    assert.equal(tokenCall.init.body.get('code_verifier'), 'v1')
    assert.equal(tokenCall.init.body.get('grant_type'), 'authorization_code')
  } finally {
    globalThis.fetch = originalFetch
  }
})

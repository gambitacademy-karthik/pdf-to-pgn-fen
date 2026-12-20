// Stockfish engine wrapper — uses the shared engine from Shared Libraries/engine.
import { Chess } from 'chess.js'
import engineUrl from '../../Shared Libraries/engine/stockfish.js?url'

export const ENGINE_NAME = 'Stockfish 10.0.2'
export const DEFAULT_ENGINE_DEPTH = 12
export const DEFAULT_ENGINE_MULTIPV = 3

function formatEval(cp, mate) {
  if (mate !== null && mate !== undefined) {
    return mate > 0 ? `#${mate}` : `#-${Math.abs(mate)}`
  }
  if (cp === null || cp === undefined) return '?'
  const pawns = cp / 100
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(2)}`
}

function uciPvToSan(fen, pvMoves) {
  const chess = new Chess(fen)
  const sanMoves = []
  for (const uci of pvMoves) {
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) break
    try {
      const move = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? uci[4] : undefined,
      })
      sanMoves.push(move.san)
    } catch {
      break
    }
  }
  return sanMoves
}

function tokenizeLine(fen, sanMoves) {
  const parts = String(fen).trim().split(/\s+/)
  let side = parts[1] === 'b' ? 'b' : 'w'
  let num = parseInt(parts[5] || '1', 10) || 1
  const tokens = []
  sanMoves.forEach((san, idx) => {
    if (side === 'w') {
      tokens.push(`${num}. ${san}`)
    } else if (idx === 0) {
      tokens.push(`${num}... ${san}`)
    } else {
      tokens.push(san)
    }
    if (side === 'w') {
      side = 'b'
    } else {
      side = 'w'
      num++
    }
  })
  return tokens
}

function buildAnswerMovetext(fen, linesSan) {
  const mainSans = linesSan[0] || []
  if (!mainSans.length) return ''
  const mainTokens = tokenizeLine(fen, mainSans)
  if (mainTokens.length === 0) return ''
  const altBlocks = linesSan
    .slice(1)
    .filter((sans) => sans && sans.length)
    .map((sans) => `(${tokenizeLine(fen, sans).join(' ')})`)
  return [mainTokens[0], ...altBlocks, ...mainTokens.slice(1)].join(' ')
}

/**
 * Analyse a position with the shared Stockfish engine.
 * Returns { fen, depth, bestmove, movetext, lines: [{ multipv, depth, cp, mate, evalText, sanMoves, lineText }] }.
 */
function createStoppedError() {
  const error = new Error('Analysis stopped.')
  error.name = 'AbortError'
  return error
}

function buildEngineResult(cleanFen, linesMap, multipv, bestmove = '') {
  const entries = [...linesMap.values()]
    .filter((entry) => entry.pv && entry.pv.length > 0)
    .sort((a, b) => a.multipv - b.multipv)
    .slice(0, multipv)
  const lines = entries
    .map((entry) => {
      const sanMoves = uciPvToSan(cleanFen, entry.pv)
      return {
        multipv: entry.multipv,
        depth: entry.depth,
        cp: entry.cp,
        mate: entry.mate,
        evalText: formatEval(entry.cp, entry.mate),
        sanMoves,
        lineText: tokenizeLine(cleanFen, sanMoves).join(' '),
      }
    })
    .filter((line) => line.sanMoves.length > 0)
  const movetext = buildAnswerMovetext(cleanFen, lines.map((line) => line.sanMoves))
  return {
    fen: cleanFen,
    depth: Math.max(0, ...lines.map((line) => line.depth || 0)),
    bestmove,
    movetext,
    lines,
  }
}

export function analyzePosition(fen, options = {}) {
  const multipv = Math.max(1, options.multipv || DEFAULT_ENGINE_MULTIPV)
  const depth = Math.max(1, options.depth || DEFAULT_ENGINE_DEPTH)
  const timeoutMs = options.timeoutMs || 90000
  const startupTimeoutMs = options.startupTimeoutMs || 15000
  const signal = options.signal
  const onProgress = options.onProgress

  return new Promise((resolve, reject) => {
    const cleanFen = String(fen || '').trim()
    if (!cleanFen) {
      reject(new Error('Load a position on the board first.'))
      return
    }
    if (signal && signal.aborted) {
      reject(createStoppedError())
      return
    }
    try {
      new Chess(cleanFen)
    } catch (err) {
      reject(new Error('This position is not legal for engine analysis: ' + (err.message || err)))
      return
    }

    const maxAttempts = 2
    let attempt = 0
    let worker = null
    let blobUrl = null
    let settled = false
    let phase = 'starting'
    let bestmove = ''
    let startupTimer = null
    let overallTimer = null
    const linesMap = new Map()

    const revokeBlob = () => {
      try {
        if (blobUrl) URL.revokeObjectURL(blobUrl)
      } catch {
        /* ignore */
      }
      blobUrl = null
    }

    const terminateWorker = () => {
      try {
        if (worker) worker.terminate()
      } catch {
        /* ignore */
      }
      worker = null
    }

    const cleanup = () => {
      clearTimeout(startupTimer)
      clearTimeout(overallTimer)
      if (signal) signal.removeEventListener('abort', onAbort)
      terminateWorker()
      revokeBlob()
    }

    const finish = (err, value) => {
      if (settled) return
      settled = true
      cleanup()
      if (err) reject(err)
      else resolve(value)
    }

    const currentResult = () => buildEngineResult(cleanFen, linesMap, multipv, bestmove)

    function onAbort() {
      if (settled) return
      try {
        if (worker) worker.postMessage('stop')
      } catch {
        /* ignore */
      }
      finish(createStoppedError())
    }

    if (signal) signal.addEventListener('abort', onAbort, { once: true })

    function scheduleStartupTimeout(message) {
      clearTimeout(startupTimer)
      startupTimer = setTimeout(() => {
        if (settled || (phase !== 'starting' && phase !== 'configuring')) return
        if (attempt < maxAttempts) {
          startAttempt()
          return
        }
        const partial = currentResult()
        if (partial.movetext) finish(null, partial)
        else finish(new Error(message + ' Press Record Answer & Variations to retry.'))
      }, startupTimeoutMs)
    }

    function handleEngineFailure(message) {
      if (settled) return
      const partial = currentResult()
      if (partial.movetext) {
        finish(null, partial)
        return
      }
      if (attempt < maxAttempts) {
        startAttempt()
        return
      }
      finish(new Error(message))
    }

    function startAttempt() {
      clearTimeout(startupTimer)
      terminateWorker()
      revokeBlob()
      attempt += 1
      phase = 'starting'
      bestmove = ''
      linesMap.clear()

      let current
      try {
        const scriptUrl = new URL(engineUrl, window.location.href).href
        const workerCode = `importScripts(${JSON.stringify(scriptUrl)});`
        blobUrl = URL.createObjectURL(new Blob([workerCode], { type: 'application/javascript' }))
        current = new Worker(blobUrl)
        worker = current
      } catch (err) {
        if (attempt < maxAttempts) {
          startAttempt()
          return
        }
        finish(new Error('Could not start the Stockfish worker: ' + (err.message || err)))
        return
      }

      current.onerror = () => {
        if (settled || worker !== current) return
        handleEngineFailure('Stockfish worker failed to load. Please retry.')
      }

      current.onmessageerror = () => {
        if (settled || worker !== current) return
        handleEngineFailure('Stockfish worker could not read the engine response. Please retry.')
      }

      current.onmessage = (event) => {
        if (settled || worker !== current) return
        const raw = typeof event.data === 'string' ? event.data : ''
        if (!raw) return
        for (const line of raw.split(/\r?\n/)) {
          const msg = line.trim()
          if (!msg || settled || worker !== current) continue
          if (msg === 'uciok') {
            clearTimeout(startupTimer)
            phase = 'configuring'
            current.postMessage(`setoption name MultiPV value ${multipv}`)
            current.postMessage('isready')
            scheduleStartupTimeout('Stockfish did not finish starting.')
          } else if (msg === 'readyok') {
            if (phase !== 'configuring') continue
            clearTimeout(startupTimer)
            phase = 'searching'
            current.postMessage(`position fen ${cleanFen}`)
            current.postMessage(`go depth ${depth}`)
          } else if (msg.startsWith('info')) {
            const pvMatch = msg.match(/\bpv\s+(.+)$/)
            if (!pvMatch) continue
            const mpMatch = msg.match(/\bmultipv\s+(\d+)/)
            const depthMatch = msg.match(/\bdepth\s+(\d+)/)
            const cpMatch = msg.match(/\bscore\s+cp\s+(-?\d+)/)
            const mateMatch = msg.match(/\bscore\s+mate\s+(-?\d+)/)
            const idx = mpMatch ? parseInt(mpMatch[1], 10) : 1
            const depthNow = depthMatch ? parseInt(depthMatch[1], 10) : 0
            linesMap.set(idx, {
              multipv: idx,
              depth: depthNow,
              cp: cpMatch ? parseInt(cpMatch[1], 10) : null,
              mate: mateMatch ? parseInt(mateMatch[1], 10) : null,
              pv: pvMatch[1].trim().split(/\s+/),
            })
            if (typeof onProgress === 'function') {
              try {
                onProgress({ depth: depthNow, multipv: idx })
              } catch {
                /* ignore progress callback errors */
              }
            }
          } else if (msg.startsWith('bestmove')) {
            clearTimeout(startupTimer)
            bestmove = msg.split(/\s+/)[1] || ''
            const result = currentResult()
            if (!result.movetext) {
              finish(new Error('Stockfish did not return a move for this position. Is the position already checkmate/stalemate?'))
              return
            }
            finish(null, result)
          }
        }
      }

      scheduleStartupTimeout('Stockfish engine did not start.')
      current.postMessage('uci')
    }

    overallTimer = setTimeout(() => {
      if (settled) return
      const partial = currentResult()
      if (partial.movetext) {
        finish(null, partial)
        return
      }
      finish(new Error('Engine timed out. Please press Record Answer & Variations to retry.'))
    }, timeoutMs)

    startAttempt()
  })
}

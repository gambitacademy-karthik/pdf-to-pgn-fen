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
export function analyzePosition(fen, options = {}) {
  const multipv = Math.max(1, options.multipv || DEFAULT_ENGINE_MULTIPV)
  const depth = Math.max(1, options.depth || DEFAULT_ENGINE_DEPTH)
  const timeoutMs = options.timeoutMs || 90000
  const onProgress = options.onProgress

  return new Promise((resolve, reject) => {
    const cleanFen = String(fen || '').trim()
    if (!cleanFen) {
      reject(new Error('Load a position on the board first.'))
      return
    }
    try {
      new Chess(cleanFen)
    } catch (err) {
      reject(new Error('This position is not legal for engine analysis: ' + (err.message || err)))
      return
    }

    let worker = null
    let blobUrl = null
    let settled = false
    const linesMap = new Map()
    let maxDepth = 0

    const cleanup = () => {
      clearTimeout(timer)
      try {
        if (worker) worker.terminate()
      } catch {
        /* ignore */
      }
      try {
        if (blobUrl) URL.revokeObjectURL(blobUrl)
      } catch {
        /* ignore */
      }
    }

    const finish = (err, value) => {
      if (settled) return
      settled = true
      cleanup()
      if (err) reject(err)
      else resolve(value)
    }

    const timer = setTimeout(() => finish(new Error('Engine timed out. Try a smaller position or retry.')), timeoutMs)

    try {
      const scriptUrl = new URL(engineUrl, window.location.href).href
      const workerCode = `importScripts(${JSON.stringify(scriptUrl)});`
      blobUrl = URL.createObjectURL(new Blob([workerCode], { type: 'application/javascript' }))
      worker = new Worker(blobUrl)
    } catch (err) {
      finish(new Error('Could not start the Stockfish worker: ' + (err.message || err)))
      return
    }

    worker.onerror = (event) => {
      finish(new Error('Stockfish worker failed: ' + (event && event.message ? event.message : 'unknown error')))
    }

    worker.onmessage = (event) => {
      const raw = typeof event.data === 'string' ? event.data : ''
      if (!raw) return
      for (const line of raw.split(/\r?\n/)) {
        const msg = line.trim()
        if (!msg || settled) continue
        if (msg === 'uciok') {
          worker.postMessage(`setoption name MultiPV value ${multipv}`)
          worker.postMessage('isready')
        } else if (msg === 'readyok') {
          worker.postMessage(`position fen ${cleanFen}`)
          worker.postMessage(`go depth ${depth}`)
        } else if (msg.startsWith('info')) {
          const pvMatch = msg.match(/\bpv\s+(.+)$/)
          if (!pvMatch) continue
          const mpMatch = msg.match(/\bmultipv\s+(\d+)/)
          const depthMatch = msg.match(/\bdepth\s+(\d+)/)
          const cpMatch = msg.match(/\bscore\s+cp\s+(-?\d+)/)
          const mateMatch = msg.match(/\bscore\s+mate\s+(-?\d+)/)
          const idx = mpMatch ? parseInt(mpMatch[1], 10) : 1
          const depthNow = depthMatch ? parseInt(depthMatch[1], 10) : 0
          const entry = {
            multipv: idx,
            depth: depthNow,
            cp: cpMatch ? parseInt(cpMatch[1], 10) : null,
            mate: mateMatch ? parseInt(mateMatch[1], 10) : null,
            pv: pvMatch[1].trim().split(/\s+/),
          }
          linesMap.set(idx, entry)
          if (depthNow > maxDepth) {
            maxDepth = depthNow
            if (typeof onProgress === 'function') onProgress({ depth: depthNow, multipv: idx })
          } else if (typeof onProgress === 'function') {
            onProgress({ depth: depthNow || maxDepth, multipv: idx })
          }
        } else if (msg.startsWith('bestmove')) {
          const bestmove = msg.split(/\s+/)[1] || ''
          const entries = [...linesMap.values()]
            .filter((e) => e.pv && e.pv.length > 0)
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
          const movetext = buildAnswerMovetext(
            cleanFen,
            lines.map((line) => line.sanMoves),
          )
          if (!movetext) {
            finish(new Error('Stockfish did not return a move for this position. Is the position already checkmate/stalemate?'))
            return
          }
          finish(null, {
            fen: cleanFen,
            depth: Math.max(0, ...lines.map((l) => l.depth || 0)),
            bestmove,
            movetext,
            lines,
          })
        }
      }
    }

    worker.postMessage('uci')
  })
}

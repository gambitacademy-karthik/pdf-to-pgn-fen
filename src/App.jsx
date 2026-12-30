import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import TopBar from './components/TopBar.jsx'
import PdfReaderPanel from './components/PdfReaderPanel.jsx'
import DetectedNav from './components/DetectedNav.jsx'
import SavePuzzlePanel from './components/SavePuzzlePanel.jsx'
import SupabaseUploadBox from './components/SupabaseUploadBox.jsx'
import CompiledPgnPanel from './components/CompiledPgnPanel.jsx'
import { createEditorBoard, EMPTY_FEN } from '../Shared Libraries/editor-board/editor-board.js'
import '../Shared Libraries/editor-board/editor-board.css'
import { initPdfTool } from './lib/pdfTool.js'
import { analyzePosition, DEFAULT_ENGINE_DEPTH, DEFAULT_ENGINE_MULTIPV, ENGINE_NAME } from './lib/engine.js'
import { useSupabaseUploader } from './hooks/useSupabaseUploader.js'
import {
  answersMatch,
  buildPuzzleEntry,
  countMainlinePlies,
  downloadTextFile,
  findDuplicatePuzzle,
  formatSinglePgn,
  sanitizeFileBase,
  stripExtension,
} from './lib/pgn.js'

const STORAGE_KEY = 'chess_pdf_compiled_puzzles_v2'

function loadStoredPuzzles() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('chess_pdf_compiled_puzzles_v1')
    if (stored) {
      const parsed = JSON.parse(stored)
      if (Array.isArray(parsed)) return parsed
    }
  } catch {
    /* ignore corrupt storage */
  }
  return []
}

function makeDefaultForm(white = '') {
  const year = new Date().getFullYear()
  return {
    event: '#1',
    result: '*',
    white,
    site: '?',
    date: `${year}.??.??`,
    round: '?',
    black: '',
    eventdate: '',
    sourcetitle: '',
    includePlyCount: true,
  }
}

function nextEventTag(cur, count) {
  const t = String(cur || '').trim()
  if (t === '?' || t === '') return t || '?'
  return `#${count + 1}`
}

export default function App() {
  const [savedPuzzles, setSavedPuzzles] = useState(loadStoredPuzzles)
  const [editingIndex, setEditingIndex] = useState(-1)
  const [duplicateIndex, setDuplicateIndex] = useState(-1)
  const [form, setForm] = useState(() => makeDefaultForm())
  const [fen, setFen] = useState(EMPTY_FEN)
  const [answer, setAnswer] = useState('')
  const [documentName, setDocumentName] = useState('')
  const [notice, setNotice] = useState(null)
  const [copiedFen, setCopiedFen] = useState(false)
  const [copiedAll, setCopiedAll] = useState(false)
  const [engineInfo, setEngineInfo] = useState({ state: 'idle', message: '' })

  const editorMountRef = useRef(null)
  const editorApiRef = useRef(null)
  const pdfApiRef = useRef(null)
  const uploader = useSupabaseUploader()

  // Persist compiled PGN collection (same key used by the static page)
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedPuzzles))
    } catch {
      /* ignore quota errors */
    }
  }, [savedPuzzles])

  // Boot the shared EditorBoard + the PDF reader controller once the DOM exists.
  useEffect(() => {
    if (!editorMountRef.current) return undefined

    const editor = createEditorBoard(editorMountRef.current, {
      initialFen: EMPTY_FEN,
      theme: 'dark',
      Chess,
      engineSolver: async (currentFen, { onProgress, signal } = {}) => {
        setEngineInfo({ state: 'analysing', message: 'Starting Stockfish engine…' })
        const result = await analyzePosition(currentFen, {
          depth: DEFAULT_ENGINE_DEPTH,
          multipv: DEFAULT_ENGINE_MULTIPV,
          signal,
          onProgress: (progress) => {
            const depthLabel = progress && progress.depth ? `depth ${progress.depth}` : ''
            setEngineInfo({ state: 'analysing', message: `Analysing position… ${depthLabel}`.trim() })
            if (typeof onProgress === 'function') onProgress(progress)
          },
        })
        if (editorApiRef.current && editorApiRef.current.getFen() !== currentFen) {
          throw new Error('Position changed while the engine was analysing. Press Record Answer & Variations again.')
        }
        return result
      },
      onChange: (nextFen) => {
        setFen(nextFen)
        try {
          pdfApiRef.current?.syncActiveDetectionFromFen?.()
        } catch (err) {
          console.warn('syncActiveDetectionFromFen failed', err)
        }
      },
      onAnswerChange: (text) => {
        const next = text || ''
        setAnswer(next)
        // An empty answer means the previous engine result no longer applies.
        if (!next.trim()) setEngineInfo({ state: 'idle', message: '' })
      },
      onEngineStatus: (status) => {
        if (!status) return
        if (status.state === 'analysing') {
          setEngineInfo({
            state: 'analysing',
            message: status.depth ? `Analysing… depth ${status.depth}` : 'Starting Stockfish engine…',
          })
        } else if (status.state === 'done') {
          const lineCount = status.lines ? status.lines.length : 0
          setEngineInfo({
            state: 'done',
            message: lineCount
              ? `Answer found · ${lineCount} line(s)${status.depth ? ` · depth ${status.depth}` : ''}`
              : 'Engine lines cleared — press “Record Answer & Variations” to analyse again',
          })
        } else if (status.state === 'stopped') {
          setEngineInfo({ state: 'stopped', message: status.message || 'Analysis stopped' })
        } else if (status.state === 'error') {
          setEngineInfo({ state: 'error', message: (status.error && status.error.message) || 'Engine analysis failed' })
        }
      },
      onError: (message) => {
        pdfApiRef.current?.setStatus?.(message, 'err')
      },
      headerActions: [
        {
          id: 'btnImportAnswer',
          label: 'Import Ans',
          title: 'Fill the answer for this puzzle from the ChessGo PDF answers page',
          onClick: () => {
            pdfApiRef.current?.importActiveAnswer?.()
          },
        },
      ],
    })
    editorApiRef.current = editor

    const pdfApi = initPdfTool({
      getFen: () => editorApiRef.current?.getFen?.() || '',
      loadFen: (nextFen, loadOptions) => {
        // New position loaded from the PDF scanner → reset previous answer
        try {
          editorApiRef.current?.setAnswer?.('')
        } catch {
          /* ignore */
        }
        return editorApiRef.current?.loadFen?.(nextFen, loadOptions)
      },
      setLowConfidenceSquares: (squares) => editorApiRef.current?.setLowConfidenceSquares?.(squares),
      setFlipped: (value) => editorApiRef.current?.setFlipped?.(value),
      isRecording: () => !!editorApiRef.current?.isRecording?.(),
      stopRecording: (restore) => editorApiRef.current?.stopRecording?.(restore),
      setAnswer: (text) => {
        editorApiRef.current?.setAnswer?.(text)
      },
      onDocumentName: (name) => {
        const clean = name || ''
        setDocumentName(clean)
        setForm((prev) => ({ ...prev, white: stripExtension(clean) }))
        try {
          editorApiRef.current?.setAnswer?.('')
        } catch {
          /* ignore */
        }
      },
    })
    pdfApiRef.current = pdfApi

    return () => {
      try {
        editor.destroy()
      } catch {
        /* ignore */
      }
    }
  }, [])

  // ---- Form handlers -------------------------------------------------------
  const handleFieldChange = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }))
  }

  const handleAnswerTyping = (value) => {
    setAnswer(value)
    editorApiRef.current?.setAnswer?.(value)
  }

  const getCurrentFen = () => String(editorApiRef.current?.getFen?.() || fen || '').trim()

  const validateCurrentPuzzle = () => {
    const currentFen = getCurrentFen()
    if (!currentFen || currentFen.startsWith('8/8/8/8/8/8/8/8')) {
      pdfApiRef.current?.setStatus?.('Board is empty! Crop a chessboard or place pieces before saving.', 'warn')
      return null
    }
    const rawAns = String(answer || '').trim()
    if (!rawAns) {
      pdfApiRef.current?.setStatus?.('Please enter or record the Answer move(s) before saving.', 'warn')
      setNotice({ type: 'warn', text: 'Please let Stockfish find the answer or type the answer movetext first.' })
      return null
    }
    return buildPuzzleEntry({ form, fen: currentFen, answer: rawAns })
  }

  // ---- Local PGN collection ------------------------------------------------
  const handleSaveLocal = () => {
    setNotice(null)
    setDuplicateIndex(-1)
    const entry = validateCurrentPuzzle()
    if (!entry) return
    // The previous upload status only describes the compiled set it was produced from.
    uploader.clearMessage()

    const dupIndex = findDuplicatePuzzle(savedPuzzles, entry, editingIndex)
    if (dupIndex >= 0) {
      const existing = savedPuzzles[dupIndex]
      const label = `#${dupIndex + 1}${existing.white ? ` (${existing.white})` : ''}`
      const text = answersMatch(existing.moves, entry.moves)
        ? `Duplicate skipped — this exact puzzle is already saved as ${label} in the Compiled PGN Collection.`
        : `Duplicate skipped — this position is already saved as ${label} with a different answer. Use Edit on that puzzle to update its answer.`
      setDuplicateIndex(dupIndex)
      setNotice({ type: 'warn', text })
      pdfApiRef.current?.setStatus?.(`Duplicate puzzle — already saved as #${dupIndex + 1}. Nothing added.`, 'warn')
      return
    }

    if (editingIndex >= 0) {
      setSavedPuzzles((prev) => prev.map((p, i) => (i === editingIndex ? entry : p)))
      const count = savedPuzzles.length
      setEditingIndex(-1)
      setForm((prev) => ({ ...prev, event: nextEventTag(prev.event, count) }))
      editorApiRef.current?.clearAnswer?.()
      setAnswer('')
      pdfApiRef.current?.setStatus?.(`Updated puzzle ${entry.event} in PGN collection.`, 'ok')
    } else {
      const newList = [...savedPuzzles, entry]
      setSavedPuzzles(newList)
      editorApiRef.current?.clearAnswer?.()
      setAnswer('')
      setForm((prev) => ({ ...prev, event: `#${newList.length + 1}` }))
      setNotice({ type: 'ok', text: `Saved ${entry.event} (${entry.plyCount ?? '?'} plies). Ready for the next puzzle.` })
      pdfApiRef.current?.setStatus?.(`Saved ${entry.event} (${entry.plyCount ?? '?'} plies)! Ready for next puzzle.`, 'ok')
    }
  }

  const handleCancelEdit = () => {
    setEditingIndex(-1)
    setDuplicateIndex(-1)
    editorApiRef.current?.clearAnswer?.()
    setAnswer('')
    setForm((prev) => ({ ...prev, event: nextEventTag(prev.event, savedPuzzles.length) }))
    setNotice(null)
  }

  const handleEditPuzzle = (idx) => {
    const p = savedPuzzles[idx]
    if (!p) return
    setEditingIndex(idx)
    setDuplicateIndex(-1)
    setNotice(null)
    editorApiRef.current?.setAnswer?.(p.moves || '')
    editorApiRef.current?.loadFen?.(p.fen, { rememberAsReset: true })
    setFen(p.fen)
    setAnswer(p.moves || '')
    setForm({
      event: p.event || '',
      result: p.result || '*',
      white: p.white || '',
      site: p.site || '?',
      date: p.date || '????.??.??',
      round: p.round || '?',
      black: p.blackCustom || '',
      eventdate: p.eventdate || '',
      sourcetitle: p.sourcetitle || '',
      includePlyCount: p.plyCount !== null && p.plyCount !== undefined,
    })
  }

  const handleMovePuzzle = (idx, direction) => {
    const target = idx + direction
    if (target < 0 || target >= savedPuzzles.length) return
    uploader.clearMessage()
    setDuplicateIndex(-1)
    setSavedPuzzles((prev) => {
      const next = [...prev]
      ;[next[idx], next[target]] = [next[target], next[idx]]
      return next
    })
    setEditingIndex((cur) => {
      if (cur === idx) return target
      if (cur === target) return idx
      return cur
    })
  }

  const handleDeletePuzzle = (idx) => {
    const newList = savedPuzzles.filter((_, i) => i !== idx)
    uploader.clearMessage()
    setDuplicateIndex(-1)
    setSavedPuzzles(newList)
    if (editingIndex === idx) {
      setEditingIndex(-1)
      setAnswer('')
      editorApiRef.current?.clearAnswer?.()
    } else if (editingIndex > idx) {
      setEditingIndex(editingIndex - 1)
    }
    if (editingIndex === -1) {
      setForm((prev) => ({ ...prev, event: `#${newList.length + 1}` }))
    }
  }

  const handleClearAll = () => {
    if (!window.confirm('Clear all saved puzzles from the compiled PGN list?')) return
    uploader.clearMessage()
    setDuplicateIndex(-1)
    setSavedPuzzles([])
    setEditingIndex(-1)
    editorApiRef.current?.clearAnswer?.()
    setAnswer('')
    setForm((prev) => ({ ...prev, event: '#1' }))
    setNotice(null)
  }

  const pgnOutput = useMemo(() => {
    if (savedPuzzles.length === 0) return ''
    return savedPuzzles.map(formatSinglePgn).join('\n\n\n') + '\n'
  }, [savedPuzzles])

  const handleCopyAll = async () => {
    if (!pgnOutput) return
    try {
      await navigator.clipboard.writeText(pgnOutput)
      setCopiedAll(true)
      setTimeout(() => setCopiedAll(false), 1200)
    } catch {
      pdfApiRef.current?.setStatus?.('Could not access clipboard. Select the PGN text and copy manually.', 'warn')
    }
  }

  const handleDownloadPgn = () => {
    if (!pgnOutput) return
    const baseName = (documentName || 'puzzles').replace(/\.[^.]+$/, '')
    downloadTextFile(`${baseName}_puzzles.pgn`, pgnOutput, 'application/x-chess-pgn;charset=utf-8')
  }

  const handleCopyFen = async () => {
    const current = getCurrentFen()
    if (!current) return
    try {
      await navigator.clipboard.writeText(current)
      setCopiedFen(true)
      setTimeout(() => setCopiedFen(false), 1200)
    } catch {
      pdfApiRef.current?.setStatus?.('Could not access clipboard for FEN.', 'warn')
    }
  }

  const handleDownloadFen = () => {
    const current = getCurrentFen()
    if (!current) return
    const base = sanitizeFileBase(documentName || 'position')
    downloadTextFile(`${base}_position.fen`, `${current}\n`)
    pdfApiRef.current?.setStatus?.(`Downloaded FEN as ${base}_position.fen`, 'ok')
  }

  const handleSupabaseUploadAll = () => uploader.uploadEntries(savedPuzzles)

  const plyCount = useMemo(() => countMainlinePlies(answer), [answer])

  return (
    <div className="app-shell">
      <TopBar />
      <div className="page-wrap">
        <main className="workspace">
          <PdfReaderPanel />

          <div className="right-col">
            <div className="engine-strip" aria-live="polite">
              <span className="engine-strip-name">⚙ {ENGINE_NAME}</span>
              <span className={`engine-strip-state ${engineInfo.state}`}>
                {engineInfo.state === 'analysing'
                  ? engineInfo.message || 'Analysing…'
                  : engineInfo.state === 'done' || engineInfo.state === 'stopped' || engineInfo.state === 'error'
                    ? engineInfo.message
                    : 'Ready · “Record Answer & Variations” uses Stockfish, “Record Answer Manually” lets you play the answer'}
              </span>
            </div>

            <div className="editor-mount" ref={editorMountRef} />

            <DetectedNav />

            <SavePuzzlePanel
              form={form}
              onFieldChange={handleFieldChange}
              answer={answer}
              onAnswerChange={handleAnswerTyping}
              plyCount={plyCount}
              editingIndex={editingIndex}
              onSaveLocal={handleSaveLocal}
              onCancelEdit={handleCancelEdit}
              onCopyFen={handleCopyFen}
              onDownloadFen={handleDownloadFen}
              copiedFen={copiedFen}
              notice={notice}
            />
          </div>
        </main>

        <CompiledPgnPanel
          savedPuzzles={savedPuzzles}
          editingIndex={editingIndex}
          duplicateIndex={duplicateIndex}
          pgnOutput={pgnOutput}
          onEdit={handleEditPuzzle}
          onMove={handleMovePuzzle}
          onDelete={handleDeletePuzzle}
          onClearAll={handleClearAll}
          onCopyAll={handleCopyAll}
          onDownload={handleDownloadPgn}
          copiedAll={copiedAll}
        />

        <SupabaseUploadBox
          {...uploader.boxProps}
          onUploadAll={handleSupabaseUploadAll}
          busy={uploader.busy}
          message={uploader.message}
          puzzleCount={savedPuzzles.length}
        />
      </div>
    </div>
  )
}

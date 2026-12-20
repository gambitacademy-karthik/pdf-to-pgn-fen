import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
import { supabase } from './lib/supabase.js'
import {
  answersMatch,
  buildPuzzleEntry,
  countMainlinePlies,
  downloadTextFile,
  findDuplicatePuzzle,
  formatStudyPgn,
  formatSinglePgn,
  sanitizeFileBase,
  stripExtension,
} from './lib/pgn.js'

const STORAGE_KEY = 'chess_pdf_compiled_puzzles_v2'
const DEFAULT_CATEGORIES = ['Problembase', 'Mate in one', 'Mate in two', 'Mate in three']
const DEFAULT_TRAINING_TYPES = ['Openings', 'Middle game training', 'Endgame Training']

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

function getNextStudyNumber(pgnText) {
  const text = String(pgnText || '')
  const eventPattern = /\[Event\s+"(?:[^"\\]|\\.)*?#(\d+)"\]/gi
  let highestNumber = 0
  let match
  while ((match = eventPattern.exec(text)) !== null) {
    highestNumber = Math.max(highestNumber, Number(match[1]))
  }
  if (highestNumber > 0) return highestNumber + 1
  return (text.match(/\[FEN\s+"/gi) || []).length + 1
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
  const studyTitlesRequestIdRef = useRef(0)
  const studyLevelRef = useRef('1')

  const [categories, setCategories] = useState(DEFAULT_CATEGORIES)
  const [categoryChoice, setCategoryChoice] = useState('Mate in one')
  const [newCategory, setNewCategory] = useState('')
  const [destination, setDestination] = useState('studies')
  const [studyLevel, setStudyLevel] = useState('1')
  const [studyTitles, setStudyTitles] = useState([])
  const [studyTitleChoice, setStudyTitleChoice] = useState('')
  const [studyNewTitle, setStudyNewTitle] = useState('')
  const [studyTitlesLoading, setStudyTitlesLoading] = useState(false)
  const [studyTitlesError, setStudyTitlesError] = useState('')
  const [studyTips, setStudyTips] = useState('')
  const [trainingTypes, setTrainingTypes] = useState(DEFAULT_TRAINING_TYPES)
  const [trainingType, setTrainingType] = useState(DEFAULT_TRAINING_TYPES[0])
  const [trainingOpeningName, setTrainingOpeningName] = useState('General Topics')
  const [trainingSide, setTrainingSide] = useState('auto')
  const [trainingLevel, setTrainingLevel] = useState('Intermediate')
  const [trainingDescription, setTrainingDescription] = useState('')
  const [trainingTags, setTrainingTags] = useState('')
  const [trainingTypesError, setTrainingTypesError] = useState('')
  const [supabaseBusy, setSupabaseBusy] = useState(false)
  const [supabaseMsg, setSupabaseMsg] = useState(null)
  const [categoryError, setCategoryError] = useState('')
  const [staffSession, setStaffSession] = useState(null)
  const [staffAuthLoading, setStaffAuthLoading] = useState(true)

  // Staff authentication gates every Supabase admin RPC.
  useEffect(() => {
    let active = true
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setStaffSession(session ?? null)
    })
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setStaffSession(data.session ?? null)
      setStaffAuthLoading(false)
    })
    return () => {
      active = false
      listener.subscription.unsubscribe()
    }
  }, [])

  const handleStaffSignIn = useCallback(async (email, password) => {
    if (!email || !password) return 'Enter your staff email and password.'
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) return error.message || 'Unable to sign in.'
    if (!data.session) return 'Unable to sign in.'
    const { data: isStaff, error: staffError } = await supabase.rpc('portal_is_staff')
    if (staffError || isStaff !== true) {
      await supabase.auth.signOut()
      return staffError?.message || 'This account does not have staff access.'
    }
    return ''
  }, [])

  const staffUserId = staffSession?.user?.id || ''

  const handleStaffSignOut = useCallback(async () => {
    await supabase.auth.signOut()
    setCategories(DEFAULT_CATEGORIES)
    setTrainingTypes(DEFAULT_TRAINING_TYPES)
    setStudyTitles([])
    setStudyTitleChoice('')
    setStudyTitlesError('')
    setSupabaseMsg(null)
  }, [])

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
        setAnswer(text || '')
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

  const loadCategories = useCallback(async () => {
    try {
      const { data, error } = await supabase.rpc('portal_pdf_puzzle_categories')
      if (error) throw error
      const set = new Set(DEFAULT_CATEGORIES)
      if (Array.isArray(data)) {
        data.forEach((value) => {
          const category = String(value || '').trim()
          if (category) set.add(category)
        })
      }
      const list = [...set]
      setCategories(list)
      setCategoryError('')
      setCategoryChoice((prev) => {
        if (prev && prev !== '__new__' && list.includes(prev)) return prev
        return list.includes('Mate in one') ? 'Mate in one' : list[0]
      })
      return true
    } catch (error) {
      console.warn('Could not load Supabase puzzle categories', error)
      setCategoryError(error.message || 'Unable to load Supabase puzzle categories.')
      return false
    }
  }, [])

  const loadTrainingTypes = useCallback(async () => {
    try {
      const { data, error } = await supabase.rpc('portal_pdf_training_types')
      if (error) throw error
      const names = Array.isArray(data)
        ? [...new Set(data.map((value) => String(value || '').trim()).filter(Boolean))]
        : []
      const options = names.length ? names : DEFAULT_TRAINING_TYPES
      setTrainingTypes(options)
      setTrainingType((prev) => (options.includes(prev) ? prev : options[0]))
      setTrainingTypesError('')
      return true
    } catch (error) {
      console.warn('Could not load Supabase training modules', error)
      setTrainingTypes(DEFAULT_TRAINING_TYPES)
      setTrainingType((prev) => (DEFAULT_TRAINING_TYPES.includes(prev) ? prev : DEFAULT_TRAINING_TYPES[0]))
      setTrainingTypesError(error.message || 'Unable to load training modules.')
      return false
    }
  }, [])

  const loadStudyTitles = useCallback(async (level) => {
    const requestId = ++studyTitlesRequestIdRef.current
    setStudyTitlesLoading(true)
    setStudyTitlesError('')

    try {
      const { data, error } = await supabase.rpc('portal_pdf_study_titles', { p_level: Number(level) })
      if (error) throw error
      if (requestId !== studyTitlesRequestIdRef.current) return false

      const titlesByKey = new Map()
      ;(Array.isArray(data) ? data : []).forEach((row) => {
        const title = String(row && row.title || '').trim()
        if (!title || title.startsWith('__') || title === 'CURRICULUM_TOPIC_ORDER') return
        const key = title.toLowerCase()
        if (!titlesByKey.has(key)) titlesByKey.set(key, title)
      })

      const titles = [...titlesByKey.values()]
      setStudyTitles(titles)
      setStudyTitleChoice((prev) => {
        if (prev === '__new__') return prev
        return titles.find((title) => title.toLowerCase() === prev.toLowerCase()) || ''
      })
      return true
    } catch (error) {
      if (requestId !== studyTitlesRequestIdRef.current) return false
      console.error('Could not load study titles', error)
      setStudyTitles([])
      setStudyTitleChoice('')
      setStudyTitlesError(error.message || 'Unable to load study titles.')
      return false
    } finally {
      if (requestId === studyTitlesRequestIdRef.current) setStudyTitlesLoading(false)
    }
  }, [])

  // Live re-fetch of the data behind the selected destination (folder).
  const refreshDestinationData = useCallback((dest, level = studyLevelRef.current) => {
    if (dest === 'puzzles') return loadCategories()
    if (dest === 'training') return loadTrainingTypes()
    return loadStudyTitles(level)
  }, [loadCategories, loadTrainingTypes, loadStudyTitles])

  // ---- Admin metadata loads only for a signed-in staff session ------------
  useEffect(() => {
    if (staffAuthLoading || !staffUserId) return undefined
    const timer = window.setTimeout(() => {
      void loadCategories()
      void loadTrainingTypes()
      void loadStudyTitles(studyLevelRef.current)
    }, 0)
    return () => {
      window.clearTimeout(timer)
      studyTitlesRequestIdRef.current += 1
    }
  }, [staffAuthLoading, staffUserId, loadCategories, loadStudyTitles, loadTrainingTypes])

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
    setSupabaseMsg(null)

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
    setSupabaseMsg(null)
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
    setSupabaseMsg(null)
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
    setSupabaseMsg(null)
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

  // ---- Upload all compiled PGNs (staff-authenticated admin RPCs) ------------
  const handleSupabaseUploadAll = async () => {
    setSupabaseMsg(null)
    setNotice(null)
    if (!staffSession) {
      setSupabaseMsg({ type: 'err', text: 'Sign in with your staff account before uploading.' })
      return
    }
    const entries = savedPuzzles.filter((entry) => (
      entry && String(entry.moves || '').trim() && String(entry.fen || '').trim() && !String(entry.fen).startsWith('8/8/8/8/8/8/8/8')
    ))
    if (!entries.length) {
      setSupabaseMsg({ type: 'warn', text: 'The compiled PGN collection has no puzzles to upload. Add puzzles with + Save Puzzle to PGN first.' })
      return
    }

    const entryCount = entries.length
    const plural = entryCount === 1 ? 'puzzle' : 'puzzles'
    setSupabaseBusy(true)
    try {
      if (destination === 'puzzles') {
        const category = categoryChoice === '__new__' ? newCategory.trim() : String(categoryChoice || '').trim()
        if (!category) throw new Error('Choose a puzzle category or enter a new category first.')

        const groups = new Map()
        entries.forEach((entry) => {
          const title = String(entry.white || 'Puzzle').trim() || 'Puzzle'
          const key = title.toLowerCase()
          const pgn = formatSinglePgn(entry)
          const group = groups.get(key)
          if (group) group.pgn = `${group.pgn}\n\n${pgn}`
          else groups.set(key, { title, pgn })
        })
        let inserted = 0
        let appended = 0
        for (const group of groups.values()) {
          const { data, error } = await supabase.rpc('portal_pdf_import_puzzle', {
            p_title: group.title,
            p_pgn: group.pgn,
            p_category: category,
          })
          if (error) throw error
          if (data && data.action === 'appended') appended += 1
          else inserted += 1
        }
        const actions = []
        if (inserted) actions.push(`created ${inserted} collection${inserted === 1 ? '' : 's'}`)
        if (appended) actions.push(`appended ${appended} existing collection${appended === 1 ? '' : 's'}`)
        // Keep the uploaded category selected, then re-fetch the live category list from Supabase.
        setCategoryChoice(category)
        setNewCategory('')
        const refreshed = await loadCategories()
        setSupabaseMsg({
          type: 'ok',
          text: `Uploaded ${entryCount} ${plural} to Puzzle Admin · "${category}" (${actions.join(', ')}).${refreshed ? ' Categories refreshed live from Supabase.' : ''}`,
        })
      } else if (destination === 'studies') {
        if (studyTitlesLoading) throw new Error('Wait for the study titles to finish loading.')
        if (studyTitlesError) throw new Error(studyTitlesError)
        const requestedTitle = studyTitleChoice === '__new__' ? studyNewTitle.trim() : studyTitleChoice.trim()
        if (!requestedTitle) throw new Error('Choose an existing study title or add a new title.')
        const title = studyTitles.find((item) => item.toLowerCase() === requestedTitle.toLowerCase()) || requestedTitle
        const category = `Studies/Level ${studyLevel}`
        const levelNumber = Number(studyLevel)
        const { data: targetData, error: targetError } = await supabase.rpc('portal_pdf_study_target', {
          p_level: levelNumber,
          p_title: title,
        })
        if (targetError) throw targetError
        const existing = Array.isArray(targetData) ? targetData[0] : targetData
        const nextNumber = getNextStudyNumber(existing && existing.pgn_text)
        const studyPgn = entries
          .map((entry, index) => formatStudyPgn({ title: `${title} #${nextNumber + index}`, entry }))
          .join('\n\n')
        const { data: saved, error } = await supabase.rpc('portal_pdf_save_study', {
          p_level: levelNumber,
          p_title: title,
          p_pgn: studyPgn,
          p_tips: studyTips.trim() || null,
        })
        if (error) throw error
        const savedCount = Number(saved && saved.count) || entryCount
        const firstNumber = Number(saved && saved.first_number) || nextNumber
        const range = savedCount === 1 ? `#${firstNumber}` : `#${firstNumber}–#${firstNumber + savedCount - 1}`
        const action = saved && saved.action
        setStudyTitleChoice(title)
        setStudyNewTitle('')
        // Live re-fetch: refresh the study title list and read the saved study back from Supabase to confirm what is stored now.
        const refreshed = await loadStudyTitles(studyLevel)
        let livePositions = null
        try {
          const { data: liveData, error: liveError } = await supabase.rpc('portal_pdf_study_target', {
            p_level: levelNumber,
            p_title: title,
          })
          if (liveError) throw liveError
          const liveRow = Array.isArray(liveData) ? liveData[0] : liveData
          if (liveRow && typeof liveRow.pgn_text === 'string') {
            livePositions = (liveRow.pgn_text.match(/\[FEN "/g) || []).length
          }
        } catch (liveError) {
          console.warn('Could not re-read the study after upload', liveError)
        }
        const savedText = action === 'appended'
          ? `Added ${savedCount} position${savedCount === 1 ? '' : 's'} (${range}) to "${title}" in Studies Admin · ${category}.`
          : `Created "${title}" in Studies Admin · ${category} with ${savedCount} position${savedCount === 1 ? '' : 's'} (${range}).`
        const liveBits = []
        if (livePositions !== null && livePositions > 0) {
          liveBits.push(`Live study in Supabase now holds ${livePositions} position${livePositions === 1 ? '' : 's'}.`)
        }
        if (refreshed) liveBits.push('Study titles refreshed live from Supabase.')
        setSupabaseMsg({ type: 'ok', text: `${savedText}${liveBits.length ? ' ' + liveBits.join(' ') : ''}` })
      } else {
        const openingName = trainingOpeningName.trim() || 'General Topics'
        const tags = trainingTags.split(',').map((tag) => tag.trim()).filter(Boolean)
        const rows = entries.map((entry) => ({
          line_title: String(entry.white || 'Position').trim() || 'Position',
          side: trainingSide === 'auto'
            ? (String(entry.fen || '').split(/\s+/)[1] === 'b' ? 'Black' : 'White')
            : trainingSide,
          level: trainingLevel,
          result: entry.result || '*',
          pgn: formatSinglePgn(entry),
          description: trainingDescription.trim(),
          tags,
        }))
        const { data: saved, error } = await supabase.rpc('portal_pdf_import_training', {
          p_training_type: trainingType,
          p_opening_name: openingName,
          p_rows: rows,
        })
        if (error) throw error
        const savedCount = Number(saved && saved.count) || entryCount
        const refreshed = await loadTrainingTypes()
        setSupabaseMsg({
          type: 'ok',
          text: `Uploaded ${savedCount} position${savedCount === 1 ? '' : 's'} to Training Admin · ${trainingType} / ${openingName}.${refreshed ? ' Training modules refreshed live from Supabase.' : ''}`,
        })
      }
    } catch (err) {
      const msg = err && err.message ? err.message : String(err)
      setSupabaseMsg({ type: 'err', text: 'Supabase upload failed: ' + msg })
    } finally {
      setSupabaseBusy(false)
    }
  }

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
                    : 'Ready · press “Record Answer & Variations” to auto-find the answer'}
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
          staffEmail={staffSession?.user?.email || ''}
          staffAuthLoading={staffAuthLoading}
          onStaffSignIn={handleStaffSignIn}
          onStaffSignOut={handleStaffSignOut}
          categories={categories}
          categoryChoice={categoryChoice}
          onCategoryChoice={(value) => setCategoryChoice(value)}
          newCategory={newCategory}
          onNewCategoryChange={setNewCategory}
          destination={destination}
          onDestinationChange={(value) => {
            setDestination(value)
            setSupabaseMsg(null)
            void refreshDestinationData(value)
          }}
          studyLevel={studyLevel}
          onStudyLevelChange={(value) => {
            studyLevelRef.current = value
            setStudyLevel(value)
            setStudyTitleChoice('')
            setStudyNewTitle('')
            void loadStudyTitles(value)
          }}
          studyTitles={studyTitles}
          studyTitleChoice={studyTitleChoice}
          onStudyTitleChoiceChange={setStudyTitleChoice}
          studyNewTitle={studyNewTitle}
          onStudyNewTitleChange={setStudyNewTitle}
          studyTitlesLoading={studyTitlesLoading}
          studyTitlesError={studyTitlesError}
          studyTips={studyTips}
          onStudyTipsChange={setStudyTips}
          trainingTypes={trainingTypes}
          trainingType={trainingType}
          onTrainingTypeChange={setTrainingType}
          trainingOpeningName={trainingOpeningName}
          onTrainingOpeningNameChange={setTrainingOpeningName}
          trainingSide={trainingSide}
          onTrainingSideChange={setTrainingSide}
          trainingLevel={trainingLevel}
          onTrainingLevelChange={setTrainingLevel}
          trainingDescription={trainingDescription}
          onTrainingDescriptionChange={setTrainingDescription}
          trainingTags={trainingTags}
          onTrainingTagsChange={setTrainingTags}
          onUploadAll={handleSupabaseUploadAll}
          busy={supabaseBusy}
          message={supabaseMsg}
          puzzleCount={savedPuzzles.length}
          categoryError={categoryError}
          trainingTypesError={trainingTypesError}
        />
      </div>
    </div>
  )
}

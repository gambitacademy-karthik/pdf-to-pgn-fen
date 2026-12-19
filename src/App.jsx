import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
  buildPuzzleEntry,
  countMainlinePlies,
  downloadTextFile,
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
  const [nextStudyChapterNumber, setNextStudyChapterNumber] = useState(1)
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
  const [staffAuth, setStaffAuth] = useState({
    error: null,
    loading: true,
    user: null,
    authorized: false,
  })
  const [categoryError, setCategoryError] = useState('')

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
      engineSolver: async (currentFen, { onProgress } = {}) => {
        setEngineInfo({ state: 'analysing', message: 'Starting Stockfish engine…' })
        const result = await analyzePosition(currentFen, {
          depth: DEFAULT_ENGINE_DEPTH,
          multipv: DEFAULT_ENGINE_MULTIPV,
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
      const { data, error } = await supabase
        .from('puzzles')
        .select('category')
        .not('category', 'is', null)
      if (error) throw error
      const set = new Set(DEFAULT_CATEGORIES)
      if (Array.isArray(data)) {
        data.forEach((row) => {
          const category = String(row.category || '').trim()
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
    } catch (error) {
      console.warn('Could not load Supabase puzzle categories', error)
      setCategoryError(error.message || 'Unable to load Supabase puzzle categories.')
    }
  }, [])

  const loadTrainingTypes = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('training_methods')
        .select('name')
        .order('order_index', { ascending: true })
      if (error) throw error
      const names = [...new Set((data || []).map((row) => String(row.name || '').trim()).filter(Boolean))]
      const options = names.length ? names : DEFAULT_TRAINING_TYPES
      setTrainingTypes(options)
      setTrainingType((prev) => (options.includes(prev) ? prev : options[0]))
      setTrainingTypesError('')
    } catch (error) {
      console.warn('Could not load Supabase training modules', error)
      setTrainingTypes(DEFAULT_TRAINING_TYPES)
      setTrainingType((prev) => (DEFAULT_TRAINING_TYPES.includes(prev) ? prev : DEFAULT_TRAINING_TYPES[0]))
      setTrainingTypesError(error.message || 'Unable to load training modules.')
    }
  }, [])

  const loadStudyTitles = useCallback(async (level) => {
    const requestId = ++studyTitlesRequestIdRef.current
    const category = `Studies/Level ${level}`
    setStudyTitlesLoading(true)
    setStudyTitlesError('')

    try {
      const { data, error } = await supabase
        .from('studies')
        .select('title, chapter_number')
        .eq('category', category)
        .order('chapter_number', { ascending: true, nullsFirst: false })
        .order('created_at', { ascending: true })
      if (error) throw error
      if (requestId !== studyTitlesRequestIdRef.current) return

      const titlesByKey = new Map()
      let highestChapterNumber = 0
      ;(data || []).forEach((row) => {
        const title = String(row.title || '').trim()
        if (!title || title.startsWith('__') || title === 'CURRICULUM_TOPIC_ORDER') return
        const key = title.toLowerCase()
        if (!titlesByKey.has(key)) titlesByKey.set(key, title)
        if (Number.isInteger(row.chapter_number)) {
          highestChapterNumber = Math.max(highestChapterNumber, row.chapter_number)
        }
      })

      const titles = [...titlesByKey.values()]
      setStudyTitles(titles)
      setNextStudyChapterNumber(Math.max(highestChapterNumber, titles.length) + 1)
      setStudyTitleChoice((prev) => {
        if (prev === '__new__') return prev
        return titles.find((title) => title.toLowerCase() === prev.toLowerCase()) || ''
      })
    } catch (error) {
      if (requestId !== studyTitlesRequestIdRef.current) return
      console.error('Could not load study titles', error)
      setStudyTitles([])
      setStudyTitleChoice('')
      setStudyTitlesError(error.message || 'Unable to load study titles.')
    } finally {
      if (requestId === studyTitlesRequestIdRef.current) setStudyTitlesLoading(false)
    }
  }, [])

  // ---- Supabase staff access -----------------------------------------------
  useEffect(() => {
    let active = true
    let verificationId = 0
    let authEventId = 0

    async function verifyStaffSession(session) {
      const requestId = ++verificationId
      if (!session) {
        setStaffAuth({ error: null, loading: false, user: null, authorized: false })
        return
      }

      setStaffAuth({ error: null, loading: true, user: session.user, authorized: false })
      try {
        const { data, error } = await supabase.rpc('portal_is_staff')
        if (error) throw error
        if (!active || requestId !== verificationId) return
        if (data === true) {
          setStaffAuth({ error: null, loading: false, user: session.user, authorized: true })
          void loadCategories()
          void loadTrainingTypes()
          void loadStudyTitles(studyLevelRef.current)
        } else {
          setStaffAuth({
            error: 'This account does not have Coach Portal staff access.',
            loading: false,
            user: session.user,
            authorized: false,
          })
        }
      } catch (error) {
        if (!active || requestId !== verificationId) return
        console.error('Unable to verify PDF tool staff access', error)
        setStaffAuth({
          error: error.message || 'Unable to verify staff access.',
          loading: false,
          user: session.user,
          authorized: false,
        })
      }
    }

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      const eventId = ++authEventId
      verificationId += 1
      if (!session) {
        studyTitlesRequestIdRef.current += 1
        setStudyTitles([])
        setStudyTitleChoice('')
        setStudyTitlesLoading(false)
        setStudyTitlesError('')
        setStaffAuth({ error: null, loading: false, user: null, authorized: false })
        return
      }
      setStaffAuth({ error: null, loading: true, user: session.user, authorized: false })
      window.setTimeout(() => {
        if (active && eventId === authEventId) void verifyStaffSession(session)
      }, 0)
    })

    const initialAuthEventId = authEventId
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active || authEventId !== initialAuthEventId) return
      if (error) {
        console.error('Unable to restore PDF tool staff session', error)
        setStaffAuth({
          error: 'Unable to restore your staff session. Please sign in again.',
          loading: false,
          user: null,
          authorized: false,
        })
        return
      }
      void verifyStaffSession(data.session)
    }).catch((error) => {
      if (!active || authEventId !== initialAuthEventId) return
      console.error('Unable to restore PDF tool staff session', error)
      setStaffAuth({
        error: 'Unable to restore your staff session. Please sign in again.',
        loading: false,
        user: null,
        authorized: false,
      })
    })

    return () => {
      active = false
      listener.subscription.unsubscribe()
    }
  }, [loadCategories, loadStudyTitles, loadTrainingTypes])

  const handleStaffLogin = useCallback(async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    })
    if (error) throw error
  }, [])

  const handleStaffLogout = useCallback(async () => {
    const { error } = await supabase.auth.signOut()
    if (error) throw error
    studyTitlesRequestIdRef.current += 1
    setStudyTitles([])
    setStudyTitleChoice('')
    setStudyNewTitle('')
    setStudyTitlesLoading(false)
    setStudyTitlesError('')
    setStaffAuth({ error: null, loading: false, user: null, authorized: false })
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
    const entry = validateCurrentPuzzle()
    if (!entry) return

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
    editorApiRef.current?.clearAnswer?.()
    setAnswer('')
    setForm((prev) => ({ ...prev, event: nextEventTag(prev.event, savedPuzzles.length) }))
    setNotice(null)
  }

  const handleEditPuzzle = (idx) => {
    const p = savedPuzzles[idx]
    if (!p) return
    setEditingIndex(idx)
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

  // ---- Supabase save -------------------------------------------------------
  const handleSupabaseSave = async () => {
    setSupabaseMsg(null)
    setNotice(null)
    const entry = validateCurrentPuzzle()
    if (!entry) {
      setSupabaseMsg({ type: 'warn', text: 'Load a position and provide (or let Stockfish find) the answer first.' })
      return
    }
    const pgnText = formatSinglePgn(entry)
    setSupabaseBusy(true)
    try {
      if (destination === 'puzzles') {
        const category = categoryChoice === '__new__' ? newCategory.trim() : String(categoryChoice || '').trim()
        if (!category) throw new Error('Choose a puzzle category or enter a new category first.')

        const { data: existing, error: lookupError } = await supabase
          .from('puzzles')
          .select('id, pgn_text')
          .eq('title', entry.white)
          .eq('category', category)
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle()
        if (lookupError) throw lookupError

        let action = 'inserted'
        if (existing) {
          const currentPgn = String(existing.pgn_text || '')
          const nextPgn = currentPgn.trim() ? `${currentPgn}\n\n${pgnText}` : pgnText
          const { error: updateError } = await supabase
            .from('puzzles')
            .update({ pgn_text: nextPgn })
            .eq('id', existing.id)
          if (updateError) throw updateError
          action = 'appended'
        } else {
          const { error: insertError } = await supabase
            .from('puzzles')
            .insert({ title: entry.white, pgn_text: pgnText, category })
          if (insertError) throw insertError
        }

        setSupabaseMsg({
          type: 'ok',
          text:
            action === 'appended'
              ? `Added puzzle to existing collection "${entry.white}" in "${category}".`
              : `Saved "${entry.white}" to Puzzle Admin · "${category}".`,
        })
        void loadCategories()
      } else if (destination === 'studies') {
        if (studyTitlesLoading) throw new Error('Wait for the study titles to finish loading.')
        if (studyTitlesError) throw new Error(studyTitlesError)
        const requestedTitle = studyTitleChoice === '__new__' ? studyNewTitle.trim() : studyTitleChoice.trim()
        if (!requestedTitle) throw new Error('Choose an existing study title or add a new title.')
        const title = studyTitles.find((item) => item.toLowerCase() === requestedTitle.toLowerCase()) || requestedTitle
        const category = `Studies/Level ${studyLevel}`
        const { data: existing, error: lookupError } = await supabase
          .from('studies')
          .select('id, pgn_text, chapter_number')
          .eq('title', title)
          .eq('category', category)
          .maybeSingle()
        if (lookupError) throw lookupError

        const nextNumber = getNextStudyNumber(existing?.pgn_text)
        const studyPgn = formatStudyPgn({ title: `${title} #${nextNumber}`, entry })
        if (existing) {
          const currentPgn = String(existing.pgn_text || '')
          const updatePayload = {
            pgn_text: currentPgn.trim() ? `${currentPgn}\n\n${studyPgn}` : studyPgn,
          }
          if (studyTips.trim()) updatePayload.tips = studyTips.trim()
          const { error } = await supabase.from('studies').update(updatePayload).eq('id', existing.id)
          if (error) throw error
          setSupabaseMsg({
            type: 'ok',
            text: `Added "${title} #${nextNumber}" to Studies Admin · ${category}.`,
          })
        } else {
          const { error } = await supabase.from('studies').insert([{
            title,
            pgn_text: studyPgn,
            category,
            chapter_number: nextStudyChapterNumber,
            tips: studyTips.trim() || null,
          }])
          if (error) throw error
          setSupabaseMsg({
            type: 'ok',
            text: `Created "${title}" in Studies Admin · ${category}; position #1 is ready.`,
          })
        }
        setStudyTitleChoice(title)
        setStudyNewTitle('')
        void loadStudyTitles(studyLevel)
      } else {
        const openingName = trainingOpeningName.trim() || 'General Topics'
        const { count, error: countError } = await supabase
          .from('opening_studies')
          .select('id', { count: 'exact', head: true })
          .eq('training_type', trainingType)
          .eq('opening_name', openingName)
        if (countError) throw countError
        if (count === null) throw new Error('Could not determine the position order for this training topic.')

        const side = trainingSide === 'auto'
          ? (String(entry.fen || '').split(/\s+/)[1] === 'b' ? 'Black' : 'White')
          : trainingSide
        const payload = {
          training_type: trainingType,
          opening_name: openingName,
          line_title: entry.white,
          side,
          level: trainingLevel,
          result: entry.result || '*',
          pgn: pgnText,
          description: trainingDescription.trim(),
          tags: trainingTags.split(',').map((tag) => tag.trim()).filter(Boolean),
          order_index: count + 1,
        }
        const { error } = await supabase.from('opening_studies').insert([payload])
        if (error) throw error

        setSupabaseMsg({
          type: 'ok',
          text: `Saved "${entry.white}" to Training Admin · ${trainingType} / ${openingName}.`,
        })
      }
    } catch (err) {
      const msg = err && err.message ? err.message : String(err)
      setSupabaseMsg({ type: 'err', text: 'Supabase save failed: ' + msg })
    } finally {
      setSupabaseBusy(false)
    }
  }

  const plyCount = useMemo(() => countMainlinePlies(answer), [answer])
  const canSaveSupabase = !!(answer || '').trim()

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
                  : engineInfo.state === 'done'
                    ? engineInfo.message
                    : engineInfo.state === 'error'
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

            <SupabaseUploadBox
              categories={categories}
              categoryChoice={categoryChoice}
              onCategoryChoice={(value) => setCategoryChoice(value)}
              newCategory={newCategory}
              onNewCategoryChange={setNewCategory}
              destination={destination}
              onDestinationChange={setDestination}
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
              positionSide={String(fen || '').split(/\s+/)[1] === 'b' ? 'Black' : 'White'}
              trainingLevel={trainingLevel}
              onTrainingLevelChange={setTrainingLevel}
              trainingDescription={trainingDescription}
              onTrainingDescriptionChange={setTrainingDescription}
              trainingTags={trainingTags}
              onTrainingTagsChange={setTrainingTags}
              onSaveToSupabase={handleSupabaseSave}
              busy={supabaseBusy}
              message={supabaseMsg}
              canSave={canSaveSupabase}
              staffAuth={staffAuth}
              categoryError={categoryError}
              trainingTypesError={trainingTypesError}
              onStaffLogin={handleStaffLogin}
              onStaffLogout={handleStaffLogout}
            />
          </div>
        </main>

        <CompiledPgnPanel
          savedPuzzles={savedPuzzles}
          editingIndex={editingIndex}
          pgnOutput={pgnOutput}
          onEdit={handleEditPuzzle}
          onMove={handleMovePuzzle}
          onDelete={handleDeletePuzzle}
          onClearAll={handleClearAll}
          onCopyAll={handleCopyAll}
          onDownload={handleDownloadPgn}
          copiedAll={copiedAll}
        />
      </div>
    </div>
  )
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { formatEventStudyPgn, formatSinglePgn, formatStudyPgn } from '../lib/pgn.js'

const DEFAULT_CATEGORIES = ['Problembase', 'Mate in one', 'Mate in two', 'Mate in three']
const DEFAULT_TRAINING_TYPES = ['Openings', 'Middle game training', 'Endgame training']
const STUDY_TITLES_REFRESH_MS = 15000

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

export function useSupabaseUploader() {
  const studyTitlesRequestIdRef = useRef(0)
  const studyTitlesBusyRef = useRef(false)
  const studyLevelRef = useRef('1')

  const [categories, setCategories] = useState(DEFAULT_CATEGORIES)
  const [categoryChoice, setCategoryChoice] = useState('Mate in one')
  const [newCategory, setNewCategory] = useState('')
  const [categoryError, setCategoryError] = useState('')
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

  const clearMessage = useCallback(() => setSupabaseMsg(null), [])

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

  const loadStudyTitles = useCallback(async (level, options = {}) => {
    const silent = !!options.silent
    if (silent && studyTitlesBusyRef.current) return false
    const requestId = ++studyTitlesRequestIdRef.current
    studyTitlesBusyRef.current = true
    if (!silent) {
      setStudyTitlesLoading(true)
      setStudyTitlesError('')
    }

    try {
      const { data, error } = await supabase.rpc('portal_pdf_study_titles', { p_level: Number(level) })
      if (error) throw error
      if (requestId !== studyTitlesRequestIdRef.current) return false

      const titlesByKey = new Map()
      ;(Array.isArray(data) ? data : []).forEach((row) => {
        const title = String((row && row.title) || '').trim()
        if (!title || title.startsWith('__') || title === 'CURRICULUM_TOPIC_ORDER') return
        const key = title.toLowerCase()
        if (!titlesByKey.has(key)) titlesByKey.set(key, title)
      })

      const titles = [...titlesByKey.values()]
      setStudyTitles(titles)
      setStudyTitlesError('')
      setStudyTitleChoice((prev) => {
        if (prev === '__new__') return prev
        return titles.find((title) => title.toLowerCase() === prev.toLowerCase()) || ''
      })
      return true
    } catch (error) {
      if (requestId !== studyTitlesRequestIdRef.current) return false
      if (silent) {
        console.warn('Could not refresh study titles from Supabase', error)
        return false
      }
      console.error('Could not load study titles', error)
      setStudyTitles([])
      setStudyTitleChoice('')
      setStudyTitlesError(error.message || 'Unable to load study titles.')
      return false
    } finally {
      if (requestId === studyTitlesRequestIdRef.current) {
        studyTitlesBusyRef.current = false
        if (!silent) setStudyTitlesLoading(false)
      }
    }
  }, [])

  const refreshDestinationData = useCallback((dest, level = studyLevelRef.current) => {
    if (dest === 'puzzles') return loadCategories()
    if (dest === 'training') return loadTrainingTypes()
    return loadStudyTitles(level)
  }, [loadCategories, loadTrainingTypes, loadStudyTitles])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadCategories()
      void loadTrainingTypes()
      void loadStudyTitles(studyLevelRef.current)
    }, 0)

    // Keep study chapter titles live: refresh on focus/visibility and poll Supabase
    // while visible so titles added anywhere (portal, SQL editor, another tab) appear here.
    const refreshStudyTitles = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      void loadStudyTitles(studyLevelRef.current, { silent: true })
    }
    const pollTimer = window.setInterval(refreshStudyTitles, STUDY_TITLES_REFRESH_MS)
    window.addEventListener('focus', refreshStudyTitles)
    document.addEventListener('visibilitychange', refreshStudyTitles)

    return () => {
      window.clearTimeout(timer)
      window.clearInterval(pollTimer)
      window.removeEventListener('focus', refreshStudyTitles)
      document.removeEventListener('visibilitychange', refreshStudyTitles)
      studyTitlesRequestIdRef.current += 1
    }
  }, [loadCategories, loadStudyTitles, loadTrainingTypes])

  const handleDestinationChange = useCallback((value) => {
    setDestination(value)
    setSupabaseMsg(null)
    void refreshDestinationData(value)
  }, [refreshDestinationData])

  const handleStudyLevelChange = useCallback((value) => {
    studyLevelRef.current = value
    setStudyLevel(value)
    setStudyTitleChoice('')
    setStudyNewTitle('')
    void loadStudyTitles(value)
  }, [loadStudyTitles])

  const createStudyTitle = useCallback(async (rawTitle) => {
    const title = String(rawTitle || '').replace(/\s+/g, ' ').trim()
    if (!title) throw new Error('Enter a name for the new chapter first.')

    const level = Number(studyLevelRef.current) || 1
    const { data, error } = await supabase.rpc('portal_pdf_create_study_title', {
      p_level: level,
      p_title: title,
    })
    if (error) throw error

    const savedTitle = String((data && data.title) || title).replace(/\s+/g, ' ').trim() || title
    setStudyNewTitle('')
    await loadStudyTitles(level)
    setStudyTitleChoice(savedTitle)

    return {
      action: (data && data.action) || 'created',
      title: savedTitle,
      level: Number((data && data.level) || level),
      chapterNumber: data && data.chapter_number != null ? Number(data.chapter_number) : null,
    }
  }, [loadStudyTitles])

  const uploadEntries = useCallback(async (inputEntries) => {
    setSupabaseMsg(null)
    const entries = (Array.isArray(inputEntries) ? inputEntries : []).filter((entry) => (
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
  }, [
    categoryChoice,
    destination,
    loadCategories,
    loadStudyTitles,
    loadTrainingTypes,
    newCategory,
    studyLevel,
    studyNewTitle,
    studyTitleChoice,
    studyTips,
    studyTitles,
    studyTitlesError,
    studyTitlesLoading,
    trainingDescription,
    trainingLevel,
    trainingOpeningName,
    trainingSide,
    trainingTags,
    trainingType,
  ])

  // Bulk import (Lichess page): every group is saved as its own study title, positions keep their own [Event] names.
  const uploadStudyGroups = useCallback(async (inputGroups) => {
    setSupabaseMsg(null)
    const groups = (Array.isArray(inputGroups) ? inputGroups : [])
      .map((group) => ({
        title: String((group && group.title) || '').replace(/\s+/g, ' ').trim(),
        entries: (Array.isArray(group && group.entries) ? group.entries : []).filter((entry) => (
          entry && String(entry.moves || '').trim() && String(entry.fen || '').trim() && !String(entry.fen).startsWith('8/8/8/8/8/8/8/8')
        )),
      }))
      .filter((group) => group.title && group.entries.length)
    if (!groups.length) {
      setSupabaseMsg({ type: 'warn', text: 'No imported studies to upload. Import a Lichess study first.' })
      return
    }

    const totalPositions = groups.reduce((sum, group) => sum + group.entries.length, 0)
    setSupabaseBusy(true)
    try {
      if (studyTitlesLoading) throw new Error('Wait for the study titles to finish loading.')
      if (studyTitlesError) throw new Error(studyTitlesError)
      const levelNumber = Number(studyLevel)
      const category = `Studies/Level ${studyLevel}`
      const savedGroups = []
      const failedGroups = []
      for (const group of groups) {
        try {
          const pgn = formatEventStudyPgn(group.entries)
          const { data: saved, error } = await supabase.rpc('portal_pdf_save_study', {
            p_level: levelNumber,
            p_title: group.title,
            p_pgn: pgn,
            p_tips: studyTips.trim() || null,
          })
          if (error) throw error
          savedGroups.push({
            title: group.title,
            action: (saved && saved.action) || 'created',
            count: Number(saved && saved.count) || group.entries.length,
            chapterNumber: saved && saved.chapter_number != null ? Number(saved.chapter_number) : null,
          })
        } catch (groupError) {
          failedGroups.push({ title: group.title, message: (groupError && groupError.message) || String(groupError) })
        }
      }

      await loadStudyTitles(studyLevel)
      let livePositions = 0
      for (const saved of savedGroups) {
        try {
          const { data: liveData, error: liveError } = await supabase.rpc('portal_pdf_study_target', {
            p_level: levelNumber,
            p_title: saved.title,
          })
          if (liveError) throw liveError
          const liveRow = Array.isArray(liveData) ? liveData[0] : liveData
          if (liveRow && typeof liveRow.pgn_text === 'string') {
            livePositions += (liveRow.pgn_text.match(/\[FEN "/g) || []).length
          }
        } catch (liveError) {
          console.warn('Could not re-read the study after upload', liveError)
        }
      }

      if (savedGroups.length) {
        const parts = savedGroups.map((saved) => (saved.action === 'appended'
          ? `"${saved.title}" appended with ${saved.count} position${saved.count === 1 ? '' : 's'}`
          : `"${saved.title}" created with ${saved.count} position${saved.count === 1 ? '' : 's'}${saved.chapterNumber ? ` (chapter ${saved.chapterNumber})` : ''}`))
        const liveText = livePositions > 0 ? ` Live studies in Supabase now hold ${livePositions} position${livePositions === 1 ? '' : 's'}.` : ''
        const failedText = failedGroups.length ? ` Failed: ${failedGroups.map((failed) => `"${failed.title}" — ${failed.message}`).join('; ')}` : ''
        setSupabaseMsg({
          type: failedGroups.length ? 'warn' : 'ok',
          text: `Uploaded ${savedGroups.length} stud${savedGroups.length === 1 ? 'y' : 'ies'} (${totalPositions} position${totalPositions === 1 ? '' : 's'}) to Studies Admin · ${category}: ${parts.join('; ')}.${liveText}${failedText}`,
        })
      } else {
        setSupabaseMsg({ type: 'err', text: `Supabase upload failed: ${failedGroups.map((failed) => `"${failed.title}" — ${failed.message}`).join('; ')}` })
      }
    } catch (err) {
      const msg = err && err.message ? err.message : String(err)
      setSupabaseMsg({ type: 'err', text: 'Supabase upload failed: ' + msg })
    } finally {
      setSupabaseBusy(false)
    }
  }, [loadStudyTitles, studyLevel, studyTitlesError, studyTitlesLoading, studyTips])

  const boxProps = useMemo(() => ({
    categories,
    categoryChoice,
    onCategoryChoice: setCategoryChoice,
    newCategory,
    onNewCategoryChange: setNewCategory,
    destination,
    onDestinationChange: handleDestinationChange,
    studyLevel,
    onStudyLevelChange: handleStudyLevelChange,
    studyTitles,
    studyTitleChoice,
    onStudyTitleChoiceChange: setStudyTitleChoice,
    studyNewTitle,
    onStudyNewTitleChange: setStudyNewTitle,
    studyTitlesLoading,
    studyTitlesError,
    studyTips,
    onStudyTipsChange: setStudyTips,
    trainingTypes,
    trainingType,
    onTrainingTypeChange: setTrainingType,
    trainingOpeningName,
    onTrainingOpeningNameChange: setTrainingOpeningName,
    trainingSide,
    onTrainingSideChange: setTrainingSide,
    trainingLevel,
    onTrainingLevelChange: setTrainingLevel,
    trainingDescription,
    onTrainingDescriptionChange: setTrainingDescription,
    trainingTags,
    onTrainingTagsChange: setTrainingTags,
    categoryError,
    trainingTypesError,
  }), [
    categories,
    categoryChoice,
    newCategory,
    destination,
    handleDestinationChange,
    studyLevel,
    handleStudyLevelChange,
    studyTitles,
    studyTitleChoice,
    studyNewTitle,
    studyTitlesLoading,
    studyTitlesError,
    studyTips,
    trainingTypes,
    trainingType,
    trainingOpeningName,
    trainingSide,
    trainingLevel,
    trainingDescription,
    trainingTags,
    categoryError,
    trainingTypesError,
  ])

  return {
    boxProps,
    busy: supabaseBusy,
    message: supabaseMsg,
    uploadEntries,
    uploadStudyGroups,
    clearMessage,
    createStudyTitle,
  }
}

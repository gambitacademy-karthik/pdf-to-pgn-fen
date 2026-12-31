import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import SupabaseUploadBox from './components/SupabaseUploadBox.jsx'
import { useSupabaseUploader } from './hooks/useSupabaseUploader.js'
import { COACH_PORTAL_URL } from './lib/links.js'
import { downloadTextFile } from './lib/pgn.js'
import {
  comparePgnFiles,
  compilePgnFiles,
  formatCompiledPgn,
  getPgnFilePath,
  isSupportedPgnFile,
} from './lib/pgnCompiler.js'

const DEFAULT_CHAPTER_NAME = 'Knight fork or Double Attack'
const CHAPTER_LEVELS = ['1', '2', '3']

export default function PgnCompilerApp() {
  const [files, setFiles] = useState([])
  const [chapterName, setChapterName] = useState(DEFAULT_CHAPTER_NAME)
  const [outputFileName, setOutputFileName] = useState(`${DEFAULT_CHAPTER_NAME}.pgn`)
  const [titleMode, setTitleMode] = useState('custom')
  const [stripVariations, setStripVariations] = useState(true)
  const [addTerminator, setAddTerminator] = useState(true)
  const [includePlyCount, setIncludePlyCount] = useState(true)
  const [dragOver, setDragOver] = useState(false)
  const [loading, setLoading] = useState(false)
  const [status, setStatus] = useState(null)
  const [copied, setCopied] = useState(false)
  const [addingChapter, setAddingChapter] = useState(false)
  const [newChapterName, setNewChapterName] = useState('')
  const [chapterBusy, setChapterBusy] = useState(false)
  const [chapterNotice, setChapterNotice] = useState(null)

  const folderInputRef = useRef(null)
  const fileInputRef = useRef(null)
  const fileIdsRef = useRef(new Set())
  const uploader = useSupabaseUploader()
  const clearUploadMessage = uploader.clearMessage
  const { createStudyTitle } = uploader
  const {
    studyLevel,
    onStudyLevelChange,
    studyTitles,
    studyTitlesLoading,
    studyTitlesError,
    onStudyTitleChoiceChange,
    onStudyNewTitleChange,
  } = uploader.boxProps

  useEffect(() => {
    const input = folderInputRef.current
    if (!input) return
    input.setAttribute('webkitdirectory', '')
    input.setAttribute('directory', '')
  }, [])

  const compilerOptions = useMemo(() => ({
    titleMode,
    chapterName,
    stripVariations,
    addTerminator,
    includePlyCount,
  }), [titleMode, chapterName, stripVariations, addTerminator, includePlyCount])

  const { entries, errors } = useMemo(() => compilePgnFiles(files, compilerOptions), [files, compilerOptions])
  const compiledPgn = useMemo(() => formatCompiledPgn(entries), [entries])
  const chapterSelectValue = useMemo(() => {
    const wanted = chapterName.trim().toLowerCase()
    if (!wanted) return ''
    return studyTitles.find((title) => title.toLowerCase() === wanted) || ''
  }, [chapterName, studyTitles])

  useEffect(() => {
    clearUploadMessage()
  }, [files, compilerOptions, clearUploadMessage])

  const fileStats = useMemo(() => {
    const stats = new Map()
    files.forEach((file) => stats.set(file.id, { games: 0, errors: [], fen: '' }))
    entries.forEach((entry) => {
      const current = stats.get(entry.sourceId)
      if (!current) return
      current.games += 1
      if (!current.fen) current.fen = entry.fen
    })
    errors.forEach((error) => {
      const current = stats.get(error.fileId)
      if (current) current.errors.push(error.message)
    })
    return stats
  }, [files, entries, errors])

  const addFiles = useCallback(async (incomingFiles) => {
    if (loading) return
    const allFiles = Array.from(incomingFiles || [])
    if (!allFiles.length) return

    const supported = allFiles.filter(isSupportedPgnFile)
    const skippedCount = allFiles.length - supported.length
    if (!supported.length) {
      setStatus({ type: 'warn', text: 'No .pgn or .txt files were found in that selection.' })
      return
    }

    setLoading(true)
    setStatus({ type: 'info', text: `Reading ${supported.length} file${supported.length === 1 ? '' : 's'}…` })

    const loaded = []
    const readErrors = []
    for (const file of supported) {
      const path = getPgnFilePath(file)
      const id = `${path}|${file.size}|${file.lastModified}`
      try {
        const rawText = await file.text()
        loaded.push({ id, name: file.name, path, size: file.size, lastModified: file.lastModified, rawText })
      } catch {
        readErrors.push(path)
      }
    }

    const fresh = loaded.filter((file) => !fileIdsRef.current.has(file.id))
    const duplicateCount = loaded.length - fresh.length
    fresh.forEach((file) => fileIdsRef.current.add(file.id))
    if (fresh.length) {
      setFiles((previous) => [...previous, ...fresh].sort(comparePgnFiles))
    }

    const parts = [`Loaded ${fresh.length} file${fresh.length === 1 ? '' : 's'}`]
    if (duplicateCount) parts.push(`${duplicateCount} already in the queue`)
    if (skippedCount) parts.push(`${skippedCount} unsupported skipped`)
    if (readErrors.length) parts.push(`${readErrors.length} could not be read`)

    setStatus({
      type: readErrors.length || (!fresh.length && !duplicateCount) ? 'err' : 'ok',
      text: `${parts.join(' · ')}.`,
    })
    setLoading(false)
  }, [loading])

  const handleInputChange = (event) => {
    const selected = Array.from(event.target.files || [])
    event.target.value = ''
    void addFiles(selected)
  }

  const handleDrop = (event) => {
    event.preventDefault()
    event.stopPropagation()
    setDragOver(false)
    if (event.dataTransfer && event.dataTransfer.files.length) void addFiles(event.dataTransfer.files)
  }

  const handleDragOver = (event) => {
    event.preventDefault()
    event.stopPropagation()
    if (!dragOver) setDragOver(true)
  }

  const handleDragLeave = (event) => {
    event.preventDefault()
    event.stopPropagation()
    setDragOver(false)
  }

  const handleClearAll = () => {
    fileIdsRef.current.clear()
    setFiles([])
    if (fileInputRef.current) fileInputRef.current.value = ''
    if (folderInputRef.current) folderInputRef.current.value = ''
    setStatus(null)
    setCopied(false)
  }

  const handleRemoveFile = (id) => {
    fileIdsRef.current.delete(id)
    setFiles((previous) => previous.filter((file) => file.id !== id))
  }

  const handleNaturalSort = () => {
    if (!files.length) return
    setFiles((previous) => [...previous].sort(comparePgnFiles))
    setStatus({ type: 'ok', text: 'Files sorted naturally (1, 2, 3…).' })
  }

  const handleChapterNameChange = (value) => {
    setChapterName(value)
    if (value.trim()) setOutputFileName(`${value.trim()}.pgn`)
  }

  const handleChapterSelect = (value) => {
    if (value === '__new__') {
      setAddingChapter(true)
      setNewChapterName('')
      setChapterNotice(null)
      return
    }
    setAddingChapter(false)
    setNewChapterName('')
    setChapterNotice(null)
    if (!value) return
    setChapterName(value)
    setOutputFileName(`${value}.pgn`)
    onStudyTitleChoiceChange(value)
    onStudyNewTitleChange('')
  }

  const handleChapterLevelChange = (value) => {
    setAddingChapter(false)
    setNewChapterName('')
    setChapterNotice(null)
    onStudyLevelChange(value)
  }

  const handleCancelNewChapter = () => {
    setAddingChapter(false)
    setNewChapterName('')
    setChapterNotice(null)
  }

  const handleCreateChapter = async (event) => {
    event.preventDefault()
    if (chapterBusy) return
    if (!newChapterName.trim()) {
      setChapterNotice({ type: 'warn', text: 'Type the new chapter / title name first.' })
      return
    }
    setChapterBusy(true)
    setChapterNotice(null)
    try {
      const result = await createStudyTitle(newChapterName)
      setChapterName(result.title)
      setOutputFileName(`${result.title}.pgn`)
      setAddingChapter(false)
      setNewChapterName('')
      const levelLabel = `Studies/Level ${result.level}`
      setChapterNotice({
        type: 'ok',
        text: result.action === 'exists'
          ? `"${result.title}" already exists in ${levelLabel} — selected it live from Supabase.`
          : `Created "${result.title}" in ${levelLabel}${result.chapterNumber ? ` (chapter #${result.chapterNumber})` : ''} — synced live with Supabase.`,
      })
    } catch (error) {
      setChapterNotice({
        type: 'err',
        text: `Could not create chapter in Supabase: ${(error && error.message) || error}`,
      })
    } finally {
      setChapterBusy(false)
    }
  }

  const handleCopy = async () => {
    if (!compiledPgn.trim()) {
      setStatus({ type: 'warn', text: 'Load at least one PGN or TXT file first.' })
      return
    }
    try {
      await navigator.clipboard.writeText(compiledPgn)
      setCopied(true)
      setTimeout(() => setCopied(false), 1200)
      setStatus({ type: 'ok', text: 'Compiled PGN copied to the clipboard.' })
    } catch {
      setStatus({ type: 'warn', text: 'Could not access the clipboard. Select the preview text and copy it manually.' })
    }
  }

  const handleDownload = () => {
    if (!compiledPgn.trim()) {
      setStatus({ type: 'warn', text: 'Load at least one PGN or TXT file first.' })
      return
    }
    let filename = outputFileName.trim() || `${chapterName.trim() || 'Compiled_PGNs'}.pgn`
    if (!/\.pgn$/i.test(filename)) filename += '.pgn'
    downloadTextFile(filename, compiledPgn, 'application/x-chess-pgn;charset=utf-8')
    setStatus({ type: 'ok', text: `Downloaded: ${filename}` })
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-logo" aria-hidden="true">♟️</span>
          <div className="brand-text">
            <span className="brand-title">Gambit · PGN Compiler &amp; Supabase Uploader</span>
            <span className="brand-badge">Folder &amp; File Import • PDF-to-FEN Format • Clean PGN Export</span>
          </div>
        </div>
        <div className="compiler-top-actions">
          <span className="brand-badge">{files.length} File{files.length === 1 ? '' : 's'} Loaded</span>
          <span className="brand-badge count-badge">{entries.length} Game{entries.length === 1 ? '' : 's'}</span>
          <button className="btn btn-sm btn-danger" type="button" onClick={handleClearAll} disabled={!files.length}>
            Clear All
          </button>
          <a className="btn" href={COACH_PORTAL_URL}>← Coach Portal</a>
          <a className="btn" href={`${import.meta.env.BASE_URL}import-studies.html`}>Lichess Import</a>
          <a className="btn" href={import.meta.env.BASE_URL}>← PDF → FEN</a>
        </div>
      </header>

      <div className="page-wrap">
        <main className="compiler-main">
          <div className="compiler-col">
            <section className="card">
              <div
                className={`dropzone compiler-dropzone ${dragOver ? 'dragover' : ''}`}
                role="button"
                tabIndex={0}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    fileInputRef.current?.click()
                  }
                }}
                onDragEnter={handleDragOver}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
              >
                <input
                  ref={folderInputRef}
                  type="file"
                  multiple
                  accept=".pgn,.txt"
                  hidden
                  onChange={handleInputChange}
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pgn,.txt,text/plain,application/x-chess-pgn"
                  hidden
                  onChange={handleInputChange}
                />
                <div className="compiler-drop-icon" aria-hidden="true">📂</div>
                <strong>Choose a Folder or Drop PGN / TXT Files</strong>
                <span>Folder import loads every <b>.pgn</b> and <b>.txt</b> file inside it, including subfolders.</span>
                <div className="compiler-pick-row">
                  <button
                    className="btn btn-primary compiler-pick-btn"
                    type="button"
                    disabled={loading}
                    onClick={(event) => {
                      event.stopPropagation()
                      folderInputRef.current?.click()
                    }}
                  >
                    Choose Folder
                  </button>
                  <button
                    className="btn compiler-pick-btn"
                    type="button"
                    disabled={loading}
                    onClick={(event) => {
                      event.stopPropagation()
                      fileInputRef.current?.click()
                    }}
                  >
                    Browse Files
                  </button>
                </div>
                <small>Multiple games inside one file are supported. Files are sorted naturally (1, 2, 3…).</small>
              </div>
              {status && (
                <div style={{ padding: '0 14px 14px' }}>
                  <div className={`inline-notice ${status.type || 'info'}`} role="status">{status.text}</div>
                </div>
              )}
            </section>

            <section className="card">
              <div className="card-header">
                <h2 className="card-title">
                  Loaded Files Queue
                  <span className="brand-badge count-badge">{files.length}</span>
                </h2>
                <div className="compiler-queue-actions">
                  <button
                    className="btn btn-sm"
                    type="button"
                    onClick={handleNaturalSort}
                    disabled={!files.length}
                  >
                    ↓ Natural Sort (1, 2, 3…)
                  </button>
                  <button
                    className="btn btn-sm btn-danger"
                    type="button"
                    onClick={handleClearAll}
                    disabled={!files.length}
                    title="Remove all loaded PGN files from the Loaded Files Queue"
                  >
                    Clear All
                  </button>
                </div>
              </div>
              <div className="compiler-queue-body">
                <div className="compiler-queue-list">
                  {!files.length && (
                    <div className="compiler-queue-empty">
                      No files loaded yet. Use <b>Choose Folder</b> or <b>Browse Files</b> to load PGN/TXT files.
                    </div>
                  )}
                  {files.map((file, index) => {
                    const stat = fileStats.get(file.id) || { games: 0, errors: [], fen: '' }
                    return (
                      <div className="compiler-file-item" key={file.id}>
                        <span className="compiler-file-index">{index + 1}</span>
                        <div className="compiler-file-main">
                          <div className="compiler-file-top">
                            <span className="compiler-file-path" title={file.path}>{file.path}</span>
                            <span className="brand-badge count-badge">
                              {stat.games} game{stat.games === 1 ? '' : 's'}
                            </span>
                          </div>
                          <div className="compiler-file-meta" title={stat.fen || file.path}>
                            {stat.fen || (stat.games ? 'FEN added' : 'No playable PGN moves')}
                          </div>
                          {stat.errors.length > 0 && (
                            <div className="compiler-file-warning">{stat.errors.join(' ')}</div>
                          )}
                        </div>
                        <button
                          className="btn btn-sm btn-danger compiler-file-remove"
                          type="button"
                          title={`Remove ${file.path}`}
                          aria-label={`Remove ${file.path}`}
                          onClick={() => handleRemoveFile(file.id)}
                        >
                          ×
                        </button>
                      </div>
                    )
                  })}
                </div>
              </div>
            </section>
          </div>

          <div className="compiler-col">
            <section className="card">
              <div className="card-header">
                <h2 className="card-title">
                  Chapter &amp; PDF-to-FEN Formatting
                </h2>
              </div>
              <div className="compiler-settings-body">
                <div className="compiler-field-grid">
                  <div className="field-group">
                    <label className="field-label" htmlFor="compilerTitleMode">Event Title Format</label>
                    <select
                      className="to-play-select"
                      id="compilerTitleMode"
                      value={titleMode}
                      onChange={(event) => setTitleMode(event.target.value)}
                    >
                      <option value="custom">Sequential Title (Chapter #1, #2…)</option>
                      <option value="original">Keep Original [Event] Tag</option>
                      <option value="filename">Use File Name as Title</option>
                    </select>
                  </div>
                  <div className="field-group">
                    <label className="field-label" htmlFor="compilerOutputName">Output File Name (Keeps Spaces)</label>
                    <input
                      className="text-input"
                      id="compilerOutputName"
                      type="text"
                      value={outputFileName}
                      onChange={(event) => setOutputFileName(event.target.value)}
                    />
                  </div>
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="compilerChapterName">Chapter Name</label>
                  <div className="compiler-chapter-row">
                    <input
                      className="text-input"
                      id="compilerChapterName"
                      type="text"
                      value={chapterName}
                      onChange={(event) => handleChapterNameChange(event.target.value)}
                    />
                    <select
                      className="to-play-select compiler-level-select"
                      aria-label="Study level for chapters"
                      title="Study level — chapter titles load live from Supabase for this level"
                      value={studyLevel}
                      onChange={(event) => handleChapterLevelChange(event.target.value)}
                    >
                      {CHAPTER_LEVELS.map((level) => (
                        <option key={level} value={level}>Level {level}</option>
                      ))}
                    </select>
                    <select
                      className="to-play-select compiler-chapter-select"
                      aria-label="Select standard chapter"
                      value={addingChapter ? '__new__' : chapterSelectValue}
                      onChange={(event) => handleChapterSelect(event.target.value)}
                    >
                      <option value="">
                        {studyTitlesLoading
                          ? 'Loading chapters from Supabase…'
                          : studyTitles.length
                            ? '⚡ Select Standard Chapter…'
                            : 'No chapters at this level yet'}
                      </option>
                      {studyTitles.map((title) => (
                        <option key={title} value={title}>{title}</option>
                      ))}
                      <option value="__new__">+ Add a new chapter / title…</option>
                    </select>
                  </div>

                  {addingChapter && (
                    <form className="compiler-new-chapter" onSubmit={handleCreateChapter}>
                      <input
                        className="text-input"
                        id="compilerNewChapterName"
                        type="text"
                        autoFocus
                        disabled={chapterBusy}
                        aria-label="New chapter / title name"
                        placeholder={`New chapter / title for Studies/Level ${studyLevel}`}
                        value={newChapterName}
                        onChange={(event) => setNewChapterName(event.target.value)}
                      />
                      <button
                        className="btn btn-primary btn-sm"
                        type="submit"
                        disabled={chapterBusy || !newChapterName.trim()}
                      >
                        {chapterBusy ? 'Adding…' : '+ Add Title'}
                      </button>
                      <button
                        className="btn btn-sm"
                        type="button"
                        disabled={chapterBusy}
                        onClick={handleCancelNewChapter}
                      >
                        Cancel
                      </button>
                    </form>
                  )}

                  {studyTitlesError && (
                    <div className="inline-notice warn" role="status">
                      Could not load chapters live from Supabase: {studyTitlesError}
                    </div>
                  )}
                  {chapterNotice && (
                    <div className={`inline-notice ${chapterNotice.type || 'info'}`} role="status">
                      {chapterNotice.text}
                    </div>
                  )}
                  <div className="field-hint">
                    {studyTitlesLoading
                      ? `Loading chapter titles live from Supabase · Studies/Level ${studyLevel}…`
                      : `${studyTitles.length} chapter title${studyTitles.length === 1 ? '' : 's'} loaded live from Supabase · Studies/Level ${studyLevel}. New chapters are created in Supabase immediately and appear here in real time.`}
                  </div>
                </div>

                <div className="compiler-checks">
                  <label className="check-label">
                    <input
                      type="checkbox"
                      checked={stripVariations}
                      onChange={(event) => setStripVariations(event.target.checked)}
                    />
                    <span><strong>Strip Sub-Variations:</strong> removes <code>(…)</code></span>
                  </label>
                  <label className="check-label">
                    <input
                      type="checkbox"
                      checked={addTerminator}
                      onChange={(event) => setAddTerminator(event.target.checked)}
                    />
                    <span><strong>Standard Terminator:</strong> ends moves with Result or <code>*</code></span>
                  </label>
                  <label className="check-label">
                    <input
                      type="checkbox"
                      checked={includePlyCount}
                      onChange={(event) => setIncludePlyCount(event.target.checked)}
                    />
                    <span><strong>Include <code>[PlyCount]</code></strong></span>
                  </label>
                </div>

                <div className="compiler-format-note">
                  Output uses the same PDF-to-FEN tag order and defaults: <strong>Event, Site, Date, Round, White, Black, Result, PlyCount, Setup, FEN</strong>. <code>[SetUp]</code> is normalized to <code>[Setup]</code>, comments and annotations are cleaned, and a missing FEN uses the standard starting position. Extra non-portal tags such as ECO are omitted.
                </div>
              </div>
            </section>

            <section className="card">
              <div className="card-header">
                <h2 className="card-title">
                  Compiled PGN Preview
                  <span className="brand-badge count-badge">
                    {entries.length} Game{entries.length === 1 ? '' : 's'} · PDF-to-FEN Format
                  </span>
                </h2>
              </div>
              <div className="compiler-preview-body">
                <textarea
                  className="pgn-output compiler-preview"
                  readOnly
                  value={compiledPgn}
                  placeholder="Clean compiled PGN will appear here after you load PGN or TXT files…"
                  aria-label="Compiled PGN preview"
                />
                <div className="compiler-preview-actions">
                  <button
                    className="btn"
                    type="button"
                    onClick={handleCopy}
                    disabled={!entries.length}
                  >
                    {copied ? 'Copied!' : 'Copy to Clipboard'}
                  </button>
                  <button
                    className="btn btn-primary"
                    type="button"
                    onClick={handleDownload}
                    disabled={!entries.length}
                  >
                    Download Clean PGN File
                  </button>
                </div>
              </div>
            </section>
          </div>
        </main>

        <SupabaseUploadBox
          {...uploader.boxProps}
          onUploadAll={() => uploader.uploadEntries(entries)}
          busy={uploader.busy}
          message={uploader.message}
          puzzleCount={entries.length}
        />
      </div>
    </div>
  )
}

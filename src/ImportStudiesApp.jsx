import { useCallback, useEffect, useMemo, useState } from 'react'
import LichessImportModal from './components/LichessImportModal.jsx'
import SupabaseUploadBox from './components/SupabaseUploadBox.jsx'
import { useSupabaseUploader } from './hooks/useSupabaseUploader.js'
import { COACH_PORTAL_URL } from './lib/links.js'
import { downloadTextFile, formatEventStudyPgn, sanitizeFileBase } from './lib/pgn.js'

export default function ImportStudiesApp() {
  const [modalOpen, setModalOpen] = useState(() => new URLSearchParams(window.location.search).get('lichess') === 'connected')
  const [studies, setStudies] = useState([])
  const [copied, setCopied] = useState(false)
  const uploader = useSupabaseUploader()

  const existingIds = useMemo(() => studies.map((study) => study.id).filter(Boolean), [studies])
  const entryCount = useMemo(() => studies.reduce((sum, study) => sum + study.entries.length, 0), [studies])
  const skippedCount = useMemo(() => studies.reduce((sum, study) => sum + study.skipped.length, 0), [studies])
  const compiledPgn = useMemo(
    () => studies.map((study) => formatEventStudyPgn(study.entries)).join('\n\n'),
    [studies],
  )

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('lichess') !== 'connected') return
    params.delete('lichess')
    const query = params.toString()
    window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`)
  }, [])

  useEffect(() => {
    if (!copied) return undefined
    const timer = window.setTimeout(() => setCopied(false), 1800)
    return () => window.clearTimeout(timer)
  }, [copied])

  const handleImported = useCallback((study) => {
    setStudies((previous) => [...previous.filter((item) => item.id !== study.id), study])
  }, [])

  const handleRemove = useCallback((id) => {
    setStudies((previous) => previous.filter((item) => item.id !== id))
  }, [])

  const handleClearAll = useCallback(() => {
    setStudies([])
    uploader.clearMessage()
  }, [uploader])

  const handleCopy = useCallback(async () => {
    if (!compiledPgn) return
    try {
      await navigator.clipboard.writeText(compiledPgn)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }, [compiledPgn])

  const handleDownload = useCallback(() => {
    if (!compiledPgn) return
    const filename = studies.length === 1
      ? `${sanitizeFileBase(studies[0].name)}-lichess-study.pgn`
      : 'lichess-studies.pgn'
    downloadTextFile(filename, `${compiledPgn}\n`)
  }, [compiledPgn, studies])

  const handleUploadAll = useCallback(() => {
    const { destination, studyTitleChoice, studyNewTitle } = uploader.boxProps
    const entries = studies.flatMap((study) => study.entries)
    if (destination === 'studies') {
      const title = studyTitleChoice === '__new__' ? studyNewTitle.trim() : studyTitleChoice.trim()
      return uploader.uploadStudyGroups([{ title, entries }])
    }
    return uploader.uploadEntries(entries)
  }, [studies, uploader])

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-logo" aria-hidden="true">♞</span>
          <div className="brand-text">
            <span className="brand-title">Gambit · Lichess Import &amp; Supabase Uploader</span>
            <span className="brand-badge">Study Link / Username • Full Movetext • Studies Admin Upload</span>
          </div>
        </div>
        <div className="compiler-top-actions">
          <span className="brand-badge">{studies.length} Stud{studies.length === 1 ? 'y' : 'ies'} Imported</span>
          <span className="brand-badge count-badge">{entryCount} Position{entryCount === 1 ? '' : 's'}</span>
          <button className="btn btn-sm btn-danger" disabled={!studies.length} onClick={handleClearAll} type="button">
            Clear All
          </button>
          <a className="btn" href={`${import.meta.env.BASE_URL}pgn-compiler.html`}>PGN Compiler</a>
          <a className="btn" href={import.meta.env.BASE_URL}>← PDF → FEN</a>
          <a className="btn" href={COACH_PORTAL_URL}>← Coach Portal</a>
        </div>
      </header>

      <div className="page-wrap">
        <main className="compiler-main">
          <div className="compiler-col">
            <section className="card">
              <div className="card-header">
                <h2 className="card-title">
                  <span>Import Studies from Lichess</span>
                  <span className="brand-badge">Bulk Import</span>
                </h2>
              </div>
              <div className="compiler-settings-body">
                <button className="btn btn-primary lichess-open-btn" onClick={() => setModalOpen(true)} type="button">
                  <span aria-hidden="true">♞</span> Import from Lichess
                </button>
                <div className="compiler-format-note">
                  Paste a study link (<code>lichess.org/study/…</code>) to import that study, or type a Lichess username / <code>@user</code> /
                  profile link to pick from that user&apos;s public studies. <strong>Connect Lichess</strong> adds private and unlisted studies of your
                  connected account. Every chapter becomes one position: the <strong>chapter name</strong> is kept as the position name, and the
                  <strong> full movetext</strong> (comments and variations) is preserved. Chapters with no moves, such as intro pages, are skipped.
                </div>
              </div>
            </section>

            <section className="card">
              <div className="card-header">
                <h2 className="card-title">
                  <span>Imported Studies Queue</span>
                  <span className="brand-badge count-badge">{studies.length} Stud{studies.length === 1 ? 'y' : 'ies'} · {entryCount} Position{entryCount === 1 ? '' : 's'}</span>
                </h2>
                <div className="compiler-queue-actions">
                  <button className="btn btn-sm btn-danger" disabled={!studies.length} onClick={handleClearAll} type="button">
                    Clear All
                  </button>
                </div>
              </div>
              <div className="compiler-queue-body">
                <div className="compiler-queue-list">
                  {studies.length === 0 && (
                    <div className="compiler-queue-empty">
                      No studies imported yet. Press <strong>Import from Lichess</strong> to add studies.
                    </div>
                  )}
                  {studies.map((study, index) => (
                    <div className="compiler-file-item lichess-queue-item" key={study.id || index}>
                      <span className="compiler-file-index">{index + 1}</span>
                      <div className="compiler-file-main">
                        <div className="compiler-file-top">
                          <span className="compiler-file-path">{study.name}</span>
                          {study.author && <span className="lichess-list-badge">@{study.author}</span>}
                        </div>
                        <div className="compiler-file-meta">
                          {study.entries.length} position{study.entries.length === 1 ? '' : 's'} ·{' '}
                          {study.totalChapters} chapter{study.totalChapters === 1 ? '' : 's'}
                          {study.id ? ` · lichess.org/study/${study.id}` : ''}
                        </div>
                        {study.skipped.length > 0 && (
                          <div className="compiler-file-warning">
                            {study.skipped.length} skipped: {study.skipped.map((item) => item.chapterName).join(', ')}
                          </div>
                        )}
                        {study.entries.length === 0 && (
                          <div className="compiler-file-warning">No importable positions — this study has no chapter with moves.</div>
                        )}
                      </div>
                      <button
                        aria-label={`Remove ${study.name}`}
                        className="btn btn-sm btn-danger compiler-file-remove"
                        onClick={() => handleRemove(study.id)}
                        title="Remove study"
                        type="button"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
                {skippedCount > 0 && (
                  <div className="field-hint">
                    {skippedCount} chapter{skippedCount === 1 ? '' : 's'} skipped because {skippedCount === 1 ? 'it has' : 'they have'} no moves — the Student portal would not show {skippedCount === 1 ? 'it' : 'them'}.
                  </div>
                )}
              </div>
            </section>
          </div>

          <div className="compiler-col">
            <section className="card">
              <div className="card-header">
                <h2 className="card-title">
                  <span>Compiled Study PGN</span>
                  <span className="brand-badge count-badge">{entryCount} Position{entryCount === 1 ? '' : 's'}</span>
                </h2>
              </div>
              <div className="compiler-preview-body">
                <textarea
                  aria-label="Compiled study PGN preview"
                  className="pgn-output compiler-preview"
                  placeholder="Compiled study PGN will appear here after you import a study from Lichess…"
                  readOnly
                  value={compiledPgn}
                />
                <div className="compiler-preview-actions">
                  <button className="btn" disabled={!entryCount} onClick={handleCopy} type="button">
                    {copied ? 'Copied!' : 'Copy to Clipboard'}
                  </button>
                  <button className="btn btn-primary" disabled={!entryCount} onClick={handleDownload} type="button">
                    Download Study PGN File
                  </button>
                </div>
              </div>
            </section>
          </div>
        </main>

        <SupabaseUploadBox
          {...uploader.boxProps}
          busy={uploader.busy}
          message={uploader.message}
          onUploadAll={handleUploadAll}
          puzzleCount={entryCount}
        />
      </div>

      {modalOpen && (
        <LichessImportModal
          existingIds={existingIds}
          onClose={() => setModalOpen(false)}
          onImported={handleImported}
        />
      )}
    </div>
  )
}

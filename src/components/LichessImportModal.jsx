import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  buildImportedStudy,
  buildLichessAuthorizeUrl,
  clearLichessAuth,
  createLichessPkce,
  fetchLichessStudyPgn,
  fetchLichessUserStudies,
  findStudyAuthor,
  getLichessRedirectUri,
  loadLichessAuth,
  parseLichessInput,
  parseStudyPgn,
  randomToken,
  saveLichessPkce,
} from '../lib/lichess.js'

function formatUpdated(timestamp) {
  if (!timestamp) return ''
  try {
    return new Date(timestamp).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })
  } catch {
    return ''
  }
}

function statusIcon(status) {
  if (status === 'ok') return '✓'
  if (status === 'failed') return '✕'
  return '–'
}

export default function LichessImportModal({ onClose, onImported, existingIds = [] }) {
  const inputRef = useRef(null)
  const [initialAuth] = useState(() => loadLichessAuth())
  const [auth, setAuth] = useState(initialAuth)
  const [query, setQuery] = useState(() => (initialAuth?.username ? `@${initialAuth.username}` : ''))
  const [browsing, setBrowsing] = useState(false)
  const [browseError, setBrowseError] = useState('')
  const [notice, setNotice] = useState('')
  const [listing, setListing] = useState(null)
  const [selectedIds, setSelectedIds] = useState([])
  const [search, setSearch] = useState('')
  const [phase, setPhase] = useState('pick')
  const [progress, setProgress] = useState(null)

  const clientId = import.meta.env.VITE_LICHESS_CLIENT_ID || ''
  const redirectUri = useMemo(() => getLichessRedirectUri(undefined, import.meta.env.BASE_URL), [])

  const runBrowse = useCallback(async (rawQuery, activeAuth) => {
    const parsed = parseLichessInput(rawQuery)
    if (parsed.type === 'empty') {
      setBrowseError('Enter a Lichess study link, username, or @user.')
      return
    }
    if (parsed.type === 'search') {
      setBrowseError('Lichess search pages are not supported. Open a study from the search results and paste its study link here.')
      return
    }
    if (parsed.type === 'unknown') {
      setBrowseError('Enter a Lichess study link (lichess.org/study/…), a username, or a profile link (lichess.org/@/…).')
      return
    }

    setBrowsing(true)
    setBrowseError('')
    setNotice('')
    try {
      if (parsed.type === 'study') {
        const pgnText = await fetchLichessStudyPgn(parsed.id, { token: activeAuth?.accessToken })
        const parsedPgn = parseStudyPgn(pgnText)
        const studyName = parsedPgn.name || parsed.id
        setListing({
          kind: 'study',
          studies: [{ id: parsed.id, name: studyName, chapterCount: parsedPgn.chapters.length, updatedAt: 0 }],
        })
        setSelectedIds(parsedPgn.chapters.length ? [parsed.id] : [])
        setSearch('')
      } else {
        const studies = await fetchLichessUserStudies(parsed.username, { token: activeAuth?.accessToken })
        setListing({ kind: 'user', username: parsed.username, studies })
        setSelectedIds([])
        setSearch('')
        if (!studies.length) setNotice(`No studies found for @${parsed.username}.`)
      }
    } catch (error) {
      setListing(null)
      setSelectedIds([])
      setBrowseError(error && error.message ? error.message : String(error))
    } finally {
      setBrowsing(false)
    }
  }, [])

  useEffect(() => {
    inputRef.current?.focus()
    if (!initialAuth?.username) return undefined
    const timer = window.setTimeout(() => {
      void runBrowse(`@${initialAuth.username}`, initialAuth)
    }, 0)
    return () => window.clearTimeout(timer)
  }, [initialAuth, runBrowse])

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && phase !== 'importing') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [phase, onClose])

  const handleConnect = async () => {
    setNotice('')
    setBrowseError('')
    if (!clientId) {
      setNotice(`Lichess login is not configured. Register an OAuth app at lichess.org/account/oauth/app with the redirect URI ${redirectUri}, then build with VITE_LICHESS_CLIENT_ID set to its client ID.`)
      return
    }
    try {
      const { verifier, challenge } = await createLichessPkce()
      const state = randomToken(16)
      saveLichessPkce({ verifier, state })
      window.location.assign(buildLichessAuthorizeUrl({ clientId, redirectUri, state, codeChallenge: challenge }))
    } catch (error) {
      setNotice('Could not start Lichess login: ' + (error && error.message ? error.message : String(error)))
    }
  }

  const handleDisconnect = () => {
    clearLichessAuth()
    setAuth(null)
    setListing(null)
    setSelectedIds([])
    setQuery('')
    setSearch('')
    setNotice('')
    setBrowseError('')
  }

  const handleBrowse = () => {
    void runBrowse(query, auth)
  }

  const studies = listing ? listing.studies : []
  const visibleStudies = search.trim()
    ? studies.filter((study) => study.name.toLowerCase().includes(search.trim().toLowerCase()))
    : studies
  const allVisibleSelected = visibleStudies.length > 0 && visibleStudies.every((study) => selectedIds.includes(study.id))

  const toggleStudy = (id) => {
    setSelectedIds((previous) => (previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id]))
  }

  const toggleAllVisible = () => {
    if (allVisibleSelected) {
      const visibleIds = new Set(visibleStudies.map((study) => study.id))
      setSelectedIds((previous) => previous.filter((id) => !visibleIds.has(id)))
    } else {
      setSelectedIds((previous) => {
        const next = new Set(previous)
        visibleStudies.forEach((study) => next.add(study.id))
        return [...next]
      })
    }
  }

  const handleImport = async () => {
    if (!listing || !selectedIds.length || phase === 'importing') return
    const chosen = listing.studies.filter((study) => selectedIds.includes(study.id))
    const total = chosen.length
    const alreadyQueued = new Set(existingIds)
    const results = []

    setPhase('importing')
    setProgress({ total, completed: 0, percent: 0, results: [] })

    for (let index = 0; index < chosen.length; index += 1) {
      const item = chosen[index]
      let result
      try {
        if (alreadyQueued.has(item.id)) {
          result = { id: item.id, name: item.name, status: 'skipped', detail: 'Already in the import list' }
        } else {
          const pgnText = await fetchLichessStudyPgn(item.id, { token: auth?.accessToken })
          const author = findStudyAuthor(pgnText) || (listing.kind === 'user' ? listing.username : '')
          const study = buildImportedStudy({ id: item.id, name: item.name, pgnText, author, source: listing.kind })
          if (!study.entries.length) {
            result = {
              id: item.id,
              name: study.name || item.name,
              status: 'skipped',
              detail: study.totalChapters ? 'No chapter has moves' : 'No chapters found in this study',
            }
          } else {
            onImported(study)
            alreadyQueued.add(item.id)
            const skippedLabel = study.skipped.length ? ` · ${study.skipped.length} chapter${study.skipped.length === 1 ? '' : 's'} skipped (no moves)` : ''
            result = {
              id: item.id,
              name: study.name,
              status: 'ok',
              detail: `${study.entries.length} position${study.entries.length === 1 ? '' : 's'} imported${skippedLabel}`,
            }
          }
        }
      } catch (error) {
        result = { id: item.id, name: item.name, status: 'failed', detail: error && error.message ? error.message : String(error) }
      }
      results.push(result)
      const completed = index + 1
      setProgress({ total, completed, percent: Math.round((completed / total) * 100), results: [...results] })
    }
    setPhase('done')
  }

  const importedCount = progress ? progress.results.filter((result) => result.status === 'ok').length : 0
  const skippedCount = progress ? progress.results.filter((result) => result.status !== 'ok').length : 0
  const importLabel = selectedIds.length === 1 ? 'Import 1 study' : `Import ${selectedIds.length} studies`

  const handleOverlayDown = (event) => {
    if (event.target === event.currentTarget && phase !== 'importing') onClose()
  }

  return (
    <div className="lichess-modal-overlay" onMouseDown={handleOverlayDown}>
      <div className="lichess-modal" role="dialog" aria-modal="true" aria-labelledby="lichessModalTitle">
        <header className="lichess-modal-head">
          <div className="lichess-modal-icon" aria-hidden="true">♞</div>
          <div className="lichess-modal-headtext">
            <h2 id="lichessModalTitle">Bulk import from Lichess</h2>
            <p>Import multiple Lichess studies as separate studies here.</p>
          </div>
          <button
            aria-label="Close"
            className="lichess-modal-close"
            disabled={phase === 'importing'}
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </header>

        {phase === 'pick' && (
          <>
            <div className="lichess-modal-body">
              {auth ? (
                <div className="lichess-connected" role="status">
                  <span className="lichess-connected-check" aria-hidden="true">✓</span>
                  <div className="lichess-connected-text">
                    <strong>Signed in as @{auth.username}</strong>
                    <span>Disconnect to sign in with a different Lichess account.</span>
                  </div>
                  <button className="btn btn-sm" onClick={handleDisconnect} type="button">⇄ Switch account</button>
                </div>
              ) : (
                <div className="lichess-connect-row">
                  <span className="lichess-connect-hint">Connect Lichess to list your studies, including private and unlisted ones.</span>
                  <button className="btn btn-primary" onClick={handleConnect} type="button">♞ Connect Lichess</button>
                </div>
              )}

              <p className="lichess-browse-hint">
                Public studies from any Lichess user: paste a study link (e.g. <code>https://lichess.org/study/rPZgfVfv</code>),
                type a username / <code>@user</code>, or a profile link.
              </p>

              <div className="lichess-browse-row">
                <span className="lichess-input-icon" aria-hidden="true">🌐</span>
                <input
                  aria-label="Lichess study URL or username"
                  className="text-input lichess-browse-input"
                  disabled={browsing}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      handleBrowse()
                    }
                  }}
                  placeholder="https://lichess.org/study/… or @username"
                  ref={inputRef}
                  type="text"
                  value={query}
                />
                <button className="btn btn-primary lichess-browse-btn" disabled={browsing} onClick={handleBrowse} type="button">
                  {browsing ? 'Browsing…' : 'Browse'}
                </button>
              </div>

              {browseError && <div className="inline-notice err" role="alert">{browseError}</div>}
              {notice && <div className="inline-notice warn" role="status">{notice}</div>}

              {listing && (
                <>
                  <div className="lichess-list-tools">
                    <span className="lichess-input-icon" aria-hidden="true">🔍</span>
                    <input
                      aria-label="Search studies"
                      className="text-input lichess-search-input"
                      onChange={(event) => setSearch(event.target.value)}
                      placeholder="Search studies…"
                      type="text"
                      value={search}
                    />
                    <button
                      aria-label="Refresh results"
                      className="btn lichess-refresh-btn"
                      disabled={browsing}
                      onClick={handleBrowse}
                      title="Refresh results"
                      type="button"
                    >
                      ↻
                    </button>
                  </div>

                  <div className="lichess-select-row">
                    <label className="check-label">
                      <input
                        checked={allVisibleSelected}
                        onChange={toggleAllVisible}
                        type="checkbox"
                      />
                      {allVisibleSelected ? 'Deselect all' : 'Select all'}
                    </label>
                    <span className="lichess-list-badge">
                      {listing.kind === 'user' ? `🌐 Public · @${listing.username}` : '🔗 Study link'}
                    </span>
                    <span className="lichess-selected-count">{selectedIds.length} selected</span>
                  </div>

                  <div className="lichess-study-list">
                    {visibleStudies.length === 0 && (
                      <div className="lichess-empty">
                        <strong>No studies match your search</strong>
                        <span>Try a different name or clear the search box.</span>
                      </div>
                    )}
                    {visibleStudies.map((study) => {
                      const selected = selectedIds.includes(study.id)
                      const meta = [
                        study.chapterCount ? `${study.chapterCount} chapter${study.chapterCount === 1 ? '' : 's'}` : '',
                        study.updatedAt ? `Updated ${formatUpdated(study.updatedAt)}` : '',
                        existingIds.includes(study.id) ? 'Already in the import list' : '',
                      ].filter(Boolean)
                      return (
                        <label className={`lichess-study-item ${selected ? 'selected' : ''}`} key={study.id}>
                          <input checked={selected} onChange={() => toggleStudy(study.id)} type="checkbox" />
                          <span className="lichess-study-main">
                            <strong>{study.name}</strong>
                            {meta.length > 0 && <span>{meta.join(' · ')}</span>}
                          </span>
                          <code className="lichess-study-id">{study.id}</code>
                        </label>
                      )
                    })}
                  </div>
                </>
              )}

              {!listing && !browsing && !browseError && (
                <div className="lichess-empty lichess-empty-first">
                  <span className="lichess-empty-icon" aria-hidden="true">🌐</span>
                  <strong>Enter a Lichess study link or username to get started</strong>
                  <span>A study link loads that study with all its chapters. A username lists that user&apos;s public studies.</span>
                </div>
              )}
            </div>

            <footer className="lichess-modal-foot">
              <button className="btn" onClick={onClose} type="button">Cancel</button>
              <button
                className="btn btn-primary lichess-import-btn"
                disabled={!selectedIds.length || browsing}
                onClick={handleImport}
                type="button"
              >
                {importLabel}
              </button>
            </footer>
          </>
        )}

        {(phase === 'importing' || phase === 'done') && progress && (
          <>
            <div className="lichess-modal-body">
              <div className="lichess-progress-head">
                <strong>{phase === 'done' ? 'Import complete' : 'Importing from Lichess…'}</strong>
                <span>{progress.percent}%</span>
              </div>
              <div className="lichess-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent}>
                <span style={{ width: `${progress.percent}%` }} />
              </div>

              <div className="lichess-result-list">
                {progress.results.map((result) => (
                  <div className={`lichess-result-item ${result.status}`} key={result.id}>
                    <span className="lichess-result-icon" aria-hidden="true">{statusIcon(result.status)}</span>
                    <span className="lichess-result-main">
                      <strong>{result.name}</strong>
                      <span>{result.detail}</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <footer className="lichess-modal-foot lichess-modal-foot-split">
              <span className="lichess-result-summary">
                {importedCount} stud{importedCount === 1 ? 'y' : 'ies'} imported · {skippedCount} skipped or failed
              </span>
              <button className="btn btn-primary lichess-import-btn" disabled={phase === 'importing'} onClick={onClose} type="button">
                {phase === 'importing' ? 'Importing…' : 'Done'}
              </button>
            </footer>
          </>
        )}
      </div>
    </div>
  )
}

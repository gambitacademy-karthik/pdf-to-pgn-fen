import { useState } from 'react'

export default function SupabaseUploadBox({
  staffEmail,
  staffAuthLoading,
  onStaffSignIn,
  onStaffSignOut,
  categories,
  categoryChoice,
  onCategoryChoice,
  newCategory,
  onNewCategoryChange,
  destination,
  onDestinationChange,
  studyLevel,
  onStudyLevelChange,
  studyTitles,
  studyTitleChoice,
  onStudyTitleChoiceChange,
  studyNewTitle,
  onStudyNewTitleChange,
  studyTitlesLoading,
  studyTitlesError,
  studyTips,
  onStudyTipsChange,
  trainingTypes,
  trainingType,
  onTrainingTypeChange,
  trainingOpeningName,
  onTrainingOpeningNameChange,
  trainingSide,
  onTrainingSideChange,
  trainingLevel,
  onTrainingLevelChange,
  trainingDescription,
  onTrainingDescriptionChange,
  trainingTags,
  onTrainingTagsChange,
  onUploadAll,
  busy,
  message,
  puzzleCount,
  categoryError,
  trainingTypesError,
}) {
  const [staffEmailInput, setStaffEmailInput] = useState('')
  const [staffPassword, setStaffPassword] = useState('')
  const [staffAuthBusy, setStaffAuthBusy] = useState(false)
  const [staffAuthError, setStaffAuthError] = useState('')

  async function handleStaffSignInSubmit(event) {
    event.preventDefault()
    setStaffAuthError('')
    setStaffAuthBusy(true)
    try {
      const message = await onStaffSignIn(staffEmailInput.trim(), staffPassword)
      if (message) setStaffAuthError(message)
      else setStaffPassword('')
    } finally {
      setStaffAuthBusy(false)
    }
  }

  async function handleStaffSignOutClick() {
    setStaffAuthError('')
    setStaffAuthBusy(true)
    try {
      await onStaffSignOut()
    } finally {
      setStaffAuthBusy(false)
    }
  }

  const showNewCategoryInput = categoryChoice === '__new__'
  const hasPuzzles = puzzleCount > 0
  const destinations = {
    puzzles: { label: 'Puzzle Admin', table: 'puzzles' },
    studies: { label: 'Studies Admin', table: 'studies' },
    training: { label: 'Training Admin', table: 'opening_studies' },
  }
  const selectedDestination = destinations[destination] || destinations.studies
  const studyReady = destination !== 'studies' || (
    !studyTitlesLoading &&
    !studyTitlesError &&
    (studyTitleChoice === '__new__' ? !!studyNewTitle.trim() : !!studyTitleChoice)
  )
  const uploadLabel = busy
    ? 'Uploading to Supabase…'
    : `☁ Upload All PGN to ${selectedDestination.label}`

  return (
    <section className="card supabase-card">
      <div className="card-header">
        <h2 className="card-title">
          <span>☁ Upload All PGN to Supabase</span>
          <span className="brand-badge portal-badge">Admin Tools</span>
        </h2>
        <div className="staff-chip" title="Staff sign-in required">
          <span className="staff-dot" />
          <span className="staff-email" aria-live="polite">
            {staffAuthLoading ? 'Checking staff session…' : (staffEmail || 'Staff sign-in required')}
          </span>
          {staffEmail && !staffAuthLoading && (
            <button
              className="btn"
              disabled={staffAuthBusy}
              onClick={handleStaffSignOutClick}
              type="button"
            >
              {staffAuthBusy ? 'Signing out…' : 'Sign out'}
            </button>
          )}
        </div>
      </div>

      <div className="supabase-body">
        {staffAuthLoading ? (
          <p className="staff-login-hint">Checking your staff session…</p>
        ) : !staffEmail ? (
          <form className="staff-login-form" onSubmit={handleStaffSignInSubmit}>
            <p className="staff-login-hint">
              Personal admin uploader — sign in with your academy staff account. Uploads are restricted to staff and only appear after a successful sign-in.
            </p>
            <div className="field-group">
              <label className="field-label" htmlFor="staffEmail">Staff email</label>
              <input
                autoComplete="username"
                className="text-input"
                disabled={staffAuthBusy}
                id="staffEmail"
                onChange={(event) => setStaffEmailInput(event.target.value)}
                placeholder="coach@example.com"
                required
                type="email"
                value={staffEmailInput}
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="staffPassword">Password</label>
              <input
                autoComplete="current-password"
                className="text-input"
                disabled={staffAuthBusy}
                id="staffPassword"
                onChange={(event) => setStaffPassword(event.target.value)}
                required
                type="password"
                value={staffPassword}
              />
            </div>
            {staffAuthError && <div className="inline-notice err" role="alert">{staffAuthError}</div>}
            <div className="save-actions-row">
              <button className="btn btn-success" disabled={staffAuthBusy} type="submit">
                {staffAuthBusy ? 'Signing in…' : 'Sign in as staff'}
              </button>
            </div>
          </form>
        ) : (
        <>
        <p className="staff-login-hint">
          Personal admin uploader — compile every puzzle first, then upload the whole PGN collection here in one click. Destination lists are re-fetched live from Supabase after every upload.
        </p>

        {categoryError && destination === 'puzzles' && (
          <div className="inline-notice warn" role="status">
            Could not load puzzle categories: {categoryError}
          </div>
        )}
        {trainingTypesError && destination === 'training' && (
          <div className="inline-notice warn" role="status">
            Could not load training modules: {trainingTypesError}
          </div>
        )}

        <div className="supabase-grid">
          <div className="field-group">
            <label className="field-label" htmlFor="supabaseDestination">Destination</label>
            <select
              className="to-play-select"
              disabled={busy}
              id="supabaseDestination"
              onChange={(event) => onDestinationChange(event.target.value)}
              value={destination}
            >
              <option value="puzzles">Puzzle Admin</option>
              <option value="studies">Studies Admin</option>
              <option value="training">Training Admin</option>
            </select>
            <div className="destination-box" id="supabaseTarget">
              <span className="destination-icon" aria-hidden="true">🎯</span>
              <div className="destination-text">
                <strong>{selectedDestination.label}</strong>
                <span>
                  Table: <code>{selectedDestination.table}</code>
                </span>
              </div>
              <span className="brand-badge multi-badge">Supabase</span>
            </div>
            <div className="field-hint">
              Uploads directly through the secure uploader functions for this private admin tool.
            </div>
          </div>

          {destination === 'puzzles' && (
            <div className="field-group">
              <label className="field-label" htmlFor="supabaseCategory">Category / Chapter</label>
              <select
                className="to-play-select"
                disabled={busy}
                id="supabaseCategory"
                value={categoryChoice}
                onChange={(event) => onCategoryChoice(event.target.value)}
              >
                {categories.map((category) => (
                  <option key={category} value={category}>{category}</option>
                ))}
                <option value="__new__">+ New category…</option>
              </select>
              {showNewCategoryInput && (
                <input
                  className="text-input category-new-input"
                  disabled={busy}
                  onChange={(event) => onNewCategoryChange(event.target.value)}
                  placeholder="New category / chapter name"
                  type="text"
                  value={newCategory}
                />
              )}
              <div className="field-hint">
                Uploads every compiled PGN to <code>puzzles</code>. A matching title and category is appended to its existing collection.
              </div>
            </div>
          )}

          {destination === 'studies' && (
            <div className="field-group">
              <label className="field-label" htmlFor="studyLevel">Study level</label>
              <select
                className="to-play-select"
                disabled={busy}
                id="studyLevel"
                onChange={(event) => onStudyLevelChange(event.target.value)}
                value={studyLevel}
              >
                <option value="1">Level 1</option>
                <option value="2">Level 2</option>
                <option value="3">Level 3</option>
              </select>
              <label className="field-label" htmlFor="studyTitleChoice">Study title</label>
              <select
                className="to-play-select"
                disabled={busy || studyTitlesLoading || !!studyTitlesError}
                id="studyTitleChoice"
                onChange={(event) => onStudyTitleChoiceChange(event.target.value)}
                value={studyTitleChoice}
              >
                <option key="study-title-placeholder" value="">
                  {studyTitlesLoading ? 'Loading titles…' : studyTitles.length ? 'Choose an existing title…' : 'No existing titles at this level'}
                </option>
                {studyTitles.map((title) => (
                  <option key={title} value={title}>{title}</option>
                ))}
                <option key="study-title-new" value="__new__">+ Add a new title…</option>
              </select>
              {studyTitleChoice === '__new__' && (
                <input
                  aria-label="New study title"
                  className="text-input category-new-input"
                  disabled={busy}
                  id="studyNewTitle"
                  onChange={(event) => onStudyNewTitleChange(event.target.value)}
                  placeholder="New study title"
                  type="text"
                  value={studyNewTitle}
                />
              )}
              {studyTitlesError && (
                <div className="inline-notice warn" role="status">
                  Could not load study titles: {studyTitlesError}
                </div>
              )}
              <label className="field-label" htmlFor="studyTips">Study tips (optional)</label>
              <input
                className="text-input"
                disabled={busy}
                id="studyTips"
                onChange={(event) => onStudyTipsChange(event.target.value)}
                placeholder="Tips for this position"
                type="text"
                value={studyTips}
              />
              <div className="field-hint">
                Existing titles continue with the next position number automatically. A new title starts at position #1 in <code>Studies/Level {studyLevel}</code>.
              </div>
            </div>
          )}

          {destination === 'training' && (
            <div className="field-group">
              <label className="field-label" htmlFor="trainingType">Training module</label>
              <select
                className="to-play-select"
                disabled={busy}
                id="trainingType"
                onChange={(event) => onTrainingTypeChange(event.target.value)}
                value={trainingType}
              >
                {trainingTypes.map((type) => <option key={type} value={type}>{type}</option>)}
              </select>
              <label className="field-label" htmlFor="trainingOpeningName">Chapter / topic</label>
              <input
                className="text-input"
                disabled={busy}
                id="trainingOpeningName"
                onChange={(event) => onTrainingOpeningNameChange(event.target.value)}
                placeholder="General Topics"
                type="text"
                value={trainingOpeningName}
              />
              <label className="field-label" htmlFor="trainingSide">Side</label>
              <select
                className="to-play-select"
                disabled={busy}
                id="trainingSide"
                onChange={(event) => onTrainingSideChange(event.target.value)}
                value={trainingSide}
              >
                <option value="auto">Auto (side to move)</option>
                <option value="White">White</option>
                <option value="Black">Black</option>
              </select>
              <label className="field-label" htmlFor="trainingLevel">Training level</label>
              <select
                className="to-play-select"
                disabled={busy}
                id="trainingLevel"
                onChange={(event) => onTrainingLevelChange(event.target.value)}
                value={trainingLevel}
              >
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
              <label className="field-label" htmlFor="trainingDescription">Description (optional)</label>
              <textarea
                className="answer-textarea"
                disabled={busy}
                id="trainingDescription"
                onChange={(event) => onTrainingDescriptionChange(event.target.value)}
                rows={2}
                value={trainingDescription}
              />
              <label className="field-label" htmlFor="trainingTags">Tags (optional)</label>
              <input
                className="text-input"
                disabled={busy}
                id="trainingTags"
                onChange={(event) => onTrainingTagsChange(event.target.value)}
                placeholder="Comma-separated tags"
                type="text"
                value={trainingTags}
              />
              <div className="field-hint">
                Uploads every compiled position to <code>opening_studies</code>; the title above is used as the line title.
              </div>
            </div>
          )}
        </div>

        <div className="save-actions-row">
          <span className="field-hint" style={{ flex: 1 }}>
            {hasPuzzles
              ? `Ready to upload all ${puzzleCount} compiled puzzle${puzzleCount === 1 ? '' : 's'} from the PGN collection above to ${selectedDestination.label} in one go.`
              : 'No compiled puzzles yet. Add puzzles to the PGN collection above — then upload all of them here in one click.'}
          </span>
          <button
            className="btn btn-success supabase-save-btn"
            type="button"
            onClick={onUploadAll}
            disabled={busy || !hasPuzzles || !studyReady}
            title={!hasPuzzles ? 'Compile puzzles into the PGN collection first' : undefined}
          >
            {uploadLabel}
          </button>
        </div>

        {message && <div className={`inline-notice ${message.type || 'info'}`} role="status">{message.text}</div>}
        </>
        )}
      </div>
    </section>
  )
}

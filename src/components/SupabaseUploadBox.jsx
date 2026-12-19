import { useState } from 'react'

export default function SupabaseUploadBox({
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
  positionSide,
  trainingLevel,
  onTrainingLevelChange,
  trainingDescription,
  onTrainingDescriptionChange,
  trainingTags,
  onTrainingTagsChange,
  onSaveToSupabase,
  busy,
  message,
  canSave,
  staffAuth,
  categoryError,
  trainingTypesError,
  onStaffLogin,
  onStaffLogout,
}) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [authMessage, setAuthMessage] = useState('')
  const showNewCategoryInput = categoryChoice === '__new__'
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

  async function handleSignIn(event) {
    event.preventDefault()
    setAuthBusy(true)
    setAuthMessage('')
    try {
      await onStaffLogin(email, password)
      setPassword('')
    } catch (error) {
      console.error('PDF tool staff sign-in failed', error)
      setAuthMessage(error.message || 'Unable to sign in as staff.')
    } finally {
      setAuthBusy(false)
    }
  }

  async function handleSignOut() {
    setAuthMessage('')
    try {
      await onStaffLogout()
    } catch (error) {
      console.error('Unable to sign out of the PDF tool', error)
      setAuthMessage(error.message || 'Unable to sign out.')
    }
  }

  return (
    <section className="card supabase-card">
      <div className="card-header">
        <h2 className="card-title">
          <span>☁ Save to Supabase</span>
          <span className="brand-badge portal-badge">Admin Tools</span>
        </h2>
        <div className="staff-chip" title="Supabase verifies staff access">
          <span className="staff-dot" />
          <span className="staff-email" aria-live="polite">
            {staffAuth.loading
              ? 'Checking staff access…'
              : staffAuth.authorized
                ? staffAuth.user?.email || 'Staff access verified'
                : staffAuth.user
                  ? 'Staff access required'
                  : 'Staff sign-in required'}
          </span>
        </div>
      </div>

      <div className="supabase-body">
        {staffAuth.authorized ? (
          <div className="staff-login-row">
            <p className="staff-login-hint">
              Signed in with a verified Coach Portal staff account. Supabase row-level security also restricts puzzle changes to staff.
            </p>
            <button className="btn btn-sm" type="button" onClick={handleSignOut}>
              Sign out
            </button>
          </div>
        ) : (
          <form className="staff-login" onSubmit={handleSignIn}>
            <p className="staff-login-hint">
              Sign in with an existing Coach Portal staff account to load categories and enable Supabase saving.
            </p>
            <div className="staff-login-row">
              <input
                aria-label="Staff email"
                autoComplete="username"
                className="text-input"
                disabled={staffAuth.loading || authBusy}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="Staff email"
                required
                type="email"
                value={email}
              />
              <input
                aria-label="Staff password"
                autoComplete="current-password"
                className="text-input"
                disabled={staffAuth.loading || authBusy}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Password"
                required
                type="password"
                value={password}
              />
              <button className="btn btn-primary" disabled={staffAuth.loading || authBusy} type="submit">
                {authBusy ? 'Verifying staff…' : 'Sign in as staff'}
              </button>
              {staffAuth.user && (
                <button className="btn btn-sm" disabled={authBusy} onClick={handleSignOut} type="button">
                  Sign out
                </button>
              )}
            </div>
          </form>
        )}

        {(authMessage || staffAuth.error) && (
          <div className="inline-notice err" role="alert">
            {authMessage || staffAuth.error}
          </div>
        )}

        {categoryError && staffAuth.authorized && destination === 'puzzles' && (
          <div className="inline-notice warn" role="status">
            Could not load puzzle categories: {categoryError}
          </div>
        )}
        {trainingTypesError && staffAuth.authorized && destination === 'training' && (
          <div className="inline-notice warn" role="status">
            Could not load training modules: {trainingTypesError}
          </div>
        )}

        <div className="supabase-grid">
          <div className="field-group">
            <label className="field-label" htmlFor="supabaseDestination">Destination</label>
            <select
              className="to-play-select"
              disabled={!staffAuth.authorized}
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
              Writes use your verified Coach Portal account and the existing Supabase staff policies.
            </div>
          </div>

          {destination === 'puzzles' && (
            <div className="field-group">
              <label className="field-label" htmlFor="supabaseCategory">Category / Chapter</label>
              <select
                className="to-play-select"
                disabled={!staffAuth.authorized}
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
                  disabled={!staffAuth.authorized}
                  onChange={(event) => onNewCategoryChange(event.target.value)}
                  placeholder="New category / chapter name"
                  type="text"
                  value={newCategory}
                />
              )}
              <div className="field-hint">
                Saves the compiled PGN to <code>puzzles</code>. A matching title and category is appended to its existing collection.
              </div>
            </div>
          )}

          {destination === 'studies' && (
            <div className="field-group">
              <label className="field-label" htmlFor="studyLevel">Study level</label>
              <select
                className="to-play-select"
                disabled={!staffAuth.authorized}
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
                disabled={!staffAuth.authorized || studyTitlesLoading || !!studyTitlesError}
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
                  disabled={!staffAuth.authorized}
                  id="studyNewTitle"
                  onChange={(event) => onStudyNewTitleChange(event.target.value)}
                  placeholder="New study title"
                  type="text"
                  value={studyNewTitle}
                />
              )}
              {studyTitlesError && staffAuth.authorized && (
                <div className="inline-notice warn" role="status">
                  Could not load study titles: {studyTitlesError}
                </div>
              )}
              <label className="field-label" htmlFor="studyTips">Study tips (optional)</label>
              <input
                className="text-input"
                disabled={!staffAuth.authorized}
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
                disabled={!staffAuth.authorized}
                id="trainingType"
                onChange={(event) => onTrainingTypeChange(event.target.value)}
                value={trainingType}
              >
                {trainingTypes.map((type) => <option key={type} value={type}>{type}</option>)}
              </select>
              <label className="field-label" htmlFor="trainingOpeningName">Chapter / topic</label>
              <input
                className="text-input"
                disabled={!staffAuth.authorized}
                id="trainingOpeningName"
                onChange={(event) => onTrainingOpeningNameChange(event.target.value)}
                placeholder="General Topics"
                type="text"
                value={trainingOpeningName}
              />
              <label className="field-label" htmlFor="trainingSide">Side</label>
              <select
                className="to-play-select"
                disabled={!staffAuth.authorized}
                id="trainingSide"
                onChange={(event) => onTrainingSideChange(event.target.value)}
                value={trainingSide}
              >
                <option value="auto">To move ({positionSide})</option>
                <option value="White">White</option>
                <option value="Black">Black</option>
              </select>
              <label className="field-label" htmlFor="trainingLevel">Training level</label>
              <select
                className="to-play-select"
                disabled={!staffAuth.authorized}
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
                disabled={!staffAuth.authorized}
                id="trainingDescription"
                onChange={(event) => onTrainingDescriptionChange(event.target.value)}
                rows={2}
                value={trainingDescription}
              />
              <label className="field-label" htmlFor="trainingTags">Tags (optional)</label>
              <input
                className="text-input"
                disabled={!staffAuth.authorized}
                id="trainingTags"
                onChange={(event) => onTrainingTagsChange(event.target.value)}
                placeholder="Comma-separated tags"
                type="text"
                value={trainingTags}
              />
              <div className="field-hint">
                Saves the position to <code>opening_studies</code>; the title above is used as the line title.
              </div>
            </div>
          )}
        </div>

        <div className="save-actions-row">
          <span className="field-hint" style={{ flex: 1 }}>
            {staffAuth.authorized
              ? 'Only verified staff can save to Supabase. Local FEN and PGN downloads remain available without sign-in.'
              : 'Sign in as staff to enable Supabase saving. Local FEN and PGN downloads remain available without sign-in.'}
          </span>
          <button
            className="btn btn-success supabase-save-btn"
            type="button"
            onClick={onSaveToSupabase}
            disabled={busy || !canSave || !staffAuth.authorized || !studyReady}
          >
            {busy ? 'Saving to Supabase…' : `☁ Save to ${selectedDestination.label}`}
          </button>
        </div>

        {message && <div className={`inline-notice ${message.type || 'info'}`} role="status">{message.text}</div>}
      </div>
    </section>
  )
}

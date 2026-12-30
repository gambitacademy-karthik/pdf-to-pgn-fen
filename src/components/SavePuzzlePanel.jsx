import { useMemo } from 'react'

export default function SavePuzzlePanel({
  form,
  onFieldChange,
  answer,
  onAnswerChange,
  plyCount,
  editingIndex,
  onSaveLocal,
  onCancelEdit,
  onCopyFen,
  onDownloadFen,
  copiedFen,
  notice,
}) {
  const answerText = useMemo(() => (answer || '').trim(), [answer])
  const disabledSave = !answerText

  const handleAnswerKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      onSaveLocal()
    }
  }

  return (
    <section className="card save-card">
      <div className="card-header">
        <h2 className="card-title">Save Puzzle &amp; Multi-Variation Answer to PGN</h2>
        <div className="toolbar-group" style={{ flexWrap: 'wrap' }}>
          {editingIndex >= 0 && (
            <button className="btn btn-sm" id="btnCancelEdit" type="button" onClick={onCancelEdit}>
              Cancel Edit
            </button>
          )}
          <button
            className="btn btn-sm btn-success"
            id="btnSavePuzzle"
            type="button"
            disabled={disabledSave}
            onClick={onSaveLocal}
          >
            {editingIndex >= 0 ? `Update Puzzle #${editingIndex + 1}` : '+ Save Puzzle to PGN'}
          </button>
        </div>
      </div>

      <div className="puzzle-save-body">
        <div className="answer-top-row">
          <div className="field-group field-event">
            <label className="field-label" htmlFor="tagEvent">Event</label>
            <input
              type="text"
              className="text-input"
              id="tagEvent"
              value={form.event}
              onChange={(e) => onFieldChange('event', e.target.value)}
            />
          </div>

          <div className="field-group field-result">
            <label className="field-label" htmlFor="tagResult">Result</label>
            <select
              className="to-play-select"
              id="tagResult"
              value={form.result}
              onChange={(e) => onFieldChange('result', e.target.value)}
            >
              <option value="*">* (Puzzle)</option>
              <option value="1-0">1-0 (White wins)</option>
              <option value="0-1">0-1 (Black wins)</option>
              <option value="1/2-1/2">1/2-1/2 (Draw)</option>
            </select>
          </div>

          <div className="field-group field-title">
            <label className="field-label" htmlFor="tagWhite">White / Study Title</label>
            <input
              type="text"
              className="text-input"
              id="tagWhite"
              placeholder="PDF file name (editable)"
              value={form.white}
              onChange={(e) => onFieldChange('white', e.target.value)}
            />
          </div>
        </div>

        <div className="field-group">
          <div className="answer-label-row">
            <label className="field-label" htmlFor="answerInput">
              Answer Movetext (supports multi-variation <code>( ... )</code> &amp; comments <code>{'{ ... }'}</code>)
            </label>
            <span className="ply-preview" id="plyPreviewLabel">PlyCount: {plyCount}</span>
          </div>
          <textarea
            className="answer-textarea"
            id="answerInput"
            value={answer}
            onChange={(e) => onAnswerChange(e.target.value)}
            onKeyDown={handleAnswerKeyDown}
            placeholder="e.g. 1. Qh5+ (1. Qf3 d6 2. ...) ...   — or press “Import Ans” for ChessGo PDFs, “Record Answer & Variations” for Stockfish, or “Record Answer Manually” to play the answer yourself"
          />
          <div className="answer-hint">
            Press <b>Import Ans</b> to fill the answer from a ChessGo PDF&apos;s answers page, <b>Record Answer &amp; Variations</b> on the board to let Stockfish fill the best line with candidate variations automatically, or press <b>Record Answer Manually</b> and click the moves yourself. You can edit the movetext here anytime.
          </div>
        </div>

        <div className="save-actions-row">
          <label className="check-label">
            <input
              type="checkbox"
              id="chkIncludePlyCount"
              checked={form.includePlyCount}
              onChange={(e) => onFieldChange('includePlyCount', e.target.checked)}
            />{' '}
            Include <code>[PlyCount]</code>
          </label>

          <div className="toolbar-group">
            <button className="btn" id="btnCopyFen" type="button" onClick={onCopyFen}>
              {copiedFen ? 'Copied!' : 'Copy FEN'}
            </button>
            <button className="btn btn-success" id="btnDownloadFen" type="button" onClick={onDownloadFen}>
              Download FEN
            </button>
          </div>
        </div>

        {notice && <div className={`inline-notice ${notice.type || 'info'}`}>{notice.text}</div>}

        <details className="tag-defaults">
          <summary>PGN Tag Defaults (Site, Date, Round, Black, eventdate, sourcetitle)</summary>
          <div className="tags-grid">
            <div className="field-group">
              <label className="field-label" htmlFor="tagSite">Site</label>
              <input type="text" className="text-input" id="tagSite" value={form.site} onChange={(e) => onFieldChange('site', e.target.value)} />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="tagDate">Date</label>
              <input type="text" className="text-input" id="tagDate" value={form.date} onChange={(e) => onFieldChange('date', e.target.value)} />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="tagRound">Round</label>
              <input type="text" className="text-input" id="tagRound" value={form.round} onChange={(e) => onFieldChange('round', e.target.value)} />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="tagBlack">Black (empty = Auto)</label>
              <input
                type="text"
                className="text-input"
                id="tagBlack"
                placeholder="White/Black to move or ?"
                value={form.black}
                onChange={(e) => onFieldChange('black', e.target.value)}
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="tagEventDate">eventdate (optional)</label>
              <input
                type="text"
                className="text-input"
                id="tagEventDate"
                placeholder="e.g. 1926.??.??"
                value={form.eventdate}
                onChange={(e) => onFieldChange('eventdate', e.target.value)}
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="tagSourceTitle">sourcetitle (optional)</label>
              <input
                type="text"
                className="text-input"
                id="tagSourceTitle"
                placeholder="e.g. m, p, abp, end, simp"
                value={form.sourcetitle}
                onChange={(e) => onFieldChange('sourcetitle', e.target.value)}
              />
            </div>
          </div>
        </details>
      </div>
    </section>
  )
}

export default function CompiledPgnPanel({
  savedPuzzles,
  editingIndex,
  duplicateIndex = -1,
  pgnOutput,
  onEdit,
  onMove,
  onDelete,
  onClearAll,
  onCopyAll,
  onDownload,
  copiedAll,
}) {
  const hasItems = savedPuzzles.length > 0

  return (
    <section className="card compiled-card">
      <div className="card-header">
        <h2 className="card-title">
          Compiled PGN Collection
          <span className="brand-badge count-badge">
            {savedPuzzles.length} puzzle{savedPuzzles.length === 1 ? '' : 's'}
          </span>
        </h2>
        <div className="toolbar-group">
          <button className="btn btn-sm" id="btnCopyPgn" type="button" disabled={!hasItems} onClick={onCopyAll}>
            {copiedAll ? 'Copied!' : 'Copy All PGN'}
          </button>
          <button className="btn btn-primary btn-sm" id="btnDownloadPgn" type="button" disabled={!hasItems} onClick={onDownload}>
            Download .pgn File
          </button>
          <button className="btn btn-sm btn-danger" id="btnClearPgnList" type="button" disabled={!hasItems} onClick={onClearAll}>
            Clear All
          </button>
        </div>
      </div>

      <div className="compiled-body">
        <div className="puzzle-list" id="puzzleList">
          {!hasItems && (
            <div className="puzzle-empty">
              No puzzles saved yet. Crop a board from your PDF, press <b>Record Answer &amp; Variations</b> to let Stockfish find the answer with variations, or <b>Record Answer Manually</b> to play the answer yourself, and click <b>+ Save Puzzle to PGN</b>. Compile every puzzle here first, then use <b>☁ Upload All PGN</b> below to send the whole set to your chosen destination at once.
            </div>
          )}
          {savedPuzzles.map((p, idx) => {
            const hasVars = /\([^)]+\)/.test(p.moves || '')
            return (
              <div className={`puzzle-item ${editingIndex === idx ? 'editing' : ''} ${duplicateIndex === idx ? 'duplicate' : ''}`} key={`${p.event}-${p.fen}-${idx}`}>
                <div className="puzzle-meta">
                  <div className="puzzle-top">
                    <span className="puzzle-event">{p.event}</span>
                    <span className="puzzle-players">
                      {p.white || ''} ({p.black})
                    </span>
                    <span className="puzzle-answer-pill" title={p.moves}>
                      {p.moves}
                    </span>
                    {hasVars && <span className="brand-badge multi-badge">multi-var</span>}
                    {duplicateIndex === idx && <span className="brand-badge dup-badge">already saved</span>}
                  </div>
                  <div className="puzzle-fen-sub" title={p.fen}>
                    {p.fen}
                  </div>
                </div>
                <div className="puzzle-actions">
                  <button className="btn btn-sm" type="button" onClick={() => onEdit(idx)}>Edit</button>
                  <button className="btn btn-sm" type="button" title="Move up" disabled={idx === 0} onClick={() => onMove(idx, -1)}>↑</button>
                  <button className="btn btn-sm" type="button" title="Move down" disabled={idx === savedPuzzles.length - 1} onClick={() => onMove(idx, 1)}>↓</button>
                  <button className="btn btn-sm btn-danger" type="button" title="Remove puzzle" onClick={() => onDelete(idx)}>×</button>
                </div>
              </div>
            )
          })}
        </div>

        <div>
          <textarea
            className="pgn-output"
            id="pgnOutput"
            readOnly
            value={pgnOutput}
            placeholder="Your compiled PGN file will appear here..."
          />
        </div>
      </div>
    </section>
  )
}

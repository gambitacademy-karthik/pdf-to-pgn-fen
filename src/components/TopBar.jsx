import { memo } from 'react'
import { COACH_PORTAL_URL } from '../lib/links.js'

function TopBar() {
  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-logo" aria-hidden="true">♟️</span>
        <div className="brand-text">
          <span className="brand-title">Gambit · PDF to FEN &amp; PGN Puzzle Compiler</span>
          <span className="brand-badge">Auto PDF → FEN • Multi-Variation PGN • Stockfish Engine</span>
        </div>
      </div>
      <div className="upload-actions">
        <a className="btn" href={`${import.meta.env.BASE_URL}pgn-compiler.html`}>PGN Compiler</a>
        <a className="btn" href={`${import.meta.env.BASE_URL}import-studies.html`}>Lichess Import</a>
        <a className="btn" href={COACH_PORTAL_URL}>← Coach Portal</a>
        <input type="file" id="fileInput" accept=".pdf,application/pdf,image/*" hidden />
        <button className="btn btn-primary" id="btnUploadPdf" type="button">Open PDF File</button>
        <button className="btn" id="btnUploadImg" type="button">Open Image / Screenshot</button>
        <button className="btn" id="btnPasteImg" type="button" title="Or press Ctrl+V anywhere">Paste Screenshot (Ctrl+V)</button>
      </div>
    </header>
  )
}

export default memo(TopBar)

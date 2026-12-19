import { memo } from 'react'

// Static DOM shell for the PDF reader/scanner controller (src/lib/pdfTool.js binds by id).
function PdfReaderPanel() {
  return (
    <section className="card reader-card">
      <div className="card-header">
        <h2 className="card-title">
          PDF Reader &amp; Snapping Tool
          <span className="doc-filename" id="docFilename" style={{ display: 'none' }}></span>
        </h2>
        <div className="toolbar-group" id="modeToggleGroup" style={{ display: 'none' }}>
          <button className="btn btn-sm btn-active" id="btnModeSnip" type="button">Snip Board</button>
          <button className="btn btn-sm" id="btnModePan" type="button">Pan Page</button>
        </div>
      </div>

      <div className="reader-body">
        <div className="dropzone" id="docDropzone">
          <strong>Open a Chess PDF or Screenshot</strong>
          <span>
            Click here to upload a <b>.pdf</b> file or <b>image</b>, drag &amp; drop anywhere, or press <b>Ctrl+V</b>.
          </span>
          <span>
            Chessboards are detected automatically and loaded as FENs ready to download. You can still fine-tune any crop, record variations, and compile puzzles into <b>.pgn</b>.
          </span>
        </div>

        <div className="reader-workspace" id="readerWorkspace">
          <div className="reader-toolbar">
            <div className="toolbar-group" id="pdfNavGroup">
              <button className="btn btn-sm" id="btnPrevPage" type="button">← Prev</button>
              <span className="page-indicator">
                Page <input type="number" className="page-input" id="pageInput" min="1" defaultValue="1" /> / <span id="pageCount">1</span>
              </span>
              <button className="btn btn-sm" id="btnNextPage" type="button">Next →</button>
            </div>

            <div className="toolbar-group">
              <button className="btn btn-sm" id="btnZoomOut" type="button">−</button>
              <span className="zoom-label" id="zoomLabel">100%</span>
              <button className="btn btn-sm" id="btnZoomIn" type="button">+</button>
              <button className="btn btn-sm" id="btnZoomFit" type="button">Fit</button>
            </div>
          </div>

          <div className="viewer-scroll" id="viewerScroll">
            <div className="page-stage" id="pageStage">
              <canvas id="docCanvas"></canvas>
              <canvas id="overlayCanvas"></canvas>
              <button className="floating-extract-btn" id="btnFloatingExtract" type="button">Extract FEN</button>
            </div>
          </div>

          <div className="crop-toolbar">
            <div className="crop-options">
              <label title="Unchecked = free width & height. Hold Shift while dragging to lock 1:1 square.">
                <input type="checkbox" id="chkSquareLock" /> Lock 1:1 Square
              </label>
              <label>
                <input type="checkbox" id="chkShowGrid" defaultChecked /> 8×8 Grid
              </label>
              <label>
                <input
                  type="checkbox"
                  id="chkHatchedBook"
                  defaultChecked
                  title="Smooths out diagonal hatched lines in scanned chess books"
                />{' '}
                Hatched / Scanned Book Filter
              </label>
              <label>
                <input type="checkbox" id="chkAutoExtract" /> Auto-extract on drag
              </label>
            </div>
            <div className="toolbar-group">
              <button className="btn btn-sm" id="btnClearBox" type="button">Clear Box</button>
              <button className="btn btn-sm" id="btnAutoDetect" type="button">Auto-Detect All Boards</button>
              <button className="btn btn-sm btn-primary" id="btnScanPdf" style={{ display: 'none' }} type="button">Rescan Whole PDF</button>
              <button className="btn btn-primary btn-sm" id="btnExtractFen" disabled type="button">Crop &amp; Extract FEN</button>
            </div>
          </div>

          <div className="crop-tip">
            Tip: Drag any side or corner freely to fit the 8×8 grid tightly onto the 64 squares (inside <code>a-h</code> / <code>1-8</code>). Hold <code>Shift</code> to lock 1:1 square.
          </div>

          <div className="crop-preview-row" id="cropPreviewRow">
            <img id="croppedPreview" alt="Cropped board preview" />
            <div className="crop-preview-meta">
              <strong>Cropped Board Preview</strong>
              <span id="cropConfidenceText">Ready in Setup Position.</span>
              <div>
                <button className="btn btn-sm" id="btnRotateExtracted" type="button">Wrong side at bottom? Rotate 180°</button>
              </div>
            </div>
          </div>

          <div className="scan-panel" id="scanPanel">
            <div className="scan-panel-header">
              <div className="scan-heading">
                <strong>Auto-Detected Positions</strong>
                <span className="scan-meta" id="scanCount">No positions scanned yet</span>
                <span className="scan-progress" id="scanProgress" style={{ display: 'none' }}></span>
              </div>
              <div className="toolbar-group" style={{ flexWrap: 'wrap' }}>
                <button className="btn btn-sm btn-danger" id="btnCancelScan" style={{ display: 'none' }} type="button">Stop Scan</button>
                <button className="btn btn-sm" id="btnCopyAllFens" disabled type="button">Copy All FENs</button>
                <button className="btn btn-sm btn-success" id="btnDownloadFens" disabled type="button">Download FENs (.txt)</button>
                <button className="btn btn-sm" id="btnDownloadCsv" disabled type="button">Download CSV</button>
              </div>
            </div>
            <div className="scan-list" id="scanList">
              <div className="scan-empty">Open a PDF to automatically detect chessboards and FENs.</div>
            </div>
          </div>
        </div>

        <div className="status-bar" id="snapStatus">
          <span>Open a PDF or image, crop a chessboard, record single or multi-variation moves, and save to PGN.</span>
        </div>
      </div>
    </section>
  )
}

export default memo(PdfReaderPanel)

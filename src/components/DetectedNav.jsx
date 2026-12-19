import { memo } from 'react'

// Controller-owned DOM (id="detectedNav" is toggled active by src/lib/pdfTool.js).
function DetectedNav() {
  return (
    <div className="detected-nav" id="detectedNav">
      <button className="btn btn-sm" id="btnPrevDetected" type="button" title="Previous position (reverse)">← Previous</button>
      <span className="detected-nav-label" id="detectedNavLabel">Position 0 of 0</span>
      <button className="btn btn-sm" id="btnNextDetected" type="button" title="Next position (forward)">Next →</button>
    </div>
  )
}

export default memo(DetectedNav)

/* eslint-disable */
/*
 * PDF Reader / Scanner controller — ported from "Pdf to FEN V1.4.html".
 * The heavy canvas / OCR / ONNX recognition logic runs imperatively against the
 * DOM rendered by the React PdfReaderPanel; the board state lives in the shared
 * EditorBoard kit and is reached through `bridge`.
 */
import * as ort from 'onnxruntime-web/wasm';
import { createRecognizer, resolveOrientation, placementToFen, extractTiles, probsToPlacement } from '@scoriiu/fenshot';
import * as pdfjsLib from 'pdfjs-dist';
import bundledPdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  formatImportedMovetext,
  parseChessGoAnswers,
  pdfTextContentToItems,
  resolveChessGoAnswer,
} from './chessgoAnswers.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = bundledPdfWorkerUrl;

const TESSERACT_ESM_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.esm.min.js';
const TESSERACT_WORKER_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js';
const TESSERACT_CORE_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js-core@6.0.0';
const TESSERACT_LANG_URL = 'https://tessdata.projectnaptha.com/4.0.0';

const ORT_WASM_BASE = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/';
const MODEL_URL = 'https://cdn.jsdelivr.net/npm/@scoriiu/fenshot@0.1.5/model/chess-tiles-v2.onnx';

ort.env.wasm.wasmPaths = ORT_WASM_BASE;
ort.env.wasm.numThreads = 1;
ort.env.wasm.proxy = false;

export function initPdfTool(bridge = {}) {
  const {
    getFen = () => '',
    loadFen = () => false,
    setLowConfidenceSquares = () => {},
    setFlipped = () => {},
    isRecording = () => false,
    stopRecording = () => {},
    onDocumentName = () => {},
    setAnswer = () => {},
  } = bridge;
      // -------------------------------------------------------------------------
    // PDF Reader + Image Viewer & Snapping Tool
    // -------------------------------------------------------------------------
    const docDropzone = document.getElementById('docDropzone');
    const readerWorkspace = document.getElementById('readerWorkspace');
    const docFilenameEl = document.getElementById('docFilename');
    const modeToggleGroup = document.getElementById('modeToggleGroup');
    const btnModeSnip = document.getElementById('btnModeSnip');
    const btnModePan = document.getElementById('btnModePan');

    const pdfNavGroup = document.getElementById('pdfNavGroup');
    const btnPrevPage = document.getElementById('btnPrevPage');
    const btnNextPage = document.getElementById('btnNextPage');
    const pageInput = document.getElementById('pageInput');
    const pageCountEl = document.getElementById('pageCount');

    const btnZoomOut = document.getElementById('btnZoomOut');
    const btnZoomIn = document.getElementById('btnZoomIn');
    const btnZoomFit = document.getElementById('btnZoomFit');
    const zoomLabel = document.getElementById('zoomLabel');

    const viewerScroll = document.getElementById('viewerScroll');
    const pageStage = document.getElementById('pageStage');
    const docCanvas = document.getElementById('docCanvas');
    const docCtx = docCanvas.getContext('2d');
    const overlayCanvas = document.getElementById('overlayCanvas');
    const overlayCtx = overlayCanvas.getContext('2d');
    const btnFloatingExtract = document.getElementById('btnFloatingExtract');

    const chkSquareLock = document.getElementById('chkSquareLock');
    const chkShowGrid = document.getElementById('chkShowGrid');
    const chkHatchedBook = document.getElementById('chkHatchedBook');
    const chkAutoExtract = document.getElementById('chkAutoExtract');
    const btnExtractFen = document.getElementById('btnExtractFen');
    const snapStatus = document.getElementById('snapStatus');
    const cropPreviewRow = document.getElementById('cropPreviewRow');
    const croppedPreview = document.getElementById('croppedPreview');
    const cropConfidenceText = document.getElementById('cropConfidenceText');
    const btnAutoDetect = document.getElementById('btnAutoDetect');
    const btnScanPdf = document.getElementById('btnScanPdf');
    const btnCancelScan = document.getElementById('btnCancelScan');
    const scanPanel = document.getElementById('scanPanel');
    const scanCountEl = document.getElementById('scanCount');
    const scanProgressEl = document.getElementById('scanProgress');
    const scanListEl = document.getElementById('scanList');
    const btnCopyAllFens = document.getElementById('btnCopyAllFens');
    const btnDownloadFens = document.getElementById('btnDownloadFens');
    const btnDownloadCsv = document.getElementById('btnDownloadCsv');
    const detectedNavEl = document.getElementById('detectedNav');
    const detectedNavLabelEl = document.getElementById('detectedNavLabel');
    const btnPrevDetected = document.getElementById('btnPrevDetected');
    const btnNextDetected = document.getElementById('btnNextDetected');

    let detectedPositions = [];
    let activeDetectedId = null;
    let suppressDetectedSync = false;
    let nextDetectedId = 1;
    let activeScanToken = 0;
    let scanInProgress = false;
    let scanBackup = null;
    let ocrWorkerPromise = null;
    let ocrProgressHandler = null;
    let ocrUnavailable = false;
    let workbookSessionPromise = null;
    let workbookOcrWorkerPromise = null;
    let workbookOcrUnavailable = false;
    let chessGoAnswers = {};
    let chessGoAnswersPage = null;
    let chessGoAnswersPromise = null;

    let sourceKind = null;
    let pdfDoc = null;
    let currentPage = 1;
    let totalPages = 1;
    let activeRenderTask = null;
    let baseCssWidth = 0;
    let baseCssHeight = 0;
    let zoom = 1.0;

    let toolMode = 'snip';
    let crop = null;
    let dragMode = null;
    let dragStart = { px: 0, py: 0, scrollLeft: 0, scrollTop: 0, origPx: null };

    function setSnapStatus(msg, type = '') {
      snapStatus.className = `status-bar ${type}`;
      snapStatus.innerHTML = `<span>${msg}</span>`;
    }

    function setToolMode(mode) {
      toolMode = mode;
      btnModeSnip.classList.toggle('btn-active', mode === 'snip');
      btnModePan.classList.toggle('btn-active', mode === 'pan');
      overlayCanvas.style.cursor = mode === 'pan' ? 'grab' : 'crosshair';
    }

    btnModeSnip.addEventListener('click', () => setToolMode('snip'));
    btnModePan.addEventListener('click', () => setToolMode('pan'));

    function applyZoomDisplay() {
      if (!baseCssWidth || !baseCssHeight) return;
      const w = Math.round(baseCssWidth * zoom);
      const h = Math.round(baseCssHeight * zoom);
      pageStage.style.width = `${w}px`;
      pageStage.style.height = `${h}px`;
      docCanvas.style.width = `${w}px`;
      docCanvas.style.height = `${h}px`;
      zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
      drawOverlay();
    }

    function fitToWidth() {
      if (!baseCssWidth) return;
      const avail = Math.max(260, viewerScroll.clientWidth - 40);
      zoom = Math.max(0.25, Math.min(3.0, avail / baseCssWidth));
      applyZoomDisplay();
    }

    btnZoomIn.addEventListener('click', () => { zoom = Math.min(3.5, zoom * 1.2); applyZoomDisplay(); });
    btnZoomOut.addEventListener('click', () => { zoom = Math.max(0.25, zoom / 1.2); applyZoomDisplay(); });
    btnZoomFit.addEventListener('click', fitToWidth);

    async function loadPdfDocument(buffer) {
      return await pdfjsLib.getDocument({ data: new Uint8Array(buffer.slice(0)) }).promise;
    }

    let openPdfRequestSeq = 0;

    async function openPdfFile(file) {
      const requestId = ++openPdfRequestSeq;
      setSnapStatus(`Opening PDF "${file.name}"...`);
      try {
        const buffer = await file.arrayBuffer();
        if (requestId !== openPdfRequestSeq) return;
        cancelActiveScan();
        resetDetectedState();
        resetChessGoAnswers();
        if (activeRenderTask) {
          try { activeRenderTask.cancel(); } catch {}
          activeRenderTask = null;
        }
        const previousDoc = pdfDoc;
        pdfDoc = null;
        if (previousDoc) {
          try { await previousDoc.destroy(); } catch {}
        }
        const loadedDoc = await loadPdfDocument(buffer);
        if (requestId !== openPdfRequestSeq) {
          try { await loadedDoc.destroy(); } catch {}
          return;
        }
        pdfDoc = loadedDoc;
        sourceKind = 'pdf';
        ensureChessGoAnswers();
        totalPages = pdfDoc.numPages;
        currentPage = 1;
        crop = null;

        docFilenameEl.textContent = file.name;
        onDocumentName(file.name);
        docFilenameEl.style.display = 'inline-block';
        docDropzone.style.display = 'none';
        readerWorkspace.classList.add('active');
        modeToggleGroup.style.display = 'flex';
        pdfNavGroup.style.display = 'flex';
        cropPreviewRow.classList.remove('active');
        btnScanPdf.style.display = 'inline-flex';
        scanPanel.classList.add('active');

        pageCountEl.textContent = totalPages;
        pageInput.max = totalPages;
        pageInput.value = 1;
        updatePdfNavButtons();
        updateScanButtons();

        await renderPdfPage(1, true);
        if (requestId !== openPdfRequestSeq) return;
        setSnapStatus(`Loaded "${file.name}" (${totalPages} pages). Auto-scanning all pages for chessboards...`);
        startPdfScan({ autoLoadFirst: true });
      } catch (err) {
        if (requestId !== openPdfRequestSeq) return;
        console.error(err);
        setSnapStatus(`Failed to open PDF: ${err.message || err}`, 'err');
      }
    }

    function updatePdfNavButtons() {
      btnPrevPage.disabled = currentPage <= 1;
      btnNextPage.disabled = currentPage >= totalPages;
      pageInput.value = currentPage;
    }

    async function renderPdfPage(pageNum, autoFit = false, { fromSelection = false } = {}) {
      if (!pdfDoc) return;
      currentPage = Math.max(1, Math.min(totalPages, pageNum));
      updatePdfNavButtons();

      if (activeRenderTask) {
        try { activeRenderTask.cancel(); } catch {}
        activeRenderTask = null;
      }

      const page = await pdfDoc.getPage(currentPage);
      const unscaled = page.getViewport({ scale: 1.0 });
      baseCssWidth = unscaled.width;
      baseCssHeight = unscaled.height;

      const maxDim = 3000;
      const renderScale = Math.min(2.5, maxDim / Math.max(unscaled.width, unscaled.height));
      const viewport = page.getViewport({ scale: renderScale });

      docCanvas.width = Math.floor(viewport.width);
      docCanvas.height = Math.floor(viewport.height);
      overlayCanvas.width = docCanvas.width;
      overlayCanvas.height = docCanvas.height;

      if (autoFit) {
        const avail = Math.max(260, viewerScroll.clientWidth - 40);
        zoom = Math.max(0.25, Math.min(2.0, avail / baseCssWidth));
      }
      applyZoomDisplay();

      const task = page.render({ canvasContext: docCtx, viewport });
      activeRenderTask = task;
      try {
        await task.promise;
      } catch (e) {
        if (e?.name !== 'RenderingCancelledException') throw e;
      } finally {
        if (activeRenderTask === task) activeRenderTask = null;
      }

      crop = null;
      if (!fromSelection) {
        const first = detectedPositions.find(p => p.page === currentPage);
        if (first) crop = { ...first.box };
      }
      drawOverlay();
      viewerScroll.scrollTop = 0;
    }

    async function goToPage(pageNum) {
      await renderPdfPage(pageNum);
      if (sourceKind !== 'pdf') return;
      const first = detectedPositions.find(p => p.page === currentPage);
      if (first) await selectDetectedPosition(first.id, { skipPageRender: true });
    }

    btnPrevPage.addEventListener('click', () => { if (currentPage > 1) goToPage(currentPage - 1); });
    btnNextPage.addEventListener('click', () => { if (currentPage < totalPages) goToPage(currentPage + 1); });
    pageInput.addEventListener('change', () => {
      const target = parseInt(pageInput.value, 10);
      if (Number.isFinite(target)) goToPage(target);
    });

    function openImageFile(fileOrBlob, name = 'Pasted Screenshot') {
      openPdfRequestSeq += 1;
      const url = URL.createObjectURL(fileOrBlob);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        cancelActiveScan();
        resetDetectedState();
        resetChessGoAnswers();
        sourceKind = 'image';
        pdfDoc = null;
        baseCssWidth = img.naturalWidth;
        baseCssHeight = img.naturalHeight;

        docCanvas.width = img.naturalWidth;
        docCanvas.height = img.naturalHeight;
        overlayCanvas.width = img.naturalWidth;
        overlayCanvas.height = img.naturalHeight;
        docCtx.clearRect(0, 0, docCanvas.width, docCanvas.height);
        docCtx.drawImage(img, 0, 0);

        const w = docCanvas.width * 0.72;
        const h = docCanvas.height * 0.72;
        crop = {
          x: (docCanvas.width - w) / 2 / docCanvas.width,
          y: (docCanvas.height - h) / 2 / docCanvas.height,
          w: w / docCanvas.width,
          h: h / docCanvas.height
        };

        docFilenameEl.textContent = name;
        onDocumentName(name);
        docFilenameEl.style.display = 'inline-block';
        docDropzone.style.display = 'none';
        readerWorkspace.classList.add('active');
        modeToggleGroup.style.display = 'flex';
        pdfNavGroup.style.display = 'none';
        cropPreviewRow.classList.remove('active');
        btnScanPdf.style.display = 'none';
        scanPanel.classList.add('active');
        updateScanButtons();

        fitToWidth();
        setSnapStatus('Image loaded. Auto-scanning for chessboards...');
        startImageScan({ autoLoadFirst: true });
      };
      img.src = url;
    }

    function getCropPx() {
      if (!crop) return null;
      return {
        x: crop.x * overlayCanvas.width,
        y: crop.y * overlayCanvas.height,
        w: crop.w * overlayCanvas.width,
        h: crop.h * overlayCanvas.height
      };
    }

    function getHandlePositions(px) {
      const { x, y, w, h } = px;
      return {
        nw: { x, y }, n: { x: x + w / 2, y }, ne: { x: x + w, y },
        e: { x: x + w, y: y + h / 2 }, se: { x: x + w, y: y + h },
        s: { x: x + w / 2, y: y + h }, sw: { x, y: y + h }, w: { x, y: y + h / 2 }
      };
    }

    function getDetectionsForCurrentView() {
      if (!sourceKind || !detectedPositions.length) return [];
      if (sourceKind === 'image') return detectedPositions;
      return detectedPositions.filter(p => p.page === currentPage);
    }

    function drawDetectionMarkers(W, H) {
      const detections = getDetectionsForCurrentView();
      if (!detections.length) return;
      const cssW = overlayCanvas.getBoundingClientRect().width || W;
      const sf = Math.max(1, W / cssW);
      overlayCtx.save();
      for (const pos of detections) {
        const r = {
          x: pos.box.x * W,
          y: pos.box.y * H,
          w: pos.box.w * W,
          h: pos.box.h * H
        };
        const active = pos.id === activeDetectedId;
        overlayCtx.lineWidth = (active ? 2.6 : 1.7) * sf;
        overlayCtx.strokeStyle = active ? '#5b5ce6' : '#16a34a';
        overlayCtx.setLineDash(active ? [] : [6 * sf, 4 * sf]);
        overlayCtx.strokeRect(r.x + sf, r.y + sf, Math.max(1, r.w - 2 * sf), Math.max(1, r.h - 2 * sf));

        const label = `#${pos.displayNo}`;
        overlayCtx.font = `600 ${12 * sf}px Inter, Segoe UI, sans-serif`;
        const tw = overlayCtx.measureText(label).width + 10 * sf;
        const th = 18 * sf;
        const bx = Math.max(0, Math.min(W - tw, r.x + 2 * sf));
        const by = Math.max(0, Math.min(H - th, r.y - 22 * sf));
        overlayCtx.setLineDash([]);
        overlayCtx.fillStyle = active ? '#5b5ce6' : '#16a34a';
        overlayCtx.fillRect(bx, by, tw, th);
        overlayCtx.fillStyle = '#ffffff';
        overlayCtx.textBaseline = 'middle';
        overlayCtx.fillText(label, bx + 5 * sf, by + th / 2 + 0.5 * sf);
      }
      overlayCtx.restore();
    }

    function drawOverlay() {
      const W = overlayCanvas.width;
      const H = overlayCanvas.height;
      overlayCtx.clearRect(0, 0, W, H);

      const px = getCropPx();
      const hasValidBox = px && px.w >= 20 && px.h >= 20;
      btnExtractFen.disabled = !hasValidBox;

      if (!hasValidBox) {
        drawDetectionMarkers(W, H);
        btnFloatingExtract.style.display = 'none';
        return;
      }

      overlayCtx.save();
      overlayCtx.fillStyle = 'rgba(15, 23, 42, 0.45)';
      overlayCtx.beginPath();
      overlayCtx.rect(0, 0, W, H);
      overlayCtx.rect(px.x, px.y, px.w, px.h);
      overlayCtx.fill('evenodd');
      overlayCtx.restore();

      drawDetectionMarkers(W, H);

      const cssW = overlayCanvas.getBoundingClientRect().width || W;
      const scaleFactor = Math.max(1, W / cssW);

      if (chkShowGrid.checked) {
        overlayCtx.save();
        overlayCtx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        overlayCtx.lineWidth = 1.2 * scaleFactor;
        for (let i = 1; i < 8; i++) {
          const gx = px.x + (px.w * i) / 8;
          const gy = px.y + (px.h * i) / 8;
          overlayCtx.beginPath();
          overlayCtx.moveTo(gx, px.y);
          overlayCtx.lineTo(gx, px.y + px.h);
          overlayCtx.stroke();
          overlayCtx.beginPath();
          overlayCtx.moveTo(px.x, gy);
          overlayCtx.lineTo(px.x + px.w, gy);
          overlayCtx.stroke();
        }
        overlayCtx.restore();
      }

      overlayCtx.strokeStyle = '#5b5ce6';
      overlayCtx.lineWidth = 2.2 * scaleFactor;
      overlayCtx.strokeRect(px.x, px.y, px.w, px.h);

      const hs = 5 * scaleFactor;
      const handles = getHandlePositions(px);
      overlayCtx.fillStyle = '#ffffff';
      overlayCtx.strokeStyle = '#4f46e5';
      overlayCtx.lineWidth = 1.5 * scaleFactor;
      Object.values(handles).forEach(pt => {
        overlayCtx.fillRect(pt.x - hs, pt.y - hs, hs * 2, hs * 2);
        overlayCtx.strokeRect(pt.x - hs, pt.y - hs, hs * 2, hs * 2);
      });

      const stageW = pageStage.clientWidth;
      const stageH = pageStage.clientHeight;
      const rightCss = (crop.x + crop.w) * stageW;
      const bottomCss = (crop.y + crop.h) * stageH;
      const btnTop = bottomCss + 40 > stageH ? Math.max(6, bottomCss - 34) : bottomCss + 8;
      btnFloatingExtract.style.display = 'block';
      btnFloatingExtract.style.left = `${Math.max(4, Math.min(stageW - 105, rightCss - 96))}px`;
      btnFloatingExtract.style.top = `${btnTop}px`;
    }

    function pointerToCanvasPx(e) {
      const rect = overlayCanvas.getBoundingClientRect();
      return {
        px: ((e.clientX - rect.left) / (rect.width || 1)) * overlayCanvas.width,
        py: ((e.clientY - rect.top) / (rect.height || 1)) * overlayCanvas.height
      };
    }

    function hitTest(mx, my) {
      const cpx = getCropPx();
      if (!cpx) return 'draw';
      const rect = overlayCanvas.getBoundingClientRect();
      const tol = 12 * (overlayCanvas.width / (rect.width || 1));
      const handles = getHandlePositions(cpx);
      for (const [name, pt] of Object.entries(handles)) {
        if (Math.abs(mx - pt.x) <= tol && Math.abs(my - pt.y) <= tol) return name;
      }
      if (mx >= cpx.x && mx <= cpx.x + cpx.w && my >= cpx.y && my <= cpx.y + cpx.h) return 'move';
      return 'draw';
    }

    overlayCanvas.addEventListener('pointerdown', e => {
      if (!sourceKind) return;
      overlayCanvas.setPointerCapture(e.pointerId);

      if (toolMode === 'pan') {
        dragMode = 'pan';
        dragStart = {
          clientX: e.clientX, clientY: e.clientY,
          scrollLeft: viewerScroll.scrollLeft, scrollTop: viewerScroll.scrollTop
        };
        overlayCanvas.style.cursor = 'grabbing';
        return;
      }

      const { px, py } = pointerToCanvasPx(e);
      dragMode = hitTest(px, py);
      dragStart = { px, py, origPx: getCropPx() };
      if (dragMode === 'draw') {
        crop = { x: px / overlayCanvas.width, y: py / overlayCanvas.height, w: 0, h: 0 };
        drawOverlay();
      }
    });

    overlayCanvas.addEventListener('pointermove', e => {
      if (!sourceKind) return;

      if (dragMode === 'pan') {
        viewerScroll.scrollLeft = dragStart.scrollLeft - (e.clientX - dragStart.clientX);
        viewerScroll.scrollTop = dragStart.scrollTop - (e.clientY - dragStart.clientY);
        return;
      }

      const { px, py } = pointerToCanvasPx(e);
      if (!dragMode) {
        if (toolMode === 'pan') { overlayCanvas.style.cursor = 'grab'; return; }
        const hit = hitTest(px, py);
        const cursors = {
          move: 'move', draw: 'crosshair',
          nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize',
          n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize'
        };
        overlayCanvas.style.cursor = cursors[hit] || 'crosshair';
        return;
      }

      const W = overlayCanvas.width;
      const H = overlayCanvas.height;
      const cx = Math.max(0, Math.min(W, px));
      const cy = Math.max(0, Math.min(H, py));
      const o = dragStart.origPx;
      const square = chkSquareLock.checked || e.shiftKey;
      const minSz = 24;
      let nextPx = { x: 0, y: 0, w: 0, h: 0 };

      if (dragMode === 'move' && o) {
        const dx = px - dragStart.px;
        const dy = py - dragStart.py;
        nextPx = {
          x: Math.max(0, Math.min(W - o.w, o.x + dx)),
          y: Math.max(0, Math.min(H - o.h, o.y + dy)),
          w: o.w, h: o.h
        };
      } else if (dragMode === 'draw') {
        let dx = cx - dragStart.px;
        let dy = cy - dragStart.py;
        if (square) {
          const s = Math.max(Math.abs(dx), Math.abs(dy));
          dx = dx >= 0 ? s : -s;
          dy = dy >= 0 ? s : -s;
        }
        const x0 = Math.max(0, Math.min(dragStart.px, dragStart.px + dx));
        const y0 = Math.max(0, Math.min(dragStart.py, dragStart.py + dy));
        nextPx = { x: x0, y: y0, w: Math.min(W - x0, Math.abs(dx)), h: Math.min(H - y0, Math.abs(dy)) };
      } else if (o) {
        let left = o.x, top = o.y, right = o.x + o.w, bottom = o.y + o.h;
        if (dragMode.includes('w')) left = Math.min(right - minSz, cx);
        if (dragMode.includes('e')) right = Math.max(left + minSz, cx);
        if (dragMode.includes('n')) top = Math.min(bottom - minSz, cy);
        if (dragMode.includes('s')) bottom = Math.max(top + minSz, cy);

        let nw = right - left;
        let nh = bottom - top;
        if (square) {
          const side = Math.max(nw, nh);
          if (dragMode.includes('w')) left = right - side; else right = left + side;
          if (dragMode.includes('n')) top = bottom - side; else bottom = top + side;
          if (left < 0) { right -= left; left = 0; }
          if (top < 0) { bottom -= top; top = 0; }
          if (right > W) { const s = W - left; right = W; bottom = top + s; }
          if (bottom > H) { const s = H - top; bottom = H; right = left + s; }
        }
        nextPx = { x: left, y: top, w: right - left, h: bottom - top };
      }

      crop = { x: nextPx.x / W, y: nextPx.y / H, w: nextPx.w / W, h: nextPx.h / H };
      drawOverlay();
    });

    overlayCanvas.addEventListener('pointerup', () => {
      if (dragMode === 'pan') {
        overlayCanvas.style.cursor = 'grab';
        dragMode = null;
        return;
      }
      const cpx = getCropPx();
      const finishedDraw = dragMode === 'draw';
      dragMode = null;

      if (!cpx || cpx.w < 24 || cpx.h < 24) {
        crop = null;
        drawOverlay();
        return;
      }
      if (finishedDraw && chkAutoExtract.checked) {
        extractCurrentCrop();
      }
    });

    chkShowGrid.addEventListener('change', drawOverlay);
    document.getElementById('btnClearBox').addEventListener('click', () => { crop = null; drawOverlay(); });

    // -------------------------------------------------------------------------
    // Multi-Pass Client-Side Chessboard Recognition (preserves exact tight crops)
    // -------------------------------------------------------------------------
    let recognizerPromise = null;
    function getRecognizer() {
      ort.env.wasm.wasmPaths = ORT_WASM_BASE;
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.proxy = false;
      if (!recognizerPromise) {
        recognizerPromise = Promise.resolve(
          createRecognizer({ modelUrl: MODEL_URL, wasmPaths: ORT_WASM_BASE })
        );
      }
      return recognizerPromise;
    }

    function canvasToBlob(canvas) {
      return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    }

    function createInsetCanvas(srcCanvas, insetRatio = 0.08) {
      const mx = Math.round(srcCanvas.width * insetRatio);
      const my = Math.round(srcCanvas.height * insetRatio);
      const w = Math.max(64, srcCanvas.width - mx * 2);
      const h = Math.max(64, srcCanvas.height - my * 2);
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      c.getContext('2d').drawImage(srcCanvas, mx, my, w, h, 0, 0, w, h);
      return c;
    }

    function createDescreenedCanvas(srcCanvas, blurPx = 2.2) {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 512;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 512, 512);
      ctx.filter = `blur(${blurPx}px) contrast(1.15)`;
      ctx.drawImage(srcCanvas, 0, 0, 512, 512);
      ctx.filter = 'none';
      return c;
    }

    function createPaddedCanvas(srcCanvas, pad = 28) {
      const c = document.createElement('canvas');
      c.width = srcCanvas.width + pad * 2;
      c.height = srcCanvas.height + pad * 2;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(srcCanvas, pad, pad);
      return c;
    }

    function scoreScanResult(res) {
      if (!res) return -1;
      const confs = res.tileConfidences || res.confidences;
      if (!Array.isArray(confs) || confs.length !== 64) {
        return res.reliable ? 128 : 20;
      }
      let good = 0;
      let sum = 0;
      for (const c of confs) {
        if (c >= 0.7) good++;
        sum += c;
      }
      return good * 2 + (sum / 64);
    }

    async function tryRecognizeCanvas(recognizer, canvas, allowPad = true) {
      let res = await recognizer.recognize(await canvasToBlob(canvas));
      if (!res && allowPad) {
        res = await recognizer.recognize(await canvasToBlob(createPaddedCanvas(canvas, 28)));
      }
      return res;
    }

    function flipPlacement180(placement) {
      return placement.split('/').reverse().map(row => row.split('').reverse().join('')).join('/');
    }

    async function runRecognitionOnCanvas(targetCanvas, isCropped) {
      setSnapStatus('Loading neural network & scanning 64 squares...');
      const btnAuto = document.getElementById('btnAutoDetect');
      btnExtractFen.disabled = true;
      btnAuto.disabled = true;
      btnFloatingExtract.disabled = true;

      try {
        const recognizer = await getRecognizer();
        const candidates = [];

        if (!isCropped) {
          const rawRes = await tryRecognizeCanvas(recognizer, targetCanvas, false);
          if (rawRes) candidates.push({ label: 'raw', res: rawRes, score: scoreScanResult(rawRes) });
        } else {
          // Pass 1: Exact raw crop
          const rawRes = await tryRecognizeCanvas(recognizer, targetCanvas, true);
          if (rawRes) candidates.push({ label: 'raw', res: rawRes, score: scoreScanResult(rawRes) });

          // Pass 2: Exact crop descreened (never trims outer ranks/files!)
          const rawPerfect = rawRes && rawRes.reliable && scoreScanResult(rawRes) >= 128.9;
          if (!rawPerfect || chkHatchedBook.checked) {
            const desc1 = createDescreenedCanvas(targetCanvas, 2.2);
            const rDesc1 = await tryRecognizeCanvas(recognizer, desc1, true);
            if (rDesc1) candidates.push({ label: 'descreened', res: rDesc1, score: scoreScanResult(rDesc1) });
          }

          // Pass 3: Border-trim fallback ONLY if neither raw nor descreened could find any grid
          if (!candidates.length) {
            const inset8 = createInsetCanvas(targetCanvas, 0.08);
            const rInset = await tryRecognizeCanvas(
              recognizer,
              chkHatchedBook.checked ? createDescreenedCanvas(inset8, 2.2) : inset8,
              true
            );
            if (rInset) candidates.push({ label: 'border-trimmed fallback', res: rInset, score: scoreScanResult(rInset) });
          }
        }

        if (!candidates.length) {
          setSnapStatus('No chessboard grid detected. Align the 8x8 grid tightly on the 64 squares (inside a-h / 1-8) and try again.', 'err');
          return;
        }

        candidates.sort((a, b) => b.score - a.score);
        const best = candidates[0];
        const result = best.res;

        const { placement, orientation } = resolveOrientation(result.placement);
        const isBlackBottom = String(orientation).toLowerCase().startsWith('b');
        const detectedTurn = isBlackBottom ? 'b' : 'w';
        const fen = placementToFen(placement, detectedTurn);

        const lowConfIds = getLowConfSquareIds(result, orientation);
        setLowConfidenceSquares(lowConfIds);
        setFlipped(isBlackBottom);
        loadFen(fen, { rememberAsReset: true, clearLowConf: false });

        if (result.reliable) {
          setSnapStatus(`FEN extracted (${orientation} at bottom, pass: ${best.label}). Record moves/variations or type Answer below.`, 'ok');
          cropConfidenceText.textContent = `Extracted (${orientation} at bottom, ${best.label}).`;
        } else {
          setSnapStatus(`Extracted (${best.label}), ${lowConfIds.length} square(s) had low confidence (marked amber). Verify on board.`, 'warn');
          cropConfidenceText.textContent = `${lowConfIds.length} low-confidence square(s) marked amber.`;
        }
      } catch (err) {
        console.error(err);
        setSnapStatus(`Recognition error: ${err.message || err}`, 'err');
      } finally {
        btnExtractFen.disabled = !getCropPx();
        updateScanButtons();
        btnFloatingExtract.disabled = false;
      }
    }

    async function extractCurrentCrop() {
      const cpx = getCropPx();
      if (!cpx || cpx.w < 20 || cpx.h < 20) return;

      const out = document.createElement('canvas');
      out.width = Math.round(cpx.w);
      out.height = Math.round(cpx.h);
      out.getContext('2d').drawImage(docCanvas, cpx.x, cpx.y, cpx.w, cpx.h, 0, 0, out.width, out.height);

      croppedPreview.src = out.toDataURL('image/png');
      cropPreviewRow.classList.add('active');
      await runRecognitionOnCanvas(out, true);
    }

    btnExtractFen.addEventListener('click', extractCurrentCrop);
    btnFloatingExtract.addEventListener('click', extractCurrentCrop);

    // -------------------------------------------------------------------------
    // Automatic PDF / Image Board Detection, FEN Queue & Downloads
    // -------------------------------------------------------------------------
    function updateScanButtons() {
      const hasPositions = detectedPositions.length > 0;
      const pdfReady = sourceKind === 'pdf' && !!pdfDoc;
      if (btnScanPdf) {
        btnScanPdf.style.display = pdfReady ? 'inline-flex' : 'none';
        btnScanPdf.disabled = scanInProgress || !pdfReady;
      }
      if (btnAutoDetect) btnAutoDetect.disabled = scanInProgress || !sourceKind;
      if (btnCancelScan) btnCancelScan.style.display = scanInProgress ? 'inline-flex' : 'none';
      if (btnCopyAllFens) btnCopyAllFens.disabled = !hasPositions || scanInProgress;
      if (btnDownloadFens) btnDownloadFens.disabled = !hasPositions || scanInProgress;
      if (btnDownloadCsv) btnDownloadCsv.disabled = !hasPositions || scanInProgress;
    }

    function setScanProgress(msg) {
      if (!scanProgressEl) return;
      if (msg) {
        scanProgressEl.textContent = msg;
        scanProgressEl.style.display = 'block';
        setSnapStatus(msg);
      } else {
        scanProgressEl.textContent = '';
        scanProgressEl.style.display = 'none';
      }
    }

    function resetDetectedState() {
      detectedPositions = [];
      activeDetectedId = null;
      nextDetectedId = 1;
      if (scanProgressEl) {
        scanProgressEl.textContent = '';
        scanProgressEl.style.display = 'none';
      }
      renderDetectedList();
      updateScanButtons();
    }

    function restoreScanBackupIfEmpty() {
      const backup = scanBackup;
      scanBackup = null;
      if (detectedPositions.length === 0 && backup && backup.positions.length) {
        detectedPositions = backup.positions;
        activeDetectedId = backup.activeId;
        const active = detectedPositions.find(p => p.id === activeDetectedId);
        if (active) crop = { ...active.box };
        drawOverlay();
        return true;
      }
      return false;
    }

    function cancelActiveScan() {
      activeScanToken++;
      if (scanInProgress) {
        scanInProgress = false;
        ocrProgressHandler = null;
        const restored = restoreScanBackupIfEmpty();
        setScanProgress(null);
        updateScanButtons();
        renderDetectedList();
        if (sourceKind) {
          setSnapStatus(
            restored ? 'Auto-scan stopped. Previous results kept.'
              : detectedPositions.length ? 'Auto-scan stopped. Partial results kept.'
                : 'Auto-scan stopped.',
            'warn'
          );
        }
      } else {
        updateScanButtons();
      }
    }

    function throwIfScanCancelled(token) {
      if (token !== activeScanToken) {
        const err = new Error('Scan cancelled');
        err.name = 'ScanCancelledError';
        throw err;
      }
    }

    function syncActiveDetectionFromFen() {
      if (suppressDetectedSync || !activeDetectedId) return;
      const pos = detectedPositions.find(p => p.id === activeDetectedId);
      if (!pos) return;
      const nextFen = String(getFen() || '').trim();
      if (pos.fen === nextFen) return;
      pos.fen = nextFen;
      pos.toMove = nextFen.split(/\s+/)[1] === 'b' ? 'b' : 'w';
      pos.edited = true;
      renderDetectedList();
    }

    function createScanBadge(text, cls = '') {
      const span = document.createElement('span');
      span.className = `scan-badge ${cls}`.trim();
      span.textContent = text;
      return span;
    }

    function updateDetectedNav() {
      if (!detectedNavEl) return;
      const count = detectedPositions.length;
      detectedNavEl.classList.toggle('active', count > 0);
      if (!count) return;
      const activeIdx = detectedPositions.findIndex(p => p.id === activeDetectedId);
      const shownIdx = activeIdx >= 0 ? activeIdx : 0;
      if (detectedNavLabelEl) detectedNavLabelEl.textContent = `Position ${shownIdx + 1} of ${count}`;
      const disabled = scanInProgress || count < 2;
      if (btnPrevDetected) btnPrevDetected.disabled = disabled;
      if (btnNextDetected) btnNextDetected.disabled = disabled;
    }

    function stepDetectedPosition(delta) {
      if (!detectedPositions.length || scanInProgress) return;
      let idx = detectedPositions.findIndex(p => p.id === activeDetectedId);
      if (idx < 0) idx = delta > 0 ? -1 : 0;
      const nextIdx = (idx + delta + detectedPositions.length) % detectedPositions.length;
      selectDetectedPosition(detectedPositions[nextIdx].id);
    }

    btnPrevDetected.addEventListener('click', () => stepDetectedPosition(-1));
    btnNextDetected.addEventListener('click', () => stepDetectedPosition(1));

    function renderDetectedList() {
      if (!scanListEl || !scanPanel) return;
      scanPanel.classList.toggle('active', !!sourceKind);
      const count = detectedPositions.length;

      if (scanCountEl) {
        if (scanInProgress) {
          scanCountEl.textContent = count ? `Scanning... ${count} position(s) found so far` : 'Scanning... no positions found yet';
        } else if (count) {
          scanCountEl.textContent = `${count} position${count === 1 ? '' : 's'} detected — click one to load its FEN`;
        } else {
          scanCountEl.textContent = sourceKind ? 'No positions detected yet' : 'No positions scanned yet';
        }
      }

      updateScanButtons();
      updateDetectedNav();
      scanListEl.innerHTML = '';

      if (!count) {
        const empty = document.createElement('div');
        empty.className = 'scan-empty';
        empty.textContent = scanInProgress
          ? 'Scanning for chessboards — detected positions will appear here automatically.'
          : 'No chessboards detected yet. Click "Auto-Detect All Boards", or draw a crop box manually.';
        scanListEl.appendChild(empty);
        return;
      }

      for (const pos of detectedPositions) {
        const item = document.createElement('div');
        item.className = `scan-item${pos.id === activeDetectedId ? ' active' : ''}`;
        item.dataset.id = pos.id;

        const thumb = document.createElement('img');
        thumb.className = 'scan-thumb';
        thumb.alt = `Chessboard position ${pos.displayNo}`;
        thumb.src = pos.thumb || '';

        const info = document.createElement('div');
        info.className = 'scan-info';

        const titleRow = document.createElement('div');
        titleRow.className = 'scan-title-row';
        const title = document.createElement('span');
        title.textContent = `Position #${pos.displayNo}`;
        titleRow.appendChild(title);
        titleRow.appendChild(createScanBadge(pos.toMove === 'b' ? 'Black to move' : 'White to move', 'info'));
        if (sourceKind === 'pdf') titleRow.appendChild(createScanBadge(`Page ${pos.page}`));
        if (pos.orientation === 'black') titleRow.appendChild(createScanBadge('Black at bottom'));
        titleRow.appendChild(createScanBadge(
          pos.reliable ? `${Math.round((pos.confidence || 0) * 100)}%` : 'Review position',
          pos.reliable ? 'ok' : 'warn'
        ));
        if (pos.edited) titleRow.appendChild(createScanBadge('Edited', 'info'));

        const fenEl = document.createElement('div');
        fenEl.className = 'scan-fen';
        fenEl.textContent = pos.fen;

        info.appendChild(titleRow);
        info.appendChild(fenEl);

        const actions = document.createElement('div');
        actions.className = 'scan-actions';

        const loadBtn = document.createElement('button');
        loadBtn.type = 'button';
        loadBtn.className = `btn btn-sm${pos.id === activeDetectedId ? ' btn-primary' : ''}`;
        loadBtn.textContent = pos.id === activeDetectedId ? 'Loaded' : 'Load';
        loadBtn.addEventListener('click', e => {
          e.stopPropagation();
          selectDetectedPosition(pos.id);
        });

        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'btn btn-sm';
        copyBtn.textContent = 'Copy';
        copyBtn.addEventListener('click', async e => {
          e.stopPropagation();
          try {
            await navigator.clipboard.writeText(pos.fen);
            copyBtn.textContent = 'Copied!';
            setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1200);
          } catch {
            setSnapStatus('Clipboard blocked. Select the FEN text or use Download instead.', 'warn');
          }
        });

        const dlBtn = document.createElement('button');
        dlBtn.type = 'button';
        dlBtn.className = 'btn btn-sm';
        dlBtn.textContent = '.FEN';
        dlBtn.title = 'Download this position as a .fen file';
        dlBtn.addEventListener('click', e => {
          e.stopPropagation();
          downloadPositionFen(pos);
        });

        actions.appendChild(loadBtn);
        actions.appendChild(copyBtn);
        actions.appendChild(dlBtn);

        item.appendChild(thumb);
        item.appendChild(info);
        item.appendChild(actions);
        item.addEventListener('click', () => selectDetectedPosition(pos.id));
        scanListEl.appendChild(item);
      }
      updateDetectedNav();
    }

    function downloadPositionFen(pos) {
      const base = sanitizeFileBase(docFilenameEl.textContent || 'position');
      downloadTextFile(`${base}_position_${pos.displayNo}.fen`, `${pos.fen}\n`);
      setSnapStatus(`Downloaded position #${pos.displayNo} as ${base}_position_${pos.displayNo}.fen`, 'ok');
    }

    function reindexDetectedPositions() {
      detectedPositions.sort((a, b) => a.page - b.page || a.orderInPage - b.orderInPage);
      detectedPositions.forEach((pos, i) => {
        pos.listIndex = i + 1;
        pos.displayNo = Number.isFinite(pos.number) && pos.number > 0 ? pos.number : i + 1;
      });
    }

    // -------------------------------------------------------------------------
    // ChessGo answer key (Import Ans): reads the "Answers:" page of the opened PDF
    // -------------------------------------------------------------------------
    function resetChessGoAnswers() {
      chessGoAnswers = {};
      chessGoAnswersPage = null;
      chessGoAnswersPromise = null;
    }

    async function extractChessGoAnswersFromDocument(doc) {
      for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
        const page = await doc.getPage(pageNum);
        const textContent = await page.getTextContent();
        const answers = parseChessGoAnswers(pdfTextContentToItems(textContent));
        if (Object.keys(answers).length) return { page: pageNum, answers };
      }
      return { page: null, answers: {} };
    }

    function ensureChessGoAnswers() {
      const doc = pdfDoc;
      if (!doc) return Promise.resolve({ page: null, answers: {} });
      if (!chessGoAnswersPromise) {
        chessGoAnswersPromise = extractChessGoAnswersFromDocument(doc)
          .then(result => {
            if (pdfDoc === doc) {
              chessGoAnswers = result.answers;
              chessGoAnswersPage = result.page;
            }
            return result;
          })
          .catch(err => {
            console.warn('ChessGo answers could not be read from this PDF:', err);
            if (pdfDoc === doc) chessGoAnswersPromise = null;
            return { page: null, answers: {} };
          });
      }
      return chessGoAnswersPromise;
    }

    async function importAnswerForPosition(pos, { apply = true } = {}) {
      if (!pos) return { ok: false, reason: 'no-position' };
      const { page, answers } = await ensureChessGoAnswers();
      if (apply && activeDetectedId !== pos.id) return { ok: false, reason: 'stale' };
      if (!Object.keys(answers || {}).length) return { ok: false, reason: 'no-answers' };

      const fen = String(getFen() || pos.fen || '').trim();
      const preferred = [pos.number, pos.displayNo].filter(n => Number.isFinite(n) && n > 0);
      const resolved = resolveChessGoAnswer(answers, fen, preferred);
      if (!resolved || !resolved.tokens.length) return { ok: false, reason: 'no-match', page };

      const movetext = formatImportedMovetext(resolved.tokens, fen);
      if (apply) {
        try {
          setAnswer(movetext);
        } catch (err) {
          console.warn('Could not fill the imported answer:', err);
        }
      }
      return {
        ok: true,
        number: resolved.number,
        matchedBy: resolved.matchedBy,
        legal: resolved.legal,
        movetext,
        page,
      };
    }

    async function importActiveAnswer() {
      const pos = detectedPositions.find(p => p.id === activeDetectedId);
      if (!pos) {
        setSnapStatus('Import Ans: load a position from a ChessGo PDF first, then press Import Ans again.', 'warn');
        return false;
      }
      setSnapStatus('Import Ans: reading the PDF answers page...');
      let imported;
      try {
        imported = await importAnswerForPosition(pos, { apply: true });
      } catch (err) {
        console.warn('Import Ans failed:', err);
        imported = { ok: false, reason: 'error' };
      }
      if (!imported || imported.reason === 'stale') return false;

      if (imported.ok) {
        const how = imported.matchedBy === 'legality' ? 'matched by checking legal moves' : 'matched by puzzle number';
        setSnapStatus(
          `Import Ans: answer #${imported.number} from page ${imported.page} (${how}) -> ${imported.movetext}` +
            (imported.legal ? '' : ' — warning: these moves do not replay on this board, verify the FEN.'),
          imported.legal ? 'ok' : 'warn'
        );
        return true;
      }
      if (imported.reason === 'no-answers') {
        setSnapStatus(
          `Import Ans: this PDF has no readable "Answers:" page, so position #${pos.displayNo} stays as it is. Type or record the answer manually.`,
          'warn'
        );
      } else if (imported.reason === 'no-match') {
        setSnapStatus(
          `Import Ans: the answers page has no answer for position #${pos.number || pos.displayNo}. Type or record it manually.`,
          'warn'
        );
      } else {
        setSnapStatus('Import Ans: could not import an answer for this position. Type or record it manually.', 'warn');
      }
      return false;
    }

    async function selectDetectedPosition(id, { skipPageRender = false } = {}) {
      const pos = detectedPositions.find(p => p.id === id);
      if (!pos) return;
      if (isRecording()) stopRecording(true);

      activeDetectedId = pos.id;
      if (sourceKind === 'pdf' && pos.page !== currentPage && !skipPageRender) {
        await renderPdfPage(pos.page, false, { fromSelection: true });
      }

      crop = { ...pos.box };
      setLowConfidenceSquares(pos.lowConfSquares || []);
      // Match the printed board: puzzles printed from Black's side are shown Black at bottom.
      setFlipped(pos.orientation === 'black');
      suppressDetectedSync = true;
      try {
        loadFen(pos.fen, { rememberAsReset: true, clearLowConf: false });
      } finally {
        suppressDetectedSync = false;
      }

      croppedPreview.src = pos.thumb || '';
      cropPreviewRow.classList.add('active');
      cropConfidenceText.textContent = pos.reliable
        ? `Auto-loaded #${pos.displayNo} (${pos.toMove === 'b' ? 'Black' : 'White'} to move, ${Math.round((pos.confidence || 0) * 100)}% confident).`
        : `Auto-loaded #${pos.displayNo} — ${pos.lowConfSquares.length} low-confidence square(s) marked amber. Verify board.`;

      drawOverlay();
      renderDetectedList();

      let importedNote = '';
      let importedWarn = false;
      try {
        const imported = await importAnswerForPosition(pos, { apply: true });
        if (activeDetectedId !== pos.id) return;
        if (imported && imported.ok) {
          importedNote = imported.legal
            ? ` Answer #${imported.number} imported from the PDF answers page.`
            : ` Answer #${imported.number} imported, but it does not replay on this board — verify the FEN.`;
          importedWarn = !imported.legal;
        }
      } catch (err) {
        console.warn('Auto-import of ChessGo answer failed:', err);
      }
      if (activeDetectedId !== pos.id) return;
      setSnapStatus(
        `Loaded position #${pos.displayNo} from page ${pos.page} (${pos.toMove === 'b' ? 'Black' : 'White'} to move). FEN is ready to copy or download.` + importedNote,
        importedWarn ? 'warn' : pos.reliable ? 'ok' : 'warn'
      );
    }

    function collectOcrWords(blocks) {
      const words = [];
      for (const block of blocks || []) {
        for (const para of block.paragraphs || []) {
          for (const line of para.lines || []) {
            for (const word of line.words || []) {
              const text = String(word.text || '').trim();
              if (!text || !word.bbox) continue;
              words.push({
                text,
                x0: word.bbox.x0, y0: word.bbox.y0,
                x1: word.bbox.x1, y1: word.bbox.y1
              });
            }
          }
        }
      }
      return words;
    }

    async function getOcrWorker() {
      if (!ocrWorkerPromise) {
        ocrWorkerPromise = (async () => {
          const mod = await import(TESSERACT_ESM_URL);
          const Tess = mod.default || mod;
          const worker = await Tess.createWorker('eng', 1, {
            workerPath: TESSERACT_WORKER_URL,
            corePath: TESSERACT_CORE_URL,
            langPath: TESSERACT_LANG_URL,
            logger: m => { if (ocrProgressHandler) ocrProgressHandler(m); }
          });
          await worker.setParameters({
            tessedit_pageseg_mode: '11',
            preserve_interword_spaces: '1'
          });
          return worker;
        })().catch(err => {
          ocrWorkerPromise = null;
          throw err;
        });
      }
      return ocrWorkerPromise;
    }

    async function readPageOcrWords(pageCanvas, pageLabel, token) {
      if (ocrUnavailable) return { words: [], ok: false };
      try {
        setScanProgress(`${pageLabel}: loading caption reader...`);
        ocrProgressHandler = m => {
          if (token !== activeScanToken || !m) return;
          if (m.status === 'recognizing text') {
            setScanProgress(`${pageLabel}: reading White/Black captions (${Math.round((m.progress || 0) * 100)}%)...`);
          }
        };
        const worker = await getOcrWorker();
        throwIfScanCancelled(token);
        const { data } = await worker.recognize(pageCanvas, {}, { blocks: true, text: false });
        throwIfScanCancelled(token);
        return { words: collectOcrWords(data.blocks), ok: true };
      } catch (err) {
        if (err && err.name === 'ScanCancelledError') throw err;
        console.warn('Caption OCR unavailable; defaulting side-to-move to White.', err);
        ocrUnavailable = true;
        return { words: [], ok: false };
      } finally {
        ocrProgressHandler = null;
      }
    }

    function captionInfoForBox(boxPx, words) {
      if (!words || !words.length) {
        return { toMove: null, number: null, text: '' };
      }
      const bw = boxPx.x1 - boxPx.x0;
      const bh = boxPx.y1 - boxPx.y0;
      const regions = [
        { y0: boxPx.y1 - bh * 0.035, y1: boxPx.y1 + bh * 0.14 },
        { y0: boxPx.y0 - bh * 0.14, y1: boxPx.y0 + bh * 0.035 }
      ];

      let nearby = [];
      for (const region of regions) {
        nearby = words.filter(w => {
          const cx = (w.x0 + w.x1) / 2;
          const cy = (w.y0 + w.y1) / 2;
          return cy >= region.y0 && cy <= region.y1 &&
            cx >= boxPx.x0 - bw * 0.08 && cx <= boxPx.x1 + bw * 0.08;
        }).sort((a, b) => a.x0 - b.x0);
        if (nearby.length) break;
      }

      const text = nearby.map(w => w.text).join(' ').replace(/\s+/g, ' ').trim();
      const lower = text.toLowerCase();

      let toMove = null;
      const whiteIdx = nearby.findIndex(w => /white|wh[i1l]te|whlte/i.test(w.text));
      const blackIdx = nearby.findIndex(w => /black|bl[ae3]ck|b1ack/i.test(w.text));
      if (blackIdx >= 0 && whiteIdx < 0) toMove = 'b';
      else if (whiteIdx >= 0 && blackIdx < 0) toMove = 'w';
      else if (blackIdx >= 0 && whiteIdx >= 0) {
        const playIdx = nearby.findIndex(w => /play|move/i.test(w.text));
        if (playIdx >= 0) {
          const distW = Math.abs(whiteIdx - playIdx);
          const distB = Math.abs(blackIdx - playIdx);
          toMove = distB <= distW ? 'b' : 'w';
        } else {
          toMove = /black\s*(?:to\s*)?(?:play|move)/i.test(lower) ? 'b' : 'w';
        }
      }

      let number = null;
      const numMatch = text.match(/(?:^|\s)(\d{1,3})\s*[\.\)]\s*(?:white|black|wh|bl)/i) ||
        text.match(/(?:^|\s)(\d{1,3})\s*[\.\)]/);
      if (numMatch) number = parseInt(numMatch[1], 10);

      const cleanCaption = toMove
        ? `${number ? `${number}. ` : ''}${toMove === 'b' ? 'Black' : 'White'} to play`
        : '';
      return { toMove, number: number || null, text: cleanCaption || text };
    }

    function getLowConfSquareIds(result, orientation) {
      const ids = [];
      const confs = result.tileConfidences || result.confidences;
      if (!Array.isArray(confs) || confs.length !== 64) return ids;
      const isBlackBottom = String(orientation).toLowerCase().startsWith('b');
      for (let i = 0; i < 64; i++) {
        if (confs[i] < 0.7) {
          const r = isBlackBottom ? Math.floor(i / 8) : 7 - Math.floor(i / 8);
          const c = isBlackBottom ? 7 - (i % 8) : (i % 8);
          ids.push(`${r},${c}`);
        }
      }
      return ids;
    }

    function isPlausibleChessPlacement(placement) {
      let whiteKings = 0;
      let blackKings = 0;
      for (const ch of placement || '') {
        if (ch === 'K') whiteKings++;
        else if (ch === 'k') blackKings++;
      }
      return whiteKings === 1 && blackKings === 1;
    }

    function sortBoxesReadingOrder(boxes) {
      const rows = [];
      for (const box of [...boxes].sort((a, b) => a.y - b.y || a.x - b.x)) {
        const centerY = box.y + box.h / 2;
        const row = rows.find(r => Math.abs(centerY - r.centerY) <= Math.max(box.h, r.height) * 0.42);
        if (row) {
          row.items.push(box);
          row.centerY = (row.centerY * (row.items.length - 1) + centerY) / row.items.length;
        } else {
          rows.push({ centerY, height: box.h, items: [box] });
        }
      }
      rows.sort((a, b) => a.centerY - b.centerY);
      return rows.flatMap(r => r.items.sort((a, b) => a.x - b.x));
    }

    function boxesOverlap(a, b) {
      const ix0 = Math.max(a.x, b.x);
      const iy0 = Math.max(a.y, b.y);
      const ix1 = Math.min(a.x + a.w, b.x + b.w);
      const iy1 = Math.min(a.y + a.h, b.y + b.h);
      if (ix1 <= ix0 || iy1 <= iy0) return 0;
      const inter = (ix1 - ix0) * (iy1 - iy0);
      const union = a.w * a.h + b.w * b.h - inter;
      return union > 0 ? inter / union : 0;
    }

    function findDensityRuns(density, threshold, maxGap, minLength) {
      const runs = [];
      let start = -1;
      let last = -1;
      for (let i = 0; i < density.length; i++) {
        if (density[i] > threshold) {
          if (start < 0) start = i;
          last = i;
        } else if (start >= 0 && i - last > maxGap) {
          if (last - start + 1 >= minLength) runs.push([start, last]);
          start = -1;
        }
      }
      if (start >= 0 && last - start + 1 >= minLength) runs.push([start, last]);
      return runs;
    }

    // Finds large square ink blocks (chessboards) using row/column projections of
    // everything that differs from the page background. Handles multiple boards
    // per page and all four board orientations without relying on the board finder
    // seeing the entire page at once.
    function segmentBoardCandidatesByInk(pageCanvas) {
      const maxDim = 1000;
      const scale = Math.min(1, maxDim / Math.max(pageCanvas.width, pageCanvas.height));
      const aw = Math.max(1, Math.round(pageCanvas.width * scale));
      const ah = Math.max(1, Math.round(pageCanvas.height * scale));
      const c = document.createElement('canvas');
      c.width = aw;
      c.height = ah;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(pageCanvas, 0, 0, aw, ah);

      let data;
      try {
        data = ctx.getImageData(0, 0, aw, ah).data;
      } catch {
        return [];
      }

      const gray = new Uint8Array(aw * ah);
      for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
        gray[i] = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
      }

      const borderSamples = [];
      const strip = Math.max(2, Math.round(Math.min(aw, ah) * 0.012));
      for (let x = 0; x < aw; x += 3) {
        for (let y = 0; y < strip; y++) {
          borderSamples.push(gray[y * aw + x]);
          borderSamples.push(gray[(ah - 1 - y) * aw + x]);
        }
      }
      for (let y = 0; y < ah; y += 3) {
        for (let x = 0; x < strip; x++) {
          borderSamples.push(gray[y * aw + x]);
          borderSamples.push(gray[y * aw + (aw - 1 - x)]);
        }
      }
      borderSamples.sort((a, b) => a - b);
      const bgLuma = borderSamples.length ? borderSamples[Math.floor(borderSamples.length / 2)] : 255;

      const ink = new Uint8Array(aw * ah);
      const diffThreshold = 18;
      for (let i = 0; i < gray.length; i++) {
        ink[i] = Math.abs(gray[i] - bgLuma) > diffThreshold ? 1 : 0;
      }

      const rowDensity = new Float32Array(ah);
      for (let y = 0; y < ah; y++) {
        let count = 0;
        const off = y * aw;
        for (let x = 0; x < aw; x++) count += ink[off + x];
        rowDensity[y] = count / aw;
      }

      const minSide = Math.min(aw, ah) * 0.12;
      const minRun = Math.max(30, Math.round(minSide * 0.64));
      const gap = Math.max(2, Math.round(Math.min(aw, ah) * 0.003));
      const densityThreshold = 0.08;
      const rowRuns = findDensityRuns(rowDensity, densityThreshold, gap, minRun);
      const candidates = [];

      for (const [y0, y1] of rowRuns) {
        const bandH = y1 - y0 + 1;
        let rowSum = 0;
        for (let y = y0; y <= y1; y++) rowSum += rowDensity[y];
        if (rowSum / bandH < 0.09) continue;

        const colDensity = new Float32Array(aw);
        for (let x = 0; x < aw; x++) {
          let count = 0;
          for (let y = y0; y <= y1; y++) count += ink[y * aw + x];
          colDensity[x] = count / bandH;
        }

        for (const [x0, x1] of findDensityRuns(colDensity, densityThreshold, gap, minRun)) {
          const bw = x1 - x0 + 1;
          let colSum = 0;
          for (let x = x0; x <= x1; x++) colSum += colDensity[x];
          if (colSum / bw < 0.09) continue;
          const ratio = bw / bandH;
          if (ratio <= 0.66 || ratio >= 1.52) continue;
          candidates.push({
            x: x0 / aw,
            y: y0 / ah,
            w: bw / aw,
            h: bandH / ah
          });
        }
      }

      return candidates;
    }

    async function locateBoardInCandidate(pageCanvas, candidateBox, recognizer, token) {
      const W = pageCanvas.width;
      const H = pageCanvas.height;
      const bx = candidateBox.x * W;
      const by = candidateBox.y * H;
      const bw = candidateBox.w * W;
      const bh = candidateBox.h * H;
      const pad = Math.max(10, Math.max(bw, bh) * 0.07);
      const sx = Math.max(0, Math.floor(bx - pad));
      const sy = Math.max(0, Math.floor(by - pad));
      const ex = Math.min(W, Math.ceil(bx + bw + pad));
      const ey = Math.min(H, Math.ceil(by + bh + pad));
      const cw = ex - sx;
      const ch = ey - sy;
      if (cw < 40 || ch < 40) return null;

      const c = document.createElement('canvas');
      c.width = cw;
      c.height = ch;
      c.getContext('2d').drawImage(pageCanvas, sx, sy, cw, ch, 0, 0, cw, ch);

      throwIfScanCancelled(token);
      const res = await recognizer.recognize(c);
      throwIfScanCancelled(token);
      if (!res) return null;

      const detScale = Math.min(1, 1600 / Math.max(cw, ch));
      const nx0 = (sx + res.corners.x0 / detScale) / W;
      const ny0 = (sy + res.corners.y0 / detScale) / H;
      const nx1 = (sx + res.corners.x1 / detScale) / W;
      const ny1 = (sy + res.corners.y1 / detScale) / H;
      const nw = nx1 - nx0;
      const nh = ny1 - ny0;
      if (nw <= 0 || nh <= 0) return null;
      if (Math.min(nw * W, nh * H) < Math.min(W, H) * 0.08) return null;
      const ratio = (nw * W) / (nh * H);
      if (ratio <= 0.72 || ratio >= 1.38) return null;
      return { x: nx0, y: ny0, w: nw, h: nh };
    }

    async function detectBoardBoxesOnPage(pageCanvas, recognizer, token, pageLabel) {
      const maxDetectDim = 1600;
      const scale = Math.min(1, maxDetectDim / Math.max(pageCanvas.width, pageCanvas.height));
      const dw = Math.max(1, Math.round(pageCanvas.width * scale));
      const dh = Math.max(1, Math.round(pageCanvas.height * scale));
      const work = document.createElement('canvas');
      work.width = dw;
      work.height = dh;
      const wctx = work.getContext('2d', { willReadFrequently: true });
      wctx.imageSmoothingEnabled = true;
      wctx.imageSmoothingQuality = 'high';
      wctx.drawImage(pageCanvas, 0, 0, dw, dh);

      const boxes = [];
      const addBox = box => {
        if (!box) return false;
        if (boxes.some(b => boxesOverlap(b, box) > 0.45)) return false;
        boxes.push(box);
        return true;
      };

      // Primary pass: segment obvious board blocks (works with any number of
      // boards per page and with white/light or coloured page backgrounds).
      const candidates = segmentBoardCandidatesByInk(pageCanvas);
      for (let i = 0; i < candidates.length; i++) {
        throwIfScanCancelled(token);
        setScanProgress(`${pageLabel}: checking board area ${i + 1} of ${candidates.length}...`);
        const located = await locateBoardInCandidate(pageCanvas, candidates[i], recognizer, token);
        addBox(located);
      }

      // Mask every board already found so the recognizer's own board finder can
      // discover anything segmentation missed (unusual themes, full-page scans).
      wctx.fillStyle = '#808080';
      for (const b of boxes) {
        wctx.fillRect(
          Math.floor(b.x * dw - 6), Math.floor(b.y * dh - 6),
          Math.ceil(b.w * dw + 12), Math.ceil(b.h * dh + 12)
        );
      }

      let consecutiveDuplicates = 0;
      for (let pass = 0; pass < 24 && boxes.length < 48; pass++) {
        throwIfScanCancelled(token);
        setScanProgress(`${pageLabel}: double-checking for missed boards...${boxes.length ? ` ${boxes.length} found` : ''}`);
        const res = await recognizer.recognize(work);
        throwIfScanCancelled(token);
        if (!res) break;

        const c = { ...res.corners };
        const bw = c.x1 - c.x0;
        const bh = c.y1 - c.y0;
        const ratio = bw / Math.max(1, bh);
        const validSize = bw >= Math.min(dw, dh) * 0.08 && bh >= Math.min(dw, dh) * 0.08;
        const validShape = ratio > 0.72 && ratio < 1.38;
        const normBox = { x: c.x0 / dw, y: c.y0 / dh, w: bw / dw, h: bh / dh };
        const added = validSize && validShape ? addBox(normBox) : false;

        if (added) consecutiveDuplicates = 0;
        else consecutiveDuplicates++;

        wctx.fillStyle = '#808080';
        wctx.fillRect(
          Math.floor(c.x0 - 6), Math.floor(c.y0 - 6),
          Math.ceil(bw + 12), Math.ceil(bh + 12)
        );

        if (consecutiveDuplicates >= 3) break;
      }

      return sortBoxesReadingOrder(boxes);
    }

    function createBoardCropCanvas(pageCanvas, box, marginRatio = 0.018) {
      const W = pageCanvas.width;
      const H = pageCanvas.height;
      const px0 = box.x * W;
      const py0 = box.y * H;
      const pw = box.w * W;
      const ph = box.h * H;
      const pad = Math.max(4, Math.max(pw, ph) * marginRatio);
      const sx = Math.max(0, Math.floor(px0 - pad));
      const sy = Math.max(0, Math.floor(py0 - pad));
      const ex = Math.min(W, Math.ceil(px0 + pw + pad));
      const ey = Math.min(H, Math.ceil(py0 + ph + pad));
      const cw = Math.max(1, ex - sx);
      const ch = Math.max(1, ey - sy);
      const upScale = Math.max(1, Math.min(2.4, 920 / Math.max(cw, ch)));
      const out = document.createElement('canvas');
      out.width = Math.round(cw * upScale);
      out.height = Math.round(ch * upScale);
      const ctx = out.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(pageCanvas, sx, sy, cw, ch, 0, 0, out.width, out.height);
      return out;
    }

    function createBoardThumbnail(cropCanvas, size = 144) {
      const c = document.createElement('canvas');
      c.width = size;
      c.height = size;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, size, size);
      const side = Math.min(cropCanvas.width, cropCanvas.height);
      const sx = (cropCanvas.width - side) / 2;
      const sy = (cropCanvas.height - side) / 2;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(cropCanvas, sx, sy, side, side, 0, 0, size, size);
      return c.toDataURL('image/jpeg', 0.86);
    }

    function scoreScanCandidate(res) {
      if (!res) return -1;
      return (res.reliable ? 200 : 0) + (res.plausible !== false ? 100 : 0) + scoreScanResult(res);
    }

    async function recognizeBoardCrop(recognizer, pageCanvas, box, token) {
      const margins = [0.018, 0.05, 0.0];
      const candidates = [];

      for (const margin of margins) {
        throwIfScanCancelled(token);
        const crop = createBoardCropCanvas(pageCanvas, box, margin);
        const res = await recognizer.recognize(crop);
        if (res) candidates.push({ res, crop });
        if (res && res.reliable && res.plausible !== false) break;

        if (res && chkHatchedBook.checked) {
          const desc = createDescreenedCanvas(crop, 2.2);
          const smoothRes = await recognizer.recognize(desc);
          if (smoothRes) candidates.push({ res: smoothRes, crop });
        }
        if (candidates.some(c => c.res.reliable && c.res.plausible !== false)) break;
      }

      if (!candidates.length) return null;
      candidates.sort((a, b) => scoreScanCandidate(b.res) - scoreScanCandidate(a.res));
      return candidates[0];
    }

    async function scanCanvasForPositions(pageCanvas, pageNum, token, pageLabel, { runOcr = true, pdfCaptionItems = [] } = {}) {
      const recognizer = await getRecognizer();
      throwIfScanCancelled(token);

      setScanProgress(`${pageLabel}: locating chessboards...`);
      const boxes = await detectBoardBoxesOnPage(pageCanvas, recognizer, token, pageLabel);
      if (!boxes.length) return [];

      const W = pageCanvas.width;
      const H = pageCanvas.height;
      // ChessGo PDFs have real text captions ("2. Black to play"); OCR is only needed
      // for boxes whose caption is not in the PDF text layer (scanned books/images).
      const pdfCaptions = boxes.map(box => captionFromPdfText(
        { x0: box.x * W, y0: box.y * H, x1: (box.x + box.w) * W, y1: (box.y + box.h) * H },
        pdfCaptionItems
      ));

      let ocr = { words: [], ok: false };
      if (runOcr && pdfCaptions.some(c => !c)) {
        ocr = await readPageOcrWords(pageCanvas, pageLabel, token);
      }

      const positions = [];
      for (let i = 0; i < boxes.length; i++) {
        throwIfScanCancelled(token);
        setScanProgress(`${pageLabel}: reading board ${i + 1} of ${boxes.length}...`);
        const box = boxes[i];
        const best = await recognizeBoardCrop(recognizer, pageCanvas, box, token);
        throwIfScanCancelled(token);
        if (!best) continue;

        const result = best.res;
        const { placement, orientation } = resolveOrientation(result.placement);
        if (!isPlausibleChessPlacement(placement)) continue;

        const boxPx = {
          x0: box.x * W, y0: box.y * H,
          x1: (box.x + box.w) * W, y1: (box.y + box.h) * H
        };
        const caption = pdfCaptions[i] || captionInfoForBox(boxPx, ocr.words);
        const toMove = caption.toMove || 'w';
        const fen = placementToFen(placement, toMove);
        const orientationName = String(orientation).toLowerCase().startsWith('b') ? 'black' : 'white';

        positions.push({
          id: `det-${nextDetectedId++}`,
          page: pageNum,
          orderInPage: i,
          box: { ...box },
          fen,
          placement,
          toMove,
          orientation: orientationName,
          number: caption.number,
          captionText: caption.text,
          captionDetected: !!caption.toMove,
          reliable: !!result.reliable,
          confidence: result.meanConfidence || 0,
          minConfidence: result.minConfidence || 0,
          lowConfSquares: getLowConfSquareIds(result, orientation),
          thumb: createBoardThumbnail(best.crop, 144),
          edited: false
        });
      }
      return positions;
    }

    // -------------------------------------------------------------------------
    // Scanned Workbook Format (framed hatched boards, e.g. "Mate in one" books)
    // Kept separate from the original ink-segmentation path above.
    // -------------------------------------------------------------------------
    function findLongDarkRunGroups(dark, W, H) {
      const collectRuns = (outerCount, innerCount, readDark, minLen) => {
        const runs = [];
        for (let a = 0; a < outerCount; a++) {
          let start = -1;
          let last = -1;
          for (let b = 0; b < innerCount; b++) {
            if (readDark(a, b)) {
              if (start < 0) start = b;
              last = b;
            } else if (start >= 0 && b - last > 1) {
              if (last - start + 1 >= minLen) runs.push({ pos: a, s: start, e: last });
              start = -1;
              last = -1;
            }
          }
          if (start >= 0 && last - start + 1 >= minLen) runs.push({ pos: a, s: start, e: last });
        }
        runs.sort((a, b) => a.pos - b.pos || a.s - b.s || a.e - b.e);
        const used = new Array(runs.length).fill(false);
        const groups = [];
        for (let i = 0; i < runs.length; i++) {
          if (used[i]) continue;
          used[i] = true;
          let p0 = runs[i].pos;
          let p1 = runs[i].pos;
          let s = runs[i].s;
          let e = runs[i].e;
          let count = 1;
          let changed = true;
          while (changed) {
            changed = false;
            for (let j = i + 1; j < runs.length; j++) {
              if (used[j]) continue;
              const q = runs[j];
              if (q.pos > p1 + 2) continue;
              const overlap = Math.min(e, q.e) - Math.max(s, q.s);
              const minSpan = Math.min(e - s, q.e - q.s);
              if (overlap > 0.8 * Math.max(1, minSpan)) {
                used[j] = true;
                p0 = Math.min(p0, q.pos);
                p1 = Math.max(p1, q.pos);
                s = Math.min(s, q.s);
                e = Math.max(e, q.e);
                count++;
                changed = true;
              }
            }
          }
          groups.push({ p0, p1, s, e, n: count });
        }
        return groups;
      };

      const minV = Math.max(20, Math.round(H * 0.14));
      const minH = Math.max(20, Math.round(W * 0.14));
      const vertical = collectRuns(W, H, (x, y) => dark[y * W + x] === 1, minV);
      const horizontal = collectRuns(H, W, (y, x) => dark[y * W + x] === 1, minH);
      return { vertical, horizontal };
    }

    function detectWorkbookBoardFrames(pageCanvas) {
      const W = pageCanvas.width;
      const H = pageCanvas.height;
      if (!W || !H) return [];
      let pixels;
      try {
        pixels = pageCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
      } catch {
        return [];
      }
      const dark = new Uint8Array(W * H);
      for (let i = 0, p = 0; i < dark.length; i++, p += 4) {
        const gray = 0.299 * pixels[p] + 0.587 * pixels[p + 1] + 0.114 * pixels[p + 2];
        dark[i] = gray < 128 ? 1 : 0;
      }

      const { vertical, horizontal } = findLongDarkRunGroups(dark, W, H);
      if (!vertical.length || !horizontal.length) return [];

      const tol = Math.max(8, 0.012 * H);
      const horizontalEdge = (y, left, right, width) => {
        const matches = [];
        for (const g of horizontal) {
          if (Math.abs((g.p0 + g.p1) / 2 - y) > tol) continue;
          const overlap = Math.min(g.e, right.p1) - Math.max(g.s, left.p0);
          if (overlap <= 0) continue;
          const cov = overlap / width;
          if (cov >= 0.8) matches.push({ ...g, cov });
        }
        if (!matches.length) return null;
        const strong = matches.filter(g => g.n >= 2);
        const use = strong.length ? strong : matches;
        return {
          p0: Math.min(...use.map(g => g.p0)),
          p1: Math.max(...use.map(g => g.p1)),
          cov: Math.max(...matches.map(g => g.cov))
        };
      };

      const rawFrames = [];
      for (let i = 0; i < vertical.length; i++) {
        for (let j = i + 1; j < vertical.length; j++) {
          const left = vertical[i];
          const right = vertical[j];
          if (right.p0 <= left.p1) continue;
          if (Math.abs(left.s - right.s) > tol || Math.abs(left.e - right.e) > tol) continue;
          const outerW = right.p1 - left.p0 + 1;
          const yTop = (left.s + right.s) / 2;
          const yBottom = (left.e + right.e) / 2;
          const outerH = yBottom - yTop;
          if (outerH <= 0) continue;
          const ratio = outerW / outerH;
          if (ratio <= 0.78 || ratio >= 1.28) continue;
          if (outerW < 0.12 * W) continue;

          const top = horizontalEdge(yTop, left, right, outerW);
          const bottom = horizontalEdge(yBottom, left, right, outerW);
          if (!top || !bottom || top.cov < 0.82 || bottom.cov < 0.82) continue;

          const outer = { x0: left.p0, y0: top.p0, x1: right.p1, y1: bottom.p1 };
          const inner = { x0: left.p1 + 1, y0: top.p1 + 1, x1: right.p0 - 1, y1: bottom.p0 - 1 };
          if (inner.x1 - inner.x0 < 0.1 * W || inner.y1 - inner.y0 < 0.1 * H) continue;
          const cx = (outer.x0 + outer.x1) / 2;
          const cy = (outer.y0 + outer.y1) / 2;
          if (rawFrames.some(f => {
            const fcx = (f.outer.x0 + f.outer.x1) / 2;
            const fcy = (f.outer.y0 + f.outer.y1) / 2;
            return Math.abs(fcx - cx) < 20 && Math.abs(fcy - cy) < 20;
          })) continue;
          rawFrames.push({ outer, inner });
        }
      }
      if (!rawFrames.length) return [];
      // Reading order: rows top-to-bottom, columns left-to-right.
      const withNorm = rawFrames.map(frame => ({
        x: frame.outer.x0 / W,
        y: frame.outer.y0 / H,
        w: (frame.outer.x1 - frame.outer.x0 + 1) / W,
        h: (frame.outer.y1 - frame.outer.y0 + 1) / H,
        _frame: frame
      }));
      return sortBoxesReadingOrder(withNorm).map(o => o._frame);
    }

    function getWorkbookSession() {
      ort.env.wasm.wasmPaths = ORT_WASM_BASE;
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.proxy = false;
      if (!workbookSessionPromise) {
        workbookSessionPromise = ort.InferenceSession.create(MODEL_URL, { executionProviders: ['wasm'] })
          .catch(err => { workbookSessionPromise = null; throw err; });
      }
      return workbookSessionPromise;
    }

    function createWorkbookBoardCrop(pageCanvas, inner) {
      const x = Math.round(inner.x0);
      const y = Math.round(inner.y0);
      const w = Math.max(1, Math.round(inner.x1 - inner.x0));
      const h = Math.max(1, Math.round(inner.y1 - inner.y0));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(pageCanvas, x, y, w, h, 0, 0, w, h);
      return c;
    }

    function canvasToGrayFloat(canvas) {
      const w = canvas.width;
      const h = canvas.height;
      const pixels = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
      const data = new Float32Array(w * h);
      for (let i = 0, p = 0; i < data.length; i++, p += 4) {
        data[i] = 0.299 * pixels[p] + 0.587 * pixels[p + 1] + 0.114 * pixels[p + 2];
      }
      return { data, width: w, height: h };
    }

    async function classifyWorkbookCrop(cropCanvas, filterCss = '') {
      let src = cropCanvas;
      if (filterCss) {
        const filtered = document.createElement('canvas');
        filtered.width = cropCanvas.width;
        filtered.height = cropCanvas.height;
        const fctx = filtered.getContext('2d', { willReadFrequently: true });
        fctx.fillStyle = '#ffffff';
        fctx.fillRect(0, 0, filtered.width, filtered.height);
        fctx.imageSmoothingEnabled = true;
        fctx.imageSmoothingQuality = 'high';
        fctx.filter = filterCss;
        fctx.drawImage(cropCanvas, 0, 0);
        fctx.filter = 'none';
        src = filtered;
      }
      const gray = canvasToGrayFloat(src);
      const tiles = extractTiles(gray, { x0: 0, y0: 0, x1: gray.width, y1: gray.height });
      const session = await getWorkbookSession();
      const output = await session.run({ tiles: new ort.Tensor('float32', tiles, [64, 1024]) });
      const probs = output.probs ? output.probs.data : output.output.data;
      return probsToPlacement(probs);
    }

    function isWorkbookPlacementSane(placement) {
      if (!isPlausibleChessPlacement(placement)) return false;
      const rows = String(placement || '').split('/');
      if (rows.length !== 8) return false;
      return !/[Pp]/.test(rows[0]) && !/[Pp]/.test(rows[7]);
    }

    function detectWorkbookOrientation(cropCanvas) {
      const w = cropCanvas.width;
      const h = cropCanvas.height;
      const d = cropCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
      let sumEven = 0, cntEven = 0, sumOdd = 0, cntOdd = 0;
      const tw = w / 8;
      const th = h / 8;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const x0 = Math.floor(c * tw + tw * 0.22);
          const x1 = Math.max(x0 + 1, Math.ceil((c + 1) * tw - tw * 0.22));
          const y0 = Math.floor(r * th + th * 0.22);
          const y1 = Math.max(y0 + 1, Math.ceil((r + 1) * th - th * 0.22));
          let sum = 0;
          let n = 0;
          for (let y = y0; y < y1; y += 2) {
            for (let x = x0; x < x1; x += 2) {
              const p = (y * w + x) * 4;
              sum += 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
              n++;
            }
          }
          const mean = sum / Math.max(1, n);
          if ((r + c) % 2 === 0) { sumEven += mean; cntEven++; }
          else { sumOdd += mean; cntOdd++; }
        }
      }
      const evenMean = cntEven ? sumEven / cntEven : 0;
      const oddMean = cntOdd ? sumOdd / cntOdd : 0;
      // Standard printed diagrams have a light square at top-left (a8).
      return evenMean >= oddMean ? 'white' : 'black';
    }

    function scoreWorkbookResult(res) {
      if (!res || !res.placement) return -Infinity;
      const sane = isWorkbookPlacementSane(res.placement);
      return (sane ? 1000 : 0) + (res.meanConfidence || 0) * 100 + (res.minConfidence || 0) * 10;
    }

    async function recognizeWorkbookBoard(pageCanvas, frame) {
      const crop = createWorkbookBoardCrop(pageCanvas, frame.inner);
      const candidates = [];
      const raw = await classifyWorkbookCrop(crop, '');
      if (raw) candidates.push({ res: raw, crop, method: 'direct' });

      const needsFallback = !raw || !isWorkbookPlacementSane(raw.placement) || (raw.meanConfidence || 0) < 0.9;
      if (needsFallback) {
        for (const filter of ['blur(1.2px)', 'blur(1.8px)']) {
          try {
            const res = await classifyWorkbookCrop(crop, filter);
            if (res) candidates.push({ res, crop, method: filter });
          } catch (err) {
            console.warn('Workbook fallback recognition failed:', filter, err);
          }
        }
      }
      if (!candidates.length) return null;
      candidates.sort((a, b) => scoreWorkbookResult(b.res) - scoreWorkbookResult(a.res));
      return candidates[0];
    }

    function getWorkbookOcrWorker() {
      if (!workbookOcrWorkerPromise) {
        workbookOcrWorkerPromise = (async () => {
          const mod = await import(TESSERACT_ESM_URL);
          const Tess = mod.default || mod;
          const worker = await Tess.createWorker('eng', 1, {
            workerPath: TESSERACT_WORKER_URL,
            corePath: TESSERACT_CORE_URL,
            langPath: TESSERACT_LANG_URL
          });
          await worker.setParameters({
            tessedit_pageseg_mode: '7',
            preserve_interword_spaces: '1'
          });
          return worker;
        })().catch(err => {
          workbookOcrWorkerPromise = null;
          throw err;
        });
      }
      return workbookOcrWorkerPromise;
    }

    function createWorkbookCaptionCanvas(pageCanvas, outer, { scale = 1, filter = '' } = {}) {
      const W = pageCanvas.width;
      const H = pageCanvas.height;
      const bw = outer.x1 - outer.x0;
      const bh = outer.y1 - outer.y0;
      const rx0 = Math.max(0, Math.round(outer.x0 - bw * 0.10));
      const rx1 = Math.min(W, Math.round(outer.x1));
      const ry0 = Math.max(0, Math.round(outer.y1 + bh * 0.09));
      const ry1 = Math.min(H, Math.round(outer.y1 + bh * 0.23));
      const sw = Math.max(1, rx1 - rx0);
      const sh = Math.max(1, ry1 - ry0);
      const dw = Math.max(1, Math.round(sw * scale));
      const dh = Math.max(1, Math.round(sh * scale));
      const c = document.createElement('canvas');
      c.width = dw + 40;
      c.height = dh + 30;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      if (filter) ctx.filter = filter;
      ctx.drawImage(pageCanvas, rx0, ry0, sw, sh, 20, 15, dw, dh);
      ctx.filter = 'none';
      return c;
    }

    function parseWorkbookCaption(rawText) {
      const text = String(rawText || '').replace(/\s+/g, ' ').trim();
      const lower = text.toLowerCase();
      const compact = lower.replace(/[^a-z0-9]/g, '');
      const hasPlay = /play|p1ay|pay/.test(compact);
      let toMove = null;
      if (hasPlay) {
        if (/black|blac|blak|8lack|b1ack/.test(compact)) toMove = 'b';
        else if (/white|whlte|whtte|wnteto/.test(compact) || (/^[^a-z]*w/.test(lower) && /pay$/.test(compact))) toMove = 'w';
      }
      let number = null;
      const numMatch = text.match(/(?:^|\D)(\d{1,3})\s*[.):,]/);
      if (numMatch) number = parseInt(numMatch[1], 10);
      const cleanCaption = toMove
        ? `${number ? `${number}. ` : ''}${toMove === 'b' ? 'Black' : 'White'} to Play`
        : text;
      return { toMove, number, text: cleanCaption || text };
    }

    async function readWorkbookCaption(pageCanvas, outer, token, pageLabel) {
      if (workbookOcrUnavailable) {
        return { toMove: null, number: null, text: '', captionDetected: false };
      }
      let worker;
      try {
        setScanProgress(`${pageLabel}: loading caption reader...`);
        worker = await getWorkbookOcrWorker();
        throwIfScanCancelled(token);
      } catch (err) {
        if (err && err.name === 'ScanCancelledError') throw err;
        console.warn('Workbook caption OCR unavailable; side-to-move defaults to White.', err);
        workbookOcrUnavailable = true;
        return { toMove: null, number: null, text: '', captionDetected: false };
      }
      try {
        const firstCanvas = createWorkbookCaptionCanvas(pageCanvas, outer);
        const first = await worker.recognize(firstCanvas);
        throwIfScanCancelled(token);
        const rawFirst = (first && first.data && first.data.text) || '';
        let parsed = parseWorkbookCaption(rawFirst);
        if (!parsed.toMove) {
          const retryCanvas = createWorkbookCaptionCanvas(pageCanvas, outer, { scale: 1.6, filter: 'contrast(1.25)' });
          const retry = await worker.recognize(retryCanvas);
          throwIfScanCancelled(token);
          const rawRetry = (retry && retry.data && retry.data.text) || '';
          const parsedRetry = parseWorkbookCaption(rawRetry);
          if (parsedRetry.toMove) parsed = parsedRetry;
        }
        return {
          toMove: parsed.toMove,
          number: parsed.number,
          text: parsed.text,
          captionDetected: !!parsed.toMove
        };
      } catch (err) {
        if (err && err.name === 'ScanCancelledError') throw err;
        console.warn('Workbook caption OCR failed for one board.', err);
        return { toMove: null, number: null, text: '', captionDetected: false };
      }
    }

    // ChessGo PDFs carry their captions ("2. Black to play") in the PDF text layer.
    // Reading them directly is exact and skips OCR; scanned books still fall back to OCR.
    function convertPdfTextItemsToCanvas(textContent, viewport) {
      const out = [];
      for (const item of pdfTextContentToItems(textContent)) {
        const text = String(item.str || '').replace(/\s+/g, ' ').trim();
        if (!text) continue;
        let x = item.x;
        let y = item.y;
        if (viewport && typeof viewport.convertToViewportPoint === 'function') {
          const point = viewport.convertToViewportPoint(item.x, item.y);
          x = point[0];
          y = point[1];
        }
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        out.push({ text, x, y });
      }
      return out;
    }

    function captionFromPdfText(outer, items) {
      if (!items || !items.length) return null;
      const bw = outer.x1 - outer.x0;
      const bh = outer.y1 - outer.y0;
      const nearby = items.filter(it =>
        it.y >= outer.y1 - bh * 0.1 && it.y <= outer.y1 + bh * 0.3 &&
        it.x >= outer.x0 - bw * 0.2 && it.x <= outer.x1 + bw * 0.05
      );
      if (!nearby.length) return null;
      const sorted = nearby.slice().sort((a, b) => b.y - a.y || a.x - b.x);
      const rows = [];
      for (const it of sorted) {
        const row = rows.find(r => Math.abs(r.y - it.y) <= 4);
        if (row) row.items.push(it);
        else rows.push({ y: it.y, items: [it] });
      }
      for (const row of rows) {
        const text = row.items.sort((a, b) => a.x - b.x).map(it => it.text).join(' ');
        if (!/to\s*play/i.test(text)) continue;
        const parsed = parseWorkbookCaption(text);
        if (parsed.toMove) {
          return { toMove: parsed.toMove, number: parsed.number, text: parsed.text, captionDetected: true };
        }
      }
      return null;
    }

    async function scanWorkbookPagePositions(pageCanvas, pageNum, token, pageLabel, frames, captionItems = []) {
      const W = pageCanvas.width;
      const H = pageCanvas.height;
      const captions = [];
      for (let i = 0; i < frames.length; i++) {
        throwIfScanCancelled(token);
        const textCaption = captionFromPdfText(frames[i].outer, captionItems);
        if (textCaption) {
          captions.push(textCaption);
          continue;
        }
        setScanProgress(`${pageLabel}: reading caption ${i + 1} of ${frames.length}...`);
        captions.push(await readWorkbookCaption(pageCanvas, frames[i].outer, token, pageLabel));
      }
      // Intro / example pages have no numbered "White/Black to Play" captions.
      if (!captions.some(c => c.toMove)) return [];

      const positions = [];
      for (let i = 0; i < frames.length; i++) {
        throwIfScanCancelled(token);
        setScanProgress(`${pageLabel}: reading board ${i + 1} of ${frames.length}...`);
        const best = await recognizeWorkbookBoard(pageCanvas, frames[i]);
        throwIfScanCancelled(token);
        if (!best) continue;
        const result = best.res;
        const orientation = detectWorkbookOrientation(best.crop);
        const placement = orientation === 'black' ? flipPlacement180(result.placement) : result.placement;
        if (!isPlausibleChessPlacement(placement)) continue;
        const caption = captions[i];
        const toMove = caption.toMove || 'w';
        const fen = placementToFen(placement, toMove);
        const orientationName = orientation;
        const inner = frames[i].inner;
        const sane = isWorkbookPlacementSane(placement);
        const reliable = sane && (result.minConfidence || 0) >= 0.7;
        positions.push({
          id: `det-${nextDetectedId++}`,
          page: pageNum,
          orderInPage: i,
          box: {
            x: inner.x0 / W,
            y: inner.y0 / H,
            w: (inner.x1 - inner.x0) / W,
            h: (inner.y1 - inner.y0) / H
          },
          fen,
          placement,
          toMove,
          orientation: orientationName,
          number: caption.number || null,
          captionText: caption.text || '',
          captionDetected: !!caption.toMove,
          reliable,
          confidence: result.meanConfidence || 0,
          minConfidence: result.minConfidence || 0,
          lowConfSquares: getLowConfSquareIds(result, orientation),
          thumb: createBoardThumbnail(best.crop, 144),
          edited: false
        });
      }
      return positions;
    }

    async function scanPdfPage(pageNum, recognizer, token) {
      const page = await pdfDoc.getPage(pageNum);
      throwIfScanCancelled(token);
      const unscaled = page.getViewport({ scale: 1 });
      const renderScale = Math.min(2.5, 1800 / Math.max(unscaled.width, unscaled.height));
      const viewport = page.getViewport({ scale: renderScale });
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.floor(viewport.width));
      c.height = Math.max(1, Math.floor(viewport.height));
      const ctx = c.getContext('2d', { willReadFrequently: true });
      setScanProgress(`Page ${pageNum}/${totalPages}: rendering for auto-detection...`);
      await page.render({ canvasContext: ctx, viewport }).promise;
      throwIfScanCancelled(token);
      let captionItems = [];
      try {
        const textContent = await page.getTextContent();
        throwIfScanCancelled(token);
        captionItems = convertPdfTextItemsToCanvas(textContent, viewport);
      } catch (err) {
        if (err && err.name === 'ScanCancelledError') throw err;
        console.warn('PDF caption text could not be read; falling back to OCR.', err);
      }
      const workbookFrames = detectWorkbookBoardFrames(c);
      if (workbookFrames.length) {
        return scanWorkbookPagePositions(c, pageNum, token, `Page ${pageNum}/${totalPages}`, workbookFrames, captionItems);
      }
      return scanCanvasForPositions(c, pageNum, token, `Page ${pageNum}/${totalPages}`, { pdfCaptionItems: captionItems });
    }

    function finishScanProgress() {
      scanInProgress = false;
      scanBackup = null;
      setScanProgress(null);
      updateScanButtons();
      renderDetectedList();
    }

    async function startPdfScan({ autoLoadFirst = true } = {}) {
      if (!pdfDoc || scanInProgress) return;
      const token = ++activeScanToken;
      scanInProgress = true;
      scanBackup = { positions: detectedPositions.slice(), activeId: activeDetectedId };
      ocrUnavailable = false;
      workbookOcrUnavailable = false;
      detectedPositions = [];
      activeDetectedId = null;
      nextDetectedId = 1;
      crop = null;
      renderDetectedList();
      drawOverlay();

      try {
        setScanProgress(`Preparing to scan ${totalPages} page(s)...`);
        const recognizer = await getRecognizer();
        throwIfScanCancelled(token);

        for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
          throwIfScanCancelled(token);
          const pagePositions = await scanPdfPage(pageNum, recognizer, token);
          throwIfScanCancelled(token);
          detectedPositions = detectedPositions.filter(p => p.page !== pageNum).concat(pagePositions);
          reindexDetectedPositions();
          renderDetectedList();
          if (autoLoadFirst && !activeDetectedId && detectedPositions.length) {
            await selectDetectedPosition(detectedPositions[0].id, { fromScan: true });
            throwIfScanCancelled(token);
          }
        }

        throwIfScanCancelled(token);
        finishScanProgress();

        if (detectedPositions.length) {
          const reviewCount = detectedPositions.filter(p => !p.reliable).length;
          const captionsUnavailable = ocrUnavailable || workbookOcrUnavailable;
          const captionMissing = !captionsUnavailable && detectedPositions.some(p => !p.captionDetected);
          const notes = [];
          if (reviewCount) notes.push(`${reviewCount} need review (amber)`);
          if (captionsUnavailable) notes.push('captions unavailable — side-to-move defaults to White');
          else if (captionMissing) notes.push('some captions were unclear — check "To Play" on those positions');
          setSnapStatus(
            `Auto-scan complete: ${detectedPositions.length} position(s) found across ${totalPages} page(s).` +
            (notes.length ? ` Note: ${notes.join('; ')}.` : '') +
            ' Click a position to load it, or download all FENs.',
            notes.length ? 'warn' : 'ok'
          );
        } else {
          setSnapStatus('No chessboards were detected automatically. Draw a crop box around a board and click "Crop & Extract FEN".', 'warn');
        }
      } catch (err) {
        if (err && err.name === 'ScanCancelledError') return;
        console.error(err);
        if (token === activeScanToken) {
          restoreScanBackupIfEmpty();
          finishScanProgress();
          setSnapStatus(`Auto-scan error: ${err.message || err}`, 'err');
        }
      }
    }

    async function scanCurrentPageOnly() {
      if (!pdfDoc || scanInProgress) return;
      const pageToScan = currentPage;
      const token = ++activeScanToken;
      scanInProgress = true;
      ocrUnavailable = false;
      workbookOcrUnavailable = false;
      renderDetectedList();

      try {
        setScanProgress(`Preparing to scan page ${pageToScan}...`);
        const recognizer = await getRecognizer();
        throwIfScanCancelled(token);
        const positions = await scanPdfPage(pageToScan, recognizer, token);
        throwIfScanCancelled(token);

        const currentActive = detectedPositions.find(p => p.id === activeDetectedId);
        if (!currentActive || currentActive.page === pageToScan) activeDetectedId = null;
        detectedPositions = detectedPositions.filter(p => p.page !== pageToScan).concat(positions);
        reindexDetectedPositions();
        finishScanProgress();

        if (positions.length) {
          await selectDetectedPosition(positions[0].id, { skipPageRender: true });
          setSnapStatus(`Page ${pageToScan}: found ${positions.length} position(s). Click any position or download all FENs.`, 'ok');
        } else {
          setSnapStatus(`Page ${pageToScan}: no chessboards detected automatically. Try drawing a crop box manually.`, 'warn');
        }
      } catch (err) {
        if (err && err.name === 'ScanCancelledError') return;
        console.error(err);
        if (token === activeScanToken) {
          finishScanProgress();
          setSnapStatus(`Auto-detect error: ${err.message || err}`, 'err');
        }
      }
    }

    async function startImageScan({ autoLoadFirst = true } = {}) {
      if (sourceKind !== 'image' || scanInProgress) return;
      const token = ++activeScanToken;
      scanInProgress = true;
      scanBackup = { positions: detectedPositions.slice(), activeId: activeDetectedId };
      ocrUnavailable = false;
      detectedPositions = [];
      activeDetectedId = null;
      nextDetectedId = 1;
      renderDetectedList();

      try {
        setScanProgress('Preparing image scan...');
        const positions = await scanCanvasForPositions(docCanvas, 1, token, 'Image');
        throwIfScanCancelled(token);
        detectedPositions = positions;
        reindexDetectedPositions();
        finishScanProgress();

        if (positions.length) {
          if (autoLoadFirst) await selectDetectedPosition(positions[0].id);
          setSnapStatus(`Image scan complete: ${positions.length} position(s) found. Click a position or download all FENs.`, 'ok');
        } else {
          setSnapStatus('No chessboard detected automatically in this image. Use the crop box and click "Crop & Extract FEN".', 'warn');
        }
      } catch (err) {
        if (err && err.name === 'ScanCancelledError') return;
        console.error(err);
        if (token === activeScanToken) {
          restoreScanBackupIfEmpty();
          finishScanProgress();
          setSnapStatus(`Image auto-scan error: ${err.message || err}`, 'err');
        }
      }
    }

    function csvCell(value) {
      const text = String(value ?? '');
      return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    }

    btnAutoDetect.addEventListener('click', () => {
      if (!sourceKind || scanInProgress) return;
      if (sourceKind === 'pdf') scanCurrentPageOnly();
      else startImageScan({ autoLoadFirst: true });
    });
    btnScanPdf.addEventListener('click', () => startPdfScan({ autoLoadFirst: true }));
    btnCancelScan.addEventListener('click', cancelActiveScan);

    btnCopyAllFens.addEventListener('click', async () => {
      if (!detectedPositions.length) return;
      const text = detectedPositions.map(p => p.fen).join('\n') + '\n';
      try {
        await navigator.clipboard.writeText(text);
        const old = btnCopyAllFens.textContent;
        btnCopyAllFens.textContent = 'Copied!';
        setTimeout(() => { btnCopyAllFens.textContent = old; }, 1200);
      } catch {
        setSnapStatus('Clipboard blocked. Use "Download FENs (.txt)" instead.', 'warn');
      }
    });

    btnDownloadFens.addEventListener('click', () => {
      if (!detectedPositions.length) return;
      const base = sanitizeFileBase(docFilenameEl.textContent || 'chess-positions');
      const text = detectedPositions.map(p => p.fen).join('\n') + '\n';
      downloadTextFile(`${base}_FENs.txt`, text);
      setSnapStatus(`Downloaded ${detectedPositions.length} FEN(s) as ${base}_FENs.txt`, 'ok');
    });

    btnDownloadCsv.addEventListener('click', () => {
      if (!detectedPositions.length) return;
      const base = sanitizeFileBase(docFilenameEl.textContent || 'chess-positions');
      const header = ['No', 'Page', 'Position', 'ToMove', 'FEN', 'Reliable', 'Confidence', 'Orientation', 'Edited', 'SourceFile'];
      const rows = detectedPositions.map(p => [
        p.displayNo,
        p.page,
        p.captionText || `Position ${p.displayNo}`,
        p.toMove === 'b' ? 'Black' : 'White',
        p.fen,
        p.reliable ? 'Yes' : 'Review',
        (p.confidence || 0).toFixed(3),
        p.orientation,
        p.edited ? 'Yes' : 'No',
        docFilenameEl.textContent || ''
      ]);
      const csv = '\ufeff' + [header, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
      downloadTextFile(`${base}_FENs.csv`, csv, 'text/csv;charset=utf-8');
      setSnapStatus(`Downloaded ${detectedPositions.length} position(s) as ${base}_FENs.csv`, 'ok');
    });

    document.getElementById('btnRotateExtracted').addEventListener('click', () => {
      const current = String(getFen() || '').trim().split(/\s+/);
      const rotated = flipPlacement180(current[0] || '');
      loadFen(placementToFen(rotated, current[1] || 'w'), { rememberAsReset: true });
    });

    const fileInput = document.getElementById('fileInput');

    function handleIncomingFile(file) {
      if (!file) return;
      if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
        openPdfFile(file);
      } else if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name)) {
        openImageFile(file, file.name);
      } else {
        setSnapStatus('Unsupported file. Please upload a .pdf file or an image (.png, .jpg, .webp).', 'err');
      }
    }

    document.getElementById('btnUploadPdf').addEventListener('click', () => {
      fileInput.accept = '.pdf,application/pdf';
      fileInput.click();
    });

    document.getElementById('btnUploadImg').addEventListener('click', () => {
      fileInput.accept = 'image/*';
      fileInput.click();
    });

    docDropzone.addEventListener('click', () => {
      fileInput.accept = '.pdf,application/pdf,image/*';
      fileInput.click();
    });

    fileInput.addEventListener('change', e => {
      if (e.target.files[0]) handleIncomingFile(e.target.files[0]);
      fileInput.value = '';
    });

    ['dragover', 'dragenter'].forEach(evt => {
      document.addEventListener(evt, e => {
        e.preventDefault();
        docDropzone.classList.add('dragover');
      });
    });
    ['dragleave', 'drop'].forEach(evt => {
      document.addEventListener(evt, e => {
        e.preventDefault();
        docDropzone.classList.remove('dragover');
      });
    });
    document.addEventListener('drop', e => {
      const file = e.dataTransfer?.files?.[0];
      if (file) handleIncomingFile(file);
    });

    document.addEventListener('paste', e => {
      const items = e.clipboardData?.items || [];
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) openImageFile(blob, 'Pasted Screenshot');
          return;
        }
      }
    });

    document.getElementById('btnPasteImg').addEventListener('click', async () => {
      try {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const imgType = item.types.find(t => t.startsWith('image/'));
          if (imgType) {
            const blob = await item.getType(imgType);
            openImageFile(blob, 'Pasted Screenshot');
            return;
          }
        }
        alert('No image found in clipboard. Take a screenshot first, then paste with Ctrl+V.');
      } catch {
        alert('Press Ctrl+V (or Cmd+V) directly on the page to paste your screenshot.');
      }
    });

    document.addEventListener('keydown', e => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      if (sourceKind !== 'pdf') return;
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        if (currentPage > 1) { e.preventDefault(); goToPage(currentPage - 1); }
      } else if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        if (currentPage < totalPages) { e.preventDefault(); goToPage(currentPage + 1); }
      }
    });

  return { syncActiveDetectionFromFen, setStatus: setSnapStatus, importActiveAnswer };
}
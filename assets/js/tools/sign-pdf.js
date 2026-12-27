/**
 * PorkFolio — Sign PDF Electronically
 * 3 signature modes (smooth Draw canvas, styled script Type, Upload PNG/JPG with white-bg removal),
 * drag & resize signatures + optional date stamp directly on PDF pages, permanent pdf-lib embed.
 */

import {
  initBarnPage,
  mountDropzone,
  createProgressTrough,
  showToast,
  renderSpeechTip,
  formatBytes,
  escapeHtml,
} from '../barn-ui.js';

import {
  ensurePdfLib,
  readFileAsBytes,
  loadPdfLibDocument,
  openPdfJsDocument,
  renderPageToCanvas,
  downloadBlob,
  friendlyPdfError,
} from '../pdf-core.js';

initBarnPage({ slug: 'sign-pdf' });

renderSpeechTip(
  '#sig-tip',
  '<strong>Barnaby’s Tip:</strong> Snap a photo of your real pen signature on white paper, switch to <strong>🖼️ Upload</strong>, and leave <strong>Auto-remove white paper background</strong> checked for a studio-clean transparent signature!'
);

const workspaceEl = document.getElementById('sig-workspace');
const fileBadge = document.getElementById('sig-file-badge');
const placedBadge = document.getElementById('sig-placed-badge');
const previewCanvas = document.getElementById('sig-preview-canvas');
const overlayEl = document.getElementById('sig-overlay');
const pageIndicator = document.getElementById('sig-page-indicator');
const prevPageBtn = document.getElementById('sig-prev-page');
const nextPageBtn = document.getElementById('sig-next-page');

const tabDraw = document.getElementById('sig-tab-draw');
const tabType = document.getElementById('sig-tab-type');
const tabUpload = document.getElementById('sig-tab-upload');
const panelDraw = document.getElementById('sig-panel-draw');
const panelType = document.getElementById('sig-panel-type');
const panelUpload = document.getElementById('sig-panel-upload');
const inkBar = document.getElementById('sig-ink-bar');

const drawCanvas = document.getElementById('sig-draw-canvas');
const strokeWidthInput = document.getElementById('sig-stroke-width');
const undoBtn = document.getElementById('sig-undo-btn');
const clearBtn = document.getElementById('sig-clear-btn');

const typeInput = document.getElementById('sig-type-input');
const typePreviewCanvas = document.getElementById('sig-type-preview');
const fontBtns = Array.from(document.querySelectorAll('.sig-font-btn'));

const uploadInput = document.getElementById('sig-upload-input');
const removeBgInput = document.getElementById('sig-remove-bg');
const bgThreshInput = document.getElementById('sig-bg-thresh');
const bgThreshVal = document.getElementById('sig-bg-thresh-val');
const uploadPreviewCanvas = document.getElementById('sig-upload-preview');

const placeBtn = document.getElementById('sig-place-btn');
const dateInput = document.getElementById('sig-date-input');
const placeDateBtn = document.getElementById('sig-place-date-btn');
const filenameInput = document.getElementById('sig-filename');

const changeFileBtn = document.getElementById('sig-change-file');
const applyBtn = document.getElementById('sig-apply-btn');
const resultBox = document.getElementById('sig-result');
const resultHeadline = document.getElementById('sig-result-headline');
const resultMeta = document.getElementById('sig-result-meta');
const downloadAgainBtn = document.getElementById('sig-download-again');

const progress = createProgressTrough('#sig-progress');

function todayFormatted() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
dateInput.value = todayFormatted();

const state = {
  pdfBytes: null,
  pdfName: '',
  pdfJsDoc: null,
  pageCount: 0,
  currentPage: 1,
  pageWidthPt: 595.28,
  pageHeightPt: 841.89,
  mode: 'draw', // 'draw' | 'type' | 'upload'
  inkColor: '#1B365D',
  typedFont: "'Dancing Script', cursive",
  /** @type {Array<{ color: string, width: number, points: Array<{x: number, y: number}> }>} */
  strokes: [],
  uploadedImg: null,
  /** @type {Array<{ id: string, kind: 'image'|'date', page: number, xPt: number, yTopPt: number, wPt: number, hPt: number, dataUrl?: string, pngBytes?: Uint8Array, text?: string, color?: string }>} */
  placements: [],
  selectedId: null,
  lastOutBytes: null,
  lastOutName: 'porkfolio-signed.pdf',
};

function hexToRgb01(hex) {
  const clean = String(hex || '#1B365D').replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

async function createSampleContractPdf() {
  const { PDFDocument, StandardFonts, rgb } = await ensurePdfLib();
  const doc = await PDFDocument.create();
  doc.setTitle('Barn Hay Delivery Agreement');
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const reg = await doc.embedFont(StandardFonts.Helvetica);

  const page = doc.addPage([595.28, 841.89]);
  const { width, height } = page.getSize();

  page.drawRectangle({ x: 36, y: height - 108, width: width - 72, height: 72, color: rgb(0.76, 0.23, 0.17) });
  page.drawText('PorkFolio Barn Delivery Agreement', { x: 54, y: height - 66, size: 20, font: bold, color: rgb(1, 1, 1) });
  page.drawText('Sample Contract Ready for Electronic Signature — 100% Local', { x: 54, y: height - 90, size: 11, font: reg, color: rgb(0.99, 0.95, 0.85) });

  const ink = rgb(0.23, 0.16, 0.12);
  const body = [
    'This friendly agreement confirms that Barnaby the Pig will deliver 12 bales of',
    'sun-dried meadow hay to the Offline PDF Barn before sunset every Sunday.',
    '',
    '1. All paperwork stays 100% local inside the user’s browser with zero uploads.',
    '2. Signatures placed below are permanently embedded into this PDF copy.',
    '3. Both parties agree to keep the barn doors freshly painted in bright red.',
  ];
  body.forEach((line, idx) => {
    page.drawText(line, { x: 54, y: height - 165 - idx * 24, size: 12, font: reg, color: ink });
  });

  // Signature block lines
  page.drawRectangle({ x: 54, y: 170, width: width - 108, height: 155, color: rgb(0.99, 0.97, 0.93), borderColor: rgb(0.55, 0.37, 0.24), borderWidth: 1.5 });
  page.drawText('Sign Below:', { x: 74, y: 295, size: 12, font: bold, color: ink });
  page.drawLine({ start: { x: 74, y: 215 }, end: { x: 345, y: 215 }, thickness: 1.2, color: ink });
  page.drawText('Authorized Signature', { x: 74, y: 198, size: 10, font: reg, color: rgb(0.45, 0.35, 0.28) });

  page.drawLine({ start: { x: 375, y: 215 }, end: { x: 515, y: 215 }, thickness: 1.2, color: ink });
  page.drawText('Date', { x: 375, y: 198, size: 10, font: reg, color: rgb(0.45, 0.35, 0.28) });

  page.drawText('PorkFolio Sample Contract · Page 1 of 1', { x: 54, y: 38, size: 9.5, font: reg, color: rgb(0.55, 0.44, 0.38) });

  const bytes = await doc.save();
  return new File([bytes], 'barn-delivery-agreement.pdf', { type: 'application/pdf' });
}

const dropzone = mountDropzone('#sig-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'quill',
  title: 'Drop a PDF to sign electronically',
  subtitle: 'Draw, type, or upload your signature and embed it permanently offline.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Sample PDF',
  onFiles: (files) => loadPdfFile(files[0]),
  onSample: async () => {
    progress.start('Preparing a sample contract with a signature line…');
    const file = await createSampleContractPdf();
    progress.hide();
    await loadPdfFile(file);
    showToast('Loaded sample agreement! Draw or type a signature, then click Place Signature on Page.', 'success');
  },
});

changeFileBtn?.addEventListener('click', () => dropzone?.openPicker());

async function loadPdfFile(file) {
  if (!file) return;
  resultBox.classList.add('hidden');
  progress.start(`Opening "${file.name}"…`);
  try {
    const bytes = await readFileAsBytes(file);
    const pdfLibDoc = await loadPdfLibDocument(bytes);
    const pageCount = pdfLibDoc.getPageCount();
    if (state.pdfJsDoc) {
      await state.pdfJsDoc.destroy().catch(() => {});
    }
    state.pdfBytes = bytes;
    state.pdfName = file.name;
    state.pageCount = pageCount;
    state.currentPage = 1;
    state.placements = [];
    state.selectedId = null;
    state.pdfJsDoc = await openPdfJsDocument(bytes);

    const stem = file.name.replace(/\.pdf$/i, '');
    filenameInput.value = `${stem}-signed.pdf`;
    fileBadge.textContent = `${file.name} · ${pageCount} page${pageCount === 1 ? '' : 's'} · ${formatBytes(bytes.byteLength)}`;

    workspaceEl.classList.remove('hidden');
    await renderCurrentPage();
    renderTypedSignaturePreview();
    progress.hide();
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

async function renderCurrentPage() {
  if (!state.pdfJsDoc) return;
  const page = await state.pdfJsDoc.getPage(state.currentPage);
  const vp1 = page.getViewport({ scale: 1 });
  state.pageWidthPt = vp1.width;
  state.pageHeightPt = vp1.height;

  await renderPageToCanvas(state.pdfJsDoc, state.currentPage, {
    maxWidth: 640,
    canvas: previewCanvas,
  });

  pageIndicator.textContent = `Page ${state.currentPage} / ${state.pageCount}`;
  prevPageBtn.disabled = state.currentPage <= 1;
  nextPageBtn.disabled = state.currentPage >= state.pageCount;

  renderPlacementsOverlay();
}

// ---- Mode Tabs & Ink Swatches ----
function setMode(mode) {
  state.mode = mode;
  tabDraw.classList.toggle('is-active', mode === 'draw');
  tabType.classList.toggle('is-active', mode === 'type');
  tabUpload.classList.toggle('is-active', mode === 'upload');
  tabDraw.setAttribute('aria-selected', String(mode === 'draw'));
  tabType.setAttribute('aria-selected', String(mode === 'type'));
  tabUpload.setAttribute('aria-selected', String(mode === 'upload'));

  panelDraw.classList.toggle('hidden', mode !== 'draw');
  panelType.classList.toggle('hidden', mode !== 'type');
  panelUpload.classList.toggle('hidden', mode !== 'upload');
  inkBar.classList.toggle('hidden', mode === 'upload');

  if (mode === 'type') renderTypedSignaturePreview();
}

tabDraw?.addEventListener('click', () => setMode('draw'));
tabType?.addEventListener('click', () => setMode('type'));
tabUpload?.addEventListener('click', () => setMode('upload'));

document.querySelectorAll('.sig-swatch').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.inkColor = btn.dataset.ink;
    document.querySelectorAll('.sig-swatch').forEach((b) => b.classList.toggle('is-active', b === btn));
    if (state.mode === 'type') renderTypedSignaturePreview();
  });
});

// ---- Mode 1: Smooth Draw Pad ----
let drawing = false;
let currentStroke = null;

function redrawPad() {
  const ctx = drawCanvas.getContext('2d');
  ctx.clearRect(0, 0, drawCanvas.width, drawCanvas.height);
  for (const s of state.strokes) {
    if (!s.points.length) continue;
    ctx.save();
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
    ctx.lineWidth = s.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (s.points.length === 1) {
      ctx.beginPath();
      ctx.arc(s.points[0].x, s.points[0].y, s.width / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(s.points[0].x, s.points[0].y);
      for (let i = 1; i < s.points.length - 1; i++) {
        const mx = (s.points[i].x + s.points[i + 1].x) / 2;
        const my = (s.points[i].y + s.points[i + 1].y) / 2;
        ctx.quadraticCurveTo(s.points[i].x, s.points[i].y, mx, my);
      }
      const last = s.points[s.points.length - 1];
      ctx.lineTo(last.x, last.y);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function getPadCoords(e) {
  const rect = drawCanvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) / rect.width) * drawCanvas.width,
    y: ((e.clientY - rect.top) / rect.height) * drawCanvas.height,
  };
}

drawCanvas?.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  drawing = true;
  drawCanvas.setPointerCapture?.(e.pointerId);
  currentStroke = {
    color: state.inkColor,
    width: Number(strokeWidthInput.value) * 1.4,
    points: [getPadCoords(e)],
  };
  state.strokes.push(currentStroke);
  redrawPad();
});

drawCanvas?.addEventListener('pointermove', (e) => {
  if (!drawing || !currentStroke) return;
  currentStroke.points.push(getPadCoords(e));
  redrawPad();
});

window.addEventListener('pointerup', () => {
  drawing = false;
  currentStroke = null;
});

undoBtn?.addEventListener('click', () => {
  state.strokes.pop();
  redrawPad();
});

clearBtn?.addEventListener('click', () => {
  state.strokes = [];
  redrawPad();
});

// ---- Mode 2: Typed Cursive Signature ----
function renderTypedSignaturePreview() {
  const ctx = typePreviewCanvas.getContext('2d');
  ctx.clearRect(0, 0, typePreviewCanvas.width, typePreviewCanvas.height);
  const text = (typeInput.value || '').trim();
  if (!text) return;

  ctx.save();
  ctx.fillStyle = state.inkColor;
  let fontSize = 76;
  ctx.font = `700 ${fontSize}px ${state.typedFont}`;
  while (ctx.measureText(text).width > typePreviewCanvas.width - 40 && fontSize > 26) {
    fontSize -= 4;
    ctx.font = `700 ${fontSize}px ${state.typedFont}`;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, typePreviewCanvas.width / 2, typePreviewCanvas.height / 2 + 4);
  ctx.restore();
}

typeInput?.addEventListener('input', renderTypedSignaturePreview);
fontBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    state.typedFont = btn.dataset.sigFont;
    fontBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
    renderTypedSignaturePreview();
  });
});

// ---- Mode 3: Upload Image + White-Background Removal ----
function renderUploadedSignaturePreview() {
  const ctx = uploadPreviewCanvas.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, uploadPreviewCanvas.width, uploadPreviewCanvas.height);
  if (!state.uploadedImg) return;

  const img = state.uploadedImg;
  const scale = Math.min(
    (uploadPreviewCanvas.width - 16) / img.naturalWidth,
    (uploadPreviewCanvas.height - 16) / img.naturalHeight
  );
  const dw = Math.max(1, Math.round(img.naturalWidth * scale));
  const dh = Math.max(1, Math.round(img.naturalHeight * scale));
  const dx = Math.round((uploadPreviewCanvas.width - dw) / 2);
  const dy = Math.round((uploadPreviewCanvas.height - dh) / 2);

  ctx.drawImage(img, dx, dy, dw, dh);

  if (removeBgInput.checked) {
    const thresh = Number(bgThreshInput.value);
    const imgData = ctx.getImageData(dx, dy, dw, dh);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i] >= thresh && d[i + 1] >= thresh && d[i + 2] >= thresh) {
        d[i + 3] = 0;
      }
    }
    ctx.putImageData(imgData, dx, dy);
  }
}

uploadInput?.addEventListener('change', async () => {
  const file = uploadInput.files?.[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode signature image.'));
      el.src = url;
    });
    state.uploadedImg = img;
    renderUploadedSignaturePreview();
    showToast(`Loaded "${file.name}"!`, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
});

removeBgInput?.addEventListener('change', renderUploadedSignaturePreview);
bgThreshInput?.addEventListener('input', () => {
  bgThreshVal.textContent = bgThreshInput.value;
  renderUploadedSignaturePreview();
});

/** Trim transparent whitespace around a canvas so placed signature bounds are tight */
function trimCanvasToPng(sourceCanvas) {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const ctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  const data = ctx.getImageData(0, 0, w, h).data;

  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;

  const pad = 10;
  const sx = Math.max(0, minX - pad);
  const sy = Math.max(0, minY - pad);
  const sw = Math.min(w - sx, maxX - minX + 1 + pad * 2);
  const sh = Math.min(h - sy, maxY - minY + 1 + pad * 2);

  const out = document.createElement('canvas');
  out.width = sw;
  out.height = sh;
  out.getContext('2d').drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
  return out;
}

async function captureActiveSignature() {
  let srcCanvas = null;
  if (state.mode === 'draw') {
    if (!state.strokes.length) {
      showToast('Draw a signature on the pad first (or switch to Type tab)!', 'info');
      return null;
    }
    srcCanvas = drawCanvas;
  } else if (state.mode === 'type') {
    if (!typeInput.value.trim()) {
      showToast('Type your name first to create a script signature.', 'info');
      return null;
    }
    renderTypedSignaturePreview();
    srcCanvas = typePreviewCanvas;
  } else {
    if (!state.uploadedImg) {
      showToast('Upload a PNG or JPG signature image first.', 'info');
      return null;
    }
    renderUploadedSignaturePreview();
    srcCanvas = uploadPreviewCanvas;
  }

  const trimmed = trimCanvasToPng(srcCanvas);
  if (!trimmed) {
    showToast('Signature canvas looks empty — draw or type something visible first!', 'info');
    return null;
  }

  const blob = await new Promise((resolve) => trimmed.toBlob(resolve, 'image/png'));
  const pngBytes = new Uint8Array(await blob.arrayBuffer());
  const dataUrl = trimmed.toDataURL('image/png');
  return { pngBytes, dataUrl, aspect: trimmed.width / Math.max(1, trimmed.height) };
}

placeBtn?.addEventListener('click', async () => {
  if (!state.pdfBytes) return;
  const sig = await captureActiveSignature();
  if (!sig) return;

  const wPt = Math.min(200, state.pageWidthPt * 0.34);
  const hPt = Math.max(24, Math.min(110, wPt / sig.aspect));
  const id = `sig-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  state.placements.push({
    id,
    kind: 'image',
    page: state.currentPage,
    xPt: Math.max(20, Math.min(state.pageWidthPt - wPt - 20, 80)),
    yTopPt: Math.max(20, Math.min(state.pageHeightPt - hPt - 20, state.pageHeightPt - 265)),
    wPt,
    hPt,
    dataUrl: sig.dataUrl,
    pngBytes: sig.pngBytes,
  });
  state.selectedId = id;
  renderPlacementsOverlay();
  showToast('Signature placed! Drag it right onto the signature line.', 'success');
});

placeDateBtn?.addEventListener('click', () => {
  if (!state.pdfBytes) return;
  const text = (dateInput.value || todayFormatted()).trim();
  if (!text) return;
  const id = `date-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  state.placements.push({
    id,
    kind: 'date',
    page: state.currentPage,
    xPt: Math.min(state.pageWidthPt - 130, 380),
    yTopPt: Math.max(20, state.pageHeightPt - 238),
    wPt: 112,
    hPt: 22,
    text,
    color: state.inkColor,
  });
  state.selectedId = id;
  renderPlacementsOverlay();
  showToast('Date stamp placed! Drag to align beside your signature.', 'success');
});

function renderPlacementsOverlay() {
  placedBadge.textContent = `${state.placements.length} placement${state.placements.length === 1 ? '' : 's'}`;
  const onPage = state.placements.filter((p) => p.page === state.currentPage);

  overlayEl.innerHTML = onPage
    .map((p) => {
      const leftPct = (p.xPt / state.pageWidthPt) * 100;
      const topPct = (p.yTopPt / state.pageHeightPt) * 100;
      const widthPct = (p.wPt / state.pageWidthPt) * 100;
      const heightPct = (p.hPt / state.pageHeightPt) * 100;
      const sel = p.id === state.selectedId ? 'is-selected' : '';
      const content =
        p.kind === 'image'
          ? `<img src="${p.dataUrl}" alt="Placed signature">`
          : `<span class="sig-item-date" style="color:${escapeHtml(p.color || '#1B365D')}; font-size:${Math.max(10, Math.round(p.hPt * 0.62))}px;">${escapeHtml(p.text)}</span>`;

      return `
        <div
          class="sig-item ${sel}"
          data-pid="${p.id}"
          style="left:${leftPct}%; top:${topPct}%; width:${widthPct}%; height:${heightPct}%;"
        >
          ${content}
          <button type="button" class="sig-del-btn" data-del="${p.id}" aria-label="Remove placement">✕</button>
          <div class="sig-resize" data-resize="${p.id}"></div>
        </div>
      `;
    })
    .join('');
}

let dragItemOp = null;

overlayEl?.addEventListener('pointerdown', (e) => {
  const delBtn = e.target.closest('[data-del]');
  if (delBtn) {
    e.preventDefault();
    e.stopPropagation();
    const id = delBtn.dataset.del;
    state.placements = state.placements.filter((p) => p.id !== id);
    if (state.selectedId === id) state.selectedId = null;
    renderPlacementsOverlay();
    return;
  }

  const rect = overlayEl.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  const resizeEl = e.target.closest('[data-resize]');
  if (resizeEl) {
    e.preventDefault();
    e.stopPropagation();
    const item = state.placements.find((p) => p.id === resizeEl.dataset.resize);
    if (!item) return;
    state.selectedId = item.id;
    renderPlacementsOverlay();
    dragItemOp = {
      kind: 'resize',
      item,
      rect,
      startX: e.clientX,
      startY: e.clientY,
      origW: item.wPt,
      origH: item.hPt,
      aspect: item.wPt / Math.max(1, item.hPt),
    };
    resizeEl.setPointerCapture?.(e.pointerId);
    return;
  }

  const boxEl = e.target.closest('[data-pid]');
  if (boxEl) {
    e.preventDefault();
    e.stopPropagation();
    const item = state.placements.find((p) => p.id === boxEl.dataset.pid);
    if (!item) return;
    state.selectedId = item.id;
    renderPlacementsOverlay();
    dragItemOp = {
      kind: 'move',
      item,
      rect,
      startX: e.clientX,
      startY: e.clientY,
      origX: item.xPt,
      origY: item.yTopPt,
    };
    boxEl.setPointerCapture?.(e.pointerId);
  }
});

window.addEventListener('pointermove', (e) => {
  if (!dragItemOp) return;
  const dxPt = ((e.clientX - dragItemOp.startX) / dragItemOp.rect.width) * state.pageWidthPt;
  const dyPt = ((e.clientY - dragItemOp.startY) / dragItemOp.rect.height) * state.pageHeightPt;
  const item = dragItemOp.item;

  if (dragItemOp.kind === 'move') {
    item.xPt = Math.max(0, Math.min(state.pageWidthPt - item.wPt, dragItemOp.origX + dxPt));
    item.yTopPt = Math.max(0, Math.min(state.pageHeightPt - item.hPt, dragItemOp.origY + dyPt));
  } else if (dragItemOp.kind === 'resize') {
    const newW = Math.max(36, Math.min(state.pageWidthPt - item.xPt, dragItemOp.origW + dxPt));
    const newH = item.kind === 'image'
      ? Math.max(16, Math.min(state.pageHeightPt - item.yTopPt, newW / dragItemOp.aspect))
      : Math.max(16, Math.min(state.pageHeightPt - item.yTopPt, dragItemOp.origH + dyPt));
    item.wPt = newW;
    item.hPt = newH;
  }
  renderPlacementsOverlay();
});

window.addEventListener('pointerup', () => {
  dragItemOp = null;
});

prevPageBtn?.addEventListener('click', () => {
  if (state.currentPage > 1) {
    state.currentPage -= 1;
    renderCurrentPage();
  }
});
nextPageBtn?.addEventListener('click', () => {
  if (state.currentPage < state.pageCount) {
    state.currentPage += 1;
    renderCurrentPage();
  }
});

downloadAgainBtn?.addEventListener('click', () => {
  if (state.lastOutBytes) {
    downloadBlob(state.lastOutBytes, state.lastOutName, 'application/pdf');
  }
});

applyBtn?.addEventListener('click', async () => {
  if (!state.pdfBytes) return;
  if (!state.placements.length) {
    showToast('Place at least one signature or date stamp on the page first!', 'info');
    return;
  }

  applyBtn.disabled = true;
  resultBox.classList.add('hidden');
  progress.start('Embedding your signature permanently into the PDF…');

  try {
    const { StandardFonts, rgb } = await ensurePdfLib();
    const doc = await loadPdfLibDocument(state.pdfBytes);
    const font = await doc.embedFont(StandardFonts.HelveticaBold);

    for (let i = 0; i < state.placements.length; i++) {
      const p = state.placements[i];
      progress.update(20 + Math.round(((i + 1) / state.placements.length) * 65), `Embedding placement ${i + 1} of ${state.placements.length}…`);
      const page = doc.getPage(Math.max(0, Math.min(doc.getPageCount() - 1, p.page - 1)));
      const box = page.getCropBox() || page.getMediaBox();
      const pdfX = box.x + p.xPt;
      const pdfY = box.y + box.height - p.yTopPt - p.hPt;

      if (p.kind === 'image' && p.pngBytes) {
        const embeddedPng = await doc.embedPng(p.pngBytes);
        page.drawImage(embeddedPng, {
          x: pdfX,
          y: pdfY,
          width: p.wPt,
          height: p.hPt,
        });
      } else if (p.kind === 'date' && p.text) {
        const { r, g, b } = hexToRgb01(p.color || '#1B365D');
        const fontSize = Math.max(9, Math.min(28, p.hPt * 0.62));
        page.drawText(p.text, {
          x: pdfX + 3,
          y: pdfY + (p.hPt - fontSize) / 2 + 2,
          size: fontSize,
          font,
          color: rgb(r, g, b),
        });
      }
    }

    progress.update(94, 'Saving your signed PDF copy…');
    const outBytes = await doc.save();
    let outName = (filenameInput.value || 'porkfolio-signed.pdf').trim();
    if (!outName.toLowerCase().endsWith('.pdf')) outName += '.pdf';

    state.lastOutBytes = outBytes;
    state.lastOutName = outName;

    progress.done(`Embedded ${state.placements.length} signature/date item${state.placements.length === 1 ? '' : 's'}!`);
    downloadBlob(outBytes, outName, 'application/pdf');

    resultHeadline.textContent = `🎉 Signed PDF ready (${state.placements.length} item${state.placements.length === 1 ? '' : 's'} embedded)!`;
    resultMeta.textContent = `${outName} · ${formatBytes(outBytes.byteLength)} · Zero bytes uploaded.`;
    resultBox.classList.remove('hidden');
    showToast(`Downloaded ${outName}!`, 'success');
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  } finally {
    applyBtn.disabled = false;
  }
});

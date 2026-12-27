/**
 * PorkFolio — Crop Page Margins
 * Interactive visual drag-crop box + pt/mm/in inputs + Auto-Trim + pdf-lib setCropBox / setMediaBox.
 */

import {
  initBarnPage,
  mountDropzone,
  createProgressTrough,
  showToast,
  renderSpeechTip,
  formatBytes,
} from '../barn-ui.js';

import {
  readFileAsBytes,
  loadPdfLibDocument,
  openPdfJsDocument,
  renderPageToCanvas,
  createSamplePdf,
  downloadBlob,
  friendlyPdfError,
} from '../pdf-core.js';

initBarnPage({ slug: 'crop-pdf' });

renderSpeechTip(
  '#crop-tip',
  '<strong>Barnaby’s Tip:</strong> Try clicking <strong>✨ Auto-Trim White Margins</strong> first to snap the crop box around your content automatically, then drag any handle to fine-tune!'
);

const workspaceEl = document.getElementById('crop-workspace');
const fileBadge = document.getElementById('crop-file-badge');
const stageWrap = document.getElementById('crop-stage-wrap');
const previewCanvas = document.getElementById('crop-preview-canvas');
const cropBoxEl = document.getElementById('crop-box');
const pageIndicator = document.getElementById('crop-page-indicator');
const prevPageBtn = document.getElementById('crop-prev-page');
const nextPageBtn = document.getElementById('crop-next-page');

const unitSelect = document.getElementById('crop-unit');
const topInput = document.getElementById('crop-top');
const bottomInput = document.getElementById('crop-bottom');
const leftInput = document.getElementById('crop-left');
const rightInput = document.getElementById('crop-right');
const scopeSelect = document.getElementById('crop-scope');
const setMediaBoxInput = document.getElementById('crop-set-mediabox');
const filenameInput = document.getElementById('crop-filename');
const dimsPill = document.getElementById('crop-dims-pill');

const changeFileBtn = document.getElementById('crop-change-file');
const autoTrimBtn = document.getElementById('crop-auto-trim');
const resetBtn = document.getElementById('crop-reset-btn');
const applyBtn = document.getElementById('crop-apply-btn');

const resultBox = document.getElementById('crop-result');
const resultHeadline = document.getElementById('crop-result-headline');
const resultMeta = document.getElementById('crop-result-meta');
const downloadAgainBtn = document.getElementById('crop-download-again');

const progress = createProgressTrough('#crop-progress');

const PT_PER_MM = 72 / 25.4;
const PT_PER_IN = 72;
const MIN_BOX_PT = 36;

function ptToUnit(pt, unit) {
  if (unit === 'mm') return pt / PT_PER_MM;
  if (unit === 'in') return pt / PT_PER_IN;
  return pt;
}

function unitToPt(val, unit) {
  const n = Math.max(0, Number(val) || 0);
  if (unit === 'mm') return n * PT_PER_MM;
  if (unit === 'in') return n * PT_PER_IN;
  return n;
}

function formatUnitVal(pt, unit) {
  const v = ptToUnit(pt, unit);
  return unit === 'in' ? v.toFixed(2) : unit === 'mm' ? v.toFixed(1) : String(Math.round(v));
}

const state = {
  pdfBytes: null,
  pdfName: '',
  pdfJsDoc: null,
  pageCount: 0,
  currentPage: 1,
  pageWidthPt: 595.28,
  pageHeightPt: 841.89,
  // Margins in PDF points; pageCrops maps pageNum -> { top, right, bottom, left }
  globalMargins: { top: 24, right: 24, bottom: 24, left: 24 },
  pageCrops: new Map(),
  lastOutBytes: null,
  lastOutName: 'porkfolio-cropped.pdf',
};

function getActiveMargins() {
  if (scopeSelect.value === 'current') {
    if (!state.pageCrops.has(state.currentPage)) {
      state.pageCrops.set(state.currentPage, { ...state.globalMargins });
    }
    return state.pageCrops.get(state.currentPage);
  }
  return state.globalMargins;
}

function setActiveMargins(m) {
  const clamped = clampMargins(m);
  if (scopeSelect.value === 'current') {
    state.pageCrops.set(state.currentPage, clamped);
  } else {
    state.globalMargins = clamped;
  }
  syncInputsFromMargins();
  renderCropBoxOverlay();
}

function clampMargins(m) {
  const maxW = Math.max(0, state.pageWidthPt - MIN_BOX_PT);
  const maxH = Math.max(0, state.pageHeightPt - MIN_BOX_PT);
  let top = Math.max(0, Number(m.top) || 0);
  let bottom = Math.max(0, Number(m.bottom) || 0);
  let left = Math.max(0, Number(m.left) || 0);
  let right = Math.max(0, Number(m.right) || 0);

  if (left + right > maxW) {
    const ratio = maxW / (left + right);
    left *= ratio;
    right *= ratio;
  }
  if (top + bottom > maxH) {
    const ratio = maxH / (top + bottom);
    top *= ratio;
    bottom *= ratio;
  }
  return { top, right, bottom, left };
}

const dropzone = mountDropzone('#crop-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'scissors',
  title: 'Drop a PDF to crop wide margins visually',
  subtitle: 'Drag handles directly over your page or type exact pt, mm, or inch trims.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Sample PDF',
  onFiles: (files) => loadPdfFile(files[0]),
  onSample: async () => {
    progress.start('Preparing a fresh 3-page sample PDF…');
    const sample = await createSamplePdf({
      title: 'Barn Wide-Margin Sketchbook',
      pages: 3,
      accentRgb: [0.76, 0.23, 0.17],
      filename: 'barn-wide-margins.pdf',
    });
    progress.hide();
    await loadPdfFile(sample.file);
    showToast('Loaded sample PDF! Drag the crop handles or try Auto-Trim White Margins.', 'success');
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
    state.globalMargins = { top: 24, right: 24, bottom: 24, left: 24 };
    state.pageCrops.clear();
    state.pdfJsDoc = await openPdfJsDocument(bytes);

    const stem = file.name.replace(/\.pdf$/i, '');
    filenameInput.value = `${stem}-cropped.pdf`;
    fileBadge.textContent = `${file.name} · ${pageCount} page${pageCount === 1 ? '' : 's'} · ${formatBytes(bytes.byteLength)}`;

    workspaceEl.classList.remove('hidden');
    await renderCurrentPage();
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
    maxWidth: 620,
    canvas: previewCanvas,
  });

  pageIndicator.textContent = `Page ${state.currentPage} / ${state.pageCount}`;
  prevPageBtn.disabled = state.currentPage <= 1;
  nextPageBtn.disabled = state.currentPage >= state.pageCount;

  setActiveMargins(getActiveMargins());
}

function syncInputsFromMargins() {
  const m = getActiveMargins();
  const unit = unitSelect.value;
  topInput.value = formatUnitVal(m.top, unit);
  bottomInput.value = formatUnitVal(m.bottom, unit);
  leftInput.value = formatUnitVal(m.left, unit);
  rightInput.value = formatUnitVal(m.right, unit);

  const step = unit === 'in' ? '0.05' : unit === 'mm' ? '0.5' : '1';
  [topInput, bottomInput, leftInput, rightInput].forEach((el) => { el.step = step; });

  const outW = Math.max(MIN_BOX_PT, state.pageWidthPt - m.left - m.right);
  const outH = Math.max(MIN_BOX_PT, state.pageHeightPt - m.top - m.bottom);
  dimsPill.textContent = `${formatUnitVal(outW, unit)} × ${formatUnitVal(outH, unit)} ${unit}`;
}

function renderCropBoxOverlay() {
  const m = getActiveMargins();
  const leftPct = (m.left / state.pageWidthPt) * 100;
  const topPct = (m.top / state.pageHeightPt) * 100;
  const widthPct = ((state.pageWidthPt - m.left - m.right) / state.pageWidthPt) * 100;
  const heightPct = ((state.pageHeightPt - m.top - m.bottom) / state.pageHeightPt) * 100;

  cropBoxEl.style.left = `${leftPct}%`;
  cropBoxEl.style.top = `${topPct}%`;
  cropBoxEl.style.width = `${widthPct}%`;
  cropBoxEl.style.height = `${heightPct}%`;
}

// Pointer dragging for visual crop box & 8 handles
let dragState = null;

cropBoxEl?.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  const handleEl = e.target.closest('.crop-handle');
  const mode = handleEl ? handleEl.dataset.h : 'move';
  const rect = previewCanvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  dragState = {
    mode,
    startX: e.clientX,
    startY: e.clientY,
    rect,
    startMargins: { ...getActiveMargins() },
  };
  (handleEl || cropBoxEl).setPointerCapture?.(e.pointerId);
});

window.addEventListener('pointermove', (e) => {
  if (!dragState) return;
  const dxPt = ((e.clientX - dragState.startX) / dragState.rect.width) * state.pageWidthPt;
  const dyPt = ((e.clientY - dragState.startY) / dragState.rect.height) * state.pageHeightPt;
  const s = dragState.startMargins;
  const next = { ...s };

  if (dragState.mode === 'move') {
    const boxW = state.pageWidthPt - s.left - s.right;
    const boxH = state.pageHeightPt - s.top - s.bottom;
    next.left = Math.max(0, Math.min(state.pageWidthPt - boxW, s.left + dxPt));
    next.right = state.pageWidthPt - boxW - next.left;
    next.top = Math.max(0, Math.min(state.pageHeightPt - boxH, s.top + dyPt));
    next.bottom = state.pageHeightPt - boxH - next.top;
  } else {
    if (dragState.mode.includes('w')) {
      next.left = Math.max(0, Math.min(state.pageWidthPt - s.right - MIN_BOX_PT, s.left + dxPt));
    }
    if (dragState.mode.includes('e')) {
      next.right = Math.max(0, Math.min(state.pageWidthPt - s.left - MIN_BOX_PT, s.right - dxPt));
    }
    if (dragState.mode.includes('n')) {
      next.top = Math.max(0, Math.min(state.pageHeightPt - s.bottom - MIN_BOX_PT, s.top + dyPt));
    }
    if (dragState.mode.includes('s')) {
      next.bottom = Math.max(0, Math.min(state.pageHeightPt - s.top - MIN_BOX_PT, s.bottom - dyPt));
    }
  }

  setActiveMargins(next);
});

window.addEventListener('pointerup', () => {
  dragState = null;
});

function readMarginsFromInputs() {
  const unit = unitSelect.value;
  setActiveMargins({
    top: unitToPt(topInput.value, unit),
    bottom: unitToPt(bottomInput.value, unit),
    left: unitToPt(leftInput.value, unit),
    right: unitToPt(rightInput.value, unit),
  });
}

[topInput, bottomInput, leftInput, rightInput].forEach((input) => {
  input?.addEventListener('input', readMarginsFromInputs);
});

unitSelect?.addEventListener('change', syncInputsFromMargins);
scopeSelect?.addEventListener('change', () => {
  syncInputsFromMargins();
  renderCropBoxOverlay();
});

resetBtn?.addEventListener('click', () => {
  setActiveMargins({ top: 0, right: 0, bottom: 0, left: 0 });
  showToast('Reset crop margins to full page.', 'info');
});

autoTrimBtn?.addEventListener('click', () => {
  if (!previewCanvas.width || !previewCanvas.height) return;
  const ctx = previewCanvas.getContext('2d', { willReadFrequently: true });
  const { width, height } = previewCanvas;
  const data = ctx.getImageData(0, 0, width, height).data;

  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  let found = false;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      if (data[idx] < 245 || data[idx + 1] < 245 || data[idx + 2] < 245) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        found = true;
      }
    }
  }

  if (!found) {
    showToast('This page looks completely blank — nothing to auto-trim!', 'info');
    return;
  }

  const padPt = 10;
  const left = Math.max(0, (minX / width) * state.pageWidthPt - padPt);
  const right = Math.max(0, ((width - 1 - maxX) / width) * state.pageWidthPt - padPt);
  const top = Math.max(0, (minY / height) * state.pageHeightPt - padPt);
  const bottom = Math.max(0, ((height - 1 - maxY) / height) * state.pageHeightPt - padPt);

  setActiveMargins({ top, right, bottom, left });
  showToast('Snapped crop frame tightly around page content!', 'success');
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
  applyBtn.disabled = true;
  resultBox.classList.add('hidden');
  progress.start('Sharpening the barn shears…');

  try {
    const doc = await loadPdfLibDocument(state.pdfBytes);
    const totalPages = doc.getPageCount();
    const updateMediaBox = setMediaBoxInput.checked;
    const perPage = scopeSelect.value === 'current';

    let croppedCount = 0;

    for (let i = 0; i < totalPages; i++) {
      const pageNum = i + 1;
      progress.update(15 + Math.round((pageNum / totalPages) * 75), `Trimming page ${pageNum} of ${totalPages}…`);

      let margins = null;
      if (perPage) {
        margins = state.pageCrops.get(pageNum) || null;
        if (!margins) continue;
      } else {
        margins = state.globalMargins;
      }

      const page = doc.getPage(i);
      const baseBox = page.getCropBox() || page.getMediaBox();
      const newW = Math.max(MIN_BOX_PT, baseBox.width - margins.left - margins.right);
      const newH = Math.max(MIN_BOX_PT, baseBox.height - margins.top - margins.bottom);
      const newX = baseBox.x + margins.left;
      const newY = baseBox.y + margins.bottom;

      page.setCropBox(newX, newY, newW, newH);
      if (updateMediaBox) {
        page.setMediaBox(newX, newY, newW, newH);
      }
      croppedCount += 1;
    }

    progress.update(94, 'Saving your freshly cropped PDF…');
    const outBytes = await doc.save();
    let outName = (filenameInput.value || 'porkfolio-cropped.pdf').trim();
    if (!outName.toLowerCase().endsWith('.pdf')) outName += '.pdf';

    state.lastOutBytes = outBytes;
    state.lastOutName = outName;

    progress.done(`Cropped ${croppedCount} page${croppedCount === 1 ? '' : 's'}!`);
    downloadBlob(outBytes, outName, 'application/pdf');

    resultHeadline.textContent = `🎉 Cropped ${croppedCount} of ${totalPages} page${totalPages === 1 ? '' : 's'}!`;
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

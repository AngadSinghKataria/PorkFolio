/**
 * PorkFolio — Resize Page Dimensions
 * Standard presets (A4, Letter, Legal, A3, A5, Square) & custom mm/in/pt, portrait/landscape/auto, scale-to-fit vs center vs fill.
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
  ensurePdfLib,
  readFileAsBytes,
  loadPdfLibDocument,
  openPdfJsDocument,
  renderPageToCanvas,
  createSamplePdf,
  downloadBlob,
  friendlyPdfError,
} from '../pdf-core.js';

initBarnPage({ slug: 'resize-pdf' });

renderSpeechTip(
  '#rz-tip',
  '<strong>Barnaby’s Tip:</strong> Converting an A4 handout for a US Letter printer (or vice versa)? Pick the preset, keep <strong>Scale to Fit</strong> on, and every vector line stays razor sharp!'
);

const workspaceEl = document.getElementById('rz-workspace');
const fileBadge = document.getElementById('rz-file-badge');
const previewCanvas = document.getElementById('rz-preview-canvas');
const beforePill = document.getElementById('rz-before-pill');
const afterPill = document.getElementById('rz-after-pill');
const pageIndicator = document.getElementById('rz-page-indicator');
const prevPageBtn = document.getElementById('rz-prev-page');
const nextPageBtn = document.getElementById('rz-next-page');

const presetBtns = Array.from(document.querySelectorAll('.rz-preset-btn'));
const unitSelect = document.getElementById('rz-unit');
const widthInput = document.getElementById('rz-width');
const heightInput = document.getElementById('rz-height');
const orientationSelect = document.getElementById('rz-orientation');
const fitModeSelect = document.getElementById('rz-fit-mode');
const paddingInput = document.getElementById('rz-padding');
const paddingVal = document.getElementById('rz-padding-val');
const filenameInput = document.getElementById('rz-filename');

const changeFileBtn = document.getElementById('rz-change-file');
const applyBtn = document.getElementById('rz-apply-btn');
const resultBox = document.getElementById('rz-result');
const resultHeadline = document.getElementById('rz-result-headline');
const resultMeta = document.getElementById('rz-result-meta');
const downloadAgainBtn = document.getElementById('rz-download-again');

const progress = createProgressTrough('#rz-progress');

const PT_PER_MM = 72 / 25.4;
const PT_PER_IN = 72;

// Portrait dimensions in PDF points
const PRESETS_PT = {
  a4:     { w: 595.28, h: 841.89, label: 'A4' },
  letter: { w: 612,    h: 792,    label: 'US Letter' },
  legal:  { w: 612,    h: 1008,   label: 'US Legal' },
  a3:     { w: 841.89, h: 1190.55, label: 'A3' },
  a5:     { w: 419.53, h: 595.28, label: 'A5' },
  square: { w: 595.28, h: 595.28, label: 'Square' },
};

function ptToUnit(pt, unit) {
  if (unit === 'mm') return pt / PT_PER_MM;
  if (unit === 'in') return pt / PT_PER_IN;
  return pt;
}

function unitToPt(val, unit) {
  const n = Math.max(10, Number(val) || 100);
  if (unit === 'mm') return n * PT_PER_MM;
  if (unit === 'in') return n * PT_PER_IN;
  return n;
}

function fmtDim(pt, unit) {
  const v = ptToUnit(pt, unit);
  return unit === 'in' ? v.toFixed(2) : unit === 'mm' ? v.toFixed(1) : String(Math.round(v));
}

const state = {
  pdfBytes: null,
  pdfName: '',
  pdfJsDoc: null,
  pageCount: 0,
  currentPage: 1,
  baseCanvas: document.createElement('canvas'),
  srcWidthPt: 595.28,
  srcHeightPt: 841.89,
  targetWBasePt: PRESETS_PT.letter.w,
  targetHBasePt: PRESETS_PT.letter.h,
  lastOutBytes: null,
  lastOutName: 'porkfolio-resized.pdf',
};

function resolveTargetDimsForPage(srcW, srcH) {
  let w = state.targetWBasePt;
  let h = state.targetHBasePt;
  const orient = orientationSelect.value;
  if (orient === 'portrait') {
    if (w > h) [w, h] = [h, w];
  } else if (orient === 'landscape') {
    if (h > w) [w, h] = [h, w];
  } else if (orient === 'auto') {
    const srcLandscape = srcW > srcH;
    const tgtLandscape = w > h;
    if (srcLandscape !== tgtLandscape) [w, h] = [h, w];
  }
  return { targetW: Math.max(36, w), targetH: Math.max(36, h) };
}

function computePlacement(srcW, srcH, targetW, targetH, mode, padPt) {
  const availW = Math.max(16, targetW - padPt * 2);
  const availH = Math.max(16, targetH - padPt * 2);

  let scale = 1;
  if (mode === 'fit') {
    scale = Math.min(availW / srcW, availH / srcH);
  } else if (mode === 'fill') {
    scale = Math.max(availW / srcW, availH / srcH);
  } else {
    scale = 1;
  }

  const drawW = srcW * scale;
  const drawH = srcH * scale;
  const x = (targetW - drawW) / 2;
  const y = (targetH - drawH) / 2;
  return { x, y, drawW, drawH, scale };
}

function syncDimInputs() {
  const unit = unitSelect.value;
  widthInput.value = fmtDim(state.targetWBasePt, unit);
  heightInput.value = fmtDim(state.targetHBasePt, unit);
  const step = unit === 'in' ? '0.05' : unit === 'mm' ? '0.5' : '1';
  widthInput.step = step;
  heightInput.step = step;
}

const dropzone = mountDropzone('#rz-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'stamp',
  title: 'Drop a PDF to resize its page dimensions',
  subtitle: 'Switch between A4, US Letter, Legal, A3, A5, Square, or custom sizes offline.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Sample PDF',
  onFiles: (files) => loadPdfFile(files[0]),
  onSample: async () => {
    progress.start('Baking a fresh 3-page A4 sample PDF…');
    const sample = await createSamplePdf({
      title: 'Barn Architectural Print Sheet (A4)',
      pages: 3,
      accentRgb: [0.23, 0.49, 0.27],
      filename: 'barn-sheet-a4.pdf',
    });
    progress.hide();
    await loadPdfFile(sample.file);
    showToast('Loaded A4 sample PDF! Previewing resize to US Letter.', 'success');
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
    state.pdfJsDoc = await openPdfJsDocument(bytes);

    const stem = file.name.replace(/\.pdf$/i, '');
    filenameInput.value = `${stem}-resized.pdf`;
    fileBadge.textContent = `${file.name} · ${pageCount} page${pageCount === 1 ? '' : 's'} · ${formatBytes(bytes.byteLength)}`;

    syncDimInputs();
    workspaceEl.classList.remove('hidden');
    await renderCurrentPageBase();
    progress.hide();
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

async function renderCurrentPageBase() {
  if (!state.pdfJsDoc) return;
  const page = await state.pdfJsDoc.getPage(state.currentPage);
  const vp1 = page.getViewport({ scale: 1 });
  state.srcWidthPt = vp1.width;
  state.srcHeightPt = vp1.height;

  await renderPageToCanvas(state.pdfJsDoc, state.currentPage, {
    maxWidth: 560,
    canvas: state.baseCanvas,
  });

  pageIndicator.textContent = `Page ${state.currentPage} / ${state.pageCount}`;
  prevPageBtn.disabled = state.currentPage <= 1;
  nextPageBtn.disabled = state.currentPage >= state.pageCount;

  drawLiveSheetPreview();
}

function drawLiveSheetPreview() {
  if (!state.baseCanvas.width) return;
  const { targetW, targetH } = resolveTargetDimsForPage(state.srcWidthPt, state.srcHeightPt);
  const unit = unitSelect.value;
  beforePill.textContent = `Original: ${fmtDim(state.srcWidthPt, unit)} × ${fmtDim(state.srcHeightPt, unit)} ${unit}`;
  afterPill.textContent = `Target: ${fmtDim(targetW, unit)} × ${fmtDim(targetH, unit)} ${unit}`;

  const maxBox = 480;
  const previewScale = Math.min(maxBox / targetW, (maxBox * 1.15) / targetH);
  const cw = Math.max(120, Math.round(targetW * previewScale));
  const ch = Math.max(120, Math.round(targetH * previewScale));

  previewCanvas.width = cw;
  previewCanvas.height = ch;
  const ctx = previewCanvas.getContext('2d');

  // Target paper surface
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, cw, ch);

  // Subtle margin guide if padding > 0
  const padPt = Number(paddingInput.value);
  const { x, y, drawW, drawH } = computePlacement(
    state.srcWidthPt,
    state.srcHeightPt,
    targetW,
    targetH,
    fitModeSelect.value,
    padPt
  );

  // Convert PDF bottom-left y to Canvas top-left y
  const cx = x * previewScale;
  const cy = (targetH - y - drawH) * previewScale;
  const cdw = drawW * previewScale;
  const cdh = drawH * previewScale;

  ctx.drawImage(state.baseCanvas, cx, cy, cdw, cdh);

  // Outline original content frame subtly
  ctx.save();
  ctx.strokeStyle = 'rgba(194, 59, 43, 0.55)';
  ctx.setLineDash([5, 4]);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(cx + 0.5, cy + 0.5, cdw - 1, cdh - 1);
  ctx.restore();
}

presetBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const preset = PRESETS_PT[btn.dataset.preset];
    if (!preset) return;
    state.targetWBasePt = preset.w;
    state.targetHBasePt = preset.h;
    presetBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
    syncDimInputs();
    drawLiveSheetPreview();
  });
});

unitSelect?.addEventListener('change', () => {
  syncDimInputs();
  drawLiveSheetPreview();
});

[widthInput, heightInput].forEach((input) => {
  input?.addEventListener('input', () => {
    const unit = unitSelect.value;
    state.targetWBasePt = unitToPt(widthInput.value, unit);
    state.targetHBasePt = unitToPt(heightInput.value, unit);
    presetBtns.forEach((b) => b.classList.remove('is-active'));
    drawLiveSheetPreview();
  });
});

[orientationSelect, fitModeSelect].forEach((el) => {
  el?.addEventListener('change', drawLiveSheetPreview);
});

paddingInput?.addEventListener('input', () => {
  paddingVal.textContent = paddingInput.value;
  drawLiveSheetPreview();
});

prevPageBtn?.addEventListener('click', () => {
  if (state.currentPage > 1) {
    state.currentPage -= 1;
    renderCurrentPageBase();
  }
});
nextPageBtn?.addEventListener('click', () => {
  if (state.currentPage < state.pageCount) {
    state.currentPage += 1;
    renderCurrentPageBase();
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
  progress.start('Preparing fresh paper stock…');

  try {
    const { PDFDocument } = await ensurePdfLib();
    const srcDoc = await loadPdfLibDocument(state.pdfBytes);
    const outDoc = await PDFDocument.create();
    outDoc.setProducer('PorkFolio — The Offline PDF Barn');

    const totalPages = srcDoc.getPageCount();
    const fitMode = fitModeSelect.value;
    const padPt = Number(paddingInput.value);

    for (let i = 0; i < totalPages; i++) {
      const pageNum = i + 1;
      progress.update(15 + Math.round((pageNum / totalPages) * 75), `Resizing page ${pageNum} of ${totalPages}…`);

      const srcPage = srcDoc.getPage(i);
      const { width: srcW, height: srcH } = srcPage.getSize();
      const { targetW, targetH } = resolveTargetDimsForPage(srcW, srcH);
      const newPage = outDoc.addPage([targetW, targetH]);

      try {
        const embedded = await outDoc.embedPage(srcPage);
        const { x, y, scale } = computePlacement(srcW, srcH, targetW, targetH, fitMode, padPt);
        newPage.drawPage(embedded, {
          x,
          y,
          xScale: scale,
          yScale: scale,
        });
      } catch {
        // Empty page with no content stream: keep clean blank resized sheet
      }
    }

    progress.update(94, 'Saving your resized PDF…');
    const outBytes = await outDoc.save();
    let outName = (filenameInput.value || 'porkfolio-resized.pdf').trim();
    if (!outName.toLowerCase().endsWith('.pdf')) outName += '.pdf';

    state.lastOutBytes = outBytes;
    state.lastOutName = outName;

    progress.done(`Resized all ${totalPages} page${totalPages === 1 ? '' : 's'}!`);
    downloadBlob(outBytes, outName, 'application/pdf');

    const unit = unitSelect.value;
    const { targetW, targetH } = resolveTargetDimsForPage(state.srcWidthPt, state.srcHeightPt);
    resultHeadline.textContent = `🎉 Resized ${totalPages} page${totalPages === 1 ? '' : 's'} to ${fmtDim(targetW, unit)} × ${fmtDim(targetH, unit)} ${unit}!`;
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

/**
 * PorkFolio — Add Headers & Footers to PDF
 * 6-zone header/footer stamper with dynamic tokens ({page}, {total}, {date}, {filename}) and live preview.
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

initBarnPage({ slug: 'headers-footers-pdf' });

renderSpeechTip(
  '#hf-tip',
  '<strong>Barnaby’s Tip:</strong> Click any of the 6 header or footer boxes, then tap a token button like <code>{page}</code> or <code>{date}</code> to pop it right in — no memorizing needed!'
);

const workspaceEl = document.getElementById('hf-workspace');
const fileBadge = document.getElementById('hf-file-badge');
const previewCanvas = document.getElementById('hf-preview-canvas');
const pageIndicator = document.getElementById('hf-page-indicator');
const prevPageBtn = document.getElementById('hf-prev-page');
const nextPageBtn = document.getElementById('hf-next-page');
const applyBtn = document.getElementById('hf-apply-btn');
const changeFileBtn = document.getElementById('hf-change-file-btn');

const hLeft = document.getElementById('hf-h-left');
const hCenter = document.getElementById('hf-h-center');
const hRight = document.getElementById('hf-h-right');
const fLeft = document.getElementById('hf-f-left');
const fCenter = document.getElementById('hf-f-center');
const fRight = document.getElementById('hf-f-right');
const zoneInputs = [hLeft, hCenter, hRight, fLeft, fCenter, fRight];

const fontSelect = document.getElementById('hf-font');
const sizeInput = document.getElementById('hf-size');
const sizeVal = document.getElementById('hf-size-val');
const marginVInput = document.getElementById('hf-margin-v');
const marginVVal = document.getElementById('hf-margin-v-val');
const marginHInput = document.getElementById('hf-margin-h');
const marginHVal = document.getElementById('hf-margin-h-val');
const colorInput = document.getElementById('hf-color');
const colorHex = document.getElementById('hf-color-hex');
const skipFirstInput = document.getElementById('hf-skip-first');
const dividerInput = document.getElementById('hf-divider');
const filenameInput = document.getElementById('hf-filename');

const resultBox = document.getElementById('hf-result');
const resultHeadline = document.getElementById('hf-result-headline');
const resultMeta = document.getElementById('hf-result-meta');
const downloadAgainBtn = document.getElementById('hf-download-again');

const progress = createProgressTrough('#hf-progress');

const state = {
  pdfBytes: null,
  pdfName: 'document.pdf',
  pdfJsDoc: null,
  pageCount: 0,
  currentPage: 1,
  baseCanvas: document.createElement('canvas'),
  pageWidthPt: 595.28,
  pageHeightPt: 841.89,
  lastFocusedInput: fCenter,
  lastOutBytes: null,
  lastOutName: 'porkfolio-headers-footers.pdf',
};

function todayDateString() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function resolveTokens(template, pageNum, totalPages) {
  const stem = state.pdfName.replace(/\.pdf$/i, '');
  return String(template || '')
    .replace(/\{page\}/gi, String(pageNum))
    .replace(/\{total\}/gi, String(totalPages))
    .replace(/\{date\}/gi, todayDateString())
    .replace(/\{filename\}/gi, stem);
}

function hexToRgb01(hex) {
  const clean = String(hex || '#3B2820').replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

function getCanvasFont(fontKey, px) {
  switch (fontKey) {
    case 'HelveticaBold':
      return `700 ${px}px Helvetica, Arial, sans-serif`;
    case 'TimesRoman':
      return `${px}px Georgia, "Times New Roman", serif`;
    case 'Courier':
      return `${px}px "Courier New", Courier, monospace`;
    case 'Helvetica':
    default:
      return `${px}px Helvetica, Arial, sans-serif`;
  }
}

const dropzone = mountDropzone('#hf-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'stamp',
  title: 'Drop a PDF to add headers & footers',
  subtitle: 'Insert page counts, dates, and filenames locally in your browser.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Sample PDF',
  onFiles: (files) => loadPdfFile(files[0]),
  onSample: async () => {
    progress.start('Baking a fresh 3-page sample report…');
    const sample = await createSamplePdf({
      title: 'Quarterly Pasture Harvest Report',
      pages: 3,
      accentRgb: [0.23, 0.49, 0.27],
      filename: 'quarterly-pasture-report.pdf',
    });
    progress.hide();
    await loadPdfFile(sample.file);
    showToast('Loaded sample PDF! Previewing live headers & footers.', 'success');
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
    filenameInput.value = `${stem}-headers-footers.pdf`;
    fileBadge.textContent = `${file.name} · ${pageCount} page${pageCount === 1 ? '' : 's'} · ${formatBytes(bytes.byteLength)}`;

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
  state.pageWidthPt = vp1.width;
  state.pageHeightPt = vp1.height;

  await renderPageToCanvas(state.pdfJsDoc, state.currentPage, {
    maxWidth: 640,
    canvas: state.baseCanvas,
  });

  pageIndicator.textContent = `Page ${state.currentPage} / ${state.pageCount}`;
  prevPageBtn.disabled = state.currentPage <= 1;
  nextPageBtn.disabled = state.currentPage >= state.pageCount;

  drawLiveOverlay();
}

function drawLiveOverlay() {
  if (!state.baseCanvas.width) return;
  previewCanvas.width = state.baseCanvas.width;
  previewCanvas.height = state.baseCanvas.height;
  const ctx = previewCanvas.getContext('2d');
  ctx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
  ctx.drawImage(state.baseCanvas, 0, 0);

  if (skipFirstInput.checked && state.currentPage === 1) {
    ctx.save();
    ctx.fillStyle = 'rgba(139, 94, 60, 0.85)';
    ctx.fillRect(12, 12, 210, 26);
    ctx.fillStyle = '#FFFDF8';
    ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('Cover page skipped (Page 1)', 22, 25);
    ctx.restore();
    return;
  }

  const scaleX = previewCanvas.width / state.pageWidthPt;
  const scaleY = previewCanvas.height / state.pageHeightPt;
  const fontSizePt = Number(sizeInput.value);
  const marginVPt = Number(marginVInput.value);
  const marginHPt = Number(marginHInput.value);

  const hl = resolveTokens(hLeft.value, state.currentPage, state.pageCount);
  const hc = resolveTokens(hCenter.value, state.currentPage, state.pageCount);
  const hr = resolveTokens(hRight.value, state.currentPage, state.pageCount);
  const fl = resolveTokens(fLeft.value, state.currentPage, state.pageCount);
  const fc = resolveTokens(fCenter.value, state.currentPage, state.pageCount);
  const fr = resolveTokens(fRight.value, state.currentPage, state.pageCount);

  ctx.save();
  ctx.fillStyle = colorInput.value;
  ctx.strokeStyle = colorInput.value;
  ctx.font = getCanvasFont(fontSelect.value, fontSizePt * scaleX);
  ctx.textBaseline = 'alphabetic';

  // Header baseline in PDF is pageH - marginV - fontSize*0.8; in Canvas Y = marginV + fontSize*0.8
  const headerYCanvas = (marginVPt + fontSizePt * 0.8) * scaleY;
  const footerYCanvas = (state.pageHeightPt - marginVPt) * scaleY;
  const leftX = marginHPt * scaleX;
  const centerX = (state.pageWidthPt / 2) * scaleX;
  const rightX = (state.pageWidthPt - marginHPt) * scaleX;

  if (hl) { ctx.textAlign = 'left'; ctx.fillText(hl, leftX, headerYCanvas); }
  if (hc) { ctx.textAlign = 'center'; ctx.fillText(hc, centerX, headerYCanvas); }
  if (hr) { ctx.textAlign = 'right'; ctx.fillText(hr, rightX, headerYCanvas); }

  if (fl) { ctx.textAlign = 'left'; ctx.fillText(fl, leftX, footerYCanvas); }
  if (fc) { ctx.textAlign = 'center'; ctx.fillText(fc, centerX, footerYCanvas); }
  if (fr) { ctx.textAlign = 'right'; ctx.fillText(fr, rightX, footerYCanvas); }

  if (dividerInput.checked) {
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = Math.max(1, 0.75 * scaleY);
    if (hl || hc || hr) {
      const yLine = headerYCanvas + 5 * scaleY;
      ctx.beginPath();
      ctx.moveTo(leftX, yLine);
      ctx.lineTo(rightX, yLine);
      ctx.stroke();
    }
    if (fl || fc || fr) {
      const yLine = footerYCanvas - (fontSizePt + 4) * scaleY;
      ctx.beginPath();
      ctx.moveTo(leftX, yLine);
      ctx.lineTo(rightX, yLine);
      ctx.stroke();
    }
  }

  ctx.restore();
}

zoneInputs.forEach((input) => {
  input?.addEventListener('focus', () => {
    state.lastFocusedInput = input;
  });
  input?.addEventListener('input', drawLiveOverlay);
});

document.querySelectorAll('[data-insert-token]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = state.lastFocusedInput || fCenter;
    const tok = btn.dataset.insertToken;
    const start = target.selectionStart ?? target.value.length;
    const end = target.selectionEnd ?? target.value.length;
    target.value = target.value.slice(0, start) + tok + target.value.slice(end);
    target.focus();
    const pos = start + tok.length;
    target.setSelectionRange?.(pos, pos);
    drawLiveOverlay();
  });
});

sizeInput?.addEventListener('input', () => { sizeVal.textContent = sizeInput.value; drawLiveOverlay(); });
marginVInput?.addEventListener('input', () => { marginVVal.textContent = marginVInput.value; drawLiveOverlay(); });
marginHInput?.addEventListener('input', () => { marginHVal.textContent = marginHInput.value; drawLiveOverlay(); });
colorInput?.addEventListener('input', () => { colorHex.textContent = colorInput.value.toUpperCase(); drawLiveOverlay(); });
[fontSelect, skipFirstInput, dividerInput].forEach((el) => el?.addEventListener('change', drawLiveOverlay));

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
  const anyText = zoneInputs.some((el) => el.value.trim().length > 0);
  if (!anyText) {
    showToast('Enter text or tokens in at least one header or footer slot first.', 'info');
    return;
  }

  applyBtn.disabled = true;
  resultBox.classList.add('hidden');
  progress.start('Setting up header and footer type blocks…');

  try {
    const { StandardFonts, rgb } = await ensurePdfLib();
    const doc = await loadPdfLibDocument(state.pdfBytes);
    const totalPages = doc.getPageCount();

    const fontMap = {
      Helvetica: StandardFonts.Helvetica,
      HelveticaBold: StandardFonts.HelveticaBold,
      TimesRoman: StandardFonts.TimesRoman,
      Courier: StandardFonts.Courier,
    };
    const font = await doc.embedFont(fontMap[fontSelect.value] || StandardFonts.Helvetica);
    const fontSize = Number(sizeInput.value);
    const marginV = Number(marginVInput.value);
    const marginH = Number(marginHInput.value);
    const { r, g, b } = hexToRgb01(colorInput.value);
    const textColor = rgb(r, g, b);
    const skipFirst = skipFirstInput.checked;
    const drawRule = dividerInput.checked;

    let stampedCount = 0;

    for (let i = 0; i < totalPages; i++) {
      const pageNum = i + 1;
      progress.update(15 + Math.round((pageNum / totalPages) * 75), `Stamping page ${pageNum} of ${totalPages}…`);
      if (skipFirst && pageNum === 1) continue;

      const page = doc.getPage(i);
      const { width, height } = page.getSize();
      const headerY = height - marginV - fontSize * 0.8;
      const footerY = marginV;

      const hl = resolveTokens(hLeft.value, pageNum, totalPages);
      const hc = resolveTokens(hCenter.value, pageNum, totalPages);
      const hr = resolveTokens(hRight.value, pageNum, totalPages);
      const fl = resolveTokens(fLeft.value, pageNum, totalPages);
      const fc = resolveTokens(fCenter.value, pageNum, totalPages);
      const fr = resolveTokens(fRight.value, pageNum, totalPages);

      const drawAligned = (text, y, align) => {
        if (!text) return;
        const tw = font.widthOfTextAtSize(text, fontSize);
        let x = marginH;
        if (align === 'center') x = (width - tw) / 2;
        if (align === 'right') x = width - marginH - tw;
        page.drawText(text, { x, y, size: fontSize, font, color: textColor });
      };

      drawAligned(hl, headerY, 'left');
      drawAligned(hc, headerY, 'center');
      drawAligned(hr, headerY, 'right');
      drawAligned(fl, footerY, 'left');
      drawAligned(fc, footerY, 'center');
      drawAligned(fr, footerY, 'right');

      if (drawRule) {
        if (hl || hc || hr) {
          page.drawLine({
            start: { x: marginH, y: headerY - 5 },
            end: { x: width - marginH, y: headerY - 5 },
            thickness: 0.65,
            color: textColor,
            opacity: 0.35,
          });
        }
        if (fl || fc || fr) {
          page.drawLine({
            start: { x: marginH, y: footerY + fontSize + 4 },
            end: { x: width - marginH, y: footerY + fontSize + 4 },
            thickness: 0.65,
            color: textColor,
            opacity: 0.35,
          });
        }
      }

      stampedCount += 1;
    }

    progress.update(94, 'Saving PDF with fresh headers & footers…');
    const outBytes = await doc.save();
    let outName = (filenameInput.value || 'porkfolio-headers-footers.pdf').trim();
    if (!outName.toLowerCase().endsWith('.pdf')) outName += '.pdf';

    state.lastOutBytes = outBytes;
    state.lastOutName = outName;

    progress.done(`Done! Added headers & footers to ${stampedCount} page${stampedCount === 1 ? '' : 's'}.`);
    downloadBlob(outBytes, outName, 'application/pdf');

    resultHeadline.textContent = `🎉 Added headers & footers to ${stampedCount} page${stampedCount === 1 ? '' : 's'}!`;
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

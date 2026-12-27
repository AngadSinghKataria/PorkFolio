/**
 * PorkFolio — Add Page Numbers to PDF
 * 6 positions, Arabic / Page 1 of N / 1 / N / Roman numerals, custom start & skip cover.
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

initBarnPage({ slug: 'page-numbers-pdf' });

renderSpeechTip(
  '#pn-tip',
  '<strong>Barnaby’s Tip:</strong> Preparing a booklet or thesis with a title page? Turn on <strong>Skip cover page</strong> so page 1 stays crisp and numbering kicks in cleanly on page 2!'
);

const workspaceEl = document.getElementById('pn-workspace');
const fileBadge = document.getElementById('pn-file-badge');
const previewCanvas = document.getElementById('pn-preview-canvas');
const pageIndicator = document.getElementById('pn-page-indicator');
const prevPageBtn = document.getElementById('pn-prev-page');
const nextPageBtn = document.getElementById('pn-next-page');
const applyBtn = document.getElementById('pn-apply-btn');
const changeFileBtn = document.getElementById('pn-change-file-btn');

const posBtns = Array.from(document.querySelectorAll('.pn-pos-btn'));
const formatSelect = document.getElementById('pn-format');
const startNumInput = document.getElementById('pn-start-num');
const fontSelect = document.getElementById('pn-font');
const sizeInput = document.getElementById('pn-size');
const sizeVal = document.getElementById('pn-size-val');
const marginInput = document.getElementById('pn-margin');
const marginVal = document.getElementById('pn-margin-val');
const colorInput = document.getElementById('pn-color');
const colorHex = document.getElementById('pn-color-hex');
const skipCoverInput = document.getElementById('pn-skip-cover');
const filenameInput = document.getElementById('pn-filename');

const resultBox = document.getElementById('pn-result');
const resultHeadline = document.getElementById('pn-result-headline');
const resultMeta = document.getElementById('pn-result-meta');
const downloadAgainBtn = document.getElementById('pn-download-again');

const progress = createProgressTrough('#pn-progress');

const state = {
  pdfBytes: null,
  pdfName: '',
  pdfJsDoc: null,
  pageCount: 0,
  currentPage: 1,
  position: 'bottom-center',
  baseCanvas: document.createElement('canvas'),
  pageWidthPt: 595.28,
  pageHeightPt: 841.89,
  lastOutBytes: null,
  lastOutName: 'porkfolio-numbered.pdf',
};

function toRoman(num) {
  let n = Math.max(1, Math.min(3999, Math.floor(Number(num) || 1)));
  const table = [
    [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'],
    [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'],
    [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ];
  let out = '';
  for (const [val, sym] of table) {
    while (n >= val) {
      out += sym;
      n -= val;
    }
  }
  return out;
}

function formatPageLabel(pageIndex1Based, totalPages) {
  const skipCover = skipCoverInput.checked;
  if (skipCover && pageIndex1Based === 1) return null;

  const startAt = Math.max(1, parseInt(startNumInput.value, 10) || 1);
  const offset = skipCover ? pageIndex1Based - 2 : pageIndex1Based - 1;
  const displayNum = startAt + offset;
  const numberedTotal = Math.max(1, totalPages - (skipCover ? 1 : 0));
  const displayTotal = startAt + numberedTotal - 1;

  switch (formatSelect.value) {
    case 'plain':
      return String(displayNum);
    case 'slash':
      return `${displayNum} / ${displayTotal}`;
    case 'roman-lower':
      return toRoman(displayNum).toLowerCase();
    case 'roman-upper':
      return toRoman(displayNum);
    case 'page-of-n':
    default:
      return `Page ${displayNum} of ${displayTotal}`;
  }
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

const dropzone = mountDropzone('#pn-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'stamp',
  title: 'Drop a PDF to stamp clean page numbers',
  subtitle: 'Number every page offline in seconds — with live visual preview.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Sample PDF',
  onFiles: (files) => loadPdfFile(files[0]),
  onSample: async () => {
    progress.start('Baking a fresh 4-page sample booklet…');
    const sample = await createSamplePdf({
      title: 'Barn Almanac & Pasture Guide',
      pages: 4,
      accentRgb: [0.55, 0.37, 0.24],
      filename: 'barn-almanac-guide.pdf',
    });
    progress.hide();
    await loadPdfFile(sample.file);
    showToast('Loaded 4-page sample booklet! Try switching positions or Roman numerals.', 'success');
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
    filenameInput.value = `${stem}-numbered.pdf`;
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

  const label = formatPageLabel(state.currentPage, state.pageCount);
  if (!label) {
    ctx.save();
    ctx.fillStyle = 'rgba(139, 94, 60, 0.85)';
    ctx.fillRect(12, 12, 200, 26);
    ctx.fillStyle = '#FFFDF8';
    ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('Cover page skipped', 22, 25);
    ctx.restore();
    return;
  }

  const scaleX = previewCanvas.width / state.pageWidthPt;
  const scaleY = previewCanvas.height / state.pageHeightPt;
  const fontSizePt = Number(sizeInput.value);
  const marginPt = Number(marginInput.value);
  const [vert, horiz] = state.position.split('-');

  const yCanvas =
    vert === 'top'
      ? (marginPt + fontSizePt * 0.85) * scaleY
      : (state.pageHeightPt - marginPt) * scaleY;

  let xCanvas = (state.pageWidthPt / 2) * scaleX;
  let align = 'center';
  if (horiz === 'left') {
    xCanvas = Math.max(marginPt, 24) * scaleX;
    align = 'left';
  } else if (horiz === 'right') {
    xCanvas = (state.pageWidthPt - Math.max(marginPt, 24)) * scaleX;
    align = 'right';
  }

  ctx.save();
  ctx.fillStyle = colorInput.value;
  ctx.font = getCanvasFont(fontSelect.value, fontSizePt * scaleX);
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(label, xCanvas, yCanvas);
  ctx.restore();
}

posBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    state.position = btn.dataset.pos;
    posBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
    drawLiveOverlay();
  });
});

[formatSelect, startNumInput, fontSelect, skipCoverInput].forEach((el) => {
  el?.addEventListener('input', drawLiveOverlay);
  el?.addEventListener('change', drawLiveOverlay);
});
sizeInput?.addEventListener('input', () => { sizeVal.textContent = sizeInput.value; drawLiveOverlay(); });
marginInput?.addEventListener('input', () => { marginVal.textContent = marginInput.value; drawLiveOverlay(); });
colorInput?.addEventListener('input', () => { colorHex.textContent = colorInput.value.toUpperCase(); drawLiveOverlay(); });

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
  progress.start('Stamping crisp page numbers…');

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
    const margin = Number(marginInput.value);
    const horizMargin = Math.max(margin, 24);
    const { r, g, b } = hexToRgb01(colorInput.value);
    const color = rgb(r, g, b);
    const [vert, horiz] = state.position.split('-');

    let stamped = 0;
    for (let i = 0; i < totalPages; i++) {
      const pageNum = i + 1;
      progress.update(15 + Math.round((pageNum / totalPages) * 75), `Numbering page ${pageNum} of ${totalPages}…`);
      const label = formatPageLabel(pageNum, totalPages);
      if (!label) continue;

      const page = doc.getPage(i);
      const { width, height } = page.getSize();
      const tw = font.widthOfTextAtSize(label, fontSize);

      let x = (width - tw) / 2;
      if (horiz === 'left') x = horizMargin;
      if (horiz === 'right') x = width - horizMargin - tw;

      const y = vert === 'top' ? height - margin - fontSize * 0.85 : margin;
      page.drawText(label, { x, y, size: fontSize, font, color });
      stamped += 1;
    }

    progress.update(94, 'Saving your paginated PDF…');
    const outBytes = await doc.save();
    let outName = (filenameInput.value || 'porkfolio-numbered.pdf').trim();
    if (!outName.toLowerCase().endsWith('.pdf')) outName += '.pdf';

    state.lastOutBytes = outBytes;
    state.lastOutName = outName;

    progress.done(`Numbered ${stamped} page${stamped === 1 ? '' : 's'}!`);
    downloadBlob(outBytes, outName, 'application/pdf');

    resultHeadline.textContent = `🎉 Added page numbers to ${stamped} of ${totalPages} pages!`;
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

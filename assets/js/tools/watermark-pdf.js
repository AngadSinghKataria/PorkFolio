/**
 * PorkFolio — Add Watermark to PDF
 * Text (single / tiled) and Image/Logo (PNG/JPG) watermarks with live Canvas preview + pdf-lib export.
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
  parsePageRanges,
  createSamplePdf,
  downloadBlob,
  friendlyPdfError,
} from '../pdf-core.js';

initBarnPage({ slug: 'watermark-pdf' });

renderSpeechTip(
  '#wm-tip',
  '<strong>Barnaby’s Tip:</strong> Keep watermark opacity around <code>18%–28%</code> with a <code>-35°</code> diagonal tilt so your brand or "DRAFT" stamp stays unmistakable without blocking the fine print!'
);

const workspaceEl = document.getElementById('wm-workspace');
const fileBadge = document.getElementById('wm-file-badge');
const previewCanvas = document.getElementById('wm-preview-canvas');
const pageIndicator = document.getElementById('wm-page-indicator');
const prevPageBtn = document.getElementById('wm-prev-page');
const nextPageBtn = document.getElementById('wm-next-page');
const applyBtn = document.getElementById('wm-apply-btn');
const changeFileBtn = document.getElementById('wm-change-file-btn');

const tabTextBtn = document.getElementById('tab-text-wm');
const tabImageBtn = document.getElementById('tab-image-wm');
const textControls = document.getElementById('wm-text-controls');
const imageControls = document.getElementById('wm-image-controls');

const textInput = document.getElementById('wm-text');
const fontSelect = document.getElementById('wm-font');
const fontSizeInput = document.getElementById('wm-font-size');
const fontSizeVal = document.getElementById('wm-font-size-val');
const colorInput = document.getElementById('wm-color');
const colorHex = document.getElementById('wm-color-hex');

const imageInput = document.getElementById('wm-image-input');
const sampleLogoBtn = document.getElementById('wm-sample-logo-btn');
const logoPreviewBox = document.getElementById('wm-logo-preview-box');
const logoThumb = document.getElementById('wm-logo-thumb');
const logoNameEl = document.getElementById('wm-logo-name');
const logoDimsEl = document.getElementById('wm-logo-dims');
const imgScaleInput = document.getElementById('wm-img-scale');
const imgScaleVal = document.getElementById('wm-img-scale-val');

const opacityInput = document.getElementById('wm-opacity');
const opacityVal = document.getElementById('wm-opacity-val');
const angleInput = document.getElementById('wm-angle');
const angleVal = document.getElementById('wm-angle-val');
const positionSelect = document.getElementById('wm-position');
const tileGapGroup = document.getElementById('wm-tile-gap-group');
const tileGapInput = document.getElementById('wm-tile-gap');
const tileGapVal = document.getElementById('wm-tile-gap-val');

const scopeSelect = document.getElementById('wm-page-scope');
const rangeGroup = document.getElementById('wm-range-group');
const rangeInput = document.getElementById('wm-page-range');
const filenameInput = document.getElementById('wm-filename');

const resultBox = document.getElementById('wm-result');
const resultHeadline = document.getElementById('wm-result-headline');
const resultMeta = document.getElementById('wm-result-meta');
const downloadAgainBtn = document.getElementById('wm-download-again');

const progress = createProgressTrough('#wm-progress');

const state = {
  pdfBytes: null,
  pdfName: '',
  pdfJsDoc: null,
  pageCount: 0,
  currentPage: 1,
  baseCanvas: document.createElement('canvas'),
  pageWidthPt: 595.28,
  pageHeightPt: 841.89,
  mode: 'text', // 'text' | 'image'
  logoBytes: null,
  logoMime: 'image/png',
  logoImg: null,
  logoName: '',
  lastOutBytes: null,
  lastOutName: 'porkfolio-watermarked.pdf',
};

function hexToRgb01(hex) {
  const clean = String(hex || '#C23B2B').replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

function getCanvasFont(fontKey, pxSize) {
  switch (fontKey) {
    case 'Helvetica':
      return `${pxSize}px Helvetica, Arial, sans-serif`;
    case 'TimesRomanBold':
      return `700 ${pxSize}px Georgia, "Times New Roman", serif`;
    case 'CourierBold':
      return `700 ${pxSize}px "Courier New", Courier, monospace`;
    case 'HelveticaBold':
    default:
      return `700 ${pxSize}px Helvetica, Arial, sans-serif`;
  }
}

const dropzone = mountDropzone('#wm-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'stamp',
  title: 'Drop a PDF to stamp with a watermark',
  subtitle: 'Add text or logo watermarks offline with live page preview.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Sample PDF',
  onFiles: (files) => loadPdfFile(files[0]),
  onSample: async () => {
    progress.start('Baking a fresh 3-page sample PDF…');
    const sample = await createSamplePdf({
      title: 'Barn Hay Supply Agreement',
      pages: 3,
      accentRgb: [0.76, 0.23, 0.17],
      filename: 'barn-hay-agreement.pdf',
    });
    progress.hide();
    await loadPdfFile(sample.file);
    showToast('Loaded sample PDF! Adjust watermark settings or click Stamp Watermark.', 'success');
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
    filenameInput.value = `${stem}-watermarked.pdf`;
    fileBadge.textContent = `${file.name} · ${pageCount} page${pageCount === 1 ? '' : 's'} · ${formatBytes(bytes.byteLength)}`;
    rangeInput.placeholder = `1-${pageCount}`;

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

function getTargetPositions(pageW, pageH, position, tileGap) {
  const marginX = Math.min(90, pageW * 0.16);
  const marginY = Math.min(80, pageH * 0.14);
  if (position === 'tiled') {
    const pts = [];
    const stepX = Math.max(80, tileGap);
    const stepY = Math.max(70, tileGap * 0.85);
    for (let y = stepY * 0.45; y < pageH + stepY * 0.4; y += stepY) {
      const rowOffset = (Math.floor(y / stepY) % 2) * (stepX * 0.45);
      for (let x = stepX * 0.35 - rowOffset; x < pageW + stepX * 0.4; x += stepX) {
        pts.push({ x, y });
      }
    }
    return pts;
  }
  switch (position) {
    case 'top-left':
      return [{ x: marginX + 60, y: pageH - marginY }];
    case 'top-right':
      return [{ x: pageW - marginX - 60, y: pageH - marginY }];
    case 'bottom-left':
      return [{ x: marginX + 60, y: marginY }];
    case 'bottom-right':
      return [{ x: pageW - marginX - 60, y: marginY }];
    case 'center':
    default:
      return [{ x: pageW / 2, y: pageH / 2 }];
  }
}

function isPageIncludedInScope(pageNum) {
  if (scopeSelect.value !== 'range') return true;
  if (!rangeInput.value.trim()) return true;
  try {
    const list = parsePageRanges(rangeInput.value, state.pageCount);
    return list.includes(pageNum);
  } catch {
    return true;
  }
}

function drawLiveOverlay() {
  if (!state.baseCanvas.width) return;
  previewCanvas.width = state.baseCanvas.width;
  previewCanvas.height = state.baseCanvas.height;
  const ctx = previewCanvas.getContext('2d');
  ctx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
  ctx.drawImage(state.baseCanvas, 0, 0);

  if (!isPageIncludedInScope(state.currentPage)) return;

  const scaleX = previewCanvas.width / state.pageWidthPt;
  const scaleY = previewCanvas.height / state.pageHeightPt;

  const opacity = Number(opacityInput.value) / 100;
  const angleDeg = Number(angleInput.value);
  const position = positionSelect.value;
  const tileGap = Number(tileGapInput.value);

  const pts = getTargetPositions(state.pageWidthPt, state.pageHeightPt, position, tileGap);

  ctx.save();
  ctx.globalAlpha = opacity;

  if (state.mode === 'text') {
    const text = (textInput.value || '').trim();
    if (!text) {
      ctx.restore();
      return;
    }
    const fontSizePt = Number(fontSizeInput.value);
    const pxSize = fontSizePt * scaleX;
    ctx.font = getCanvasFont(fontSelect.value, pxSize);
    ctx.fillStyle = colorInput.value;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const pt of pts) {
      const cx = pt.x * scaleX;
      const cy = (state.pageHeightPt - pt.y) * scaleY;
      ctx.save();
      ctx.translate(cx, cy);
      // PDF positive degrees rotate CCW; Canvas positive radians rotate CW
      ctx.rotate((-angleDeg * Math.PI) / 180);
      ctx.fillText(text, 0, 0);
      ctx.restore();
    }
  } else if (state.mode === 'image' && state.logoImg) {
    const scalePct = Number(imgScaleInput.value) / 100;
    const drawWPt = state.pageWidthPt * scalePct;
    const aspect = state.logoImg.naturalHeight / Math.max(1, state.logoImg.naturalWidth);
    const drawHPt = drawWPt * aspect;
    const drawWPx = drawWPt * scaleX;
    const drawHPx = drawHPt * scaleY;

    for (const pt of pts) {
      const cx = pt.x * scaleX;
      const cy = (state.pageHeightPt - pt.y) * scaleY;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((-angleDeg * Math.PI) / 180);
      ctx.drawImage(state.logoImg, -drawWPx / 2, -drawHPx / 2, drawWPx, drawHPx);
      ctx.restore();
    }
  }

  ctx.restore();
}

function setMode(mode) {
  state.mode = mode;
  const isText = mode === 'text';
  tabTextBtn.classList.toggle('is-active', isText);
  tabTextBtn.setAttribute('aria-selected', String(isText));
  tabImageBtn.classList.toggle('is-active', !isText);
  tabImageBtn.setAttribute('aria-selected', String(!isText));
  textControls.classList.toggle('hidden', !isText);
  imageControls.classList.toggle('hidden', isText);
  drawLiveOverlay();
}

tabTextBtn?.addEventListener('click', () => setMode('text'));
tabImageBtn?.addEventListener('click', () => setMode('image'));

document.querySelectorAll('[data-wm-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    textInput.value = btn.dataset.wmPreset;
    drawLiveOverlay();
  });
});

async function loadLogoBytes(bytes, mime, name) {
  const blob = new Blob([bytes], { type: mime });
  const url = URL.createObjectURL(blob);
  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode image file.'));
    el.src = url;
  });
  state.logoBytes = bytes;
  state.logoMime = mime;
  state.logoImg = img;
  state.logoName = name;
  logoThumb.src = url;
  logoNameEl.textContent = name;
  logoDimsEl.textContent = `${img.naturalWidth} × ${img.naturalHeight} px`;
  logoPreviewBox.classList.remove('hidden');
  drawLiveOverlay();
}

imageInput?.addEventListener('change', async () => {
  const file = imageInput.files?.[0];
  if (!file) return;
  try {
    const bytes = await readFileAsBytes(file);
    const mime = file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name) ? 'image/jpeg' : 'image/png';
    await loadLogoBytes(bytes, mime, file.name);
    showToast(`Loaded logo "${file.name}"!`, 'success');
  } catch (err) {
    showToast(err.message || 'Could not load that image.', 'error');
  }
});

sampleLogoBtn?.addEventListener('click', async () => {
  const c = document.createElement('canvas');
  c.width = 360;
  c.height = 360;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 360, 360);
  // Draw a crisp transparent Barn Seal stamp PNG
  ctx.strokeStyle = '#C23B2B';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(180, 180, 156, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(180, 180, 134, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#C23B2B';
  ctx.font = '700 44px Helvetica, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PORKFOLIO', 180, 155);
  ctx.font = '700 28px Helvetica, Arial, sans-serif';
  ctx.fillText('BARN APPROVED', 180, 210);

  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  await loadLogoBytes(bytes, 'image/png', 'porkfolio-barn-seal.png');
  showToast('Loaded sample transparent Barn Seal PNG!', 'success');
});

// Live control listeners
[textInput, fontSelect, rangeInput].forEach((el) => el?.addEventListener('input', drawLiveOverlay));
fontSizeInput?.addEventListener('input', () => {
  fontSizeVal.textContent = fontSizeInput.value;
  drawLiveOverlay();
});
colorInput?.addEventListener('input', () => {
  colorHex.textContent = colorInput.value.toUpperCase();
  drawLiveOverlay();
});
imgScaleInput?.addEventListener('input', () => {
  imgScaleVal.textContent = `${imgScaleInput.value}%`;
  drawLiveOverlay();
});
opacityInput?.addEventListener('input', () => {
  opacityVal.textContent = `${opacityInput.value}%`;
  drawLiveOverlay();
});
angleInput?.addEventListener('input', () => {
  angleVal.textContent = `${angleInput.value}°`;
  drawLiveOverlay();
});
positionSelect?.addEventListener('change', () => {
  tileGapGroup.classList.toggle('hidden', positionSelect.value !== 'tiled');
  drawLiveOverlay();
});
tileGapInput?.addEventListener('input', () => {
  tileGapVal.textContent = tileGapInput.value;
  drawLiveOverlay();
});
scopeSelect?.addEventListener('change', () => {
  rangeGroup.classList.toggle('hidden', scopeSelect.value !== 'range');
  drawLiveOverlay();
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
  if (state.mode === 'text' && !textInput.value.trim()) {
    showToast('Please enter some watermark text first.', 'info');
    return;
  }
  if (state.mode === 'image' && !state.logoBytes) {
    showToast('Please upload a PNG/JPG logo (or click Use Sample Barn Seal PNG).', 'info');
    return;
  }

  applyBtn.disabled = true;
  resultBox.classList.add('hidden');
  progress.start('Heating up the barn branding iron…');

  try {
    const { StandardFonts, rgb, degrees } = await ensurePdfLib();
    const doc = await loadPdfLibDocument(state.pdfBytes);
    const totalPages = doc.getPageCount();

    const targetPages =
      scopeSelect.value === 'range'
        ? parsePageRanges(rangeInput.value, totalPages)
        : Array.from({ length: totalPages }, (_, i) => i + 1);

    const opacity = Number(opacityInput.value) / 100;
    const angleDeg = Number(angleInput.value);
    const rad = (angleDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const position = positionSelect.value;
    const tileGap = Number(tileGapInput.value);

    let embeddedFont = null;
    let embeddedImg = null;
    if (state.mode === 'text') {
      const fontMap = {
        HelveticaBold: StandardFonts.HelveticaBold,
        Helvetica: StandardFonts.Helvetica,
        TimesRomanBold: StandardFonts.TimesRomanBold,
        CourierBold: StandardFonts.CourierBold,
      };
      embeddedFont = await doc.embedFont(fontMap[fontSelect.value] || StandardFonts.HelveticaBold);
    } else {
      embeddedImg =
        state.logoMime === 'image/jpeg'
          ? await doc.embedJpg(state.logoBytes)
          : await doc.embedPng(state.logoBytes);
    }

    const { r, g, b } = hexToRgb01(colorInput.value);
    const text = textInput.value.trim();
    const fontSize = Number(fontSizeInput.value);
    const scalePct = Number(imgScaleInput.value) / 100;

    for (let idx = 0; idx < targetPages.length; idx++) {
      const pageNum = targetPages[idx];
      progress.update(
        15 + Math.round(((idx + 1) / targetPages.length) * 75),
        `Stamping page ${pageNum} of ${totalPages}…`
      );
      const page = doc.getPage(pageNum - 1);
      const { width, height } = page.getSize();
      const pts = getTargetPositions(width, height, position, tileGap);

      if (state.mode === 'text') {
        const tw = embeddedFont.widthOfTextAtSize(text, fontSize);
        const th = embeddedFont.heightAtSize(fontSize) * 0.72;
        for (const pt of pts) {
          // Offset anchor so rotated text center sits directly on (pt.x, pt.y)
          const dx = -tw / 2;
          const dy = -th / 2;
          const x = pt.x + dx * cos - dy * sin;
          const y = pt.y + dx * sin + dy * cos;
          page.drawText(text, {
            x,
            y,
            size: fontSize,
            font: embeddedFont,
            color: rgb(r, g, b),
            opacity,
            rotate: degrees(angleDeg),
          });
        }
      } else {
        const imgW = width * scalePct;
        const imgH = imgW * (embeddedImg.height / Math.max(1, embeddedImg.width));
        for (const pt of pts) {
          const dx = -imgW / 2;
          const dy = -imgH / 2;
          const x = pt.x + dx * cos - dy * sin;
          const y = pt.y + dx * sin + dy * cos;
          page.drawImage(embeddedImg, {
            x,
            y,
            width: imgW,
            height: imgH,
            opacity,
            rotate: degrees(angleDeg),
          });
        }
      }
    }

    progress.update(94, 'Saving your freshly watermarked PDF…');
    const outBytes = await doc.save();
    let outName = (filenameInput.value || 'porkfolio-watermarked.pdf').trim();
    if (!outName.toLowerCase().endsWith('.pdf')) outName += '.pdf';

    state.lastOutBytes = outBytes;
    state.lastOutName = outName;

    progress.done(`Stamped ${targetPages.length} page${targetPages.length === 1 ? '' : 's'}!`);
    downloadBlob(outBytes, outName, 'application/pdf');

    resultHeadline.textContent = `🎉 Watermarked ${targetPages.length} of ${totalPages} page${totalPages === 1 ? '' : 's'}!`;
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

/**
 * PorkFolio — Camera Glare & Shadow Remover
 * Client-side adaptive background illumination estimation, specular glare clamping,
 * contrast/whiteness normalization, optional B&W document crisp mode, live before/after
 * split-screen slider, and clean rebuilt PDF export.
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
  openPdfJsDocument,
  renderPageToCanvas,
  downloadBlob,
  friendlyPdfError,
} from '../pdf-core.js';

initBarnPage({ slug: 'scan-glare-remover' });

renderSpeechTip(
  '#glare-tip',
  '<strong>Barnaby’s Tip:</strong> Drag the red <code>⇄</code> handle left and right across the document to watch shadows vanish in real time — then toggle <strong>B&amp;W Document Crisp Mode</strong> for razor-sharp black-on-white receipts!'
);

const workspaceEl = document.getElementById('glare-workspace');
const fileNameEl = document.getElementById('glare-file-name');
const fileMetaEl = document.getElementById('glare-file-meta');
const prevPageBtn = document.getElementById('glare-prev-page');
const nextPageBtn = document.getElementById('glare-next-page');
const changeBtn = document.getElementById('glare-change-btn');

const splitWrap = document.getElementById('glare-split-wrap');
const beforeOverlay = document.getElementById('glare-before-overlay');
const dividerHandle = document.getElementById('glare-divider-handle');
const beforeCanvas = document.getElementById('glare-before-canvas');
const afterCanvas = document.getElementById('glare-after-canvas');
const splitRangeFallback = document.getElementById('split-range-fallback');

const ctrlShadow = document.getElementById('ctrl-shadow');
const ctrlGlare = document.getElementById('ctrl-glare');
const ctrlWhiteness = document.getElementById('ctrl-whiteness');
const ctrlContrast = document.getElementById('ctrl-contrast');
const ctrlBw = document.getElementById('ctrl-bw-mode');
const valShadow = document.getElementById('val-shadow');
const valGlare = document.getElementById('val-glare');
const valWhiteness = document.getElementById('val-whiteness');
const valContrast = document.getElementById('val-contrast');

const exportPdfBtn = document.getElementById('export-clean-pdf-btn');
const exportPngBtn = document.getElementById('export-clean-png-btn');
const resetBtn = document.getElementById('reset-controls-btn');
const resultBox = document.getElementById('glare-result');
const resultMeta = document.getElementById('glare-result-meta');
const downloadAgainBtn = document.getElementById('glare-download-again-btn');

const progress = createProgressTrough('#glare-progress');

let sourceKind = null; // 'pdf' | 'image'
let sourceName = '';
let pdfJsDoc = null;
let imageBitmap = null;
let totalPages = 1;
let currentPage = 1;
let splitPct = 50;
let lastPdfBytes = null;
let lastPdfName = 'cleaned-scan.pdf';

/** Generate a realistic shadowed + glare-spotted camera photo sample wrapped as a PDF */
async function createSampleShadowedScanFile() {
  const w = 900;
  const h = 1220;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // Warm uneven desk paper tone
  const bgGrad = ctx.createLinearGradient(0, 0, w, h);
  bgGrad.addColorStop(0, '#EBE3D3');
  bgGrad.addColorStop(0.55, '#CFC4B0');
  bgGrad.addColorStop(1, '#9A8E7B');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Document content
  ctx.fillStyle = '#2B231E';
  ctx.font = 'bold 42px Arial, sans-serif';
  ctx.fillText('BARN FIELD DELIVERY NOTE', 70, 130);

  ctx.strokeStyle = '#3B2820';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(70, 155);
  ctx.lineTo(w - 70, 155);
  ctx.stroke();

  ctx.font = '26px Arial, sans-serif';
  const lines = [
    'Receipt #: BARN-8821     Date: Dec 27, 2026',
    'Recipient: Barnaby the Pig (North Pasture)',
    '',
    'Items Received:',
    ' - 12x Organic Clover Hay Bales         $144.00',
    ' - 4x Oak Fence Repair Planks           $ 68.00',
    ' - 2x Solar Barn Lanterns               $ 54.00',
    '',
    'Subtotal: $266.00    Tax: $21.28    Total: $287.28',
    '',
    'Notice the dark phone shadow across the bottom-right',
    'corner and the bright lamp glare near the top-left!',
    'Drag the split slider to inspect adaptive cleanup.',
  ];
  let y = 225;
  for (const line of lines) {
    ctx.fillText(line, 70, y);
    y += 52;
  }

  // Colored stamp to show color preservation
  ctx.strokeStyle = '#2E6B38';
  ctx.lineWidth = 5;
  ctx.strokeRect(520, 880, 290, 95);
  ctx.fillStyle = '#2E6B38';
  ctx.font = 'bold 30px Arial, sans-serif';
  ctx.fillText('PAID IN FULL', 565, 938);

  // Heavy diagonal hand/phone shadow across bottom-right
  const shadowGrad = ctx.createRadialGradient(w * 0.8, h * 0.78, 40, w * 0.75, h * 0.75, 620);
  shadowGrad.addColorStop(0, 'rgba(22, 18, 15, 0.56)');
  shadowGrad.addColorStop(0.55, 'rgba(30, 25, 20, 0.36)');
  shadowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = shadowGrad;
  ctx.fillRect(0, 0, w, h);

  // Bright lamp specular glare hotspot near top-left/center
  const glareGrad = ctx.createRadialGradient(260, 320, 15, 260, 320, 210);
  glareGrad.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
  glareGrad.addColorStop(0.6, 'rgba(255, 252, 240, 0.25)');
  glareGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glareGrad;
  ctx.fillRect(0, 0, w, h);

  const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.92));
  const jpgBytes = new Uint8Array(await blob.arrayBuffer());

  const { PDFDocument } = await ensurePdfLib();
  const doc = await PDFDocument.create();
  const img = await doc.embedJpg(jpgBytes);
  const page = doc.addPage([595.28, (h / w) * 595.28]);
  page.drawImage(img, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() });
  const bytes = await doc.save();
  return new File([bytes], 'shadowed-phone-scan.pdf', { type: 'application/pdf' });
}

const dropzone = mountDropzone('#glare-dropzone', {
  accept: '.pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/*',
  multiple: false,
  mascot: 'lantern',
  title: 'Drop a shadowed scan PDF or camera photo',
  subtitle: 'Strips uneven shadows, desk tint, and paper glare right inside your browser.',
  buttonText: 'Choose Scan or Photo',
  sampleLabel: 'Try with a Sample Shadowed Scan',
  onFiles: (files) => loadInput(files[0]),
  onSample: async () => {
    progress.start('Creating a sample shadowed phone scan…');
    const f = await createSampleShadowedScanFile();
    progress.hide();
    await loadInput(f);
    showToast('Loaded sample shadowed scan! Drag the red slider to compare Before & After.', 'success');
  },
});

changeBtn?.addEventListener('click', () => dropzone?.openPicker());

async function loadInput(file) {
  if (!file) return;
  resultBox.classList.add('hidden');
  lastPdfBytes = null;

  if (pdfJsDoc) {
    try { await pdfJsDoc.destroy(); } catch {}
    pdfJsDoc = null;
  }
  if (imageBitmap) {
    try { imageBitmap.close(); } catch {}
    imageBitmap = null;
  }

  sourceName = file.name;
  progress.start(`Loading "${sourceName}"…`);
  try {
    const bytes = await readFileAsBytes(file);
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (isPdf) {
      sourceKind = 'pdf';
      pdfJsDoc = await openPdfJsDocument(bytes);
      totalPages = pdfJsDoc.numPages;
    } else {
      sourceKind = 'image';
      imageBitmap = await createImageBitmap(new Blob([bytes], { type: file.type || 'image/jpeg' }));
      totalPages = 1;
    }

    currentPage = 1;
    fileNameEl.textContent = sourceName;
    prevPageBtn.classList.toggle('hidden', totalPages <= 1);
    nextPageBtn.classList.toggle('hidden', totalPages <= 1);
    workspaceEl.classList.remove('hidden');

    await renderPreviewPage();
    progress.hide();
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

/**
 * Core adaptive scan-cleanup algorithm on an HTMLCanvasElement.
 * 1. Estimates smooth local background illumination on a coarse grid (box-blurred morphological ceiling)
 * 2. Divides pixels by local background to eliminate shadows and uneven desk lighting
 * 3. Applies specular glare clamping, whiteness white-point clipping, ink contrast, and optional crisp B&W
 */
function processScanCanvas(srcCanvas, opts) {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  const srcData = srcCtx.getImageData(0, 0, w, h).data;

  // Step 1: Coarse background illumination grid (~1/16 resolution)
  const bgW = Math.max(12, Math.round(w / 18));
  const bgH = Math.max(12, Math.round(h / 18));
  const smallCanvas = document.createElement('canvas');
  smallCanvas.width = bgW;
  smallCanvas.height = bgH;
  const smallCtx = smallCanvas.getContext('2d', { willReadFrequently: true });
  smallCtx.drawImage(srcCanvas, 0, 0, bgW, bgH);
  const smallImg = smallCtx.getImageData(0, 0, bgW, bgH);
  const sd = smallImg.data;

  // Morphological dilation (max filter 3x3, 2 passes) on coarse grid so dark ink strokes don't dim local background
  const dilatePass = (buf, cw, ch) => {
    const out = new Uint8ClampedArray(buf.length);
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        let mr = 0, mg = 0, mb = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = Math.max(0, Math.min(ch - 1, y + dy));
          for (let dx = -1; dx <= 1; dx++) {
            const nx = Math.max(0, Math.min(cw - 1, x + dx));
            const idx = (ny * cw + nx) * 4;
            if (buf[idx] > mr) mr = buf[idx];
            if (buf[idx + 1] > mg) mg = buf[idx + 1];
            if (buf[idx + 2] > mb) mb = buf[idx + 2];
          }
        }
        const oi = (y * cw + x) * 4;
        out[oi] = mr;
        out[oi + 1] = mg;
        out[oi + 2] = mb;
        out[oi + 3] = 255;
      }
    }
    return out;
  };

  // Smooth box blur pass so illumination transitions stay natural without halo artifacts
  const blurPass = (buf, cw, ch) => {
    const out = new Uint8ClampedArray(buf.length);
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        let sr = 0, sg = 0, sb = 0, count = 0;
        for (let dy = -2; dy <= 2; dy++) {
          const ny = Math.max(0, Math.min(ch - 1, y + dy));
          for (let dx = -2; dx <= 2; dx++) {
            const nx = Math.max(0, Math.min(cw - 1, x + dx));
            const idx = (ny * cw + nx) * 4;
            sr += buf[idx];
            sg += buf[idx + 1];
            sb += buf[idx + 2];
            count += 1;
          }
        }
        const oi = (y * cw + x) * 4;
        out[oi] = sr / count;
        out[oi + 1] = sg / count;
        out[oi + 2] = sb / count;
        out[oi + 3] = 255;
      }
    }
    return out;
  };

  let bgGrid = dilatePass(sd, bgW, bgH);
  bgGrid = blurPass(bgGrid, bgW, bgH);
  smallImg.data.set(bgGrid);
  smallCtx.putImageData(smallImg, 0, 0);

  // Upsample smooth illumination map back to full resolution
  const bgFullCanvas = document.createElement('canvas');
  bgFullCanvas.width = w;
  bgFullCanvas.height = h;
  const bgFullCtx = bgFullCanvas.getContext('2d', { willReadFrequently: true });
  bgFullCtx.imageSmoothingEnabled = true;
  bgFullCtx.imageSmoothingQuality = 'high';
  bgFullCtx.drawImage(smallCanvas, 0, 0, w, h);
  const bgData = bgFullCtx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d');
  const outImg = outCtx.createImageData(w, h);
  const out = outImg.data;

  const shadowAmt = opts.shadow / 100;
  const glareAmt = opts.glare / 100;
  const whiteClip = 255 - opts.whiteness * 0.62;
  const contrastFactor = opts.contrast / 100;
  const bwMode = Boolean(opts.bwMode);

  for (let i = 0; i < srcData.length; i += 4) {
    let r = srcData[i];
    let g = srcData[i + 1];
    let b = srcData[i + 2];

    const br = Math.max(40, bgData[i]);
    const bg = Math.max(40, bgData[i + 1]);
    const bb = Math.max(40, bgData[i + 2]);

    // Adaptive illumination normalization
    const nr = Math.min(255, (r / br) * 255);
    const ng = Math.min(255, (g / bg) * 255);
    const nb = Math.min(255, (b / bb) * 255);

    r = r * (1 - shadowAmt) + nr * shadowAmt;
    g = g * (1 - shadowAmt) + ng * shadowAmt;
    b = b * (1 - shadowAmt) + nb * shadowAmt;

    // Specular glare clamping: pull washed-out midtones near hot spots slightly darker to recover ink
    if (glareAmt > 0) {
      const bgLum = 0.299 * br + 0.587 * bg + 0.114 * bb;
      if (bgLum > 225) {
        const excess = ((bgLum - 225) / 30) * glareAmt;
        const pixLum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (pixLum < 238) {
          const pull = Math.max(0.55, 1 - excess * 0.35);
          r *= pull;
          g *= pull;
          b *= pull;
        }
      }
    }

    // Whiteness normalization (stretch paper white point to 255)
    r = (r / Math.max(120, whiteClip)) * 255;
    g = (g / Math.max(120, whiteClip)) * 255;
    b = (b / Math.max(120, whiteClip)) * 255;

    // Ink contrast stretch around upper-mid pivot
    r = (r - 165) * contrastFactor + 165;
    g = (g - 165) * contrastFactor + 165;
    b = (b - 165) * contrastFactor + 165;

    if (bwMode) {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      // Soft-knee crisp binarization so edges stay anti-aliased instead of jagged
      const bw = lum < 150 ? Math.max(0, (lum - 50) * 0.65) : lum > 205 ? 255 : ((lum - 150) / 55) * 255;
      out[i] = bw;
      out[i + 1] = bw;
      out[i + 2] = bw;
    } else {
      out[i] = r;
      out[i + 1] = g;
      out[i + 2] = b;
    }
    out[i + 3] = 255;
  }

  outCtx.putImageData(outImg, 0, 0);
  return outCanvas;
}

function getControlOpts() {
  return {
    shadow: Number(ctrlShadow.value),
    glare: Number(ctrlGlare.value),
    whiteness: Number(ctrlWhiteness.value),
    contrast: Number(ctrlContrast.value),
    bwMode: ctrlBw.checked,
  };
}

function syncControlLabels() {
  valShadow.textContent = `${ctrlShadow.value}%`;
  valGlare.textContent = `${ctrlGlare.value}%`;
  valWhiteness.textContent = `${ctrlWhiteness.value}%`;
  valContrast.textContent = `${ctrlContrast.value}%`;
}

function applySplitPosition(pct) {
  splitPct = Math.max(0, Math.min(100, pct));
  beforeOverlay.style.width = `${splitPct}%`;
  dividerHandle.style.left = `${splitPct}%`;
  dividerHandle.setAttribute('aria-valuenow', String(Math.round(splitPct)));
  splitRangeFallback.value = String(Math.round(splitPct));
}

async function renderSourcePageToCanvas(pageNum, maxWidth) {
  const c = document.createElement('canvas');
  if (sourceKind === 'pdf' && pdfJsDoc) {
    await renderPageToCanvas(pdfJsDoc, pageNum, { maxWidth, canvas: c });
  } else if (imageBitmap) {
    const scale = Math.min(1, maxWidth / imageBitmap.width);
    c.width = Math.max(1, Math.round(imageBitmap.width * scale));
    c.height = Math.max(1, Math.round(imageBitmap.height * scale));
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(imageBitmap, 0, 0, c.width, c.height);
  }
  return c;
}

async function renderPreviewPage() {
  if (!sourceKind) return;
  fileMetaEl.textContent = `Page ${currentPage} / ${totalPages}`;
  prevPageBtn.disabled = currentPage <= 1;
  nextPageBtn.disabled = currentPage >= totalPages;

  const rawCanvas = await renderSourcePageToCanvas(currentPage, 660);
  beforeCanvas.width = rawCanvas.width;
  beforeCanvas.height = rawCanvas.height;
  beforeCanvas.getContext('2d').drawImage(rawCanvas, 0, 0);

  reprocessCurrentPreview();
}

function reprocessCurrentPreview() {
  if (!beforeCanvas.width) return;
  syncControlLabels();
  const cleaned = processScanCanvas(beforeCanvas, getControlOpts());
  afterCanvas.width = cleaned.width;
  afterCanvas.height = cleaned.height;
  afterCanvas.getContext('2d').drawImage(cleaned, 0, 0);

  // Keep beforeCanvas pixel display size matched to afterCanvas
  requestAnimationFrame(() => {
    const rect = afterCanvas.getBoundingClientRect();
    if (rect.width > 0) {
      beforeCanvas.style.width = `${rect.width}px`;
      beforeCanvas.style.height = `${rect.height}px`;
    }
    applySplitPosition(splitPct);
  });
}

// Interactive pointer dragging on split container
let isDraggingSplit = false;
function updateSplitFromClientX(clientX) {
  const rect = splitWrap.getBoundingClientRect();
  if (!rect.width) return;
  const pct = ((clientX - rect.left) / rect.width) * 100;
  applySplitPosition(pct);
}

splitWrap?.addEventListener('pointerdown', (e) => {
  isDraggingSplit = true;
  splitWrap.setPointerCapture?.(e.pointerId);
  updateSplitFromClientX(e.clientX);
});
window.addEventListener('pointermove', (e) => {
  if (!isDraggingSplit) return;
  updateSplitFromClientX(e.clientX);
});
window.addEventListener('pointerup', () => {
  isDraggingSplit = false;
});
splitRangeFallback?.addEventListener('input', () => {
  applySplitPosition(Number(splitRangeFallback.value));
});
window.addEventListener('resize', () => {
  const rect = afterCanvas.getBoundingClientRect();
  if (rect.width > 0) {
    beforeCanvas.style.width = `${rect.width}px`;
    beforeCanvas.style.height = `${rect.height}px`;
  }
});

let debounceTimer = null;
[ctrlShadow, ctrlGlare, ctrlWhiteness, ctrlContrast, ctrlBw].forEach((el) => {
  el?.addEventListener('input', () => {
    syncControlLabels();
    window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(reprocessCurrentPreview, 50);
  });
});

resetBtn?.addEventListener('click', () => {
  ctrlShadow.value = '85';
  ctrlGlare.value = '45';
  ctrlWhiteness.value = '35';
  ctrlContrast.value = '125';
  ctrlBw.checked = false;
  reprocessCurrentPreview();
});

prevPageBtn?.addEventListener('click', () => {
  if (currentPage > 1) {
    currentPage -= 1;
    renderPreviewPage();
  }
});
nextPageBtn?.addEventListener('click', () => {
  if (currentPage < totalPages) {
    currentPage += 1;
    renderPreviewPage();
  }
});

exportPngBtn?.addEventListener('click', async () => {
  if (!afterCanvas.width) return;
  const blob = await new Promise((resolve) => afterCanvas.toBlob(resolve, 'image/png'));
  const base = sourceName.replace(/\.[^.]+$/, '') || 'cleaned-scan';
  downloadBlob(blob, `${base}-page-${currentPage}-clean.png`, 'image/png');
  showToast('Saved cleaned page as PNG!', 'success');
});

exportPdfBtn?.addEventListener('click', async () => {
  if (!sourceKind) return;
  exportPdfBtn.disabled = true;
  resultBox.classList.add('hidden');
  progress.start(`Cleaning ${totalPages} page${totalPages === 1 ? '' : 's'} and rebuilding PDF…`);

  try {
    const { PDFDocument } = await ensurePdfLib();
    const outDoc = await PDFDocument.create();
    outDoc.setProducer('PorkFolio — Camera Glare & Shadow Remover');
    const opts = getControlOpts();

    for (let p = 1; p <= totalPages; p++) {
      progress.update(
        10 + Math.round(((p - 1) / totalPages) * 82),
        `Removing shadows & glare on page ${p} of ${totalPages}…`
      );
      const hiCanvas = await renderSourcePageToCanvas(p, 1500);
      const cleanedCanvas = processScanCanvas(hiCanvas, opts);
      const jpgBlob = await new Promise((resolve) => cleanedCanvas.toBlob(resolve, 'image/jpeg', 0.9));
      const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());
      const img = await outDoc.embedJpg(jpgBytes);
      const ptW = 595.28;
      const ptH = (cleanedCanvas.height / cleanedCanvas.width) * ptW;
      const page = outDoc.addPage([ptW, ptH]);
      page.drawImage(img, { x: 0, y: 0, width: ptW, height: ptH });
    }

    progress.update(95, 'Saving clean PDF…');
    const outBytes = await outDoc.save();
    const base = sourceName.replace(/\.[^.]+$/, '') || 'scan';
    lastPdfBytes = outBytes;
    lastPdfName = `${base}-cleaned.pdf`;

    downloadBlob(outBytes, lastPdfName, 'application/pdf');
    progress.done(`Clean PDF ready! Exported ${totalPages} page(s).`);
    resultMeta.textContent = `${lastPdfName} · ${formatBytes(outBytes.byteLength)} · ${totalPages} page(s) cleaned offline.`;
    resultBox.classList.remove('hidden');
    showToast(`Downloaded ${lastPdfName}!`, 'success');
  } catch (err) {
    progress.hide();
    showToast(`Could not export clean PDF: ${err?.message || err}`, 'error', 6500);
  } finally {
    exportPdfBtn.disabled = false;
  }
});

downloadAgainBtn?.addEventListener('click', () => {
  if (lastPdfBytes) downloadBlob(lastPdfBytes, lastPdfName, 'application/pdf');
});

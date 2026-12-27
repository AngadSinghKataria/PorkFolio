/**
 * PorkFolio — WhatsApp & Telegram Target-Size PDF Compressor
 * Runs an iterative binary-search over DPI tiers & JPEG quality (with optional grayscale fallback)
 * to guarantee output PDF bytes fit strictly under the chosen cap.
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

initBarnPage({ slug: 'whatsapp-telegram-compress' });

renderSpeechTip(
  '#wt-tip',
  '<strong>Barnaby’s Tip:</strong> Need to squeeze a scan under a picky <code>200 KB</code> exam or visa portal cap? Tap <strong>Portal Tiny</strong> and keep <strong>automatic grayscale fallback</strong> checked!'
);

const workspaceEl = document.getElementById('wt-workspace');
const loadedThumbEl = document.getElementById('loaded-thumb');
const loadedNameEl = document.getElementById('loaded-name');
const loadedMetaEl = document.getElementById('loaded-meta');
const customLimitPanel = document.getElementById('custom-limit-panel');
const customSizeNum = document.getElementById('custom-size-num');
const customSizeUnit = document.getElementById('custom-size-unit');
const allowBwFallbackChk = document.getElementById('allow-bw-fallback');
const outputFilenameInput = document.getElementById('output-filename');
const hitTargetBtn = document.getElementById('hit-target-btn');
const resultBox = document.getElementById('wt-result');
const resultHeadline = document.getElementById('result-headline');
const statBefore = document.getElementById('stat-before');
const statTarget = document.getElementById('stat-target');
const statAfter = document.getElementById('stat-after');
const statRecipe = document.getElementById('stat-recipe');
const resultSummary = document.getElementById('result-summary');
const searchLogEl = document.getElementById('search-log');
const downloadAgainBtn = document.getElementById('download-again-btn');
const startOverBtn = document.getElementById('start-over-btn');
const changeFileBtn = document.getElementById('change-file-btn');

const progress = createProgressTrough('#wt-progress');

let currentFile = null; // { name, bytes, pageCount }
let selectedPreset = 'wa-tiny';
let selectedTargetBytes = 1048576; // 1 MB default
let lastOutputBytes = null;
let lastOutputName = 'porkfolio-whatsapp-ready.pdf';

function dataUrlToUint8Array(dataUrl) {
  const base64 = dataUrl.split(',')[1];
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Generate a heavy (~1.25 MB) 3-page sample PDF with textured full-color PNG pages
 * so targeting 1 MB or 200 KB genuinely exercises the binary-search engine.
 */
async function createHeavySamplePdf() {
  const { PDFDocument, StandardFonts, rgb } = await ensurePdfLib();
  const doc = await PDFDocument.create();
  doc.setTitle('Heavy Barn Photo Report (1.2+ MB Sample)');
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const themes = [
    { bg1: '#C23B2B', bg2: '#F4C44E', label: 'Barn Photo Sheet 1' },
    { bg1: '#2D6A4F', bg2: '#95D5B2', label: 'Barn Photo Sheet 2' },
    { bg1: '#3D5A80', bg2: '#EE6C4D', label: 'Barn Photo Sheet 3' },
  ];

  for (let i = 0; i < themes.length; i++) {
    const t = themes[i];
    const page = doc.addPage([595.28, 841.89]);
    const { width, height } = page.getSize();

    // Rich high-entropy canvas texture produces a realistically heavy PNG (~400 KB each)
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 640;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    grad.addColorStop(0, t.bg1);
    grad.addColorStop(1, t.bg2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Deterministic textured pixel speckles so PNG stays sizable like a phone scan
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = imgData.data;
    let seed = (i + 1) * 1337;
    for (let p = 0; p < d.length; p += 4) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const noise = ((seed >>> 24) & 31) - 15;
      d[p] = Math.max(0, Math.min(255, d[p] + noise));
      d[p + 1] = Math.max(0, Math.min(255, d[p + 1] + noise));
      d[p + 2] = Math.max(0, Math.min(255, d[p + 2] + noise));
    }
    ctx.putImageData(imgData, 0, 0);

    ctx.fillStyle = 'rgba(255, 253, 248, 0.92)';
    ctx.fillRect(50, 50, 800, 130);
    ctx.fillStyle = '#3B2820';
    ctx.font = 'bold 46px sans-serif';
    ctx.fillText(t.label, 80, 118);
    ctx.font = '24px sans-serif';
    ctx.fillText('Simulated heavy scan for target-size binary search', 80, 158);

    const pngBytes = dataUrlToUint8Array(canvas.toDataURL('image/png'));
    const embedded = await doc.embedPng(pngBytes);

    page.drawText(`PorkFolio Heavy Sample — Page ${i + 1} of 3`, {
      x: 42,
      y: height - 54,
      size: 18,
      font: fontBold,
      color: rgb(0.23, 0.16, 0.12),
    });
    const imgW = width - 84;
    const imgH = (imgW * 640) / 900;
    page.drawImage(embedded, { x: 42, y: height - 80 - imgH, width: imgW, height: imgH });
  }

  const bytes = await doc.save({ useObjectStreams: false });
  return new File([bytes], 'porkfolio-heavy-scan-sample.pdf', { type: 'application/pdf' });
}

const dropzone = mountDropzone('#wt-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'baler',
  title: 'Drop a chunky PDF to squeeze under your cap',
  subtitle: 'WhatsApp 1 MB / 2 MB / 5 MB, Telegram 10 MB, Portal 200 KB, or any custom size.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Sample Heavy PDF',
  onFiles: (files) => loadPdf(files[0]),
  onSample: async () => {
    progress.start('Baking a heavy 3-page sample scan (~1.2 MB)…');
    try {
      const sampleFile = await createHeavySamplePdf();
      progress.hide();
      await loadPdf(sampleFile);
      showToast('Loaded heavy sample PDF! Pick WhatsApp Tiny (1 MB) or Portal Tiny (200 KB) and click Hit Target Size.', 'success');
    } catch (err) {
      progress.hide();
      showToast(friendlyPdfError(err), 'error');
    }
  },
});

changeFileBtn?.addEventListener('click', () => dropzone?.openPicker());

async function loadPdf(file) {
  if (!file) return;
  resultBox.classList.add('hidden');
  progress.start(`Measuring "${file.name}"…`);
  try {
    const bytes = await readFileAsBytes(file);
    const doc = await loadPdfLibDocument(bytes);
    const pageCount = doc.getPageCount();

    let thumbUrl = null;
    try {
      const pdfJsDoc = await openPdfJsDocument(bytes);
      const { canvas } = await renderPageToCanvas(pdfJsDoc, 1, { maxWidth: 148 });
      thumbUrl = canvas.toDataURL('image/png');
      await pdfJsDoc.destroy();
    } catch {
      thumbUrl = null;
    }

    currentFile = { name: file.name, bytes, pageCount };
    loadedNameEl.textContent = file.name;
    loadedMetaEl.innerHTML = `<span>📄 ${pageCount} page${pageCount === 1 ? '' : 's'}</span><span>📦 ${formatBytes(bytes.byteLength)}</span>`;
    loadedThumbEl.innerHTML = thumbUrl
      ? `<img src="${thumbUrl}" alt="Page 1 preview of ${escapeHtml(file.name)}">`
      : `<span class="mono" style="font-size:0.75rem;">PDF</span>`;

    const base = file.name.replace(/\.pdf$/i, '');
    outputFilenameInput.value = `${base}-under-limit.pdf`;

    workspaceEl.classList.remove('hidden');
    progress.hide();
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

document.querySelectorAll('[data-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    selectedPreset = btn.dataset.preset;
    document.querySelectorAll('[data-preset]').forEach((b) => b.classList.toggle('is-selected', b === btn));
    if (selectedPreset === 'custom') {
      customLimitPanel.classList.remove('hidden');
    } else {
      customLimitPanel.classList.add('hidden');
      selectedTargetBytes = Number(btn.dataset.bytes);
    }
  });
});

function getTargetBytes() {
  if (selectedPreset !== 'custom') return selectedTargetBytes;
  const val = Number(customSizeNum.value);
  if (!Number.isFinite(val) || val <= 0) {
    throw new Error('Please enter a positive target file size.');
  }
  const mult = customSizeUnit.value === 'MB' ? 1024 * 1024 : 1024;
  return Math.max(15 * 1024, Math.floor(val * mult));
}

function toGrayscaleCanvas(srcCanvas) {
  const copy = document.createElement('canvas');
  copy.width = srcCanvas.width;
  copy.height = srcCanvas.height;
  const ctx = copy.getContext('2d', { alpha: false });
  ctx.drawImage(srcCanvas, 0, 0);
  const imgData = ctx.getImageData(0, 0, copy.width, copy.height);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]);
    d[i] = lum;
    d[i + 1] = lum;
    d[i + 2] = lum;
  }
  ctx.putImageData(imgData, 0, 0);
  return copy;
}

/**
 * Render all pages at a specific DPI once and cache them for fast quality binary-search.
 */
async function renderAllPagesAtDpi(pdfJsDoc, dpi, grayscale) {
  const scale = dpi / 72;
  const pages = [];
  for (let p = 1; p <= pdfJsDoc.numPages; p++) {
    const page = await pdfJsDoc.getPage(p);
    const baseVp = page.getViewport({ scale: 1 });
    const { canvas } = await renderPageToCanvas(pdfJsDoc, p, { scale });
    const finalCanvas = grayscale ? toGrayscaleCanvas(canvas) : canvas;
    pages.push({ canvas: finalCanvas, widthPt: baseVp.width, heightPt: baseVp.height });
  }
  return pages;
}

/**
 * Build a compressed PDF from cached page canvases at a chosen JPEG quality.
 */
async function buildPdfFromCanvases(renderedPages, quality) {
  const { PDFDocument } = await ensurePdfLib();
  const outDoc = await PDFDocument.create();
  for (const item of renderedPages) {
    const jpgBytes = dataUrlToUint8Array(item.canvas.toDataURL('image/jpeg', quality));
    const jpg = await outDoc.embedJpg(jpgBytes);
    const page = outDoc.addPage([item.widthPt, item.heightPt]);
    page.drawImage(jpg, { x: 0, y: 0, width: item.widthPt, height: item.heightPt });
  }
  return await outDoc.save({ useObjectStreams: true });
}

hitTargetBtn?.addEventListener('click', async () => {
  if (!currentFile) return;

  let targetBytes;
  try {
    targetBytes = getTargetBytes();
  } catch (err) {
    showToast(err.message, 'error');
    return;
  }

  // Keep a small 1.5% safety margin below target so strict portals never reject on rounding
  const safeCap = Math.floor(targetBytes * 0.985);
  const attempts = [];

  hitTargetBtn.disabled = true;
  resultBox.classList.add('hidden');
  progress.start(`Targeting ≤ ${formatBytes(targetBytes)}…`);

  try {
    // Pass 0: Try Smart Lossless first — if already under target, no pixels need to be touched!
    progress.update(10, 'Checking lossless object-stream compression first…');
    const { PDFDocument } = await ensurePdfLib();
    const srcDoc = await loadPdfLibDocument(currentFile.bytes);
    const losslessDoc = await PDFDocument.create();
    const copied = await losslessDoc.copyPages(
      srcDoc,
      Array.from({ length: srcDoc.getPageCount() }, (_, i) => i)
    );
    copied.forEach((p) => losslessDoc.addPage(p));
    const losslessBytes = await losslessDoc.save({ useObjectStreams: true });

    let bestUnder = null;
    let smallestOverall = {
      bytes: losslessBytes,
      recipe: 'Smart Lossless (Vector)',
    };

    if (losslessBytes.byteLength <= targetBytes) {
      attempts.push({ label: `Lossless → ${formatBytes(losslessBytes.byteLength)}`, hit: true });
      bestUnder = { bytes: losslessBytes, recipe: 'Smart Lossless (Vector)' };
    } else {
      attempts.push({ label: `Lossless → ${formatBytes(losslessBytes.byteLength)}`, hit: false });

      const pdfJsDoc = await openPdfJsDocument(currentFile.bytes);
      try {
        // Ordered from sharpest to smallest DPI tiers
        const dpiTiers = [150, 120, 96, 76, 60, 48];
        const allowBw = Boolean(allowBwFallbackChk.checked);
        const passes = allowBw
          ? [
              ...dpiTiers.map((dpi) => ({ dpi, bw: false })),
              { dpi: 76, bw: true },
              { dpi: 54, bw: true },
              { dpi: 40, bw: true },
            ]
          : dpiTiers.map((dpi) => ({ dpi, bw: false }));

        for (let tIdx = 0; tIdx < passes.length; tIdx++) {
          const { dpi, bw } = passes[tIdx];
          const basePct = 15 + Math.round((tIdx / passes.length) * 75);
          progress.update(basePct, `Testing ${dpi} DPI${bw ? ' (Grayscale)' : ''}…`);

          const canvases = await renderAllPagesAtDpi(pdfJsDoc, dpi, bw);

          // Probe minimum acceptable quality (0.24) first to see if this DPI tier can fit at all
          const minQ = 0.24;
          const minBytes = await buildPdfFromCanvases(canvases, minQ);
          if (minBytes.byteLength < smallestOverall.bytes.byteLength) {
            smallestOverall = {
              bytes: minBytes,
              recipe: `${dpi} DPI · ${Math.round(minQ * 100)}% JPEG${bw ? ' · Grayscale' : ''}`,
            };
          }

          if (minBytes.byteLength > safeCap) {
            attempts.push({
              label: `${dpi} DPI${bw ? ' B&W' : ''} @ 24% → ${formatBytes(minBytes.byteLength)}`,
              hit: false,
            });
            // If even minQ is within raw targetBytes (just above safeCap), remember it as fallback under target
            if (minBytes.byteLength <= targetBytes && !bestUnder) {
              bestUnder = {
                bytes: minBytes,
                recipe: `${dpi} DPI · ${Math.round(minQ * 100)}% JPEG${bw ? ' · Grayscale' : ''}`,
              };
              break;
            }
            continue;
          }

          // This DPI tier CAN fit! Binary search JPEG quality between [0.24, 0.90] for max sharpness
          let lo = minQ;
          let hi = 0.90;
          let tierBest = {
            bytes: minBytes,
            quality: minQ,
          };

          // First check if top quality (0.90) already fits
          const maxBytes = await buildPdfFromCanvases(canvases, hi);
          if (maxBytes.byteLength <= safeCap) {
            tierBest = { bytes: maxBytes, quality: hi };
            attempts.push({
              label: `${dpi} DPI${bw ? ' B&W' : ''} @ 90% → ${formatBytes(maxBytes.byteLength)}`,
              hit: true,
            });
          } else {
            attempts.push({
              label: `${dpi} DPI${bw ? ' B&W' : ''} @ 90% → ${formatBytes(maxBytes.byteLength)}`,
              hit: false,
            });
            for (let step = 0; step < 5; step++) {
              const mid = Number(((lo + hi) / 2).toFixed(2));
              progress.update(
                Math.min(95, basePct + step * 3),
                `Binary searching ${dpi} DPI @ ${Math.round(mid * 100)}% JPEG…`
              );
              const candidate = await buildPdfFromCanvases(canvases, mid);
              if (candidate.byteLength <= safeCap) {
                tierBest = { bytes: candidate, quality: mid };
                lo = mid;
                attempts.push({
                  label: `${dpi} DPI${bw ? ' B&W' : ''} @ ${Math.round(mid * 100)}% → ${formatBytes(candidate.byteLength)}`,
                  hit: true,
                });
              } else {
                hi = mid;
                attempts.push({
                  label: `${dpi} DPI${bw ? ' B&W' : ''} @ ${Math.round(mid * 100)}% → ${formatBytes(candidate.byteLength)}`,
                  hit: false,
                });
              }
            }
          }

          bestUnder = {
            bytes: tierBest.bytes,
            recipe: `${dpi} DPI · ${Math.round(tierBest.quality * 100)}% JPEG${bw ? ' · Grayscale' : ''}`,
          };
          break;
        }
      } finally {
        await pdfJsDoc.destroy();
      }
    }

    const winner = bestUnder || smallestOverall;
    const hitTarget = winner.bytes.byteLength <= targetBytes;

    let filename = (outputFilenameInput.value || 'porkfolio-whatsapp-ready.pdf').trim();
    if (!filename.toLowerCase().endsWith('.pdf')) filename += '.pdf';

    lastOutputBytes = winner.bytes;
    lastOutputName = filename;

    statBefore.textContent = formatBytes(currentFile.bytes.byteLength);
    statTarget.textContent = `≤ ${formatBytes(targetBytes)}`;
    statAfter.textContent = formatBytes(winner.bytes.byteLength);
    statRecipe.textContent = winner.recipe;

    const savedBytes = Math.max(0, currentFile.bytes.byteLength - winner.bytes.byteLength);
    const savedPct =
      currentFile.bytes.byteLength > 0
        ? ((savedBytes / currentFile.bytes.byteLength) * 100).toFixed(1)
        : '0.0';

    if (hitTarget) {
      resultHeadline.textContent = `🎉 Bullseye! Packed down to ${formatBytes(winner.bytes.byteLength)} (under ${formatBytes(targetBytes)})`;
      resultSummary.textContent = `Saved ${formatBytes(savedBytes)} (${savedPct}%) using ${winner.recipe}. Ready to drop straight into WhatsApp, Telegram, or upload portals.`;
    } else {
      resultHeadline.textContent = `🌾 Reached smallest achievable size: ${formatBytes(winner.bytes.byteLength)}`;
      resultSummary.textContent = `Even at minimum readable DPI and quality (${winner.recipe}), this ${currentFile.pageCount}-page PDF could not squeeze under ${formatBytes(targetBytes)}. We still saved ${formatBytes(savedBytes)} (${savedPct}%) and downloaded the smallest build for you — try splitting pages if your portal cap is strict.`;
    }

    searchLogEl.innerHTML = attempts
      .slice(-8)
      .map(
        (a) =>
          `<span class="log-chip ${a.hit ? 'is-hit' : 'is-over'}">${a.hit ? '✓ ' : '✗ '}${escapeHtml(a.label)}</span>`
      )
      .join('');

    progress.done(`Done! Final size: ${formatBytes(winner.bytes.byteLength)}`);
    downloadBlob(winner.bytes, filename, 'application/pdf');
    resultBox.classList.remove('hidden');
    showToast(
      hitTarget
        ? `Hit target! Downloaded ${filename} (${formatBytes(winner.bytes.byteLength)}).`
        : `Smallest achievable size: ${formatBytes(winner.bytes.byteLength)} (downloaded).`,
      hitTarget ? 'success' : 'info',
      5500
    );
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  } finally {
    hitTargetBtn.disabled = false;
  }
});

downloadAgainBtn?.addEventListener('click', () => {
  if (lastOutputBytes) {
    downloadBlob(lastOutputBytes, lastOutputName, 'application/pdf');
  }
});

startOverBtn?.addEventListener('click', () => {
  currentFile = null;
  lastOutputBytes = null;
  workspaceEl.classList.add('hidden');
  resultBox.classList.add('hidden');
  progress.hide();
});

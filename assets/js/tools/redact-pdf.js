/**
 * PorkFolio — Permanently Redact PDF
 * True destructive redaction: rasterizes redacted pages at crisp DPI with opaque black bars
 * burned into canvas pixels and rebuilds pages via pdf-lib so underlying text is 100% destroyed.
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

initBarnPage({ slug: 'redact-pdf' });

renderSpeechTip(
  '#redact-tip',
  '<strong>Barnaby’s Privacy Promise:</strong> Redacted pages are converted to crisp raster images with solid bars burned right into the pixels — no text layer survives underneath! Want automatic PII detection? Try <a href="./pii-auto-redact.html">PII Auto-Redaction Scanner</a>.'
);

const workspaceEl = document.getElementById('redact-workspace');
const pdfCanvas = document.getElementById('redact-pdf-canvas');
const overlayCanvas = document.getElementById('redact-overlay-canvas');
const overlayCtx = overlayCanvas.getContext('2d');
const pageIndicator = document.getElementById('page-indicator');
const dpiSelect = document.getElementById('redact-dpi');
const labelInput = document.getElementById('redact-label');
const colorInput = document.getElementById('redact-color');
const scrubMetaCheck = document.getElementById('scrub-meta-check');
const rasterAllCheck = document.getElementById('raster-all-check');
const countBadge = document.getElementById('redact-count-badge');
const listEl = document.getElementById('redact-list');
const undoBtn = document.getElementById('undo-redact-btn');
const outputFilenameInput = document.getElementById('output-filename');
const applyBtn = document.getElementById('apply-redact-btn');
const resultBox = document.getElementById('redact-result');
const resultHeadline = document.getElementById('result-headline');
const resultMeta = document.getElementById('result-meta');
const verifyBadge = document.getElementById('verify-badge');
const downloadAgainBtn = document.getElementById('download-again-btn');
const startOverBtn = document.getElementById('start-over-btn');

const progress = createProgressTrough('#redact-progress');

let sourceBytes = null;
let pdfJsDoc = null;
let currentPage = 1;
let totalPages = 0;
let lastOutBytes = null;
let lastOutName = 'porkfolio-redacted.pdf';

/** @type {Array<{ id: string, page: number, x: number, y: number, w: number, h: number }>} */
let boxes = [];
let dragState = null;

const dropzone = mountDropzone('#redact-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'paint',
  title: 'Drop a PDF to permanently black out sensitive information',
  subtitle: 'True pixel-burn redaction destroys underlying text forever — 100% locally in your browser.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Sample PDF',
  onFiles: (files) => loadPdf(files[0]),
  onSample: async () => {
    progress.start('Baking a 2-page confidential sample document…');
    const sample = await createSamplePdf({
      title: 'Confidential Barn Personnel File',
      pages: 2,
      accentRgb: [0.76, 0.23, 0.17],
      includePii: true,
      filename: 'confidential-barn-file.pdf',
    });
    progress.hide();
    await loadPdf(sample.file);
    showToast('Loaded confidential sample PDF! Drag black bars over the red PII lines or click Add Sample Redaction Box.', 'success');
  },
});

async function loadPdf(file) {
  if (!file) return;
  resultBox.classList.add('hidden');
  progress.start(`Opening "${file.name}"…`);

  try {
    const bytes = await readFileAsBytes(file);
    await loadPdfLibDocument(bytes);
    if (pdfJsDoc) await pdfJsDoc.destroy().catch(() => {});
    pdfJsDoc = await openPdfJsDocument(bytes);
    sourceBytes = bytes;
    totalPages = pdfJsDoc.numPages;
    currentPage = 1;
    boxes = [];

    const base = file.name.replace(/\.pdf$/i, '') || 'porkfolio';
    outputFilenameInput.value = `${base}-redacted.pdf`;

    workspaceEl.classList.remove('hidden');
    await renderCurrentPage();
    progress.hide();
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

async function renderCurrentPage() {
  if (!pdfJsDoc) return;
  await renderPageToCanvas(pdfJsDoc, currentPage, { maxWidth: 740, canvas: pdfCanvas });
  overlayCanvas.width = pdfCanvas.width;
  overlayCanvas.height = pdfCanvas.height;

  pageIndicator.textContent = `Page ${currentPage} / ${totalPages}`;
  document.getElementById('prev-page-btn').disabled = currentPage <= 1;
  document.getElementById('next-page-btn').disabled = currentPage >= totalPages;

  redrawOverlay();
  renderBoxesList();
}

function drawRedactionRect(ctx, box, W, H, isDraft) {
  const x = box.x * W;
  const y = box.y * H;
  const w = box.w * W;
  const h = box.h * H;
  ctx.save();
  ctx.fillStyle = isDraft ? 'rgba(0, 0, 0, 0.72)' : colorInput.value || '#000000';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#C23B2B';
  ctx.lineWidth = 2;
  ctx.setLineDash(isDraft ? [5, 3] : []);
  ctx.strokeRect(x, y, w, h);
  ctx.setLineDash([]);

  const stamp = labelInput.value.trim();
  if (stamp && w > 44 && h > 14) {
    const fontSize = Math.max(9, Math.min(18, Math.floor(h * 0.45)));
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `bold ${fontSize}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(stamp, x + w / 2, y + h / 2, w - 8);
  }
  ctx.restore();
}

function redrawOverlay() {
  const W = overlayCanvas.width;
  const H = overlayCanvas.height;
  overlayCtx.clearRect(0, 0, W, H);
  boxes.filter((b) => b.page === currentPage).forEach((b) => drawRedactionRect(overlayCtx, b, W, H, false));
  if (dragState?.draft) drawRedactionRect(overlayCtx, dragState.draft, W, H, true);
}

function renderBoxesList() {
  countBadge.textContent = `${boxes.length} box${boxes.length === 1 ? '' : 'es'}`;
  undoBtn.disabled = boxes.length === 0;
  applyBtn.disabled = boxes.length === 0 && !rasterAllCheck.checked;

  if (!boxes.length) {
    listEl.innerHTML = `<p class="text-muted mb-0" style="font-size:0.83rem;">Drag on the page to mark regions for permanent erasure.</p>`;
    return;
  }

  listEl.innerHTML = boxes
    .map(
      (b, idx) => `
      <div class="redact-box-item">
        <span><strong>⬛ Box #${idx + 1}</strong> · Page ${b.page}</span>
        <div class="toolbar-group">
          ${
            b.page !== currentPage
              ? `<button type="button" class="btn btn-sm btn-paper" style="padding:0.18rem 0.45rem; font-size:0.74rem;" data-jump-pg="${b.page}">Go</button>`
              : ''
          }
          <button type="button" class="btn btn-sm btn-barn btn-icon" style="min-width:26px; min-height:26px; padding:0.12rem 0.35rem; font-size:0.74rem;" data-del-box="${b.id}" aria-label="Remove redaction box ${idx + 1}">✕</button>
        </div>
      </div>
    `
    )
    .join('');

  listEl.querySelectorAll('[data-jump-pg]').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentPage = Number(btn.dataset.jumpPg);
      renderCurrentPage();
    });
  });
  listEl.querySelectorAll('[data-del-box]').forEach((btn) => {
    btn.addEventListener('click', () => {
      boxes = boxes.filter((b) => b.id !== btn.dataset.delBox);
      redrawOverlay();
      renderBoxesList();
    });
  });
}

function getNormPoint(evt) {
  const rect = overlayCanvas.getBoundingClientRect();
  return {
    nx: Math.max(0, Math.min(1, (evt.clientX - rect.left) / Math.max(1, rect.width))),
    ny: Math.max(0, Math.min(1, (evt.clientY - rect.top) / Math.max(1, rect.height))),
  };
}

overlayCanvas.addEventListener('pointerdown', (evt) => {
  if (!pdfJsDoc) return;
  overlayCanvas.setPointerCapture(evt.pointerId);
  const { nx, ny } = getNormPoint(evt);
  dragState = { startX: nx, startY: ny, draft: { x: nx, y: ny, w: 0.01, h: 0.01 } };
  redrawOverlay();
});

overlayCanvas.addEventListener('pointermove', (evt) => {
  if (!dragState) return;
  const { nx, ny } = getNormPoint(evt);
  dragState.draft.x = Math.min(dragState.startX, nx);
  dragState.draft.y = Math.min(dragState.startY, ny);
  dragState.draft.w = Math.max(0.01, Math.abs(nx - dragState.startX));
  dragState.draft.h = Math.max(0.01, Math.abs(ny - dragState.startY));
  redrawOverlay();
});

overlayCanvas.addEventListener('pointerup', () => {
  if (!dragState) return;
  const d = dragState.draft;
  dragState = null;
  if (d.w >= 0.015 && d.h >= 0.01) {
    boxes.push({
      id: `red-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      page: currentPage,
      x: d.x,
      y: d.y,
      w: d.w,
      h: d.h,
    });
    resultBox.classList.add('hidden');
  }
  redrawOverlay();
  renderBoxesList();
});

[labelInput, colorInput].forEach((el) => el.addEventListener('input', redrawOverlay));
rasterAllCheck.addEventListener('change', renderBoxesList);

document.getElementById('quick-redact-btn')?.addEventListener('click', () => {
  if (!pdfJsDoc) return;
  // Covers the synthetic PII block on sample page 1 cleanly
  boxes.push({
    id: `red-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    page: currentPage,
    x: 0.08,
    y: 0.49,
    w: 0.84,
    h: 0.14,
  });
  resultBox.classList.add('hidden');
  redrawOverlay();
  renderBoxesList();
  showToast('Placed redaction box covering the sensitive block on this page!', 'info');
});

undoBtn?.addEventListener('click', () => {
  if (!boxes.length) return;
  boxes.pop();
  redrawOverlay();
  renderBoxesList();
});
document.getElementById('clear-page-btn')?.addEventListener('click', () => {
  boxes = boxes.filter((b) => b.page !== currentPage);
  redrawOverlay();
  renderBoxesList();
});
document.getElementById('prev-page-btn')?.addEventListener('click', () => {
  if (currentPage > 1) {
    currentPage -= 1;
    renderCurrentPage();
  }
});
document.getElementById('next-page-btn')?.addEventListener('click', () => {
  if (currentPage < totalPages) {
    currentPage += 1;
    renderCurrentPage();
  }
});
document.getElementById('change-file-btn')?.addEventListener('click', () => dropzone?.openPicker());
startOverBtn?.addEventListener('click', () => {
  sourceBytes = null;
  boxes = [];
  workspaceEl.classList.add('hidden');
  resultBox.classList.add('hidden');
  progress.hide();
});
downloadAgainBtn?.addEventListener('click', () => {
  if (lastOutBytes) downloadBlob(lastOutBytes, lastOutName, 'application/pdf');
});

async function canvasToPngBytes(canvas) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

// ---- TRUE Permanent Pixel-Burn Redaction + PDF.js Verification ----
applyBtn?.addEventListener('click', async () => {
  if (!sourceBytes || !pdfJsDoc) return;
  if (!boxes.length && !rasterAllCheck.checked) {
    showToast('Draw at least one redaction box first!', 'info');
    return;
  }

  applyBtn.disabled = true;
  resultBox.classList.add('hidden');
  progress.start('Burning redaction bars permanently into page pixels…');

  try {
    const { PDFDocument } = await ensurePdfLib();
    const srcDoc = await loadPdfLibDocument(sourceBytes);
    const outDoc = await PDFDocument.create();

    const dpi = Number(dpiSelect.value) || 200;
    const renderScale = dpi / 72;
    const barColor = colorInput.value || '#000000';
    const stampText = labelInput.value.trim();
    const rasterAll = rasterAllCheck.checked;
    const redactedPages = [];

    for (let p = 1; p <= totalPages; p++) {
      const pageBoxes = boxes.filter((b) => b.page === p);
      progress.update(
        10 + Math.round((p / totalPages) * 74),
        pageBoxes.length || rasterAll
          ? `Pixel-burning page ${p} of ${totalPages} at ${dpi} DPI…`
          : `Copying clean page ${p} of ${totalPages}…`
      );

      if (pageBoxes.length > 0 || rasterAll) {
        redactedPages.push(p);
        const jsPage = await pdfJsDoc.getPage(p);
        const baseVp = jsPage.getViewport({ scale: 1 });
        const { canvas } = await renderPageToCanvas(pdfJsDoc, p, { scale: renderScale });
        const ctx = canvas.getContext('2d');
        const W = canvas.width;
        const H = canvas.height;

        // Burn opaque bars directly into canvas bitmap pixels
        for (const b of pageBoxes) {
          const rx = Math.max(0, Math.floor(b.x * W) - 2);
          const ry = Math.max(0, Math.floor(b.y * H) - 2);
          const rw = Math.min(W - rx, Math.ceil(b.w * W) + 4);
          const rh = Math.min(H - ry, Math.ceil(b.h * H) + 4);

          ctx.fillStyle = barColor;
          ctx.fillRect(rx, ry, rw, rh);

          if (stampText && rw > 50 && rh > 16) {
            const fs = Math.max(11, Math.min(34, Math.floor(rh * 0.42)));
            ctx.fillStyle = '#FFFFFF';
            ctx.font = `bold ${fs}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(stampText, rx + rw / 2, ry + rh / 2, rw - 12);
          }
        }

        const pngBytes = await canvasToPngBytes(canvas);
        const embeddedImg = await outDoc.embedPng(pngBytes);
        const newPage = outDoc.addPage([baseVp.width, baseVp.height]);
        newPage.drawImage(embeddedImg, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
      } else {
        const [copied] = await outDoc.copyPages(srcDoc, [p - 1]);
        outDoc.addPage(copied);
      }
    }

    if (scrubMetaCheck.checked) {
      outDoc.setTitle('');
      outDoc.setAuthor('');
      outDoc.setSubject('');
      outDoc.setKeywords([]);
      outDoc.setCreator('');
      outDoc.setProducer('');
    }

    progress.update(90, 'Verifying destroyed text with PDF.js…');
    const outBytes = await outDoc.save();

    // Independent verification: read output PDF with PDF.js and confirm 0 text remains on redacted pages
    let leakedChars = 0;
    const verifyDoc = await openPdfJsDocument(outBytes);
    for (const p of redactedPages) {
      const vpPage = await verifyDoc.getPage(p);
      const tc = await vpPage.getTextContent();
      const txt = tc.items.map((it) => it.str || '').join('').trim();
      leakedChars += txt.length;
    }
    await verifyDoc.destroy();

    let filename = (outputFilenameInput.value || 'porkfolio-redacted.pdf').trim();
    if (!filename.toLowerCase().endsWith('.pdf')) filename += '.pdf';

    lastOutBytes = outBytes;
    lastOutName = filename;

    progress.done(`Done! Permanently redacted ${redactedPages.length} page${redactedPages.length === 1 ? '' : 's'}`);
    downloadBlob(outBytes, filename, 'application/pdf');

    resultHeadline.textContent = `🎉 Permanently redacted ${boxes.length} region${boxes.length === 1 ? '' : 's'} across ${redactedPages.length} page${redactedPages.length === 1 ? '' : 's'}!`;
    resultMeta.textContent = `${filename} · ${formatBytes(outBytes.byteLength)} · ${dpi} DPI · Metadata ${scrubMetaCheck.checked ? 'scrubbed' : 'kept'}.`;
    verifyBadge.textContent =
      leakedChars === 0
        ? `✅ Verified via PDF.js: 0 text characters remain on redacted page${redactedPages.length === 1 ? '' : 's'}!`
        : `⚠️ Notice: ${leakedChars} characters detected on redacted pages.`;
    resultBox.classList.remove('hidden');
    showToast(`Downloaded permanently redacted ${filename}!`, 'success');
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  } finally {
    applyBtn.disabled = boxes.length === 0 && !rasterAllCheck.checked;
  }
});

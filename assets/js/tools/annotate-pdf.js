/**
 * PorkFolio — Annotate & Markup PDF
 * Highlight, underline, strikethrough, freehand pen drawing, and sticky-note comments.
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
  createSamplePdf,
  downloadBlob,
  friendlyPdfError,
} from '../pdf-core.js';

initBarnPage({ slug: 'annotate-pdf' });

renderSpeechTip(
  '#ann-tip',
  '<strong>Barnaby’s Tip:</strong> Pick <strong>📝 Sticky Note</strong>, type your comment in the right panel, and tap anywhere on the page to pin a numbered note that opens in Chrome, Preview, and Acrobat!'
);

function hexToRgb01(hex) {
  const clean = String(hex || '#000000').replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16) || 0;
  return {
    r: ((n >> 16) & 255) / 255,
    g: ((n >> 8) & 255) / 255,
    b: (n & 255) / 255,
  };
}

const workspaceEl = document.getElementById('ann-workspace');
const pdfCanvas = document.getElementById('ann-pdf-canvas');
const overlayCanvas = document.getElementById('ann-overlay-canvas');
const overlayCtx = overlayCanvas.getContext('2d');
const pageIndicator = document.getElementById('page-indicator');
const annHint = document.getElementById('ann-hint');
const penWidthInput = document.getElementById('pen-width');
const penWidthVal = document.getElementById('pen-width-val');
const noteAuthorInput = document.getElementById('note-author');
const noteTextInput = document.getElementById('note-text');
const annCountBadge = document.getElementById('ann-count-badge');
const annItemsList = document.getElementById('ann-items-list');
const undoBtn = document.getElementById('ann-undo-btn');
const outputFilenameInput = document.getElementById('output-filename');
const saveBtn = document.getElementById('save-ann-btn');
const resultBox = document.getElementById('ann-result');
const resultHeadline = document.getElementById('result-headline');
const resultMeta = document.getElementById('result-meta');
const downloadAgainBtn = document.getElementById('download-again-btn');
const startOverBtn = document.getElementById('start-over-btn');

const progress = createProgressTrough('#ann-progress');

let sourceBytes = null;
let pdfJsDoc = null;
let currentPage = 1;
let totalPages = 0;
let currentScale = 1;
let activeTool = 'highlight';
let activeColor = '#F4C44E';
let lastOutBytes = null;
let lastOutName = 'porkfolio-annotated.pdf';

/**
 * Markups stored in normalized viewport coordinates (0..1):
 * - highlight: { id, page, type:'highlight', x, y, w, h, color }
 * - underline / strike: { id, page, type:'underline'|'strike', x1, y1, x2, y2, color, width }
 * - pen: { id, page, type:'pen', points: [{x, y}], color, width }
 * - note: { id, page, type:'note', x, y, author, text, color, num }
 */
let markups = [];
let draft = null;

const dropzone = mountDropzone('#ann-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'paint',
  title: 'Drop a PDF to highlight, draw, or add sticky notes',
  subtitle: 'Highlight, underline, strikethrough, freehand ink, and sticky-note comments — 100% offline.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Sample PDF',
  onFiles: (files) => loadPdf(files[0]),
  onSample: async () => {
    progress.start('Baking a 2-page sample study guide…');
    const sample = await createSamplePdf({
      title: 'Barn Safety & Pasture Notes',
      pages: 2,
      accentRgb: [0.76, 0.23, 0.17],
      filename: 'barn-safety-notes.pdf',
    });
    progress.hide();
    await loadPdf(sample.file);
    showToast('Loaded 2-page sample PDF! Drag to highlight text or click Add Demo Highlight & Note.', 'success');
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
    markups = [];

    const base = file.name.replace(/\.pdf$/i, '') || 'porkfolio';
    outputFilenameInput.value = `${base}-annotated.pdf`;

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
  const { viewport } = await renderPageToCanvas(pdfJsDoc, currentPage, { maxWidth: 740, canvas: pdfCanvas });
  currentScale = viewport.scale;
  overlayCanvas.width = pdfCanvas.width;
  overlayCanvas.height = pdfCanvas.height;

  pageIndicator.textContent = `Page ${currentPage} / ${totalPages}`;
  document.getElementById('prev-page-btn').disabled = currentPage <= 1;
  document.getElementById('next-page-btn').disabled = currentPage >= totalPages;

  redrawOverlay();
  renderMarkupsList();
}

function drawMarkupOnCanvas(ctx, m, W, H) {
  ctx.save();
  if (m.type === 'highlight') {
    ctx.globalAlpha = 0.36;
    ctx.fillStyle = m.color;
    ctx.fillRect(m.x * W, m.y * H, m.w * W, m.h * H);
  } else if (m.type === 'underline' || m.type === 'strike') {
    ctx.strokeStyle = m.color;
    ctx.lineWidth = Math.max(2, (m.width || 3) * currentScale);
    ctx.lineCap = 'round';
    const y = m.type === 'underline' ? m.y2 * H : ((m.y1 + m.y2) / 2) * H;
    ctx.beginPath();
    ctx.moveTo(m.x1 * W, y);
    ctx.lineTo(m.x2 * W, y);
    ctx.stroke();
  } else if (m.type === 'pen' && m.points.length > 1) {
    ctx.strokeStyle = m.color;
    ctx.lineWidth = Math.max(1.5, (m.width || 3) * currentScale);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(m.points[0].x * W, m.points[0].y * H);
    for (let i = 1; i < m.points.length; i++) {
      ctx.lineTo(m.points[i].x * W, m.points[i].y * H);
    }
    ctx.stroke();
  } else if (m.type === 'note') {
    const cx = m.x * W;
    const cy = m.y * H;
    const size = 24;
    ctx.fillStyle = '#F4C44E';
    ctx.strokeStyle = '#3B2820';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(cx - size / 2, cy - size / 2, size, size, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#3B2820';
    ctx.font = 'bold 13px "Fredoka", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(m.num || 1), cx, cy + 0.5);
  }
  ctx.restore();
}

function redrawOverlay() {
  const W = overlayCanvas.width;
  const H = overlayCanvas.height;
  overlayCtx.clearRect(0, 0, W, H);
  markups.filter((m) => m.page === currentPage).forEach((m) => drawMarkupOnCanvas(overlayCtx, m, W, H));
  if (draft) drawMarkupOnCanvas(overlayCtx, draft, W, H);
}

function renderMarkupsList() {
  annCountBadge.textContent = `${markups.length} markup${markups.length === 1 ? '' : 's'}`;
  undoBtn.disabled = markups.length === 0;
  saveBtn.disabled = markups.length === 0;

  if (!markups.length) {
    annItemsList.innerHTML = `<p class="text-muted mb-0" style="font-size:0.83rem;">No annotations yet — draw directly on the page!</p>`;
    return;
  }

  const icons = {
    highlight: '🖍️ Highlight',
    underline: 'U̲ Underline',
    strike: 'S̶ Strike',
    pen: '✏️ Ink',
    note: '📝 Note',
  };

  annItemsList.innerHTML = markups
    .map((m) => {
      const extra = m.type === 'note' ? `<div class="text-soft" style="margin-top:0.2rem; font-size:0.78rem;">"${escapeHtml(m.text)}" — ${escapeHtml(m.author)}</div>` : '';
      return `
        <div class="ann-list-item">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem;">
            <span><strong>${icons[m.type]}</strong> · Pg ${m.page}</span>
            <button type="button" class="btn btn-sm btn-barn btn-icon" style="min-width:26px; min-height:26px; padding:0.12rem 0.35rem; font-size:0.74rem;" data-del-ann="${m.id}" aria-label="Remove annotation">✕</button>
          </div>
          ${extra}
        </div>
      `;
    })
    .join('');

  annItemsList.querySelectorAll('[data-del-ann]').forEach((btn) => {
    btn.addEventListener('click', () => {
      markups = markups.filter((m) => m.id !== btn.dataset.delAnn);
      redrawOverlay();
      renderMarkupsList();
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

  if (activeTool === 'note') {
    const noteCount = markups.filter((m) => m.type === 'note').length + 1;
    markups.push({
      id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      page: currentPage,
      type: 'note',
      x: nx,
      y: ny,
      author: noteAuthorInput.value.trim() || 'Barnaby',
      text: noteTextInput.value.trim() || 'Note from PorkFolio',
      color: '#F4C44E',
      num: noteCount,
    });
    resultBox.classList.add('hidden');
    redrawOverlay();
    renderMarkupsList();
    showToast(`Pinned sticky note #${noteCount} on page ${currentPage}!`, 'info');
    return;
  }

  const width = Number(penWidthInput.value) || 3;
  if (activeTool === 'highlight') {
    draft = {
      id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      page: currentPage,
      type: 'highlight',
      startX: nx,
      startY: ny,
      x: nx,
      y: ny,
      w: 0.01,
      h: 0.02,
      color: activeColor,
    };
  } else if (activeTool === 'underline' || activeTool === 'strike') {
    draft = {
      id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      page: currentPage,
      type: activeTool,
      x1: nx,
      y1: ny,
      x2: nx,
      y2: ny,
      color: activeColor,
      width,
    };
  } else if (activeTool === 'pen') {
    draft = {
      id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      page: currentPage,
      type: 'pen',
      points: [{ x: nx, y: ny }],
      color: activeColor,
      width,
    };
  }
  redrawOverlay();
});

overlayCanvas.addEventListener('pointermove', (evt) => {
  if (!draft) return;
  const { nx, ny } = getNormPoint(evt);
  if (draft.type === 'highlight') {
    draft.x = Math.min(draft.startX, nx);
    draft.y = Math.min(draft.startY, ny);
    draft.w = Math.max(0.01, Math.abs(nx - draft.startX));
    draft.h = Math.max(0.016, Math.abs(ny - draft.startY));
  } else if (draft.type === 'underline' || draft.type === 'strike') {
    draft.x2 = nx;
    draft.y2 = ny;
  } else if (draft.type === 'pen') {
    const prev = draft.points[draft.points.length - 1];
    if (Math.hypot(nx - prev.x, ny - prev.y) > 0.004) {
      draft.points.push({ x: nx, y: ny });
    }
  }
  redrawOverlay();
});

overlayCanvas.addEventListener('pointerup', () => {
  if (!draft) return;
  const finished = draft;
  draft = null;
  const valid =
    finished.type === 'pen'
      ? finished.points.length >= 2
      : finished.type === 'highlight'
      ? finished.w >= 0.015
      : Math.abs(finished.x2 - finished.x1) >= 0.015;
  if (valid) {
    markups.push(finished);
    resultBox.classList.add('hidden');
  }
  redrawOverlay();
  renderMarkupsList();
});

// Tool & swatch switching
const TOOL_HINTS = {
  highlight: 'Drag across any text line to lay down a glowing translucent highlight.',
  underline: 'Drag horizontally beneath a line of text to underline it cleanly.',
  strike: 'Drag horizontally across text to draw a crisp strikethrough.',
  pen: 'Draw freely anywhere on the page using your mouse, trackpad, or stylus.',
  note: 'Click anywhere on the page to drop a numbered sticky-note comment.',
};

document.querySelectorAll('.ann-tool-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeTool = btn.dataset.tool;
    document.querySelectorAll('.ann-tool-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
    annHint.textContent = TOOL_HINTS[activeTool] || '';
  });
});

document.querySelectorAll('.swatch-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeColor = btn.dataset.color;
    document.querySelectorAll('.swatch-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
  });
});

penWidthInput.addEventListener('input', () => {
  penWidthVal.textContent = `${penWidthInput.value} pt`;
});

document.getElementById('quick-sample-ann-btn')?.addEventListener('click', () => {
  if (!pdfJsDoc) return;
  const noteNum = markups.filter((m) => m.type === 'note').length + 1;
  markups.push(
    {
      id: `ann-hl-${Date.now()}`,
      page: currentPage,
      type: 'highlight',
      x: 0.085,
      y: 0.175,
      w: 0.62,
      h: 0.032,
      color: '#F4C44E',
    },
    {
      id: `ann-ul-${Date.now() + 1}`,
      page: currentPage,
      type: 'underline',
      x1: 0.085,
      y1: 0.255,
      x2: 0.68,
      y2: 0.255,
      color: '#C23B2B',
      width: 2.5,
    },
    {
      id: `ann-nt-${Date.now() + 2}`,
      page: currentPage,
      type: 'note',
      x: 0.84,
      y: 0.19,
      author: noteAuthorInput.value.trim() || 'Barnaby',
      text: noteTextInput.value.trim() || 'Reviewed and highlighted offline!',
      color: '#F4C44E',
      num: noteNum,
    }
  );
  resultBox.classList.add('hidden');
  redrawOverlay();
  renderMarkupsList();
  showToast('Added a highlight, underline, and sticky note on this page!', 'success');
});

undoBtn?.addEventListener('click', () => {
  if (!markups.length) return;
  markups.pop();
  redrawOverlay();
  renderMarkupsList();
});
document.getElementById('ann-clear-page-btn')?.addEventListener('click', () => {
  markups = markups.filter((m) => m.page !== currentPage);
  redrawOverlay();
  renderMarkupsList();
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
  markups = [];
  workspaceEl.classList.add('hidden');
  resultBox.classList.add('hidden');
  progress.hide();
});
downloadAgainBtn?.addEventListener('click', () => {
  if (lastOutBytes) downloadBlob(lastOutBytes, lastOutName, 'application/pdf');
});

// ---- Save Annotations Into PDF via pdf-lib ----
saveBtn?.addEventListener('click', async () => {
  if (!sourceBytes || !pdfJsDoc || !markups.length) return;
  saveBtn.disabled = true;
  resultBox.classList.add('hidden');
  progress.start(`Baking ${markups.length} annotation${markups.length === 1 ? '' : 's'} into your PDF…`);

  try {
    const { PDFName, PDFString, PDFArray, StandardFonts, LineCapStyle, rgb } = await ensurePdfLib();
    const doc = await loadPdfLibDocument(sourceBytes);
    doc.setProducer('PorkFolio — The Offline PDF Barn');
    const boldFont = await doc.embedFont(StandardFonts.HelveticaBold);

    const pagesToTouch = [...new Set(markups.map((m) => m.page))];
    for (let i = 0; i < pagesToTouch.length; i++) {
      const pNum = pagesToTouch[i];
      progress.update(15 + Math.round(((i + 1) / pagesToTouch.length) * 75), `Persisting markups on page ${pNum}…`);
      const jsPage = await pdfJsDoc.getPage(pNum);
      const vp = jsPage.getViewport({ scale: 1 });
      const libPage = doc.getPage(pNum - 1);
      const pageMarkups = markups.filter((m) => m.page === pNum);

      let annots = libPage.node.lookupMaybe(PDFName.of('Annots'), PDFArray);

      for (const m of pageMarkups) {
        if (m.type === 'highlight') {
          const [px1, py1] = vp.convertToPdfPoint(m.x * vp.width, m.y * vp.height);
          const [px2, py2] = vp.convertToPdfPoint((m.x + m.w) * vp.width, (m.y + m.h) * vp.height);
          const c = hexToRgb01(m.color);
          libPage.drawRectangle({
            x: Math.min(px1, px2),
            y: Math.min(py1, py2),
            width: Math.abs(px2 - px1),
            height: Math.abs(py2 - py1),
            color: rgb(c.r, c.g, c.b),
            opacity: 0.35,
          });
        } else if (m.type === 'underline' || m.type === 'strike') {
          const yNorm = m.type === 'underline' ? m.y2 : (m.y1 + m.y2) / 2;
          const [sx, sy] = vp.convertToPdfPoint(m.x1 * vp.width, yNorm * vp.height);
          const [ex, ey] = vp.convertToPdfPoint(m.x2 * vp.width, yNorm * vp.height);
          const c = hexToRgb01(m.color);
          libPage.drawLine({
            start: { x: sx, y: sy },
            end: { x: ex, y: ey },
            thickness: m.width || 2.5,
            color: rgb(c.r, c.g, c.b),
            lineCap: LineCapStyle.Round,
          });
        } else if (m.type === 'pen' && m.points.length > 1) {
          const c = hexToRgb01(m.color);
          const col = rgb(c.r, c.g, c.b);
          const lw = m.width || 2.5;
          for (let j = 1; j < m.points.length; j++) {
            const [sx, sy] = vp.convertToPdfPoint(m.points[j - 1].x * vp.width, m.points[j - 1].y * vp.height);
            const [ex, ey] = vp.convertToPdfPoint(m.points[j].x * vp.width, m.points[j].y * vp.height);
            libPage.drawLine({
              start: { x: sx, y: sy },
              end: { x: ex, y: ey },
              thickness: lw,
              color: col,
              lineCap: LineCapStyle.Round,
            });
          }
        } else if (m.type === 'note') {
          const [px, py] = vp.convertToPdfPoint(m.x * vp.width, m.y * vp.height);
          // 1. Write genuine standard PDF /Text sticky-note annotation
          if (!annots) {
            annots = doc.context.obj([]);
            libPage.node.set(PDFName.of('Annots'), annots);
          }
          const textAnnot = doc.context.register(
            doc.context.obj({
              Type: PDFName.of('Annot'),
              Subtype: PDFName.of('Text'),
              Rect: [px - 10, py - 10, px + 10, py + 10],
              Contents: PDFString.of(m.text),
              T: PDFString.of(m.author || 'Barnaby'),
              Name: PDFName.of('Comment'),
              C: [0.96, 0.77, 0.3],
            })
          );
          annots.push(textAnnot);

          // 2. Also draw a tidy visual pin badge so every viewer shows where the note sits
          libPage.drawRectangle({
            x: px - 9,
            y: py - 9,
            width: 18,
            height: 18,
            color: rgb(0.96, 0.77, 0.3),
            borderColor: rgb(0.23, 0.16, 0.12),
            borderWidth: 1.5,
          });
          libPage.drawText(String(m.num || 1), {
            x: px - 3.5,
            y: py - 3.5,
            size: 9.5,
            font: boldFont,
            color: rgb(0.23, 0.16, 0.12),
          });
        }
      }
    }

    progress.update(95, 'Wrapping up your annotated PDF…');
    const outBytes = await doc.save();
    let filename = (outputFilenameInput.value || 'porkfolio-annotated.pdf').trim();
    if (!filename.toLowerCase().endsWith('.pdf')) filename += '.pdf';

    lastOutBytes = outBytes;
    lastOutName = filename;

    progress.done(`Done! Saved ${markups.length} markup${markups.length === 1 ? '' : 's'} into ${filename}`);
    downloadBlob(outBytes, filename, 'application/pdf');

    resultHeadline.textContent = `🎉 Saved ${markups.length} markup${markups.length === 1 ? '' : 's'} cleanly!`;
    resultMeta.textContent = `${filename} · ${formatBytes(outBytes.byteLength)} · Zero bytes uploaded.`;
    resultBox.classList.remove('hidden');
    showToast(`Downloaded ${filename}!`, 'success');
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  } finally {
    saveBtn.disabled = markups.length === 0;
  }
});

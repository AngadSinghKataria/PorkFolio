/**
 * PorkFolio — Insert Clickable Hyperlinks
 * Draw clickable hyperlink rectangles pointing to external URLs or internal page jumps,
 * writing real PDF /Annot /Subtype /Link dictionaries via pdf-lib.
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

initBarnPage({ slug: 'add-links-pdf' });

renderSpeechTip(
  '#link-tip',
  '<strong>Barnaby’s Tip:</strong> Pick <strong>External Web URL</strong> or <strong>Internal Page Jump</strong> on the right, then drag a rectangle right over any headline or box on the page!'
);

const workspaceEl = document.getElementById('link-workspace');
const pdfCanvas = document.getElementById('link-pdf-canvas');
const overlayCanvas = document.getElementById('link-overlay-canvas');
const overlayCtx = overlayCanvas.getContext('2d');
const pageIndicator = document.getElementById('page-indicator');
const linkKindSelect = document.getElementById('link-kind');
const urlFieldWrap = document.getElementById('url-field-wrap');
const pageFieldWrap = document.getElementById('page-field-wrap');
const linkUrlInput = document.getElementById('link-url-input');
const linkTargetPageInput = document.getElementById('link-target-page');
const linkShowBorderCheck = document.getElementById('link-show-border');
const linkCountBadge = document.getElementById('link-count-badge');
const linksListEl = document.getElementById('links-list');
const outputFilenameInput = document.getElementById('output-filename');
const saveBtn = document.getElementById('save-links-btn');
const resultBox = document.getElementById('link-result');
const resultHeadline = document.getElementById('result-headline');
const resultMeta = document.getElementById('result-meta');
const downloadAgainBtn = document.getElementById('download-again-btn');
const startOverBtn = document.getElementById('start-over-btn');

const progress = createProgressTrough('#link-progress');

let sourceBytes = null;
let pdfJsDoc = null;
let currentPage = 1;
let totalPages = 0;
let lastOutBytes = null;
let lastOutName = 'porkfolio-linked.pdf';

/** @type {Array<{ id: string, page: number, kind: 'url'|'page', url: string, targetPage: number, showBorder: boolean, x: number, y: number, w: number, h: number }>} */
let links = [];
let dragState = null;

const dropzone = mountDropzone('#link-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'paint',
  title: 'Drop a PDF to place real clickable hyperlinks',
  subtitle: 'Draw hotspots for web URLs or internal page jumps — writes genuine PDF /Link annotations.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Sample PDF',
  onFiles: (files) => loadPdf(files[0]),
  onSample: async () => {
    progress.start('Baking a 3-page sample handbook…');
    const sample = await createSamplePdf({
      title: 'Interactive Barn Directory',
      pages: 3,
      accentRgb: [0.23, 0.49, 0.27],
      filename: 'interactive-barn-directory.pdf',
    });
    progress.hide();
    await loadPdf(sample.file);
    showToast('Loaded 3-page sample PDF! Drag on the page or click Add Quick Link Box.', 'success');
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
    links = [];

    linkTargetPageInput.max = String(totalPages);
    linkTargetPageInput.value = String(Math.min(2, totalPages));
    const base = file.name.replace(/\.pdf$/i, '') || 'porkfolio';
    outputFilenameInput.value = `${base}-linked.pdf`;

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
  renderLinksList();
}

function drawLinkBox(ctx, lnk, W, H, labelText, isDraft = false) {
  const x = lnk.x * W;
  const y = lnk.y * H;
  const w = lnk.w * W;
  const h = lnk.h * H;
  ctx.save();
  ctx.fillStyle = isDraft ? 'rgba(29, 108, 212, 0.22)' : 'rgba(29, 108, 212, 0.16)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#1D6CD4';
  ctx.lineWidth = 2.5;
  ctx.setLineDash(isDraft ? [6, 4] : []);
  ctx.strokeRect(x, y, w, h);
  ctx.setLineDash([]);

  if (!isDraft && labelText) {
    ctx.font = 'bold 12px "Plus Jakarta Sans", sans-serif';
    const padX = 6;
    const tw = Math.min(w, ctx.measureText(labelText).width + padX * 2);
    const pillY = Math.max(0, y - 20);
    ctx.fillStyle = '#1D6CD4';
    ctx.fillRect(x, pillY, Math.max(54, tw), 19);
    ctx.fillStyle = '#FFFFFF';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelText.slice(0, 28), x + padX, pillY + 9.5);
  }
  ctx.restore();
}

function redrawOverlay() {
  const W = overlayCanvas.width;
  const H = overlayCanvas.height;
  overlayCtx.clearRect(0, 0, W, H);
  links
    .filter((l) => l.page === currentPage)
    .forEach((l, idx) => {
      const lbl = l.kind === 'url' ? `#${idx + 1} 🌐 ${l.url.replace(/^https?:\/\//i, '')}` : `#${idx + 1} 📄 Page ${l.targetPage}`;
      drawLinkBox(overlayCtx, l, W, H, lbl, false);
    });
  if (dragState?.draft) {
    drawLinkBox(overlayCtx, dragState.draft, W, H, '', true);
  }
}

function renderLinksList() {
  linkCountBadge.textContent = `${links.length} link${links.length === 1 ? '' : 's'}`;
  saveBtn.disabled = links.length === 0;

  if (!links.length) {
    linksListEl.innerHTML = `<p class="text-muted mb-0" style="font-size:0.83rem;">Drag on the page or tap <strong>Add Quick Link Box</strong> to create your first link.</p>`;
    return;
  }

  linksListEl.innerHTML = links
    .map(
      (lnk, idx) => `
      <div class="link-row-card">
        <div class="link-row-head">
          <strong>#${idx + 1} · Page ${lnk.page}</strong>
          <div class="toolbar-group">
            ${
              lnk.page !== currentPage
                ? `<button type="button" class="btn btn-sm btn-paper" style="padding:0.2rem 0.5rem; font-size:0.75rem;" data-jump-pg="${lnk.page}">Go</button>`
                : ''
            }
            <button type="button" class="btn btn-sm btn-barn btn-icon" style="min-width:26px; min-height:26px; padding:0.15rem 0.35rem; font-size:0.74rem;" data-del-link="${lnk.id}" aria-label="Remove link ${idx + 1}">✕</button>
          </div>
        </div>
        <div class="mono" style="font-size:0.76rem; color:var(--ink-soft); word-break:break-all;">
          ${lnk.kind === 'url' ? `🌐 ${escapeHtml(lnk.url)}` : `📄 Jump to Page ${lnk.targetPage}`}
        </div>
      </div>
    `
    )
    .join('');

  linksListEl.querySelectorAll('[data-jump-pg]').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentPage = Number(btn.dataset.jumpPg);
      renderCurrentPage();
    });
  });
  linksListEl.querySelectorAll('[data-del-link]').forEach((btn) => {
    btn.addEventListener('click', () => {
      links = links.filter((l) => l.id !== btn.dataset.delLink);
      redrawOverlay();
      renderLinksList();
    });
  });
}

function buildLinkRecord(x, y, w, h) {
  const kind = linkKindSelect.value;
  let url = linkUrlInput.value.trim();
  if (kind === 'url') {
    if (!url) url = 'https://angadsinghkataria.github.io/PorkFolio/';
    if (!/^(https?:|mailto:|tel:)/i.test(url)) url = `https://${url}`;
  }
  const targetPage = Math.max(1, Math.min(totalPages, parseInt(linkTargetPageInput.value, 10) || 1));
  return {
    id: `lnk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    page: currentPage,
    kind,
    url,
    targetPage,
    showBorder: linkShowBorderCheck.checked,
    x,
    y,
    w,
    h,
  };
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
  dragState = {
    startX: nx,
    startY: ny,
    draft: { x: nx, y: ny, w: 0.01, h: 0.01 },
  };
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
  if (d.w >= 0.02 && d.h >= 0.015) {
    links.push(buildLinkRecord(d.x, d.y, d.w, d.h));
    resultBox.classList.add('hidden');
  }
  redrawOverlay();
  renderLinksList();
});

linkKindSelect.addEventListener('change', () => {
  const isUrl = linkKindSelect.value === 'url';
  urlFieldWrap.classList.toggle('hidden', !isUrl);
  pageFieldWrap.classList.toggle('hidden', isUrl);
});

document.getElementById('quick-link-btn')?.addEventListener('click', () => {
  if (!pdfJsDoc) return;
  const offset = (links.filter((l) => l.page === currentPage).length % 5) * 0.06;
  links.push(buildLinkRecord(0.09, 0.36 + offset, 0.82, 0.085));
  resultBox.classList.add('hidden');
  redrawOverlay();
  renderLinksList();
  showToast('Added clickable link box on the current page!', 'success');
});

document.getElementById('clear-page-links-btn')?.addEventListener('click', () => {
  links = links.filter((l) => l.page !== currentPage);
  redrawOverlay();
  renderLinksList();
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
  links = [];
  workspaceEl.classList.add('hidden');
  resultBox.classList.add('hidden');
  progress.hide();
});
downloadAgainBtn?.addEventListener('click', () => {
  if (lastOutBytes) downloadBlob(lastOutBytes, lastOutName, 'application/pdf');
});

// ---- Save Real PDF /Link Annotations via pdf-lib ----
saveBtn?.addEventListener('click', async () => {
  if (!sourceBytes || !pdfJsDoc || !links.length) return;
  saveBtn.disabled = true;
  resultBox.classList.add('hidden');
  progress.start(`Embedding ${links.length} real PDF /Link annotation${links.length === 1 ? '' : 's'}…`);

  try {
    const { PDFName, PDFString, PDFArray, rgb } = await ensurePdfLib();
    const doc = await loadPdfLibDocument(sourceBytes);
    doc.setProducer('PorkFolio — The Offline PDF Barn');

    const groupedPages = [...new Set(links.map((l) => l.page))];
    for (let i = 0; i < groupedPages.length; i++) {
      const pNum = groupedPages[i];
      progress.update(15 + Math.round(((i + 1) / groupedPages.length) * 75), `Writing links onto page ${pNum}…`);
      const jsPage = await pdfJsDoc.getPage(pNum);
      const vp = jsPage.getViewport({ scale: 1 });
      const libPage = doc.getPage(pNum - 1);
      const pageLinks = links.filter((l) => l.page === pNum);

      // Preserve any existing /Annots on this page
      let annots = libPage.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
      if (!annots) {
        annots = doc.context.obj([]);
        libPage.node.set(PDFName.of('Annots'), annots);
      }

      for (const lnk of pageLinks) {
        const [px1, py1] = vp.convertToPdfPoint(lnk.x * vp.width, lnk.y * vp.height);
        const [px2, py2] = vp.convertToPdfPoint((lnk.x + lnk.w) * vp.width, (lnk.y + lnk.h) * vp.height);
        const rx1 = Math.min(px1, px2);
        const ry1 = Math.min(py1, py2);
        const rx2 = Math.max(px1, px2);
        const ry2 = Math.max(py1, py2);

        const annotDictObj = {
          Type: PDFName.of('Annot'),
          Subtype: PDFName.of('Link'),
          Rect: [rx1, ry1, rx2, ry2],
          Border: lnk.showBorder ? [0, 0, 1] : [0, 0, 0],
          C: lnk.showBorder ? [0.11, 0.42, 0.83] : [0, 0, 0],
        };

        if (lnk.kind === 'url') {
          annotDictObj.A = doc.context.obj({
            Type: PDFName.of('Action'),
            S: PDFName.of('URI'),
            URI: PDFString.of(lnk.url),
          });
        } else {
          const targetIdx = Math.max(0, Math.min(doc.getPageCount() - 1, lnk.targetPage - 1));
          const targetPageRef = doc.getPage(targetIdx).ref;
          annotDictObj.Dest = doc.context.obj([targetPageRef, PDFName.of('Fit')]);
        }

        const annotRef = doc.context.register(doc.context.obj(annotDictObj));
        annots.push(annotRef);

        if (lnk.showBorder) {
          libPage.drawRectangle({
            x: rx1,
            y: ry1,
            width: rx2 - rx1,
            height: ry2 - ry1,
            borderColor: rgb(0.11, 0.42, 0.83),
            borderWidth: 1,
            borderOpacity: 0.75,
          });
        }
      }
    }

    progress.update(95, 'Saving interactive PDF…');
    const outBytes = await doc.save();
    let filename = (outputFilenameInput.value || 'porkfolio-linked.pdf').trim();
    if (!filename.toLowerCase().endsWith('.pdf')) filename += '.pdf';

    lastOutBytes = outBytes;
    lastOutName = filename;

    progress.done(`Done! Embedded ${links.length} clickable link${links.length === 1 ? '' : 's'} into ${filename}`);
    downloadBlob(outBytes, filename, 'application/pdf');

    resultHeadline.textContent = `🎉 Added ${links.length} real clickable PDF link${links.length === 1 ? '' : 's'}!`;
    resultMeta.textContent = `${filename} · ${formatBytes(outBytes.byteLength)} · Works in Chrome, Acrobat & Preview.`;
    resultBox.classList.remove('hidden');
    showToast(`Downloaded ${filename}!`, 'success');
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  } finally {
    saveBtn.disabled = links.length === 0;
  }
});

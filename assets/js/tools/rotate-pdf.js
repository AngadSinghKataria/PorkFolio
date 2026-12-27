/**
 * PorkFolio — Rotate PDF Pages
 * Rotate all pages, even/odd pages, or individual pages by 90°/180°/270° with live previews.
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

initBarnPage({ slug: 'rotate-pdf' });

renderSpeechTip(
  '#rot-tip',
  '<strong>Barnaby’s Tip:</strong> Scanned a double-sided stack where every even page came out upside down? Pick <strong>Even Pages</strong> above and click <strong>⇅ 180°</strong> once!'
);

const workspaceEl = document.getElementById('rot-workspace');
const gridEl = document.getElementById('rot-page-grid');
const bulkScopeSelect = document.getElementById('bulk-scope');
const summaryBadge = document.getElementById('rot-summary-badge');
const outputFilenameInput = document.getElementById('output-filename');
const saveBtn = document.getElementById('save-rot-btn');
const resultBox = document.getElementById('rot-result');
const resultHeadline = document.getElementById('result-headline');
const resultMeta = document.getElementById('result-meta');
const downloadAgainBtn = document.getElementById('download-again-btn');
const startOverBtn = document.getElementById('start-over-btn');

const progress = createProgressTrough('#rot-progress');

let sourceBytes = null;
let pageCount = 0;
let thumbs = [];
let rotations = []; // delta degrees per page: 0, 90, 180, 270
let lastOutBytes = null;
let lastOutName = 'porkfolio-rotated.pdf';

const dropzone = mountDropzone('#rot-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'scissors',
  title: 'Drop a PDF to turn sideways or upside-down pages',
  subtitle: 'Rotate all pages, odd/even pages, or individual pages with live previews — 100% offline.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Sample PDF',
  onFiles: (files) => loadPdf(files[0]),
  onSample: async () => {
    progress.start('Baking a 4-page barn sample…');
    const sample = await createSamplePdf({
      title: 'Pasture Map & Field Notes',
      pages: 4,
      accentRgb: [0.76, 0.23, 0.17],
      filename: 'pasture-map.pdf',
    });
    progress.hide();
    await loadPdf(sample.file);
    // Give page 2 a demo 90° spin? No, keep original upright and show helpful toast!
    showToast('Loaded 4-page sample PDF! Try spinning Even Pages or individual thumbnails.', 'success');
  },
});

async function loadPdf(file) {
  if (!file) return;
  resultBox.classList.add('hidden');
  progress.start(`Opening "${file.name}"…`);

  try {
    const bytes = await readFileAsBytes(file);
    const libDoc = await loadPdfLibDocument(bytes);
    pageCount = libDoc.getPageCount();
    rotations = new Array(pageCount).fill(0);
    thumbs = [];

    const pdfJsDoc = await openPdfJsDocument(bytes);
    for (let p = 1; p <= pageCount; p++) {
      progress.update(10 + Math.round((p / pageCount) * 82), `Rendering page ${p} of ${pageCount}…`);
      const { canvas } = await renderPageToCanvas(pdfJsDoc, p, { maxWidth: 190 });
      thumbs.push(canvas.toDataURL('image/png'));
    }
    await pdfJsDoc.destroy();

    sourceBytes = bytes;
    const base = file.name.replace(/\.pdf$/i, '') || 'porkfolio';
    outputFilenameInput.value = `${base}-rotated.pdf`;

    workspaceEl.classList.remove('hidden');
    progress.hide();
    renderGrid();
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

function renderGrid() {
  const turnedCount = rotations.filter((r) => r !== 0).length;
  summaryBadge.textContent = `${pageCount} pages · ${turnedCount} rotated`;

  gridEl.innerHTML = rotations
    .map((deg, idx) => {
      const pNum = idx + 1;
      const turned = deg !== 0;
      return `
        <div class="page-tile ${turned ? 'is-selected' : ''}" data-page-idx="${idx}">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span class="mono" style="font-size:0.82rem; font-weight:700;">Page ${pNum}</span>
            <span class="rot-angle-pill ${turned ? 'is-turned' : ''}">${deg}°</span>
          </div>
          <div class="page-tile-canvas rot-thumb-wrap">
            <img src="${thumbs[idx]}" alt="Page ${pNum} preview rotated ${deg} degrees" style="transform: rotate(${deg}deg);">
          </div>
          <div class="rot-btn-row">
            <button type="button" class="rot-mini-btn" data-idx="${idx}" data-delta="270" title="Rotate 90° left (270°)" aria-label="Rotate page ${pNum} 270 degrees">↺ 270°</button>
            <button type="button" class="rot-mini-btn" data-idx="${idx}" data-delta="180" title="Flip 180°" aria-label="Flip page ${pNum} 180 degrees">⇅ 180°</button>
            <button type="button" class="rot-mini-btn" data-idx="${idx}" data-delta="90" title="Rotate 90° right" aria-label="Rotate page ${pNum} 90 degrees">↻ 90°</button>
          </div>
        </div>
      `;
    })
    .join('');

  gridEl.querySelectorAll('[data-delta]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.idx);
      const delta = Number(btn.dataset.delta);
      rotations[idx] = (rotations[idx] + delta) % 360;
      resultBox.classList.add('hidden');
      renderGrid();
    });
  });
}

function applyBulkRotation(delta) {
  const scope = bulkScopeSelect.value;
  for (let i = 0; i < rotations.length; i++) {
    const pNum = i + 1;
    if (scope === 'all' || (scope === 'odd' && pNum % 2 === 1) || (scope === 'even' && pNum % 2 === 0)) {
      rotations[i] = (rotations[i] + delta) % 360;
    }
  }
  resultBox.classList.add('hidden');
  renderGrid();
}

document.getElementById('bulk-cw-btn')?.addEventListener('click', () => applyBulkRotation(90));
document.getElementById('bulk-ccw-btn')?.addEventListener('click', () => applyBulkRotation(270));
document.getElementById('bulk-180-btn')?.addEventListener('click', () => applyBulkRotation(180));
document.getElementById('reset-rot-btn')?.addEventListener('click', () => {
  rotations = rotations.map(() => 0);
  resultBox.classList.add('hidden');
  renderGrid();
});

document.getElementById('change-file-btn')?.addEventListener('click', () => dropzone?.openPicker());
startOverBtn?.addEventListener('click', () => {
  sourceBytes = null;
  thumbs = [];
  rotations = [];
  workspaceEl.classList.add('hidden');
  resultBox.classList.add('hidden');
  progress.hide();
});

downloadAgainBtn?.addEventListener('click', () => {
  if (lastOutBytes) downloadBlob(lastOutBytes, lastOutName, 'application/pdf');
});

saveBtn?.addEventListener('click', async () => {
  if (!sourceBytes) return;
  saveBtn.disabled = true;
  resultBox.classList.add('hidden');
  progress.start('Applying permanent page rotations…');

  try {
    const { degrees } = await ensurePdfLib();
    const doc = await loadPdfLibDocument(sourceBytes);
    doc.setProducer('PorkFolio — The Offline PDF Barn');

    let changed = 0;
    for (let i = 0; i < pageCount; i++) {
      const delta = rotations[i];
      if (delta) {
        const page = doc.getPage(i);
        const existing = page.getRotation().angle || 0;
        page.setRotation(degrees((existing + delta) % 360));
        changed += 1;
      }
      progress.update(15 + Math.round(((i + 1) / pageCount) * 75), `Updating page ${i + 1} of ${pageCount}…`);
    }

    const outBytes = await doc.save();
    let filename = (outputFilenameInput.value || 'porkfolio-rotated.pdf').trim();
    if (!filename.toLowerCase().endsWith('.pdf')) filename += '.pdf';

    lastOutBytes = outBytes;
    lastOutName = filename;

    progress.done(`Done! Saved ${filename}`);
    downloadBlob(outBytes, filename, 'application/pdf');

    resultHeadline.textContent =
      changed > 0
        ? `🎉 Rotated ${changed} page${changed === 1 ? '' : 's'} permanently!`
        : '🎉 Saved your PDF (no pages were rotated).';
    resultMeta.textContent = `${filename} · ${formatBytes(outBytes.byteLength)} · Zero bytes uploaded.`;
    resultBox.classList.remove('hidden');
    showToast(`Downloaded ${filename}!`, 'success');
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  } finally {
    saveBtn.disabled = false;
  }
});

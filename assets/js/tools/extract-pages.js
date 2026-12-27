/**
 * PorkFolio — Extract Specific Pages
 * Select pages visually or by range and export as a new combined PDF or separate PDFs in a ZIP.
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
  downloadZip,
  friendlyPdfError,
} from '../pdf-core.js';

initBarnPage({ slug: 'extract-pages' });

renderSpeechTip(
  '#ext-tip',
  '<strong>Barnaby’s Tip:</strong> Click any page card to toggle it green, or type a shortcut like <code>1, 3-5</code> in the box — both stay automatically in sync!'
);

const workspaceEl = document.getElementById('ext-workspace');
const gridEl = document.getElementById('ext-page-grid');
const countBadge = document.getElementById('ext-count-badge');
const rangeInput = document.getElementById('ext-range-input');
const rangeHint = document.getElementById('ext-range-hint');
const outputFilenameInput = document.getElementById('output-filename');
const extractBtn = document.getElementById('extract-now-btn');
const resultBox = document.getElementById('ext-result');
const resultHeadline = document.getElementById('result-headline');
const resultMeta = document.getElementById('result-meta');
const downloadAgainBtn = document.getElementById('download-again-btn');
const startOverBtn = document.getElementById('start-over-btn');

const progress = createProgressTrough('#ext-progress');

let sourceBytes = null;
let baseName = 'extracted-pages';
let pageCount = 0;
let thumbs = [];
let selectedSet = new Set(); // 1-based page numbers
let exportMode = 'single'; // 'single' | 'zip'
let lastResult = null; // { mode, name, data | entries }

function formatCompactRanges(nums) {
  const sorted = [...nums].sort((a, b) => a - b);
  if (!sorted.length) return '';
  const parts = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i <= sorted.length; i++) {
    const cur = sorted[i];
    if (cur === prev + 1) {
      prev = cur;
    } else {
      parts.push(start === prev ? String(start) : `${start}-${prev}`);
      start = cur;
      prev = cur;
    }
  }
  return parts.join(', ');
}

const dropzone = mountDropzone('#ext-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'scissors',
  title: 'Drop a PDF to pick and extract exact pages',
  subtitle: 'Click thumbnails or type a page range — export as one PDF or separate PDFs in a ZIP.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Sample PDF',
  onFiles: (files) => loadPdf(files[0]),
  onSample: async () => {
    progress.start('Baking a 5-page sample booklet…');
    const sample = await createSamplePdf({
      title: 'Barn Market Catalog',
      pages: 5,
      accentRgb: [0.76, 0.23, 0.17],
      filename: 'barn-market-catalog.pdf',
    });
    progress.hide();
    await loadPdf(sample.file);
    showToast('Loaded 5-page sample PDF! Pages 1, 3, and 5 are pre-picked — click thumbnails or Extract now.', 'success');
  },
});

async function loadPdf(file) {
  if (!file) return;
  resultBox.classList.add('hidden');
  progress.start(`Reading "${file.name}"…`);

  try {
    const bytes = await readFileAsBytes(file);
    const libDoc = await loadPdfLibDocument(bytes);
    pageCount = libDoc.getPageCount();
    thumbs = [];

    const pdfJsDoc = await openPdfJsDocument(bytes);
    for (let p = 1; p <= pageCount; p++) {
      progress.update(10 + Math.round((p / pageCount) * 82), `Rendering page ${p} of ${pageCount}…`);
      const { canvas } = await renderPageToCanvas(pdfJsDoc, p, { maxWidth: 185 });
      thumbs.push(canvas.toDataURL('image/png'));
    }
    await pdfJsDoc.destroy();

    sourceBytes = bytes;
    baseName = file.name.replace(/\.pdf$/i, '') || 'extracted';
    // Pre-select odd pages (or page 1 if single-page) so the button works immediately
    selectedSet = new Set();
    for (let p = 1; p <= pageCount; p++) {
      if (p % 2 === 1) selectedSet.add(p);
    }

    syncFilenameExt();
    syncRangeInputFromSet();
    workspaceEl.classList.remove('hidden');
    progress.hide();
    renderGrid();
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

function syncFilenameExt() {
  const cur = (outputFilenameInput.value || `${baseName}-extracted`).replace(/\.(pdf|zip)$/i, '');
  outputFilenameInput.value = exportMode === 'zip' ? `${cur || baseName}-pages.zip` : `${cur || baseName}-extracted.pdf`;
}

function syncRangeInputFromSet() {
  rangeInput.value = formatCompactRanges(selectedSet);
  rangeHint.textContent = selectedSet.size
    ? `${selectedSet.size} of ${pageCount} page${pageCount === 1 ? '' : 's'} selected.`
    : 'Pick at least 1 page below or type a page range.';
  rangeHint.style.color = '';
}

function renderGrid() {
  countBadge.textContent = `${selectedSet.size} of ${pageCount} selected`;
  extractBtn.disabled = selectedSet.size === 0;

  gridEl.innerHTML = thumbs
    .map((thumb, idx) => {
      const pNum = idx + 1;
      const isSel = selectedSet.has(pNum);
      return `
        <div class="page-tile ext-tile ${isSel ? 'is-selected' : ''}" data-page="${pNum}" role="checkbox" aria-checked="${isSel}" tabindex="0">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span class="mono" style="font-size:0.82rem; font-weight:700;">Page ${pNum}</span>
            <span class="ext-check-pill" aria-hidden="true">${isSel ? '✓' : ''}</span>
          </div>
          <div class="page-tile-canvas">
            <img src="${thumb}" alt="Page ${pNum}" style="width:100%; height:100%; object-fit:contain;">
          </div>
        </div>
      `;
    })
    .join('');

  gridEl.querySelectorAll('.ext-tile').forEach((tile) => {
    const toggle = () => {
      const p = Number(tile.dataset.page);
      if (selectedSet.has(p)) selectedSet.delete(p);
      else selectedSet.add(p);
      resultBox.classList.add('hidden');
      syncRangeInputFromSet();
      renderGrid();
    };
    tile.addEventListener('click', toggle);
    tile.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggle();
      }
    });
  });
}

rangeInput.addEventListener('input', () => {
  if (!pageCount) return;
  const val = rangeInput.value.trim();
  if (!val) {
    selectedSet.clear();
    rangeHint.textContent = 'No pages selected yet.';
    rangeHint.style.color = '';
    renderGrid();
    return;
  }
  try {
    const parsed = parsePageRanges(val, pageCount);
    selectedSet = new Set(parsed);
    rangeHint.textContent = `${selectedSet.size} of ${pageCount} page${pageCount === 1 ? '' : 's'} selected.`;
    rangeHint.style.color = '';
    renderGrid();
  } catch (err) {
    rangeHint.textContent = err.message;
    rangeHint.style.color = 'var(--barn-red-dark)';
  }
});

document.querySelectorAll('input[name="ext-export-mode"]').forEach((radio) => {
  radio.addEventListener('change', () => {
    exportMode = radio.value;
    document.getElementById('opt-single-label').classList.toggle('is-active', exportMode === 'single');
    document.getElementById('opt-zip-label').classList.toggle('is-active', exportMode === 'zip');
    syncFilenameExt();
  });
});

document.getElementById('sel-all-btn')?.addEventListener('click', () => {
  selectedSet = new Set(Array.from({ length: pageCount }, (_, i) => i + 1));
  syncRangeInputFromSet();
  renderGrid();
});
document.getElementById('sel-none-btn')?.addEventListener('click', () => {
  selectedSet.clear();
  syncRangeInputFromSet();
  renderGrid();
});
document.getElementById('sel-odd-btn')?.addEventListener('click', () => {
  selectedSet = new Set(Array.from({ length: pageCount }, (_, i) => i + 1).filter((p) => p % 2 === 1));
  syncRangeInputFromSet();
  renderGrid();
});
document.getElementById('sel-even-btn')?.addEventListener('click', () => {
  selectedSet = new Set(Array.from({ length: pageCount }, (_, i) => i + 1).filter((p) => p % 2 === 0));
  syncRangeInputFromSet();
  renderGrid();
});
document.getElementById('sel-invert-btn')?.addEventListener('click', () => {
  const next = new Set();
  for (let p = 1; p <= pageCount; p++) {
    if (!selectedSet.has(p)) next.add(p);
  }
  selectedSet = next;
  syncRangeInputFromSet();
  renderGrid();
});

document.getElementById('change-file-btn')?.addEventListener('click', () => dropzone?.openPicker());
startOverBtn?.addEventListener('click', () => {
  sourceBytes = null;
  thumbs = [];
  selectedSet.clear();
  workspaceEl.classList.add('hidden');
  resultBox.classList.add('hidden');
  progress.hide();
});

downloadAgainBtn?.addEventListener('click', async () => {
  if (!lastResult) return;
  if (lastResult.mode === 'single') {
    downloadBlob(lastResult.data, lastResult.name, 'application/pdf');
  } else {
    await downloadZip(lastResult.entries, lastResult.name);
  }
});

extractBtn?.addEventListener('click', async () => {
  if (!sourceBytes || !selectedSet.size) return;
  const chosen = [...selectedSet].sort((a, b) => a - b);

  extractBtn.disabled = true;
  resultBox.classList.add('hidden');
  progress.start(`Extracting ${chosen.length} page${chosen.length === 1 ? '' : 's'}…`);

  try {
    const { PDFDocument } = await ensurePdfLib();
    const srcDoc = await loadPdfLibDocument(sourceBytes);

    if (exportMode === 'single') {
      const outDoc = await PDFDocument.create();
      outDoc.setProducer('PorkFolio — The Offline PDF Barn');
      progress.update(45, `Copying ${chosen.length} page${chosen.length === 1 ? '' : 's'} losslessly…`);
      const copied = await outDoc.copyPages(srcDoc, chosen.map((p) => p - 1));
      copied.forEach((pg) => outDoc.addPage(pg));
      const outBytes = await outDoc.save();

      let filename = (outputFilenameInput.value || `${baseName}-extracted.pdf`).trim();
      if (!filename.toLowerCase().endsWith('.pdf')) filename = `${filename.replace(/\.zip$/i, '')}.pdf`;

      lastResult = { mode: 'single', name: filename, data: outBytes };
      progress.done(`Done! Extracted ${chosen.length} pages into ${filename}`);
      downloadBlob(outBytes, filename, 'application/pdf');

      resultHeadline.textContent = `🎉 Extracted ${chosen.length} page${chosen.length === 1 ? '' : 's'} into 1 PDF!`;
      resultMeta.textContent = `${filename} · ${formatBytes(outBytes.byteLength)} · Zero bytes uploaded.`;
      showToast(`Downloaded ${filename}!`, 'success');
    } else {
      const entries = [];
      for (let i = 0; i < chosen.length; i++) {
        const pNum = chosen[i];
        progress.update(12 + Math.round((i / chosen.length) * 76), `Building page ${pNum} (${i + 1} of ${chosen.length})…`);
        const singleDoc = await PDFDocument.create();
        singleDoc.setProducer('PorkFolio — The Offline PDF Barn');
        const [copied] = await singleDoc.copyPages(srcDoc, [pNum - 1]);
        singleDoc.addPage(copied);
        const bytes = await singleDoc.save();
        entries.push({
          name: `${baseName}-page-${String(pNum).padStart(2, '0')}.pdf`,
          data: bytes,
        });
      }
      let zipName = (outputFilenameInput.value || `${baseName}-pages.zip`).trim();
      if (!zipName.toLowerCase().endsWith('.zip')) zipName = `${zipName.replace(/\.pdf$/i, '')}.zip`;

      lastResult = { mode: 'zip', name: zipName, entries };
      progress.update(95, `Packing ${entries.length} PDFs into ${zipName}…`);
      await downloadZip(entries, zipName);
      progress.done(`Done! Packed ${entries.length} single-page PDFs into ${zipName}`);

      const totalBytes = entries.reduce((sum, e) => sum + e.data.byteLength, 0);
      resultHeadline.textContent = `🎉 Extracted ${entries.length} separate PDFs into a ZIP!`;
      resultMeta.textContent = `${zipName} · ${formatBytes(totalBytes)} total · Zero bytes uploaded.`;
      showToast(`Downloaded ${zipName}!`, 'success');
    }

    resultBox.classList.remove('hidden');
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  } finally {
    extractBtn.disabled = selectedSet.size === 0;
  }
});

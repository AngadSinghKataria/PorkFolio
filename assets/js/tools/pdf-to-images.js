/**
 * PorkFolio — Convert PDF to JPG / PNG
 * Renders selected pages via vendored PDF.js at 72/150/200/300 DPI with per-page
 * download buttons and 1-click JSZip bundling.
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
  readFileAsBytes,
  openPdfJsDocument,
  renderPageToCanvas,
  parsePageRanges,
  createSamplePdf,
  downloadBlob,
  downloadZip,
  friendlyPdfError,
} from '../pdf-core.js';

initBarnPage({ slug: 'pdf-to-images' });

renderSpeechTip(
  '#p2i-tip',
  '<strong>Barnaby’s Tip:</strong> Use <strong>PNG @ 150–200 DPI</strong> for crisp text slides and diagrams, or <strong>JPG @ 85%</strong> when you want smaller photo files to share fast.'
);

const workspaceEl = document.getElementById('p2i-workspace');
const loadedTitleEl = document.getElementById('loaded-title');
const selectionBadge = document.getElementById('selection-badge');
const imgFormatSelect = document.getElementById('img-format');
const imgDpiSelect = document.getElementById('img-dpi');
const jpgQualityGroup = document.getElementById('jpg-quality-group');
const jpgQualityInput = document.getElementById('jpg-quality');
const jpgQualityVal = document.getElementById('jpg-quality-val');
const pageRangeInput = document.getElementById('page-range-input');
const applyRangeBtn = document.getElementById('apply-range-btn');
const selectAllBtn = document.getElementById('select-all-btn');
const deselectAllBtn = document.getElementById('deselect-all-btn');
const swapPdfBtn = document.getElementById('swap-pdf-btn');
const convertNowBtn = document.getElementById('convert-now-btn');
const thumbGridEl = document.getElementById('thumb-grid');
const resultsBox = document.getElementById('p2i-results');
const resultHeadline = document.getElementById('result-headline');
const resultMeta = document.getElementById('result-meta');
const exportedGridEl = document.getElementById('exported-grid');
const downloadZipBtn = document.getElementById('download-zip-btn');

const progress = createProgressTrough('#p2i-progress');

let currentBytes = null;
let currentBaseName = 'porkfolio-page';
let totalPages = 0;
let selectedPages = new Set();
/** @type {Array<{ pageNum: number, name: string, blob: Blob, url: string, width: number, height: number, size: number }>} */
let exportedImages = [];

function clearExportedUrls() {
  for (const item of exportedImages) {
    if (item.url) URL.revokeObjectURL(item.url);
  }
  exportedImages = [];
}

function updateSelectionUi() {
  selectionBadge.textContent = `${selectedPages.size} of ${totalPages} selected`;
  convertNowBtn.disabled = selectedPages.size === 0;
  thumbGridEl.querySelectorAll('[data-page-tile]').forEach((tile) => {
    const p = Number(tile.dataset.pageTile);
    const checked = selectedPages.has(p);
    tile.classList.toggle('is-selected', checked);
    const chk = tile.querySelector('input[type="checkbox"]');
    if (chk) chk.checked = checked;
  });
}

const dropzone = mountDropzone('#p2i-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'baler',
  title: 'Drop a PDF to export pages as PNG or JPG',
  subtitle: 'Preview every page, select the ones you want, and export up to 300 DPI.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Sample PDF',
  onFiles: (files) => loadPdf(files[0]),
  onSample: async () => {
    progress.start('Baking a fresh 3-page sample PDF…');
    try {
      const sample = await createSamplePdf({
        title: 'Barn Slide Deck Sample',
        pages: 3,
        accentRgb: [0.76, 0.23, 0.17],
        filename: 'barn-slide-deck.pdf',
      });
      progress.hide();
      await loadPdf(sample.file);
      showToast('Loaded 3-page sample PDF! Click Convert Selected Pages to export PNG/JPG images.', 'success');
    } catch (err) {
      progress.hide();
      showToast(friendlyPdfError(err), 'error');
    }
  },
});

swapPdfBtn?.addEventListener('click', () => dropzone?.openPicker());

imgFormatSelect?.addEventListener('change', () => {
  const isJpg = imgFormatSelect.value === 'jpeg';
  jpgQualityInput.disabled = !isJpg;
  jpgQualityGroup.style.opacity = isJpg ? '1' : '0.48';
});

jpgQualityInput?.addEventListener('input', () => {
  jpgQualityVal.textContent = `${jpgQualityInput.value}%`;
});

async function loadPdf(file) {
  if (!file) return;
  clearExportedUrls();
  resultsBox.classList.add('hidden');
  exportedGridEl.innerHTML = '';
  thumbGridEl.innerHTML = '';
  progress.start(`Opening "${file.name}" and generating thumbnails…`);

  try {
    const bytes = await readFileAsBytes(file);
    const pdfJsDoc = await openPdfJsDocument(bytes);
    currentBytes = bytes;
    currentBaseName = file.name.replace(/\.pdf$/i, '') || 'porkfolio';
    totalPages = pdfJsDoc.numPages;
    selectedPages = new Set(Array.from({ length: totalPages }, (_, i) => i + 1));

    loadedTitleEl.textContent = `${file.name} (${formatBytes(bytes.byteLength)})`;
    pageRangeInput.value = totalPages > 1 ? `1-${totalPages}` : '1';
    workspaceEl.classList.remove('hidden');

    for (let p = 1; p <= totalPages; p++) {
      progress.update(
        Math.round((p / totalPages) * 95),
        `Previewing page ${p} of ${totalPages}…`
      );
      const { canvas } = await renderPageToCanvas(pdfJsDoc, p, { maxWidth: 210 });
      const tile = document.createElement('div');
      tile.className = 'page-tile page-tile-selectable is-selected';
      tile.dataset.pageTile = String(p);
      tile.innerHTML = `
        <div class="page-tile-head">
          <span>Page ${p}</span>
          <input type="checkbox" checked aria-label="Select page ${p}">
        </div>
        <div class="page-tile-canvas"></div>
      `;
      tile.querySelector('.page-tile-canvas').appendChild(canvas);

      tile.addEventListener('click', (e) => {
        if (e.target.tagName === 'INPUT') {
          if (e.target.checked) selectedPages.add(p);
          else selectedPages.delete(p);
        } else {
          if (selectedPages.has(p)) selectedPages.delete(p);
          else selectedPages.add(p);
        }
        updateSelectionUi();
      });
      thumbGridEl.appendChild(tile);
    }

    await pdfJsDoc.destroy();
    updateSelectionUi();
    progress.hide();
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

selectAllBtn?.addEventListener('click', () => {
  selectedPages = new Set(Array.from({ length: totalPages }, (_, i) => i + 1));
  updateSelectionUi();
});

deselectAllBtn?.addEventListener('click', () => {
  selectedPages.clear();
  updateSelectionUi();
});

applyRangeBtn?.addEventListener('click', () => {
  if (!totalPages) return;
  try {
    const parsed = parsePageRanges(pageRangeInput.value, totalPages);
    selectedPages = new Set(parsed);
    updateSelectionUi();
    showToast(`Selected ${parsed.length} page${parsed.length === 1 ? '' : 's'}.`, 'info');
  } catch (err) {
    showToast(err.message, 'error');
  }
});

function canvasToBlob(canvas, mime, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Browser could not encode page image.'));
      },
      mime,
      quality
    );
  });
}

convertNowBtn?.addEventListener('click', async () => {
  if (!currentBytes || selectedPages.size === 0) return;

  const format = imgFormatSelect.value === 'jpeg' ? 'jpeg' : 'png';
  const ext = format === 'jpeg' ? 'jpg' : 'png';
  const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
  const dpi = Number(imgDpiSelect.value) || 150;
  const quality = (Number(jpgQualityInput.value) || 88) / 100;
  const scale = dpi / 72;

  const pagesToRender = Array.from(selectedPages).sort((a, b) => a - b);

  convertNowBtn.disabled = true;
  clearExportedUrls();
  exportedGridEl.innerHTML = '';
  resultsBox.classList.add('hidden');
  progress.start(`Rendering ${pagesToRender.length} page${pagesToRender.length > 1 ? 's' : ''} at ${dpi} DPI…`);

  try {
    const pdfJsDoc = await openPdfJsDocument(currentBytes);
    try {
      for (let i = 0; i < pagesToRender.length; i++) {
        const pageNum = pagesToRender[i];
        progress.update(
          Math.round(((i + 0.5) / pagesToRender.length) * 92),
          `Rendering page ${pageNum} (${i + 1} of ${pagesToRender.length}) as ${ext.toUpperCase()}…`
        );
        const { canvas } = await renderPageToCanvas(pdfJsDoc, pageNum, { scale });
        const blob = await canvasToBlob(canvas, mime, format === 'jpeg' ? quality : undefined);
        const url = URL.createObjectURL(blob);
        const pad = String(pageNum).padStart(String(totalPages).length, '0');
        const name = `${currentBaseName}-page-${pad}.${ext}`;

        exportedImages.push({
          pageNum,
          name,
          blob,
          url,
          width: canvas.width,
          height: canvas.height,
          size: blob.size,
        });
      }
    } finally {
      await pdfJsDoc.destroy();
    }

    const totalOutSize = exportedImages.reduce((s, x) => s + x.size, 0);
    resultHeadline.textContent = `🎉 Converted ${exportedImages.length} page${exportedImages.length > 1 ? 's' : ''} to ${ext.toUpperCase()} (${dpi} DPI)!`;
    resultMeta.textContent = `Combined image size: ${formatBytes(totalOutSize)} · Click any image below or grab everything in one ZIP.`;

    exportedGridEl.innerHTML = exportedImages
      .map(
        (img, idx) => `
        <div class="exported-card">
          <img src="${img.url}" alt="Converted page ${img.pageNum}">
          <div>
            <strong style="font-size:0.9rem; display:block;">Page ${img.pageNum} (${ext.toUpperCase()})</strong>
            <span class="exported-meta">${img.width}×${img.height}px · ${formatBytes(img.size)}</span>
          </div>
          <button type="button" class="btn btn-sm btn-paper" data-dl-idx="${idx}">⬇️ Download Page ${img.pageNum}</button>
        </div>
      `
      )
      .join('');

    exportedGridEl.querySelectorAll('[data-dl-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = exportedImages[Number(btn.dataset.dlIdx)];
        if (item) downloadBlob(item.blob, item.name, mime);
      });
    });

    progress.done(`Ready! ${exportedImages.length} ${ext.toUpperCase()} image${exportedImages.length > 1 ? 's' : ''} generated.`);
    resultsBox.classList.remove('hidden');
    showToast(`Converted ${exportedImages.length} page${exportedImages.length > 1 ? 's' : ''} to ${ext.toUpperCase()}!`, 'success');
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  } finally {
    convertNowBtn.disabled = selectedPages.size === 0;
  }
});

downloadZipBtn?.addEventListener('click', async () => {
  if (!exportedImages.length) return;
  downloadZipBtn.disabled = true;
  try {
    const entries = [];
    for (const img of exportedImages) {
      const buf = new Uint8Array(await img.blob.arrayBuffer());
      entries.push({ name: img.name, data: buf });
    }
    const zipName = `${currentBaseName}-images.zip`;
    await downloadZip(entries, zipName);
    showToast(`Downloaded ${zipName} with ${entries.length} image${entries.length > 1 ? 's' : ''}!`, 'success');
  } catch (err) {
    showToast(err?.message || 'Could not build ZIP archive.', 'error');
  } finally {
    downloadZipBtn.disabled = false;
  }
});

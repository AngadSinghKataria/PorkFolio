/**
 * PorkFolio — Flatten PDF Layers
 * Supports Vector Form Flatten (pdf-lib form.flatten()) AND Full Raster Flatten
 * (bake all annotations, stamps, signatures, and layers into static uneditable pages).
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

initBarnPage({ slug: 'flatten-pdf' });

renderSpeechTip(
  '#flat-tip',
  '<strong>Barnaby’s Tip:</strong> Sending a signed contract or filled permit to a picky government portal? Pick <strong>Full Raster Flatten (200 DPI)</strong> so stamps, signatures, and checkboxes look identical on every screen and printer!'
);

const workspaceEl = document.getElementById('flat-workspace');
const loadedThumbEl = document.getElementById('loaded-thumb');
const loadedNameEl = document.getElementById('loaded-name');
const loadedMetaEl = document.getElementById('loaded-meta');
const detectedFieldsList = document.getElementById('detected-fields-list');
const statPagesEl = document.getElementById('stat-pages');
const statFieldsEl = document.getElementById('stat-fields');
const statAnnotsEl = document.getElementById('stat-annots');
const statSizeEl = document.getElementById('stat-size');
const rasterOptionsEl = document.getElementById('raster-options');
const rasterDpiSelect = document.getElementById('raster-dpi');
const rasterQualityInput = document.getElementById('raster-quality');
const rasterQualityVal = document.getElementById('raster-quality-val');
const outputFilenameInput = document.getElementById('output-filename');
const flattenNowBtn = document.getElementById('flatten-now-btn');
const resultBox = document.getElementById('flat-result');
const resultHeadline = document.getElementById('result-headline');
const resultMeta = document.getElementById('result-meta');
const downloadAgainBtn = document.getElementById('download-again-btn');
const startOverBtn = document.getElementById('start-over-btn');
const swapPdfBtn = document.getElementById('swap-pdf-btn');

const progress = createProgressTrough('#flat-progress');

let currentFile = null; // { name, bytes, pageCount, fieldCount, annotCount }
let selectedMode = 'vector';
let lastOutBytes = null;
let lastOutName = 'porkfolio-flattened.pdf';

const dropzone = mountDropzone('#flat-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'baler',
  title: 'Drop a fillable or annotated PDF to flatten',
  subtitle: 'Lock AcroForm fields in Vector mode or bake every stamp & signature in Raster mode.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Sample Form PDF',
  onFiles: (files) => loadPdf(files[0]),
  onSample: async () => {
    progress.start('Baking a 2-page interactive barn permit form…');
    try {
      const sample = await createSamplePdf({
        title: 'Barn Permit Application Form',
        pages: 2,
        accentRgb: [0.76, 0.23, 0.17],
        includeForm: true,
        filename: 'barn-permit-form.pdf',
      });
      progress.hide();
      await loadPdf(sample.file);
      showToast('Loaded sample PDF with live interactive form fields! Click Flatten PDF Now to lock them.', 'success');
    } catch (err) {
      progress.hide();
      showToast(friendlyPdfError(err), 'error');
    }
  },
});

swapPdfBtn?.addEventListener('click', () => dropzone?.openPicker());

document.querySelectorAll('[data-flat-mode]').forEach((card) => {
  card.addEventListener('click', () => {
    selectedMode = card.dataset.flatMode;
    document.querySelectorAll('[data-flat-mode]').forEach((c) => {
      const active = c.dataset.flatMode === selectedMode;
      c.classList.toggle('is-selected', active);
      const radio = c.querySelector('input[type="radio"]');
      if (radio) radio.checked = active;
    });
    rasterOptionsEl.classList.toggle('hidden', selectedMode !== 'raster');
  });
});

rasterQualityInput?.addEventListener('input', () => {
  rasterQualityVal.textContent = `${rasterQualityInput.value}%`;
});

async function loadPdf(file) {
  if (!file) return;
  resultBox.classList.add('hidden');
  progress.start(`Inspecting form fields & annotations in "${file.name}"…`);

  try {
    const bytes = await readFileAsBytes(file);
    const pdfDoc = await loadPdfLibDocument(bytes);
    const pageCount = pdfDoc.getPageCount();

    let fields = [];
    try {
      const form = pdfDoc.getForm();
      fields = form.getFields();
    } catch {
      fields = [];
    }

    let annotCount = 0;
    let thumbUrl = null;
    try {
      const pdfJsDoc = await openPdfJsDocument(bytes);
      for (let p = 1; p <= pdfJsDoc.numPages; p++) {
        const page = await pdfJsDoc.getPage(p);
        const annots = await page.getAnnotations();
        annotCount += annots.length;
      }
      const { canvas } = await renderPageToCanvas(pdfJsDoc, 1, { maxWidth: 148 });
      thumbUrl = canvas.toDataURL('image/png');
      await pdfJsDoc.destroy();
    } catch {
      thumbUrl = null;
    }

    currentFile = {
      name: file.name,
      bytes,
      pageCount,
      fieldCount: fields.length,
      annotCount,
    };

    loadedNameEl.textContent = file.name;
    loadedMetaEl.innerHTML = `<span>📄 ${pageCount} page${pageCount === 1 ? '' : 's'}</span><span>📦 ${formatBytes(bytes.byteLength)}</span>`;
    loadedThumbEl.innerHTML = thumbUrl
      ? `<img src="${thumbUrl}" alt="Page 1 preview of ${escapeHtml(file.name)}">`
      : `<span class="mono" style="font-size:0.75rem;">PDF</span>`;

    statPagesEl.textContent = String(pageCount);
    statFieldsEl.textContent = String(fields.length);
    statAnnotsEl.textContent = String(annotCount);
    statSizeEl.textContent = formatBytes(bytes.byteLength);

    if (fields.length > 0) {
      const shown = fields.slice(0, 8);
      detectedFieldsList.innerHTML =
        shown.map((f) => `<span class="field-pill">📝 ${escapeHtml(f.getName())}</span>`).join('') +
        (fields.length > 8 ? `<span class="field-pill">+${fields.length - 8} more</span>` : '');
    } else if (annotCount > 0) {
      detectedFieldsList.innerHTML = `<span class="field-pill">📌 ${annotCount} annotation${annotCount === 1 ? '' : 's'} detected — Full Raster Flatten recommended</span>`;
    } else {
      detectedFieldsList.innerHTML = `<span class="field-pill">No AcroForm fields detected — Raster Flatten still bakes all layers cleanly</span>`;
    }

    const base = file.name.replace(/\.pdf$/i, '') || 'porkfolio';
    outputFilenameInput.value = `${base}-flattened.pdf`;

    workspaceEl.classList.remove('hidden');
    progress.hide();
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

function dataUrlToBytes(dataUrl) {
  const base64 = dataUrl.split(',')[1];
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

flattenNowBtn?.addEventListener('click', async () => {
  if (!currentFile) return;

  flattenNowBtn.disabled = true;
  resultBox.classList.add('hidden');
  progress.start(
    selectedMode === 'vector'
      ? 'Flattening interactive AcroForm fields (Vector)…'
      : 'Baking all layers, stamps & annotations (Full Raster)…'
  );

  try {
    let outBytes;
    let modeSummary = '';

    if (selectedMode === 'vector') {
      progress.update(35, 'Baking AcroForm appearances into vector page streams…');
      const pdfDoc = await loadPdfLibDocument(currentFile.bytes);
      try {
        const form = pdfDoc.getForm();
        if (form.getFields().length > 0) {
          form.flatten();
        }
      } catch {
        // Document had no AcroForm dictionary; still resave cleanly
      }
      progress.update(80, 'Saving locked vector PDF…');
      outBytes = await pdfDoc.save({ useObjectStreams: true });
      modeSummary = 'Vector Form Flatten';
    } else {
      const { PDFDocument } = await ensurePdfLib();
      const dpi = Number(rasterDpiSelect.value) || 150;
      const quality = (Number(rasterQualityInput.value) || 90) / 100;
      const scale = dpi / 72;

      const pdfJsDoc = await openPdfJsDocument(currentFile.bytes);
      const outDoc = await PDFDocument.create();
      outDoc.setProducer('PorkFolio — The Offline PDF Barn');

      try {
        for (let p = 1; p <= pdfJsDoc.numPages; p++) {
          progress.update(
            10 + Math.round(((p - 1) / pdfJsDoc.numPages) * 82),
            `Baking page ${p} of ${pdfJsDoc.numPages} at ${dpi} DPI…`
          );
          const page = await pdfJsDoc.getPage(p);
          const baseVp = page.getViewport({ scale: 1 });
          const { canvas } = await renderPageToCanvas(pdfJsDoc, p, { scale });
          const jpgBytes = dataUrlToBytes(canvas.toDataURL('image/jpeg', quality));
          const embedded = await outDoc.embedJpg(jpgBytes);
          const newPage = outDoc.addPage([baseVp.width, baseVp.height]);
          newPage.drawImage(embedded, {
            x: 0,
            y: 0,
            width: baseVp.width,
            height: baseVp.height,
          });
        }
      } finally {
        await pdfJsDoc.destroy();
      }

      progress.update(95, 'Packing static rasterized pages…');
      outBytes = await outDoc.save({ useObjectStreams: true });
      modeSummary = `Full Raster Flatten (${dpi} DPI)`;
    }

    // Verify 0 remaining interactive form fields
    let remainingFields = 0;
    try {
      const verifyDoc = await loadPdfLibDocument(outBytes);
      remainingFields = verifyDoc.getForm().getFields().length;
    } catch {
      remainingFields = 0;
    }

    let filename = (outputFilenameInput.value || 'porkfolio-flattened.pdf').trim();
    if (!filename.toLowerCase().endsWith('.pdf')) filename += '.pdf';

    lastOutBytes = outBytes;
    lastOutName = filename;

    progress.done(`Flattened! Verified ${remainingFields} editable form fields remaining.`);
    downloadBlob(outBytes, filename, 'application/pdf');

    resultHeadline.textContent = `🎉 Flattened cleanly with ${modeSummary}!`;
    resultMeta.textContent = `${filename} · ${formatBytes(outBytes.byteLength)} · Form fields before: ${currentFile.fieldCount} → after: ${remainingFields}.`;
    resultBox.classList.remove('hidden');
    showToast(`Downloaded ${filename} (${remainingFields} editable fields remaining)!`, 'success');
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  } finally {
    flattenNowBtn.disabled = false;
  }
});

downloadAgainBtn?.addEventListener('click', () => {
  if (lastOutBytes) downloadBlob(lastOutBytes, lastOutName, 'application/pdf');
});

startOverBtn?.addEventListener('click', () => {
  currentFile = null;
  lastOutBytes = null;
  workspaceEl.classList.add('hidden');
  resultBox.classList.add('hidden');
  progress.hide();
});

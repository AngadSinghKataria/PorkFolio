/**
 * PorkFolio — Convert Color PDF to Grayscale
 * True Rec.709 canvas luminance conversion with live contrast/brightness tuning,
 * side-by-side color vs grayscale page preview, and pdf-lib rebuild.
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

initBarnPage({ slug: 'grayscale-pdf' });

renderSpeechTip(
  '#gs-tip',
  '<strong>Barnaby’s Tip:</strong> Try the <strong>Crisp Print (Ink Saver)</strong> preset — a little extra brightness washes out pale tinted backgrounds so your printer uses way less toner!'
);

const workspaceEl = document.getElementById('gs-workspace');
const loadedTitleEl = document.getElementById('loaded-title');
const pageIndicatorEl = document.getElementById('page-indicator');
const prevPageBtn = document.getElementById('prev-page-btn');
const nextPageBtn = document.getElementById('next-page-btn');
const swapPdfBtn = document.getElementById('swap-pdf-btn');
const colorCanvas = document.getElementById('preview-color-canvas');
const grayCanvas = document.getElementById('preview-gray-canvas');
const contrastSlider = document.getElementById('contrast-slider');
const contrastValEl = document.getElementById('contrast-val');
const brightnessSlider = document.getElementById('brightness-slider');
const brightnessValEl = document.getElementById('brightness-val');
const dpiSelect = document.getElementById('dpi-select');
const qualitySlider = document.getElementById('quality-slider');
const qualityValEl = document.getElementById('quality-val');
const outputFilenameInput = document.getElementById('output-filename');
const convertNowBtn = document.getElementById('convert-now-btn');
const resultBox = document.getElementById('gs-result');
const resultHeadline = document.getElementById('result-headline');
const resultMeta = document.getElementById('result-meta');
const downloadAgainBtn = document.getElementById('download-again-btn');

const progress = createProgressTrough('#gs-progress');

let currentBytes = null;
let pdfJsDoc = null;
let totalPages = 0;
let previewPageNum = 1;
let lastOutBytes = null;
let lastOutName = 'porkfolio-grayscale.pdf';

/**
 * Apply Rec.709 grayscale luminance + contrast & brightness curve from srcCanvas -> dstCanvas.
 */
function renderGrayscaleFilter(srcCanvas, dstCanvas, contrastPct, brightnessPct) {
  dstCanvas.width = srcCanvas.width;
  dstCanvas.height = srcCanvas.height;

  const srcCtx = srcCanvas.getContext('2d');
  const dstCtx = dstCanvas.getContext('2d', { alpha: false });
  const imgData = srcCtx.getImageData(0, 0, srcCanvas.width, srcCanvas.height);
  const d = imgData.data;

  // Map contrast (-30..60) -> factor, brightness (-30..30) -> additive offset
  const cVal = (contrastPct / 100) * 128;
  const contrastFactor = (259 * (cVal + 255)) / (255 * (259 - cVal));
  const brightOffset = (brightnessPct / 100) * 255 * 0.45;

  for (let i = 0; i < d.length; i += 4) {
    let lum = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    lum = contrastFactor * (lum - 128) + 128 + brightOffset;
    if (lum < 0) lum = 0;
    else if (lum > 255) lum = 255;
    const v = Math.round(lum);
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
  }

  dstCtx.putImageData(imgData, 0, 0);
}

async function createColorfulSamplePdf() {
  const { PDFDocument, StandardFonts, rgb } = await ensurePdfLib();
  const doc = await PDFDocument.create();
  doc.setTitle('PorkFolio Color Chart & Poster Sample');
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontReg = await doc.embedFont(StandardFonts.Helvetica);

  for (let p = 1; p <= 2; p++) {
    const page = doc.addPage([595.28, 841.89]);
    const { width, height } = page.getSize();

    // Rich crimson header
    page.drawRectangle({ x: 36, y: height - 115, width: width - 72, height: 80, color: rgb(0.76, 0.23, 0.17) });
    page.drawText(`Colorful Barn Harvest Report — Page ${p}`, {
      x: 54,
      y: height - 68,
      size: 20,
      font: fontBold,
      color: rgb(1, 1, 1),
    });
    page.drawText('Full-color charts & banners ideal for testing ink-saving grayscale conversion', {
      x: 54,
      y: height - 94,
      size: 10.5,
      font: fontReg,
      color: rgb(1, 0.94, 0.75),
    });

    // Colorful bar chart
    const bars = [
      { label: 'Apples', h: 165, color: rgb(0.84, 0.25, 0.2) },
      { label: 'Hay', h: 210, color: rgb(0.9, 0.66, 0.2) },
      { label: 'Clover', h: 140, color: rgb(0.23, 0.49, 0.27) },
      { label: 'Berries', h: 190, color: rgb(0.22, 0.42, 0.72) },
      { label: 'Peaches', h: 125, color: rgb(0.92, 0.51, 0.62) },
    ];
    bars.forEach((bar, idx) => {
      const bx = 66 + idx * 96;
      page.drawRectangle({ x: bx, y: height - 420, width: 62, height: bar.h, color: bar.color });
      page.drawText(bar.label, { x: bx + 8, y: height - 442, size: 11, font: fontBold, color: rgb(0.2, 0.15, 0.12) });
    });

    // Pastel callout box
    page.drawRectangle({
      x: 48,
      y: height - 560,
      width: width - 96,
      height: 82,
      color: rgb(0.91, 0.96, 0.91),
      borderColor: rgb(0.23, 0.49, 0.27),
      borderWidth: 2.5,
    });
    page.drawText('Notice how contrast & brightness keep colored chart bars distinct in monochrome!', {
      x: 68,
      y: height - 515,
      size: 11.5,
      font: fontBold,
      color: rgb(0.14, 0.34, 0.18),
    });
    page.drawText('Compare original color (left) with true Rec.709 grayscale (right) above.', {
      x: 68,
      y: height - 538,
      size: 10.5,
      font: fontReg,
      color: rgb(0.25, 0.2, 0.18),
    });
  }

  const bytes = await doc.save();
  return new File([bytes], 'porkfolio-colorful-report.pdf', { type: 'application/pdf' });
}

const dropzone = mountDropzone('#gs-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'baler',
  title: 'Drop a color PDF to convert to crisp grayscale',
  subtitle: 'Live side-by-side color vs black-and-white preview with contrast & brightness controls.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Colorful Sample PDF',
  onFiles: (files) => loadPdf(files[0]),
  onSample: async () => {
    progress.start('Painting a colorful 2-page sample chart PDF…');
    try {
      const sampleFile = await createColorfulSamplePdf();
      progress.hide();
      await loadPdf(sampleFile);
      showToast('Loaded colorful sample PDF! Compare color vs grayscale and click Convert to Grayscale PDF.', 'success');
    } catch (err) {
      progress.hide();
      showToast(friendlyPdfError(err), 'error');
    }
  },
});

swapPdfBtn?.addEventListener('click', () => dropzone?.openPicker());

function updateSliderLabels() {
  const c = Number(contrastSlider.value);
  const b = Number(brightnessSlider.value);
  contrastValEl.textContent = `${c >= 0 ? '+' : ''}${c}%`;
  brightnessValEl.textContent = `${b >= 0 ? '+' : ''}${b}%`;
  qualityValEl.textContent = `${qualitySlider.value}%`;
}
updateSliderLabels();

function refreshLiveGrayPreview() {
  if (!colorCanvas.width || !colorCanvas.height) return;
  renderGrayscaleFilter(
    colorCanvas,
    grayCanvas,
    Number(contrastSlider.value) || 0,
    Number(brightnessSlider.value) || 0
  );
}

async function renderPreviewPage(pageNum) {
  if (!pdfJsDoc) return;
  previewPageNum = Math.max(1, Math.min(totalPages, pageNum));
  pageIndicatorEl.textContent = `Page ${previewPageNum} of ${totalPages}`;
  prevPageBtn.disabled = previewPageNum <= 1;
  nextPageBtn.disabled = previewPageNum >= totalPages;

  await renderPageToCanvas(pdfJsDoc, previewPageNum, { maxWidth: 420, canvas: colorCanvas });
  refreshLiveGrayPreview();
}

async function loadPdf(file) {
  if (!file) return;
  resultBox.classList.add('hidden');
  progress.start(`Opening "${file.name}" for live color vs grayscale preview…`);

  try {
    if (pdfJsDoc) {
      await pdfJsDoc.destroy();
      pdfJsDoc = null;
    }
    const bytes = await readFileAsBytes(file);
    pdfJsDoc = await openPdfJsDocument(bytes);
    currentBytes = bytes;
    totalPages = pdfJsDoc.numPages;

    loadedTitleEl.textContent = `${file.name} (${formatBytes(bytes.byteLength)})`;
    const base = file.name.replace(/\.pdf$/i, '') || 'porkfolio';
    outputFilenameInput.value = `${base}-grayscale.pdf`;

    workspaceEl.classList.remove('hidden');
    await renderPreviewPage(1);
    progress.hide();
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

prevPageBtn?.addEventListener('click', () => renderPreviewPage(previewPageNum - 1));
nextPageBtn?.addEventListener('click', () => renderPreviewPage(previewPageNum + 1));

contrastSlider?.addEventListener('input', () => {
  updateSliderLabels();
  refreshLiveGrayPreview();
});
brightnessSlider?.addEventListener('input', () => {
  updateSliderLabels();
  refreshLiveGrayPreview();
});
qualitySlider?.addEventListener('input', updateSliderLabels);

document.querySelectorAll('[data-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const p = btn.dataset.preset;
    if (p === 'natural') {
      contrastSlider.value = '0';
      brightnessSlider.value = '0';
    } else if (p === 'crisp') {
      contrastSlider.value = '16';
      brightnessSlider.value = '8';
    } else if (p === 'photocopy') {
      contrastSlider.value = '44';
      brightnessSlider.value = '12';
    }
    updateSliderLabels();
    refreshLiveGrayPreview();
  });
});

function dataUrlToBytes(dataUrl) {
  const base64 = dataUrl.split(',')[1];
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

convertNowBtn?.addEventListener('click', async () => {
  if (!currentBytes) return;

  convertNowBtn.disabled = true;
  resultBox.classList.add('hidden');
  const dpi = Number(dpiSelect.value) || 150;
  const quality = (Number(qualitySlider.value) || 84) / 100;
  const contrast = Number(contrastSlider.value) || 0;
  const brightness = Number(brightnessSlider.value) || 0;
  const scale = dpi / 72;

  progress.start(`Converting ${totalPages} page${totalPages > 1 ? 's' : ''} to true grayscale at ${dpi} DPI…`);

  try {
    const { PDFDocument } = await ensurePdfLib();
    const outDoc = await PDFDocument.create();
    outDoc.setProducer('PorkFolio — The Offline PDF Barn');

    const workDoc = await openPdfJsDocument(currentBytes);
    const scratchGray = document.createElement('canvas');

    try {
      for (let p = 1; p <= workDoc.numPages; p++) {
        progress.update(
          10 + Math.round(((p - 1) / workDoc.numPages) * 82),
          `Converting page ${p} of ${workDoc.numPages} to monochrome…`
        );
        const page = await workDoc.getPage(p);
        const baseVp = page.getViewport({ scale: 1 });
        const { canvas: colorPageCanvas } = await renderPageToCanvas(workDoc, p, { scale });

        renderGrayscaleFilter(colorPageCanvas, scratchGray, contrast, brightness);

        const jpgBytes = dataUrlToBytes(scratchGray.toDataURL('image/jpeg', quality));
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
      await workDoc.destroy();
    }

    progress.update(95, 'Saving monochrome PDF…');
    const outBytes = await outDoc.save({ useObjectStreams: true });

    let filename = (outputFilenameInput.value || 'porkfolio-grayscale.pdf').trim();
    if (!filename.toLowerCase().endsWith('.pdf')) filename += '.pdf';

    lastOutBytes = outBytes;
    lastOutName = filename;

    progress.done(`Done! Saved ${filename} (${formatBytes(outBytes.byteLength)})`);
    downloadBlob(outBytes, filename, 'application/pdf');

    resultHeadline.textContent = `🎉 Converted ${totalPages} page${totalPages > 1 ? 's' : ''} to crisp grayscale!`;
    resultMeta.textContent = `${filename} · Original: ${formatBytes(currentBytes.byteLength)} → Grayscale: ${formatBytes(outBytes.byteLength)} (${dpi} DPI).`;
    resultBox.classList.remove('hidden');
    showToast(`Downloaded ${filename}!`, 'success');
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  } finally {
    convertNowBtn.disabled = false;
  }
});

downloadAgainBtn?.addEventListener('click', () => {
  if (lastOutBytes) downloadBlob(lastOutBytes, lastOutName, 'application/pdf');
});

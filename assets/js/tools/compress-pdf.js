/**
 * PorkFolio — Compress PDF Size
 * Supports Smart Lossless (pdf-lib object streams + metadata cleanup) AND
 * Balanced / Strong / Custom DPI + JPEG quality re-encoding with optional grayscale.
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

initBarnPage({ slug: 'compress-pdf' });

renderSpeechTip(
  '#compress-tip',
  '<strong>Barnaby’s Tip:</strong> Start with <strong>Smart Lossless</strong> if you want 100% selectable text, or pick <strong>Balanced (150 DPI)</strong> for scanned PDFs and image-rich brochures — you can re-run different modes without re-uploading!'
);

const workspaceEl = document.getElementById('compress-workspace');
const loadedThumbEl = document.getElementById('loaded-thumb');
const loadedNameEl = document.getElementById('loaded-name');
const loadedMetaEl = document.getElementById('loaded-meta');
const customControlsEl = document.getElementById('custom-controls');
const customDpiInput = document.getElementById('custom-dpi');
const customDpiVal = document.getElementById('custom-dpi-val');
const customQualityInput = document.getElementById('custom-quality');
const customQualityVal = document.getElementById('custom-quality-val');
const stripMetadataChk = document.getElementById('strip-metadata-chk');
const grayscaleChk = document.getElementById('grayscale-chk');
const grayscaleWrap = document.getElementById('grayscale-wrap');
const outputFilenameInput = document.getElementById('output-filename');
const compressNowBtn = document.getElementById('compress-now-btn');
const resultBox = document.getElementById('compress-result');
const resultHeadline = document.getElementById('result-headline');
const resultSavingsPill = document.getElementById('result-savings-pill');
const statBefore = document.getElementById('stat-before');
const statAfter = document.getElementById('stat-after');
const statSaved = document.getElementById('stat-saved');
const statMode = document.getElementById('stat-mode');
const resultNote = document.getElementById('result-note');
const downloadAgainBtn = document.getElementById('download-again-btn');
const startOverBtn = document.getElementById('start-over-btn');
const changeFileBtn = document.getElementById('change-file-btn');

const progress = createProgressTrough('#compress-progress');

let currentFile = null; // { name, bytes, pageCount }
let selectedMode = 'balanced';
let lastOutputBytes = null;
let lastOutputName = 'porkfolio-compressed.pdf';

/**
 * Create an illustrated sample PDF with embedded high-resolution canvas artwork
 * so compression modes show authentic, unmistakable byte savings.
 */
async function createRichSamplePdf() {
  const { PDFDocument, StandardFonts, rgb } = await ensurePdfLib();
  const doc = await PDFDocument.create();
  doc.setTitle('PorkFolio Illustrated Barn Catalog (Uncompressed Sample)');
  doc.setAuthor('Barnaby the Pig — PorkFolio');
  doc.setSubject('High-resolution farm brochure for offline PDF compression testing');
  doc.setKeywords(['porkfolio', 'sample', 'compression', 'brochure', 'offline']);
  doc.setCreator('PorkFolio Sample Generator');

  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontReg = await doc.embedFont(StandardFonts.Helvetica);

  const palettes = [
    ['#C23B2B', '#F4C44E', '#3A7D44', 'Spring Harvest Field Guide'],
    ['#2E6B8A', '#F6B4C4', '#E6A832', 'Red Barn Equipment Spec'],
    ['#5E3A87', '#64A46B', '#DF5A43', 'Pasture Market Almanac'],
  ];

  for (let i = 0; i < palettes.length; i++) {
    const [c1, c2, c3, subtitle] = palettes[i];
    const page = doc.addPage([595.28, 841.89]);
    const { width, height } = page.getSize();

    // Generate a detailed full-color PNG banner image (naturally bulky in PNG)
    const artCanvas = document.createElement('canvas');
    artCanvas.width = 960;
    artCanvas.height = 540;
    const ctx = artCanvas.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, artCanvas.width, artCanvas.height);
    grad.addColorStop(0, c1);
    grad.addColorStop(0.55, c2);
    grad.addColorStop(1, c3);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, artCanvas.width, artCanvas.height);

    // Subtle organic grain & geometric farm stripes so PNG size is realistically large
    for (let k = 0; k < 280; k++) {
      ctx.fillStyle = `rgba(255,255,255,${(k % 7) * 0.03 + 0.04})`;
      const rx = (k * 97 + i * 53) % artCanvas.width;
      const ry = (k * 61 + i * 31) % artCanvas.height;
      ctx.beginPath();
      ctx.arc(rx, ry, 8 + (k % 28), 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp barn silhouette
    ctx.fillStyle = '#3B2820';
    ctx.fillRect(90, 260, 260, 200);
    ctx.beginPath();
    ctx.moveTo(60, 265);
    ctx.lineTo(220, 130);
    ctx.lineTo(380, 265);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#FFFDF8';
    ctx.font = 'bold 42px sans-serif';
    ctx.fillText(`Page ${i + 1}: ${subtitle}`, 410, 230);
    ctx.font = '24px sans-serif';
    ctx.fillText('High-res embedded PNG artwork', 410, 285);
    ctx.fillText('Ideal for testing DPI & JPEG savings', 410, 325);

    const pngDataUrl = artCanvas.toDataURL('image/png');
    const pngBytes = dataUrlToUint8Array(pngDataUrl);
    const pngImage = await doc.embedPng(pngBytes);

    page.drawRectangle({ x: 36, y: height - 96, width: width - 72, height: 60, color: rgb(0.76, 0.23, 0.17) });
    page.drawText('PorkFolio Illustrated Barn Brochure', {
      x: 52,
      y: height - 62,
      size: 20,
      font: fontBold,
      color: rgb(1, 1, 1),
    });
    page.drawText(`${subtitle}  |  Page ${i + 1} of 3`, {
      x: 52,
      y: height - 82,
      size: 10.5,
      font: fontReg,
      color: rgb(0.99, 0.94, 0.84),
    });

    const imgW = width - 72;
    const imgH = (imgW * 540) / 960;
    page.drawImage(pngImage, { x: 36, y: height - 116 - imgH, width: imgW, height: imgH });

    const lines = [
      'This sample PDF contains full-resolution embedded PNG artwork plus crisp vector text.',
      'Try Smart Lossless to optimize object streams while keeping text selectable, or try',
      'Balanced (150 DPI) and Strong (105 DPI) to see dramatic size reductions offline.',
    ];
    lines.forEach((line, idx) => {
      page.drawText(line, {
        x: 42,
        y: height - 150 - imgH - idx * 22,
        size: 11.5,
        font: fontReg,
        color: rgb(0.23, 0.16, 0.12),
      });
    });
  }

  // Save without object streams initially so even Smart Lossless has room to optimize
  const bytes = await doc.save({ useObjectStreams: false });
  return new File([bytes], 'porkfolio-illustrated-brochure.pdf', { type: 'application/pdf' });
}

function dataUrlToUint8Array(dataUrl) {
  const base64 = dataUrl.split(',')[1];
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function applyCanvasGrayscale(canvas) {
  const ctx = canvas.getContext('2d');
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]);
    d[i] = lum;
    d[i + 1] = lum;
    d[i + 2] = lum;
  }
  ctx.putImageData(imgData, 0, 0);
}

const dropzone = mountDropzone('#compress-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'baler',
  title: 'Drop a PDF into the hay baler',
  subtitle: 'Shrink file size locally using lossless optimization or custom DPI re-encoding.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Sample PDF',
  onFiles: (files) => loadPdf(files[0]),
  onSample: async () => {
    progress.start('Baking a colorful 3-page sample brochure…');
    try {
      const sampleFile = await createRichSamplePdf();
      progress.hide();
      await loadPdf(sampleFile);
      showToast('Loaded illustrated sample PDF! Pick a mode and click Compress PDF Now.', 'success');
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
  progress.start(`Inspecting "${file.name}"…`);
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

    const baseName = file.name.replace(/\.pdf$/i, '');
    outputFilenameInput.value = `${baseName}-compressed.pdf`;

    workspaceEl.classList.remove('hidden');
    progress.hide();
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

// Mode card selection
document.querySelectorAll('[data-mode-card]').forEach((card) => {
  card.addEventListener('click', () => {
    const mode = card.dataset.modeCard;
    selectedMode = mode;
    document.querySelectorAll('[data-mode-card]').forEach((c) => {
      const active = c.dataset.modeCard === mode;
      c.classList.toggle('is-selected', active);
      const radio = c.querySelector('input[type="radio"]');
      if (radio) radio.checked = active;
    });
    customControlsEl.classList.toggle('hidden', mode !== 'custom');
    grayscaleWrap.style.opacity = mode === 'lossless' ? '0.48' : '1';
    grayscaleChk.disabled = mode === 'lossless';
    if (mode === 'lossless') grayscaleChk.checked = false;
  });
});

customDpiInput?.addEventListener('input', () => {
  customDpiVal.textContent = `${customDpiInput.value} DPI`;
});
customQualityInput?.addEventListener('input', () => {
  customQualityVal.textContent = `${customQualityInput.value}%`;
});

function getModeConfig() {
  if (selectedMode === 'lossless') {
    return { type: 'lossless', label: 'Smart Lossless (Vector)' };
  }
  if (selectedMode === 'balanced') {
    return { type: 'reencode', dpi: 150, quality: 0.75, label: 'Balanced (150 DPI · 75%)' };
  }
  if (selectedMode === 'strong') {
    return { type: 'reencode', dpi: 105, quality: 0.52, label: 'Strong Bale (105 DPI · 52%)' };
  }
  const dpi = Number(customDpiInput.value) || 140;
  const quality = (Number(customQualityInput.value) || 72) / 100;
  return { type: 'reencode', dpi, quality, label: `Custom (${dpi} DPI · ${Math.round(quality * 100)}%)` };
}

async function compressLossless(srcBytes, stripMeta) {
  const { PDFDocument } = await ensurePdfLib();
  const srcDoc = await loadPdfLibDocument(srcBytes);
  const cleanDoc = await PDFDocument.create();
  const indices = Array.from({ length: srcDoc.getPageCount() }, (_, i) => i);
  const copied = await cleanDoc.copyPages(srcDoc, indices);
  copied.forEach((p) => cleanDoc.addPage(p));

  if (stripMeta) {
    cleanDoc.setTitle('');
    cleanDoc.setAuthor('');
    cleanDoc.setSubject('');
    cleanDoc.setKeywords([]);
    cleanDoc.setCreator('');
    cleanDoc.setProducer('');
  } else {
    if (srcDoc.getTitle()) cleanDoc.setTitle(srcDoc.getTitle());
    if (srcDoc.getAuthor()) cleanDoc.setAuthor(srcDoc.getAuthor());
    cleanDoc.setProducer('PorkFolio — Offline PDF Barn');
  }

  return await cleanDoc.save({ useObjectStreams: true, addDefaultPage: false });
}

async function compressReencode(srcBytes, { dpi, quality, grayscale, stripMeta }, onProgress) {
  const { PDFDocument } = await ensurePdfLib();
  const pdfJsDoc = await openPdfJsDocument(srcBytes);
  const outDoc = await PDFDocument.create();
  if (!stripMeta) {
    outDoc.setProducer('PorkFolio — Offline PDF Barn');
  }

  const total = pdfJsDoc.numPages;
  const scale = dpi / 72;

  try {
    for (let pageNum = 1; pageNum <= total; pageNum++) {
      onProgress(
        10 + Math.round(((pageNum - 1) / total) * 80),
        `Baling page ${pageNum} of ${total} at ${dpi} DPI…`
      );
      const page = await pdfJsDoc.getPage(pageNum);
      const baseVp = page.getViewport({ scale: 1 });
      const { canvas } = await renderPageToCanvas(pdfJsDoc, pageNum, { scale });

      if (grayscale) {
        applyCanvasGrayscale(canvas);
      }

      const jpgDataUrl = canvas.toDataURL('image/jpeg', quality);
      const jpgBytes = dataUrlToUint8Array(jpgDataUrl);
      const jpgImg = await outDoc.embedJpg(jpgBytes);

      const newPage = outDoc.addPage([baseVp.width, baseVp.height]);
      newPage.drawImage(jpgImg, {
        x: 0,
        y: 0,
        width: baseVp.width,
        height: baseVp.height,
      });
    }
  } finally {
    await pdfJsDoc.destroy();
  }

  onProgress(94, 'Packing final object streams…');
  return await outDoc.save({ useObjectStreams: true });
}

compressNowBtn?.addEventListener('click', async () => {
  if (!currentFile) return;

  compressNowBtn.disabled = true;
  resultBox.classList.add('hidden');
  const cfg = getModeConfig();
  const stripMeta = Boolean(stripMetadataChk.checked);
  const grayscale = Boolean(grayscaleChk.checked) && cfg.type === 'reencode';

  progress.start(`Running ${cfg.label}…`);

  try {
    let outBytes;
    if (cfg.type === 'lossless') {
      progress.update(38, 'Repacking PDF object streams & cleaning unused structures…');
      outBytes = await compressLossless(currentFile.bytes, stripMeta);
    } else {
      outBytes = await compressReencode(
        currentFile.bytes,
        { dpi: cfg.dpi, quality: cfg.quality, grayscale, stripMeta },
        (pct, msg) => progress.update(pct, msg)
      );
    }

    const origSize = currentFile.bytes.byteLength;
    const newSize = outBytes.byteLength;
    const diff = origSize - newSize;
    const pctSaved = origSize > 0 ? (diff / origSize) * 100 : 0;

    let filename = (outputFilenameInput.value || 'porkfolio-compressed.pdf').trim();
    if (!filename.toLowerCase().endsWith('.pdf')) filename += '.pdf';

    lastOutputBytes = outBytes;
    lastOutputName = filename;

    statBefore.textContent = formatBytes(origSize);
    statAfter.textContent = formatBytes(newSize);
    statMode.textContent = grayscale ? `${cfg.label} + B&W` : cfg.label;

    if (diff > 0) {
      statSaved.textContent = `${formatBytes(diff)} (${pctSaved.toFixed(1)}%)`;
      resultSavingsPill.textContent = `↓ ${pctSaved.toFixed(1)}% smaller`;
      resultSavingsPill.classList.remove('is-warn');
      resultHeadline.textContent = `🎉 Shrank your PDF by ${pctSaved.toFixed(1)}%!`;
      resultNote.textContent = `${filename} is ${formatBytes(diff)} lighter than the original. Zero bytes ever left your device.`;
    } else {
      statSaved.textContent = `0 B (+${formatBytes(Math.abs(diff))})`;
      resultSavingsPill.textContent = 'Already compact';
      resultSavingsPill.classList.add('is-warn');
      resultHeadline.textContent = '🌾 This PDF was already tightly packed!';
      resultNote.textContent =
        cfg.type === 'lossless'
          ? 'Smart Lossless preserved vector text cleanly, but this file was already stream-packed. Try Balanced or Strong Bale mode to shrink embedded images further.'
          : 'Try lowering the DPI or JPEG quality in Custom Dials (or enable grayscale) for a smaller result.';
    }

    progress.done(`Finished compressing ${filename} (${formatBytes(newSize)})`);
    downloadBlob(outBytes, filename, 'application/pdf');
    resultBox.classList.remove('hidden');
    showToast(
      diff > 0
        ? `Downloaded ${filename} — saved ${pctSaved.toFixed(1)}% (${formatBytes(diff)})!`
        : `Downloaded ${filename} (${formatBytes(newSize)}).`,
      'success'
    );
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  } finally {
    compressNowBtn.disabled = false;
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

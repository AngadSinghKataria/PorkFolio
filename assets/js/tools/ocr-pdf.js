/**
 * PorkFolio — OCR Text Recognition Tool (Lazy-WASM Tesseract.js)
 * Extracts text from scanned PDFs or images and builds genuine searchable PDFs
 * with invisible selectable text layers aligned over rendered scan pages.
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
  ensureTesseract,
  readFileAsBytes,
  openPdfJsDocument,
  renderPageToCanvas,
  parsePageRanges,
  downloadBlob,
  friendlyPdfError,
} from '../pdf-core.js';

initBarnPage({ slug: 'ocr-pdf' });

renderSpeechTip(
  '#ocr-tip',
  '<strong>Barnaby’s Tip:</strong> If your document already has selectable digital text, our instant <a href="./pdf-to-text.html">PDF to Plain Text</a> stall pulls it out in under a second without loading OCR!'
);

const workspaceEl = document.getElementById('ocr-workspace');
const fileNameEl = document.getElementById('ocr-file-name');
const fileMetaEl = document.getElementById('ocr-file-meta');
const changeFileBtn = document.getElementById('ocr-change-file-btn');
const langSelect = document.getElementById('ocr-lang');
const pagesInput = document.getElementById('ocr-pages');
const dpiSelect = document.getElementById('ocr-dpi');
const startBtn = document.getElementById('ocr-start-btn');
const previewCanvas = document.getElementById('ocr-preview-canvas');
const previewInfo = document.getElementById('ocr-preview-info');
const pagePillsEl = document.getElementById('ocr-page-pills');
const textOutput = document.getElementById('ocr-text-output');
const copyBtn = document.getElementById('ocr-copy-btn');
const txtBtn = document.getElementById('ocr-txt-btn');
const buildPdfBtn = document.getElementById('ocr-build-pdf-btn');
const statsEl = document.getElementById('ocr-stats');
const statPagesEl = document.getElementById('stat-pages');
const statWordsEl = document.getElementById('stat-words');
const statConfEl = document.getElementById('stat-conf');
const resultBox = document.getElementById('ocr-result');
const resultHeadline = document.getElementById('ocr-result-headline');
const resultMeta = document.getElementById('ocr-result-meta');
const downloadPdfBtn = document.getElementById('ocr-download-pdf-btn');

const progress = createProgressTrough('#ocr-progress');

let sourceKind = null; // 'pdf' | 'image'
let sourceName = '';
let sourceBytes = null;
let pdfJsDoc = null;
let sourceImageBitmap = null;
let totalPages = 0;
let activePreviewPage = 1;
/** @type {Map<number, { pageNumber: number, width: number, height: number, pngBytes: Uint8Array, text: string, confidence: number, words: Array<{ text: string, bbox: { x0: number, y0: number, x1: number, y1: number } }> }>} */
let ocrResults = new Map();
let lastSearchableBytes = null;
let lastSearchableName = 'porkfolio-searchable.pdf';

/** Create a genuine image-only scanned PDF sample (zero text layer) for real OCR testing */
async function createSampleScannedPdf() {
  const { PDFDocument } = await ensurePdfLib();
  const canvas = document.createElement('canvas');
  canvas.width = 1240;
  canvas.height = 1754;
  const ctx = canvas.getContext('2d');

  // Subtle warm paper scan background
  ctx.fillStyle = '#F9F6EE';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Header stripe
  ctx.fillStyle = '#2B211C';
  ctx.fillRect(90, 110, 1060, 10);

  ctx.fillStyle = '#1A1411';
  ctx.font = 'bold 58px Arial, Helvetica, sans-serif';
  ctx.fillText('PORKFOLIO BARN SCAN REPORT', 90, 210);

  ctx.font = '34px Arial, Helvetica, sans-serif';
  ctx.fillStyle = '#2C221D';
  const lines = [
    'Document ID: BARN-OCR-2026',
    'Date: December 27, 2026',
    '',
    'This sample page is stored purely as a flat raster image.',
    'There is no selectable text inside this PDF yet.',
    '',
    'Run browser-local Tesseract OCR to extract every word',
    'and generate a genuine searchable PDF document.',
    '',
    'Checklist Summary:',
    '1. Fresh hay bales delivered to North Barn.',
    '2. Tractor maintenance completed without errors.',
    '3. Offline privacy verified with zero cloud uploads.',
  ];
  let y = 315;
  for (const line of lines) {
    ctx.fillText(line, 90, y);
    y += 66;
  }

  // Border stamp box
  ctx.strokeStyle = '#3B2820';
  ctx.lineWidth = 4;
  ctx.strokeRect(90, 1280, 1060, 180);
  ctx.font = 'bold 36px Arial, Helvetica, sans-serif';
  ctx.fillText('BARNABY APPROVED SCAN - OFFLINE READY', 130, 1385);

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
  const jpgBytes = new Uint8Array(await blob.arrayBuffer());

  const doc = await PDFDocument.create();
  const img = await doc.embedJpg(jpgBytes);
  const page = doc.addPage([595.28, 841.89]);
  page.drawImage(img, { x: 0, y: 0, width: 595.28, height: 841.89 });
  const bytes = await doc.save();
  return new File([bytes], 'barn-scanned-report.pdf', { type: 'application/pdf' });
}

const dropzone = mountDropzone('#ocr-dropzone', {
  accept: '.pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/*',
  multiple: false,
  mascot: 'detective',
  title: 'Drop a scanned PDF or document photo',
  subtitle: 'Supports PDF, PNG, JPG, and WebP — Tesseract.js WASM loads only when you start.',
  buttonText: 'Choose Scan or Image',
  sampleLabel: 'Try with a Sample Scanned PDF',
  onFiles: (files) => loadInputFile(files[0]),
  onSample: async () => {
    progress.start('Baking a flat scanned-image PDF sample…');
    const file = await createSampleScannedPdf();
    progress.hide();
    await loadInputFile(file);
    showToast('Loaded sample image-only PDF! Click "Run OCR Recognition" to extract text.', 'success');
  },
});

changeFileBtn?.addEventListener('click', () => dropzone?.openPicker());

async function loadInputFile(file) {
  if (!file) return;
  resultBox.classList.add('hidden');
  statsEl.classList.add('hidden');
  ocrResults.clear();
  lastSearchableBytes = null;
  textOutput.value = '';
  copyBtn.disabled = true;
  txtBtn.disabled = true;
  buildPdfBtn.disabled = true;

  if (pdfJsDoc) {
    try { await pdfJsDoc.destroy(); } catch {}
    pdfJsDoc = null;
  }
  if (sourceImageBitmap) {
    try { sourceImageBitmap.close(); } catch {}
    sourceImageBitmap = null;
  }

  sourceName = file.name;
  progress.start(`Opening "${file.name}"…`);

  try {
    const bytes = await readFileAsBytes(file);
    sourceBytes = bytes;
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

    if (isPdf) {
      sourceKind = 'pdf';
      pdfJsDoc = await openPdfJsDocument(bytes);
      totalPages = pdfJsDoc.numPages;
    } else {
      sourceKind = 'image';
      const blob = new Blob([bytes], { type: file.type || 'image/png' });
      sourceImageBitmap = await createImageBitmap(blob);
      totalPages = 1;
    }

    fileNameEl.textContent = sourceName;
    fileMetaEl.textContent = `${totalPages} page${totalPages === 1 ? '' : 's'} · ${formatBytes(bytes.byteLength)}`;
    pagesInput.value = '';
    pagesInput.placeholder = totalPages === 1 ? '1' : `All (1-${totalPages})`;
    workspaceEl.classList.remove('hidden');

    renderPagePills();
    await showPreviewPage(1);
    progress.hide();
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

function renderPagePills() {
  if (totalPages <= 1) {
    pagePillsEl.innerHTML = '';
    return;
  }
  const pills = [];
  for (let p = 1; p <= totalPages; p++) {
    const isActive = p === activePreviewPage;
    const isDone = ocrResults.has(p);
    pills.push(
      `<button type="button" class="ocr-page-pill${isActive ? ' is-active' : ''}${isDone ? ' is-done' : ''}" data-page="${p}">Page ${p}</button>`
    );
  }
  pagePillsEl.innerHTML = pills.join('');
  pagePillsEl.querySelectorAll('[data-page]').forEach((btn) => {
    btn.addEventListener('click', () => showPreviewPage(Number(btn.dataset.page)));
  });
}

async function showPreviewPage(pageNum) {
  activePreviewPage = pageNum;
  previewInfo.textContent = `Page ${pageNum} of ${totalPages}`;
  renderPagePills();

  if (sourceKind === 'pdf' && pdfJsDoc) {
    await renderPageToCanvas(pdfJsDoc, pageNum, { maxWidth: 520, canvas: previewCanvas });
  } else if (sourceKind === 'image' && sourceImageBitmap) {
    const scale = Math.min(1, 520 / sourceImageBitmap.width);
    previewCanvas.width = Math.max(1, Math.round(sourceImageBitmap.width * scale));
    previewCanvas.height = Math.max(1, Math.round(sourceImageBitmap.height * scale));
    const ctx = previewCanvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, previewCanvas.width, previewCanvas.height);
    ctx.drawImage(sourceImageBitmap, 0, 0, previewCanvas.width, previewCanvas.height);
  }

  // Draw detected word highlights if OCR has already run on this page
  const res = ocrResults.get(pageNum);
  if (res && res.words.length) {
    const ctx = previewCanvas.getContext('2d');
    const sx = previewCanvas.width / res.width;
    const sy = previewCanvas.height / res.height;
    ctx.save();
    ctx.strokeStyle = 'rgba(58, 125, 68, 0.65)';
    ctx.fillStyle = 'rgba(244, 196, 78, 0.16)';
    ctx.lineWidth = 1.5;
    for (const w of res.words) {
      const x = w.bbox.x0 * sx;
      const y = w.bbox.y0 * sy;
      const bw = (w.bbox.x1 - w.bbox.x0) * sx;
      const bh = (w.bbox.y1 - w.bbox.y0) * sy;
      ctx.fillRect(x, y, bw, bh);
      ctx.strokeRect(x, y, bw, bh);
    }
    ctx.restore();
  }
}

async function renderPageForOcr(pageNum, scale) {
  const workCanvas = document.createElement('canvas');
  if (sourceKind === 'pdf' && pdfJsDoc) {
    await renderPageToCanvas(pdfJsDoc, pageNum, { scale, canvas: workCanvas });
  } else if (sourceImageBitmap) {
    const maxDim = 2200;
    const ratio = Math.min(1, maxDim / Math.max(sourceImageBitmap.width, sourceImageBitmap.height));
    workCanvas.width = Math.max(1, Math.round(sourceImageBitmap.width * ratio));
    workCanvas.height = Math.max(1, Math.round(sourceImageBitmap.height * ratio));
    const ctx = workCanvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, workCanvas.width, workCanvas.height);
    ctx.drawImage(sourceImageBitmap, 0, 0, workCanvas.width, workCanvas.height);
  }
  const pngBlob = await new Promise((resolve) => workCanvas.toBlob(resolve, 'image/jpeg', 0.9));
  const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
  return { canvas: workCanvas, width: workCanvas.width, height: workCanvas.height, imageBytes: pngBytes };
}

startBtn?.addEventListener('click', async () => {
  if (!sourceKind) return;

  let targetPages;
  try {
    targetPages = pagesInput.value.trim()
      ? parsePageRanges(pagesInput.value, totalPages)
      : Array.from({ length: totalPages }, (_, i) => i + 1);
  } catch (err) {
    showToast(err.message, 'error');
    return;
  }

  const lang = langSelect.value || 'eng';
  const scale = Number(dpiSelect.value) || 2.1;

  startBtn.disabled = true;
  buildPdfBtn.disabled = true;
  resultBox.classList.add('hidden');
  ocrResults.clear();

  progress.start('Lazy-loading Tesseract.js WASM OCR engine…');

  let worker = null;
  try {
    const Tesseract = await ensureTesseract();
    progress.update(12, `Initializing ${lang.toUpperCase()} OCR language model locally…`);

    let currentIdx = 0;
    worker = await Tesseract.createWorker(lang, 1, {
      logger: (m) => {
        if (!m || !m.status) return;
        if (m.status === 'recognizing text') {
          const base = 18 + Math.round((currentIdx / targetPages.length) * 78);
          const span = Math.round(78 / targetPages.length);
          const pct = base + Math.round((m.progress || 0) * span);
          progress.update(pct, `Reading page ${targetPages[currentIdx]} (${currentIdx + 1}/${targetPages.length})…`);
        } else if (m.status.includes('loading')) {
          const pct = 12 + Math.round((m.progress || 0) * 6);
          progress.update(pct, `Loading ${lang.toUpperCase()} model (${Math.round((m.progress || 0) * 100)}%)…`);
        }
      },
    });

    const allPageTexts = [];
    let totalWords = 0;
    let confSum = 0;

    for (let i = 0; i < targetPages.length; i++) {
      currentIdx = i;
      const pNum = targetPages[i];
      progress.update(
        18 + Math.round((i / targetPages.length) * 78),
        `Rendering page ${pNum} for OCR…`
      );
      const rendered = await renderPageForOcr(pNum, scale);
      const { data } = await worker.recognize(rendered.canvas);

      const words = (data.words || [])
        .filter((w) => w && w.text && w.text.trim() && w.bbox)
        .map((w) => ({
          text: w.text.trim(),
          bbox: { x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1 },
        }));

      const cleanText = (data.text || '').trim();
      ocrResults.set(pNum, {
        pageNumber: pNum,
        width: rendered.width,
        height: rendered.height,
        pngBytes: rendered.imageBytes,
        text: cleanText,
        confidence: Number(data.confidence || 0),
        words,
      });

      totalWords += words.length;
      confSum += Number(data.confidence || 0);
      allPageTexts.push(
        targetPages.length > 1 ? `--- Page ${pNum} ---\n${cleanText}` : cleanText
      );
    }

    await worker.terminate();
    worker = null;

    textOutput.value = allPageTexts.join('\n\n');
    const avgConf = targetPages.length ? Math.round(confSum / targetPages.length) : 0;

    statPagesEl.textContent = String(targetPages.length);
    statWordsEl.textContent = String(totalWords);
    statConfEl.textContent = `${avgConf}%`;
    statsEl.classList.remove('hidden');

    copyBtn.disabled = false;
    txtBtn.disabled = false;
    buildPdfBtn.disabled = false;

    await showPreviewPage(targetPages[0]);
    progress.done(`OCR finished! Extracted ${totalWords} words across ${targetPages.length} page${targetPages.length === 1 ? '' : 's'}.`);
    showToast(`OCR complete! Found ${totalWords} words (${avgConf}% avg confidence).`, 'success');
  } catch (err) {
    if (worker) {
      try { await worker.terminate(); } catch {}
    }
    progress.hide();
    showToast(`OCR hit a snag: ${err?.message || err}`, 'error', 7000);
  } finally {
    startBtn.disabled = false;
  }
});

copyBtn?.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(textOutput.value);
    showToast('Copied extracted text to your clipboard!', 'success');
  } catch {
    textOutput.select();
    document.execCommand('copy');
    showToast('Copied extracted text!', 'success');
  }
});

txtBtn?.addEventListener('click', () => {
  const base = sourceName.replace(/\.[^.]+$/, '') || 'porkfolio-ocr';
  downloadBlob(new Blob([textOutput.value], { type: 'text/plain;charset=utf-8' }), `${base}-ocr.txt`, 'text/plain');
  showToast(`Downloaded ${base}-ocr.txt`, 'success');
});

/** Keep only WinAnsi-safe characters for pdf-lib StandardFonts invisible overlay */
function toWinAnsiSafe(str) {
  return String(str || '').replace(/[^\x20-\x7E\xA0-\xFF]/g, '').trim();
}

buildPdfBtn?.addEventListener('click', async () => {
  if (!ocrResults.size) return;
  buildPdfBtn.disabled = true;
  progress.start('Building genuine searchable PDF with invisible text layer…');

  try {
    const { PDFDocument, StandardFonts, rgb } = await ensurePdfLib();
    const outDoc = await PDFDocument.create();
    outDoc.setProducer('PorkFolio — Offline OCR Searchable PDF');
    const font = await outDoc.embedFont(StandardFonts.Helvetica);

    const ordered = Array.from(ocrResults.values()).sort((a, b) => a.pageNumber - b.pageNumber);
    let embeddedWordCount = 0;

    for (let i = 0; i < ordered.length; i++) {
      const item = ordered[i];
      progress.update(
        15 + Math.round((i / ordered.length) * 75),
        `Embedding invisible text layer on page ${item.pageNumber}…`
      );

      // Fit page to A4-scaled aspect ratio (72pt per inch based on 150dpi reference)
      const ptWidth = 595.28;
      const ptHeight = (item.height / item.width) * ptWidth;
      const page = outDoc.addPage([ptWidth, ptHeight]);

      const jpgImg = await outDoc.embedJpg(item.pngBytes);
      page.drawImage(jpgImg, { x: 0, y: 0, width: ptWidth, height: ptHeight });

      const sx = ptWidth / item.width;
      const sy = ptHeight / item.height;

      for (const word of item.words) {
        const safeText = toWinAnsiSafe(word.text);
        if (!safeText) continue;
        const boxW = Math.max(2, (word.bbox.x1 - word.bbox.x0) * sx);
        const boxH = Math.max(4, (word.bbox.y1 - word.bbox.y0) * sy);
        const x = word.bbox.x0 * sx;
        const y = ptHeight - word.bbox.y1 * sy;

        // Size text so its width approximates the OCR bounding box width
        let fontSize = Math.max(4, Math.min(72, boxH * 0.88));
        try {
          const measured = font.widthOfTextAtSize(safeText, fontSize);
          if (measured > boxW * 1.15 && measured > 0) {
            fontSize = Math.max(4, fontSize * (boxW / measured));
          }
          page.drawText(safeText, {
            x,
            y,
            size: fontSize,
            font,
            color: rgb(0, 0, 0),
            opacity: 0,
          });
          embeddedWordCount += 1;
        } catch {
          // Skip unencodable glyph cleanly
        }
      }
    }

    progress.update(95, 'Saving searchable PDF…');
    const outBytes = await outDoc.save();
    const base = sourceName.replace(/\.[^.]+$/, '') || 'porkfolio-ocr';
    lastSearchableBytes = outBytes;
    lastSearchableName = `${base}-searchable.pdf`;

    downloadBlob(outBytes, lastSearchableName, 'application/pdf');
    progress.done(`Searchable PDF ready with ${embeddedWordCount} selectable words!`);

    resultHeadline.textContent = `🎉 Searchable PDF built (${ordered.length} page${ordered.length === 1 ? '' : 's'})!`;
    resultMeta.textContent = `${lastSearchableName} · ${formatBytes(outBytes.byteLength)} · ${embeddedWordCount} words indexed for Ctrl+F search.`;
    resultBox.classList.remove('hidden');
    showToast(`Downloaded ${lastSearchableName}!`, 'success');
  } catch (err) {
    progress.hide();
    showToast(`Could not build searchable PDF: ${err?.message || err}`, 'error', 6500);
  } finally {
    buildPdfBtn.disabled = false;
  }
});

downloadPdfBtn?.addEventListener('click', () => {
  if (lastSearchableBytes) {
    downloadBlob(lastSearchableBytes, lastSearchableName, 'application/pdf');
  }
});

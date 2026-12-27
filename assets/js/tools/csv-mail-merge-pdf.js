/**
 * PorkFolio — Bulk CSV Mail-Merge PDF Generator
 * Upload/sample PDF template + CSV, drag/place {{column}} placeholders on preview,
 * preview CSV rows live, and export ZIP of individually named PDFs or single merged PDF.
 */

import {
  initBarnPage,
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
  downloadZip,
  friendlyPdfError,
} from '../pdf-core.js';

initBarnPage({ slug: 'csv-mail-merge-pdf' });

renderSpeechTip(
  '#mm-tip',
  '<strong>Barnaby’s Tip:</strong> Set Alignment to <strong>Center</strong> for certificate names so both short names ("Bo") and long names ("Bartholomew Oinksworth") stay neatly centered over the line!'
);

const sampleBtn = document.getElementById('mm-sample-btn');
const pdfInput = document.getElementById('mm-pdf-input');
const pdfStatus = document.getElementById('mm-pdf-status');
const csvFileInput = document.getElementById('mm-csv-file');
const csvTextarea = document.getElementById('mm-csv-text');
const csvStatus = document.getElementById('mm-csv-status');

const studioEl = document.getElementById('mm-studio');
const prevRowBtn = document.getElementById('mm-prev-row');
const nextRowBtn = document.getElementById('mm-next-row');
const rowIndicator = document.getElementById('mm-row-indicator');
const showValuesCb = document.getElementById('mm-show-values');
const pageSelect = document.getElementById('mm-page-select');
const colPillsEl = document.getElementById('mm-col-pills');
const stageWrap = document.getElementById('mm-stage-wrap');
const templateCanvas = document.getElementById('mm-template-canvas');
const overlayLayer = document.getElementById('mm-overlay-layer');

const noFieldMsg = document.getElementById('mm-no-field-msg');
const fieldEditor = document.getElementById('mm-field-editor');
const fieldColSelect = document.getElementById('mm-field-col');
const fieldFontSelect = document.getElementById('mm-field-font');
const fieldSizeInput = document.getElementById('mm-field-size');
const fieldColorInput = document.getElementById('mm-field-color');
const fieldAlignSelect = document.getElementById('mm-field-align');
const deleteFieldBtn = document.getElementById('mm-delete-field-btn');
const filenamePatternInput = document.getElementById('mm-filename-pattern');
const exportZipBtn = document.getElementById('mm-export-zip-btn');
const exportMergedBtn = document.getElementById('mm-export-merged-btn');
const resultBox = document.getElementById('mm-result');
const resultHeadline = document.getElementById('mm-result-headline');
const resultMeta = document.getElementById('mm-result-meta');

const progress = createProgressTrough('#mm-progress');

let templateBytes = null;
let templateName = '';
let pdfJsDoc = null;
let totalPages = 1;
let currentPage = 1;
let currentPagePtW = 792;
let currentPagePtH = 612;

let csvHeaders = [];
let csvRows = [];
let previewRowIdx = 0;

/** @type {Array<{ id: string, column: string, page: number, xPct: number, yPct: number, font: string, size: number, color: string, align: 'left'|'center'|'right' }>} */
let placedFields = [];
let selectedFieldId = null;

/** RFC-4180 CSV parser supporting quoted fields & embedded commas */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let val = '';
  let inQuotes = false;
  const src = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') {
        val += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        val += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(val.trim());
      val = '';
    } else if (ch === '\n') {
      row.push(val.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      val = '';
    } else {
      val += ch;
    }
  }
  row.push(val.trim());
  if (row.some((cell) => cell.length > 0)) rows.push(row);

  if (!rows.length) return { headers: [], data: [] };
  const headers = rows[0].map((h, idx) => h || `col_${idx + 1}`);
  const data = rows.slice(1).map((r) => {
    const obj = {};
    headers.forEach((h, i) => {
      obj[h] = r[i] ?? '';
    });
    return obj;
  });
  return { headers, data };
}

function hexToRgbNorm(hex) {
  const clean = String(hex || '#3B2820').replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255 || 0;
  const g = parseInt(clean.slice(2, 4), 16) / 255 || 0;
  const b = parseInt(clean.slice(4, 6), 16) / 255 || 0;
  return [r, g, b];
}

function safeWinAnsi(str) {
  return String(str ?? '').replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

async function createSampleCertificatePdf() {
  const { PDFDocument, StandardFonts, rgb } = await ensurePdfLib();
  const doc = await PDFDocument.create();
  const page = doc.addPage([792, 612]); // US Letter Landscape
  const bold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const reg = await doc.embedFont(StandardFonts.Helvetica);

  // Cream parchment certificate frame
  page.drawRectangle({ x: 24, y: 24, width: 744, height: 564, color: rgb(0.99, 0.97, 0.93), borderColor: rgb(0.76, 0.23, 0.17), borderWidth: 6 });
  page.drawRectangle({ x: 38, y: 38, width: 716, height: 536, borderColor: rgb(0.9, 0.66, 0.2), borderWidth: 2.5 });

  page.drawText('PORKFOLIO BARN ACADEMY', { x: 235, y: 515, size: 22, font: bold, color: rgb(0.76, 0.23, 0.17) });
  page.drawText('CERTIFICATE OF ACHIEVEMENT', { x: 170, y: 468, size: 28, font: bold, color: rgb(0.23, 0.16, 0.12) });
  page.drawText('This certificate is proudly presented to', { x: 280, y: 418, size: 13, font: reg, color: rgb(0.42, 0.31, 0.25) });

  // Name underline
  page.drawLine({ start: { x: 180, y: 332 }, end: { x: 612, y: 332 }, thickness: 1.5, color: rgb(0.55, 0.37, 0.24) });

  page.drawText('in recognition of outstanding work in', { x: 285, y: 290, size: 13, font: reg, color: rgb(0.42, 0.31, 0.25) });
  // Award underline
  page.drawLine({ start: { x: 200, y: 225 }, end: { x: 592, y: 225 }, thickness: 1.2, color: rgb(0.55, 0.37, 0.24) });

  // Bottom metadata labels
  page.drawText('Date Awarded:', { x: 105, y: 118, size: 11, font: reg, color: rgb(0.42, 0.31, 0.25) });
  page.drawLine({ start: { x: 105, y: 92 }, end: { x: 280, y: 92 }, thickness: 1, color: rgb(0.55, 0.37, 0.24) });

  page.drawText('Certificate ID:', { x: 510, y: 118, size: 11, font: reg, color: rgb(0.42, 0.31, 0.25) });
  page.drawLine({ start: { x: 510, y: 92 }, end: { x: 685, y: 92 }, thickness: 1, color: rgb(0.55, 0.37, 0.24) });

  const bytes = await doc.save();
  return new File([bytes], 'barn-certificate-template.pdf', { type: 'application/pdf' });
}

const SAMPLE_CSV = `name,award,date,barn_id
Barnaby Oinksworth,Offline Privacy Master,2026-12-27,BARN-101
Wilbur Meadowbrook,Golden Hay Baling,2026-12-27,BARN-102
Penelope Cloverfield,Zero-Upload PDF Wizard,2026-12-27,BARN-103
Truffles Applegate,Bates Numbering Champion,2026-12-27,BARN-104
Pippa Sunnyside,Clean Scan Architect,2026-12-27,BARN-105`;

sampleBtn?.addEventListener('click', async () => {
  sampleBtn.disabled = true;
  progress.start('Creating sample certificate template + 5 student rows…');
  try {
    const file = await createSampleCertificatePdf();
    csvTextarea.value = SAMPLE_CSV;
    updateCsvState();
    await loadTemplatePdf(file);

    // Pre-place nicely aligned placeholders on the sample certificate
    placedFields = [
      { id: 'f-name', column: 'name', page: 1, xPct: 0.5, yPct: 0.44, font: 'TimesRomanBold', size: 30, color: '#97281C', align: 'center' },
      { id: 'f-award', column: 'award', page: 1, xPct: 0.5, yPct: 0.61, font: 'HelveticaBold', size: 20, color: '#295C31', align: 'center' },
      { id: 'f-date', column: 'date', page: 1, xPct: 0.14, yPct: 0.835, font: 'Helvetica', size: 13, color: '#3B2820', align: 'left' },
      { id: 'f-id', column: 'barn_id', page: 1, xPct: 0.65, yPct: 0.835, font: 'CourierBold', size: 13, color: '#3B2820', align: 'left' },
    ];
    selectedFieldId = 'f-name';
    filenamePatternInput.value = 'certificate-{{name}}.pdf';
    renderOverlays();
    syncFieldEditor();
    progress.hide();
    showToast('Loaded Sample Certificate + 5 Students! Step through rows or generate ZIP / Merged PDF.', 'success');
  } catch (err) {
    progress.hide();
    showToast(err?.message || 'Could not load sample.', 'error');
  } finally {
    sampleBtn.disabled = false;
  }
});

async function loadTemplatePdf(file) {
  if (!file) return;
  try {
    const bytes = await readFileAsBytes(file);
    const pdfLibDoc = await loadPdfLibDocument(bytes);
    if (pdfJsDoc) try { await pdfJsDoc.destroy(); } catch {}
    pdfJsDoc = await openPdfJsDocument(bytes);
    templateBytes = bytes;
    templateName = file.name;
    totalPages = pdfLibDoc.getPageCount();
    currentPage = 1;

    const firstPg = pdfLibDoc.getPage(0);
    currentPagePtW = firstPg.getWidth();
    currentPagePtH = firstPg.getHeight();

    pdfStatus.textContent = `${templateName} · ${totalPages} page(s) · ${formatBytes(bytes.byteLength)}`;
    pageSelect.innerHTML = Array.from({ length: totalPages }, (_, i) => `<option value="${i + 1}">Page ${i + 1}</option>`).join('');
    pageSelect.value = '1';

    await renderTemplatePage();
    maybeRevealStudio();
  } catch (err) {
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

async function renderTemplatePage() {
  if (!pdfJsDoc) return;
  const { page } = await renderPageToCanvas(pdfJsDoc, currentPage, { maxWidth: 680, canvas: templateCanvas });
  const baseVp = page.getViewport({ scale: 1 });
  currentPagePtW = baseVp.width;
  currentPagePtH = baseVp.height;
  renderOverlays();
}

function updateCsvState() {
  const parsed = parseCsv(csvTextarea.value);
  csvHeaders = parsed.headers;
  csvRows = parsed.data;
  previewRowIdx = Math.min(previewRowIdx, Math.max(0, csvRows.length - 1));

  csvStatus.textContent = `${csvHeaders.length} column${csvHeaders.length === 1 ? '' : 's'} · ${csvRows.length} row${csvRows.length === 1 ? '' : 's'} parsed`;
  colPillsEl.innerHTML = csvHeaders
    .map((h) => `<button type="button" class="mm-col-pill" data-add-col="${escapeHtml(h)}">+ {{${escapeHtml(h)}}}</button>`)
    .join('');

  colPillsEl.querySelectorAll('[data-add-col]').forEach((btn) => {
    btn.addEventListener('click', () => addFieldForColumn(btn.dataset.addCol));
  });

  fieldColSelect.innerHTML = csvHeaders
    .map((h) => `<option value="${escapeHtml(h)}">{{${escapeHtml(h)}}}</option>`)
    .join('');

  if (csvHeaders.length && !filenamePatternInput.value.includes('{{')) {
    filenamePatternInput.value = `merged-{{${csvHeaders[0]}}}.pdf`;
  }

  updateRowIndicator();
  maybeRevealStudio();
  renderOverlays();
}

function maybeRevealStudio() {
  if (templateBytes && csvHeaders.length > 0 && csvRows.length > 0) {
    studioEl.classList.remove('hidden');
  }
}

function updateRowIndicator() {
  rowIndicator.textContent = csvRows.length ? `Row ${previewRowIdx + 1} / ${csvRows.length}` : 'No rows';
  prevRowBtn.disabled = previewRowIdx <= 0;
  nextRowBtn.disabled = previewRowIdx >= csvRows.length - 1;
}

function addFieldForColumn(colName) {
  const offset = (placedFields.length % 5) * 0.06;
  const field = {
    id: `f-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    column: colName,
    page: currentPage,
    xPct: 0.25 + offset * 0.5,
    yPct: 0.35 + offset,
    font: 'HelveticaBold',
    size: 20,
    color: '#3B2820',
    align: 'left',
  };
  placedFields.push(field);
  selectedFieldId = field.id;
  renderOverlays();
  syncFieldEditor();
}

function getFieldPreviewText(field) {
  if (showValuesCb.checked && csvRows[previewRowIdx]) {
    const val = csvRows[previewRowIdx][field.column];
    return val !== undefined && val !== '' ? val : `{{${field.column}}}`;
  }
  return `{{${field.column}}}`;
}

function renderOverlays() {
  if (!overlayLayer) return;
  const pageFields = placedFields.filter((f) => f.page === currentPage);
  const canvasRect = templateCanvas.getBoundingClientRect();
  const pxPerPt = canvasRect.width > 0 ? canvasRect.width / currentPagePtW : 1;

  overlayLayer.innerHTML = '';
  for (const field of pageFields) {
    const chip = document.createElement('div');
    chip.className = `mm-field-chip${field.id === selectedFieldId ? ' is-selected' : ''}`;
    chip.dataset.fieldId = field.id;
    chip.textContent = getFieldPreviewText(field);
    chip.style.left = `${field.xPct * 100}%`;
    chip.style.top = `${field.yPct * 100}%`;
    chip.style.fontSize = `${Math.max(10, Math.round(field.size * pxPerPt))}px`;
    chip.style.color = field.color;
    chip.style.fontWeight = field.font.includes('Bold') ? '700' : '400';
    chip.style.fontFamily = field.font.includes('Times')
      ? 'Georgia, serif'
      : field.font.includes('Courier')
        ? 'var(--font-mono)'
        : 'var(--font-body)';

    if (field.align === 'center') {
      chip.style.transform = 'translate(-50%, -100%)';
    } else if (field.align === 'right') {
      chip.style.transform = 'translate(-100%, -100%)';
    } else {
      chip.style.transform = 'translate(0, -100%)';
    }

    // Pointer drag handler
    chip.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      selectedFieldId = field.id;
      syncFieldEditor();
      overlayLayer.querySelectorAll('.mm-field-chip').forEach((el) => el.classList.toggle('is-selected', el.dataset.fieldId === field.id));

      const stageRect = stageWrap.getBoundingClientRect();
      const startX = e.clientX;
      const startY = e.clientY;
      const origX = field.xPct;
      const origY = field.yPct;

      const onMove = (mv) => {
        const dx = (mv.clientX - startX) / Math.max(1, stageRect.width);
        const dy = (mv.clientY - startY) / Math.max(1, stageRect.height);
        field.xPct = Math.max(0.02, Math.min(0.98, origX + dx));
        field.yPct = Math.max(0.05, Math.min(0.98, origY + dy));
        chip.style.left = `${field.xPct * 100}%`;
        chip.style.top = `${field.yPct * 100}%`;
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });

    overlayLayer.appendChild(chip);
  }
}

function syncFieldEditor() {
  const field = placedFields.find((f) => f.id === selectedFieldId);
  if (!field) {
    noFieldMsg.classList.remove('hidden');
    fieldEditor.classList.add('hidden');
    return;
  }
  noFieldMsg.classList.add('hidden');
  fieldEditor.classList.remove('hidden');
  fieldColSelect.value = field.column;
  fieldFontSelect.value = field.font;
  fieldSizeInput.value = String(field.size);
  fieldColorInput.value = field.color;
  fieldAlignSelect.value = field.align;
}

function updateSelectedField() {
  const field = placedFields.find((f) => f.id === selectedFieldId);
  if (!field) return;
  field.column = fieldColSelect.value;
  field.font = fieldFontSelect.value;
  field.size = Math.max(6, Math.min(96, Number(fieldSizeInput.value) || 18));
  field.color = fieldColorInput.value || '#3B2820';
  field.align = fieldAlignSelect.value;
  renderOverlays();
}

[fieldColSelect, fieldFontSelect, fieldSizeInput, fieldColorInput, fieldAlignSelect].forEach((el) => {
  el?.addEventListener('input', updateSelectedField);
  el?.addEventListener('change', updateSelectedField);
});

deleteFieldBtn?.addEventListener('click', () => {
  placedFields = placedFields.filter((f) => f.id !== selectedFieldId);
  selectedFieldId = placedFields[0]?.id || null;
  renderOverlays();
  syncFieldEditor();
});

pdfInput?.addEventListener('change', () => {
  if (pdfInput.files?.[0]) loadTemplatePdf(pdfInput.files[0]);
  pdfInput.value = '';
});
csvFileInput?.addEventListener('change', async () => {
  const f = csvFileInput.files?.[0];
  if (!f) return;
  csvTextarea.value = await f.text();
  csvFileInput.value = '';
  updateCsvState();
});
csvTextarea?.addEventListener('input', updateCsvState);

prevRowBtn?.addEventListener('click', () => {
  if (previewRowIdx > 0) {
    previewRowIdx -= 1;
    updateRowIndicator();
    renderOverlays();
  }
});
nextRowBtn?.addEventListener('click', () => {
  if (previewRowIdx < csvRows.length - 1) {
    previewRowIdx += 1;
    updateRowIndicator();
    renderOverlays();
  }
});
showValuesCb?.addEventListener('change', renderOverlays);
pageSelect?.addEventListener('change', () => {
  currentPage = Number(pageSelect.value) || 1;
  renderTemplatePage();
});

function resolvePattern(pattern, row, idx) {
  let out = String(pattern || `merged-${idx + 1}.pdf`).replace(/\{\{\s*([^}]+)\s*\}\}/g, (_, key) => {
    return row[key.trim()] ?? `row-${idx + 1}`;
  });
  out = out.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  if (!out.toLowerCase().endsWith('.pdf')) out += '.pdf';
  return out || `row-${idx + 1}.pdf`;
}

async function stampRowIntoDoc(doc, row, fontMap, rgb) {
  for (const field of placedFields) {
    if (field.page < 1 || field.page > doc.getPageCount()) continue;
    const page = doc.getPage(field.page - 1);
    const { width, height } = page.getSize();
    const rawText = safeWinAnsi(row[field.column] ?? '');
    if (!rawText) continue;

    const font = fontMap[field.font] || fontMap.HelveticaBold;
    const textW = font.widthOfTextAtSize(rawText, field.size);
    let x = field.xPct * width;
    if (field.align === 'center') x -= textW / 2;
    else if (field.align === 'right') x -= textW;
    const y = (1 - field.yPct) * height;
    const [r, g, b] = hexToRgbNorm(field.color);

    page.drawText(rawText, {
      x: Math.max(4, x),
      y: Math.max(4, y),
      size: field.size,
      font,
      color: rgb(r, g, b),
    });
  }
}

async function embedFontMap(doc, StandardFonts) {
  return {
    Helvetica: await doc.embedFont(StandardFonts.Helvetica),
    HelveticaBold: await doc.embedFont(StandardFonts.HelveticaBold),
    TimesRoman: await doc.embedFont(StandardFonts.TimesRoman),
    TimesRomanBold: await doc.embedFont(StandardFonts.TimesRomanBold),
    CourierBold: await doc.embedFont(StandardFonts.CourierBold),
  };
}

async function runBulkExport(mode) {
  if (!templateBytes || !csvRows.length) {
    showToast('Load both a PDF template and CSV rows first!', 'info');
    return;
  }
  if (!placedFields.length) {
    showToast('Click at least one {{column}} pill to place a field on the template!', 'info');
    return;
  }

  exportZipBtn.disabled = true;
  exportMergedBtn.disabled = true;
  resultBox.classList.add('hidden');
  progress.start(`Generating ${csvRows.length} personalized PDFs…`);

  try {
    const { PDFDocument, StandardFonts, rgb } = await ensurePdfLib();

    if (mode === 'zip') {
      const entries = [];
      const usedNames = new Set();
      for (let i = 0; i < csvRows.length; i++) {
        progress.update(
          8 + Math.round((i / csvRows.length) * 82),
          `Building PDF ${i + 1} of ${csvRows.length}…`
        );
        const doc = await PDFDocument.load(templateBytes);
        const fontMap = await embedFontMap(doc, StandardFonts);
        await stampRowIntoDoc(doc, csvRows[i], fontMap, rgb);
        const bytes = await doc.save();

        let name = resolvePattern(filenamePatternInput.value, csvRows[i], i);
        if (usedNames.has(name.toLowerCase())) {
          name = name.replace(/\.pdf$/i, `-${i + 1}.pdf`);
        }
        usedNames.add(name.toLowerCase());
        entries.push({ name, data: bytes });
      }
      progress.update(94, 'Packing ZIP archive…');
      await downloadZip(entries, 'porkfolio-mail-merge.zip');
      progress.done(`Done! Packed ${entries.length} personalized PDFs into porkfolio-mail-merge.zip.`);
      resultHeadline.textContent = `🎉 Generated ${entries.length} individual PDFs in a ZIP!`;
      resultMeta.textContent = `porkfolio-mail-merge.zip · ${entries.length} files named with "${filenamePatternInput.value}".`;
      resultBox.classList.remove('hidden');
      showToast(`Downloaded ZIP with ${entries.length} personalized PDFs!`, 'success');
    } else {
      const mergedDoc = await PDFDocument.create();
      mergedDoc.setProducer('PorkFolio — Bulk CSV Mail-Merge PDF');
      const fontMap = await embedFontMap(mergedDoc, StandardFonts);
      const srcTemplate = await PDFDocument.load(templateBytes);
      const pageIndices = srcTemplate.getPageIndices();

      for (let i = 0; i < csvRows.length; i++) {
        progress.update(
          8 + Math.round((i / csvRows.length) * 84),
          `Merging row ${i + 1} of ${csvRows.length}…`
        );
        const copied = await mergedDoc.copyPages(srcTemplate, pageIndices);
        const startOffset = mergedDoc.getPageCount();
        copied.forEach((p) => mergedDoc.addPage(p));

        for (const field of placedFields) {
          if (field.page < 1 || field.page > pageIndices.length) continue;
          const page = mergedDoc.getPage(startOffset + field.page - 1);
          const { width, height } = page.getSize();
          const rawText = safeWinAnsi(csvRows[i][field.column] ?? '');
          if (!rawText) continue;
          const font = fontMap[field.font] || fontMap.HelveticaBold;
          const textW = font.widthOfTextAtSize(rawText, field.size);
          let x = field.xPct * width;
          if (field.align === 'center') x -= textW / 2;
          else if (field.align === 'right') x -= textW;
          const y = (1 - field.yPct) * height;
          const [r, g, b] = hexToRgbNorm(field.color);
          page.drawText(rawText, { x: Math.max(4, x), y: Math.max(4, y), size: field.size, font, color: rgb(r, g, b) });
        }
      }

      progress.update(95, 'Saving merged multi-page PDF…');
      const outBytes = await mergedDoc.save();
      downloadBlob(outBytes, 'porkfolio-mail-merge-all.pdf', 'application/pdf');
      progress.done(`Done! Merged ${csvRows.length} records (${mergedDoc.getPageCount()} pages).`);
      resultHeadline.textContent = `🎉 Generated 1 merged PDF with ${mergedDoc.getPageCount()} pages!`;
      resultMeta.textContent = `porkfolio-mail-merge-all.pdf · ${formatBytes(outBytes.byteLength)} · ${csvRows.length} personalized copies.`;
      resultBox.classList.remove('hidden');
      showToast(`Downloaded merged PDF (${mergedDoc.getPageCount()} pages)!`, 'success');
    }
  } catch (err) {
    progress.hide();
    showToast(`Mail-merge error: ${err?.message || err}`, 'error', 6500);
  } finally {
    exportZipBtn.disabled = false;
    exportMergedBtn.disabled = false;
  }
}

exportZipBtn?.addEventListener('click', () => runBulkExport('zip'));
exportMergedBtn?.addEventListener('click', () => runBulkExport('merged'));

/**
 * PorkFolio — Add Bates Numbering to PDF
 * Continuous sequential legal/archival Bates numbering across multiple PDFs + live preview + CSV index.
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
  ensureJsZip,
  readFileAsBytes,
  loadPdfLibDocument,
  openPdfJsDocument,
  renderPageToCanvas,
  createSamplePdf,
  downloadBlob,
  friendlyPdfError,
} from '../pdf-core.js';

initBarnPage({ slug: 'bates-numbering-pdf' });

renderSpeechTip(
  '#bates-tip',
  '<strong>Barnaby’s Tip:</strong> Queue multiple exhibit PDFs in order — PorkFolio automatically carries the Bates counter from the end of one file straight onto page 1 of the next, and includes a ready-to-file CSV index!'
);

const workspaceEl = document.getElementById('bates-workspace');
const summaryBadge = document.getElementById('bates-summary-badge');
const queueBody = document.getElementById('bates-queue-body');
const previewCanvas = document.getElementById('bates-preview-canvas');
const pageIndicator = document.getElementById('bates-page-indicator');
const prevPageBtn = document.getElementById('bates-prev-page');
const nextPageBtn = document.getElementById('bates-next-page');

const liveSampleEl = document.getElementById('bates-live-sample');
const prefixInput = document.getElementById('bates-prefix');
const suffixInput = document.getElementById('bates-suffix');
const startInput = document.getElementById('bates-start');
const digitsSelect = document.getElementById('bates-digits');
const positionSelect = document.getElementById('bates-position');
const fontSelect = document.getElementById('bates-font');
const sizeInput = document.getElementById('bates-size');
const sizeVal = document.getElementById('bates-size-val');
const marginInput = document.getElementById('bates-margin');
const marginVal = document.getElementById('bates-margin-val');
const colorInput = document.getElementById('bates-color');
const colorHex = document.getElementById('bates-color-hex');
const whiteBgInput = document.getElementById('bates-white-bg');
const outputModeSelect = document.getElementById('bates-output-mode');

const addMoreBtn = document.getElementById('bates-add-more');
const exportCsvBtn = document.getElementById('bates-export-csv');
const clearAllBtn = document.getElementById('bates-clear-all');
const applyBtn = document.getElementById('bates-apply-btn');

const resultBox = document.getElementById('bates-result');
const resultHeadline = document.getElementById('bates-result-headline');
const resultMeta = document.getElementById('bates-result-meta');
const downloadAgainBtn = document.getElementById('bates-download-again');
const resultCsvBtn = document.getElementById('bates-result-csv');

const progress = createProgressTrough('#bates-progress');

/** @type {Array<{ id: string, name: string, size: number, bytes: Uint8Array, pageCount: number }>} */
let queue = [];
const state = {
  activeFileIdx: 0,
  activePage: 1,
  activePdfJs: null,
  activeFileId: null,
  baseCanvas: document.createElement('canvas'),
  pageWidthPt: 595.28,
  pageHeightPt: 841.89,
  lastOutBlob: null,
  lastOutName: 'porkfolio-bates.pdf',
  lastOutMime: 'application/pdf',
};

function formatBatesCode(num) {
  const prefix = prefixInput.value || '';
  const suffix = suffixInput.value || '';
  const digits = Math.max(1, parseInt(digitsSelect.value, 10) || 4);
  const padded = String(Math.max(0, Math.floor(num))).padStart(digits, '0');
  return `${prefix}${padded}${suffix}`;
}

function computeSchedule() {
  let cursor = Math.max(0, parseInt(startInput.value, 10) || 0);
  return queue.map((item) => {
    const startNum = cursor;
    const endNum = cursor + item.pageCount - 1;
    cursor += item.pageCount;
    return {
      item,
      startNum,
      endNum,
      startCode: formatBatesCode(startNum),
      endCode: formatBatesCode(endNum),
    };
  });
}

function hexToRgb01(hex) {
  const clean = String(hex || '#1D1D1D').replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

function getCanvasFont(fontKey, px) {
  switch (fontKey) {
    case 'HelveticaBold':
      return `700 ${px}px Helvetica, Arial, sans-serif`;
    case 'Helvetica':
      return `${px}px Helvetica, Arial, sans-serif`;
    case 'TimesRoman':
      return `${px}px Georgia, "Times New Roman", serif`;
    case 'CourierBold':
    default:
      return `700 ${px}px "Courier New", Courier, monospace`;
  }
}

const dropzone = mountDropzone('#bates-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: true,
  mascot: 'stamp',
  title: 'Drop one or more PDF exhibits for Bates stamping',
  subtitle: 'Continuous sequential Bates codes across multiple files, 100% locally.',
  buttonText: 'Choose PDF Files',
  sampleLabel: 'Try with 2 Sample Exhibits',
  onFiles: (files) => addPdfFiles(files),
  onSample: async () => {
    progress.start('Preparing 2 sample discovery exhibits…');
    const s1 = await createSamplePdf({
      title: 'Exhibit A — Barn Lease Contract',
      pages: 2,
      accentRgb: [0.76, 0.23, 0.17],
      filename: 'exhibit-a-barn-lease.pdf',
    });
    const s2 = await createSamplePdf({
      title: 'Exhibit B — Hay Delivery Invoices',
      pages: 3,
      accentRgb: [0.23, 0.49, 0.27],
      filename: 'exhibit-b-hay-invoices.pdf',
    });
    progress.hide();
    await addPdfFiles([s1.file, s2.file]);
    showToast('Loaded 2 sample exhibits (5 total pages: FARM-0001 through FARM-0005)!', 'success');
  },
});

addMoreBtn?.addEventListener('click', () => dropzone?.openPicker());

async function addPdfFiles(files) {
  if (!files || !files.length) return;
  resultBox.classList.add('hidden');
  progress.start(`Inspecting ${files.length} PDF file${files.length > 1 ? 's' : ''}…`);

  let added = 0;
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    progress.update(Math.round(((i + 0.5) / files.length) * 90), `Reading "${file.name}"…`);
    try {
      const bytes = await readFileAsBytes(file);
      const doc = await loadPdfLibDocument(bytes);
      queue.push({
        id: `bates-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: file.name,
        size: file.size || bytes.byteLength,
        bytes,
        pageCount: doc.getPageCount(),
      });
      added += 1;
    } catch (err) {
      showToast(`${file.name}: ${friendlyPdfError(err)}`, 'error', 6500);
    }
  }

  progress.hide();
  if (added > 0) {
    workspaceEl.classList.remove('hidden');
    if (state.activeFileIdx >= queue.length) {
      state.activeFileIdx = 0;
      state.activePage = 1;
    }
    renderQueueTable();
    await renderActivePageBase();
  }
}

function renderQueueTable() {
  liveSampleEl.textContent = formatBatesCode(parseInt(startInput.value, 10) || 0);
  const totalPages = queue.reduce((s, q) => s + q.pageCount, 0);
  summaryBadge.textContent = `${queue.length} file${queue.length === 1 ? '' : 's'} · ${totalPages} page${totalPages === 1 ? '' : 's'}`;

  if (!queue.length) {
    workspaceEl.classList.add('hidden');
    queueBody.innerHTML = '';
    return;
  }

  const schedule = computeSchedule();
  queueBody.innerHTML = schedule
    .map(
      (entry, idx) => `
      <tr class="${idx === state.activeFileIdx ? 'is-active-row' : ''}" data-select-file="${idx}" style="cursor:pointer;">
        <td class="mono" style="font-weight:700;">${idx + 1}</td>
        <td style="font-weight:600; max-width:210px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtml(entry.item.name)}">${escapeHtml(entry.item.name)}</td>
        <td class="mono">${entry.item.pageCount}</td>
        <td class="mono" style="font-weight:700; color:var(--barn-red);">${escapeHtml(entry.startCode)} → ${escapeHtml(entry.endCode)}</td>
        <td style="white-space:nowrap;">
          <button type="button" class="btn btn-sm btn-paper" style="padding:0.2rem 0.45rem;" data-move-up="${idx}" ${idx === 0 ? 'disabled' : ''} aria-label="Move up">↑</button>
          <button type="button" class="btn btn-sm btn-paper" style="padding:0.2rem 0.45rem;" data-move-down="${idx}" ${idx === queue.length - 1 ? 'disabled' : ''} aria-label="Move down">↓</button>
          <button type="button" class="btn btn-sm btn-barn" style="padding:0.2rem 0.45rem;" data-remove-idx="${idx}" aria-label="Remove">✕</button>
        </td>
      </tr>
    `
    )
    .join('');

  queueBody.querySelectorAll('[data-select-file]').forEach((row) => {
    row.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      state.activeFileIdx = Number(row.dataset.selectFile);
      state.activePage = 1;
      renderQueueTable();
      renderActivePageBase();
    });
  });

  queueBody.querySelectorAll('[data-move-up]').forEach((btn) => {
    btn.addEventListener('click', () => moveFile(Number(btn.dataset.moveUp), -1));
  });
  queueBody.querySelectorAll('[data-move-down]').forEach((btn) => {
    btn.addEventListener('click', () => moveFile(Number(btn.dataset.moveDown), 1));
  });
  queueBody.querySelectorAll('[data-remove-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.removeIdx);
      queue.splice(idx, 1);
      if (state.activeFileIdx >= queue.length) {
        state.activeFileIdx = Math.max(0, queue.length - 1);
        state.activePage = 1;
      }
      renderQueueTable();
      if (queue.length) renderActivePageBase();
    });
  });
}

function moveFile(idx, delta) {
  const next = idx + delta;
  if (next < 0 || next >= queue.length) return;
  [queue[idx], queue[next]] = [queue[next], queue[idx]];
  if (state.activeFileIdx === idx) state.activeFileIdx = next;
  else if (state.activeFileIdx === next) state.activeFileIdx = idx;
  renderQueueTable();
  renderActivePageBase();
}

async function renderActivePageBase() {
  if (!queue.length) return;
  const item = queue[state.activeFileIdx];
  if (!item) return;

  if (state.activeFileId !== item.id) {
    if (state.activePdfJs) {
      await state.activePdfJs.destroy().catch(() => {});
    }
    state.activePdfJs = await openPdfJsDocument(item.bytes);
    state.activeFileId = item.id;
  }

  const page = await state.activePdfJs.getPage(state.activePage);
  const vp1 = page.getViewport({ scale: 1 });
  state.pageWidthPt = vp1.width;
  state.pageHeightPt = vp1.height;

  await renderPageToCanvas(state.activePdfJs, state.activePage, {
    maxWidth: 620,
    canvas: state.baseCanvas,
  });

  const schedule = computeSchedule();
  const entry = schedule[state.activeFileIdx];
  const code = formatBatesCode(entry.startNum + state.activePage - 1);
  pageIndicator.textContent = `File ${state.activeFileIdx + 1}/${queue.length} · Page ${state.activePage}/${item.pageCount} · ${code}`;

  prevPageBtn.disabled = state.activeFileIdx === 0 && state.activePage <= 1;
  nextPageBtn.disabled = state.activeFileIdx === queue.length - 1 && state.activePage >= item.pageCount;

  drawLiveOverlay();
}

function drawLiveOverlay() {
  liveSampleEl.textContent = formatBatesCode(parseInt(startInput.value, 10) || 0);
  if (!queue.length || !state.baseCanvas.width) return;

  const schedule = computeSchedule();
  const entry = schedule[state.activeFileIdx];
  if (!entry) return;
  const batesText = formatBatesCode(entry.startNum + state.activePage - 1);

  previewCanvas.width = state.baseCanvas.width;
  previewCanvas.height = state.baseCanvas.height;
  const ctx = previewCanvas.getContext('2d');
  ctx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
  ctx.drawImage(state.baseCanvas, 0, 0);

  const scaleX = previewCanvas.width / state.pageWidthPt;
  const scaleY = previewCanvas.height / state.pageHeightPt;
  const fontSizePt = Number(sizeInput.value);
  const marginPt = Number(marginInput.value);
  const [vert, horiz] = positionSelect.value.split('-');

  ctx.save();
  ctx.font = getCanvasFont(fontSelect.value, fontSizePt * scaleX);
  const textW = ctx.measureText(batesText).width;
  const textH = fontSizePt * scaleY;
  const padX = 5 * scaleX;
  const padY = 3 * scaleY;

  let textX = (state.pageWidthPt / 2) * scaleX - textW / 2;
  if (horiz === 'left') textX = marginPt * scaleX;
  if (horiz === 'right') textX = (state.pageWidthPt - marginPt) * scaleX - textW;

  const baselineY =
    vert === 'top'
      ? (marginPt + fontSizePt * 0.88) * scaleY
      : (state.pageHeightPt - marginPt) * scaleY;

  if (whiteBgInput.checked) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(textX - padX, baselineY - textH * 0.88 - padY, textW + padX * 2, textH + padY * 2);
    ctx.strokeStyle = 'rgba(59, 40, 32, 0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(textX - padX, baselineY - textH * 0.88 - padY, textW + padX * 2, textH + padY * 2);
  }

  ctx.fillStyle = colorInput.value;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(batesText, textX, baselineY);
  ctx.restore();
}

function buildCsvString() {
  const schedule = computeSchedule();
  const rows = [['FileOrder', 'Filename', 'PageNumber', 'BatesCode', 'FileStartBates', 'FileEndBates']];
  schedule.forEach((entry, idx) => {
    for (let p = 1; p <= entry.item.pageCount; p++) {
      const code = formatBatesCode(entry.startNum + p - 1);
      rows.push([
        String(idx + 1),
        `"${entry.item.name.replace(/"/g, '""')}"`,
        String(p),
        `"${code.replace(/"/g, '""')}"`,
        `"${entry.startCode.replace(/"/g, '""')}"`,
        `"${entry.endCode.replace(/"/g, '""')}"`,
      ]);
    }
  });
  return rows.map((r) => r.join(',')).join('\n');
}

function downloadCsvIndex() {
  if (!queue.length) return;
  const csv = buildCsvString();
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'porkfolio-bates-index.csv', 'text/csv');
  showToast('Downloaded CSV Bates index!', 'success');
}

exportCsvBtn?.addEventListener('click', downloadCsvIndex);
resultCsvBtn?.addEventListener('click', downloadCsvIndex);

clearAllBtn?.addEventListener('click', () => {
  queue = [];
  state.activeFileIdx = 0;
  state.activePage = 1;
  state.activeFileId = null;
  resultBox.classList.add('hidden');
  renderQueueTable();
});

[prefixInput, suffixInput, startInput, digitsSelect, positionSelect, fontSelect, whiteBgInput].forEach((el) => {
  el?.addEventListener('input', () => { renderQueueTable(); drawLiveOverlay(); });
  el?.addEventListener('change', () => { renderQueueTable(); drawLiveOverlay(); });
});
sizeInput?.addEventListener('input', () => { sizeVal.textContent = sizeInput.value; drawLiveOverlay(); });
marginInput?.addEventListener('input', () => { marginVal.textContent = marginInput.value; drawLiveOverlay(); });
colorInput?.addEventListener('input', () => { colorHex.textContent = colorInput.value.toUpperCase(); drawLiveOverlay(); });

prevPageBtn?.addEventListener('click', () => {
  if (state.activePage > 1) {
    state.activePage -= 1;
    renderActivePageBase();
  } else if (state.activeFileIdx > 0) {
    state.activeFileIdx -= 1;
    state.activePage = queue[state.activeFileIdx].pageCount;
    renderQueueTable();
    renderActivePageBase();
  }
});

nextPageBtn?.addEventListener('click', () => {
  const curItem = queue[state.activeFileIdx];
  if (!curItem) return;
  if (state.activePage < curItem.pageCount) {
    state.activePage += 1;
    renderActivePageBase();
  } else if (state.activeFileIdx < queue.length - 1) {
    state.activeFileIdx += 1;
    state.activePage = 1;
    renderQueueTable();
    renderActivePageBase();
  }
});

downloadAgainBtn?.addEventListener('click', () => {
  if (state.lastOutBlob) {
    downloadBlob(state.lastOutBlob, state.lastOutName, state.lastOutMime);
  }
});

function stampPageWithBates(page, batesText, font, opts) {
  const { width, height } = page.getSize();
  const tw = font.widthOfTextAtSize(batesText, opts.fontSize);
  const th = font.heightAtSize(opts.fontSize);
  const [vert, horiz] = opts.position.split('-');

  let x = (width - tw) / 2;
  if (horiz === 'left') x = opts.margin;
  if (horiz === 'right') x = width - opts.margin - tw;

  const y = vert === 'top' ? height - opts.margin - opts.fontSize * 0.88 : opts.margin;

  if (opts.whiteBg) {
    const padX = 5;
    const padY = 3;
    page.drawRectangle({
      x: x - padX,
      y: y - padY,
      width: tw + padX * 2,
      height: th * 0.92 + padY * 2,
      color: opts.whiteRgb,
      borderColor: opts.borderRgb,
      borderWidth: 0.5,
    });
  }

  page.drawText(batesText, {
    x,
    y,
    size: opts.fontSize,
    font,
    color: opts.textRgb,
  });
}

applyBtn?.addEventListener('click', async () => {
  if (!queue.length) return;
  applyBtn.disabled = true;
  resultBox.classList.add('hidden');
  progress.start('Preparing sequential Bates stamps…');

  try {
    const { PDFDocument, StandardFonts, rgb } = await ensurePdfLib();
    const fontMap = {
      CourierBold: StandardFonts.CourierBold,
      HelveticaBold: StandardFonts.HelveticaBold,
      Helvetica: StandardFonts.Helvetica,
      TimesRoman: StandardFonts.TimesRoman,
    };
    const chosenFontKey = fontMap[fontSelect.value] || StandardFonts.CourierBold;
    const { r, g, b } = hexToRgb01(colorInput.value);
    const stampOpts = {
      fontSize: Number(sizeInput.value),
      margin: Number(marginInput.value),
      position: positionSelect.value,
      whiteBg: whiteBgInput.checked,
      textRgb: rgb(r, g, b),
      whiteRgb: rgb(1, 1, 1),
      borderRgb: rgb(0.75, 0.72, 0.68),
    };

    const schedule = computeSchedule();
    const totalPages = queue.reduce((s, q) => s + q.pageCount, 0);
    const firstCode = schedule[0].startCode;
    const lastCode = schedule[schedule.length - 1].endCode;
    const wantMerged = queue.length > 1 && outputModeSelect.value === 'merged';

    let processedPages = 0;

    if (queue.length === 1) {
      const entry = schedule[0];
      const doc = await loadPdfLibDocument(entry.item.bytes);
      const font = await doc.embedFont(chosenFontKey);
      for (let i = 0; i < entry.item.pageCount; i++) {
        processedPages += 1;
        progress.update(15 + Math.round((processedPages / totalPages) * 75), `Stamping ${formatBatesCode(entry.startNum + i)}…`);
        stampPageWithBates(doc.getPage(i), formatBatesCode(entry.startNum + i), font, stampOpts);
      }
      const outBytes = await doc.save();
      const stem = entry.item.name.replace(/\.pdf$/i, '');
      const outName = `${stem}-bates-${entry.startCode}.pdf`;
      state.lastOutBlob = new Blob([outBytes], { type: 'application/pdf' });
      state.lastOutName = outName;
      state.lastOutMime = 'application/pdf';

      progress.done(`Stamped ${totalPages} pages (${firstCode} → ${lastCode})`);
      downloadBlob(outBytes, outName, 'application/pdf');
      resultHeadline.textContent = `🎉 Stamped ${totalPages} pages (${firstCode} → ${lastCode})!`;
      resultMeta.textContent = `${outName} · ${formatBytes(outBytes.byteLength)} · Zero bytes uploaded.`;
    } else if (wantMerged) {
      const mergedDoc = await PDFDocument.create();
      const font = await mergedDoc.embedFont(chosenFontKey);
      for (const entry of schedule) {
        const srcDoc = await loadPdfLibDocument(entry.item.bytes);
        const indices = Array.from({ length: entry.item.pageCount }, (_, i) => i);
        const copied = await mergedDoc.copyPages(srcDoc, indices);
        copied.forEach((page, i) => {
          mergedDoc.addPage(page);
          processedPages += 1;
          progress.update(15 + Math.round((processedPages / totalPages) * 75), `Stamping ${formatBatesCode(entry.startNum + i)}…`);
          stampPageWithBates(page, formatBatesCode(entry.startNum + i), font, stampOpts);
        });
      }
      const outBytes = await mergedDoc.save();
      const outName = `porkfolio-bates-${firstCode}-to-${lastCode}.pdf`;
      state.lastOutBlob = new Blob([outBytes], { type: 'application/pdf' });
      state.lastOutName = outName;
      state.lastOutMime = 'application/pdf';

      progress.done(`Stamped ${totalPages} pages into ${outName}`);
      downloadBlob(outBytes, outName, 'application/pdf');
      resultHeadline.textContent = `🎉 Stamped ${queue.length} PDFs (${firstCode} → ${lastCode}) into 1 PDF!`;
      resultMeta.textContent = `${outName} · ${formatBytes(outBytes.byteLength)} · Zero bytes uploaded.`;
    } else {
      const JSZip = await ensureJsZip();
      const zip = new JSZip();
      for (let idx = 0; idx < schedule.length; idx++) {
        const entry = schedule[idx];
        const doc = await loadPdfLibDocument(entry.item.bytes);
        const font = await doc.embedFont(chosenFontKey);
        for (let i = 0; i < entry.item.pageCount; i++) {
          processedPages += 1;
          progress.update(15 + Math.round((processedPages / totalPages) * 75), `Stamping ${formatBatesCode(entry.startNum + i)}…`);
          stampPageWithBates(doc.getPage(i), formatBatesCode(entry.startNum + i), font, stampOpts);
        }
        const pdfBytes = await doc.save();
        const stem = entry.item.name.replace(/\.pdf$/i, '');
        const cleanName = `${String(idx + 1).padStart(2, '0')}-${stem}-${entry.startCode}_to_${entry.endCode}.pdf`;
        zip.file(cleanName, pdfBytes);
      }
      zip.file('bates-index.csv', buildCsvString());
      progress.update(94, 'Packing stamped PDFs and CSV index into ZIP…');
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const zipName = `porkfolio-bates-${firstCode}-to-${lastCode}.zip`;
      state.lastOutBlob = zipBlob;
      state.lastOutName = zipName;
      state.lastOutMime = 'application/zip';

      progress.done(`Stamped ${queue.length} PDFs (${firstCode} → ${lastCode})!`);
      downloadBlob(zipBlob, zipName, 'application/zip');
      resultHeadline.textContent = `🎉 Stamped ${queue.length} PDFs (${firstCode} → ${lastCode})!`;
      resultMeta.textContent = `${zipName} · ${formatBytes(zipBlob.size)} (includes bates-index.csv) · Zero bytes uploaded.`;
    }

    resultBox.classList.remove('hidden');
    showToast(`Bates stamping finished (${firstCode} → ${lastCode})!`, 'success');
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  } finally {
    applyBtn.disabled = false;
  }
});

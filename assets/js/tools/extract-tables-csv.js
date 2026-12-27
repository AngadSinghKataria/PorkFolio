/**
 * PorkFolio — Extract Tables to CSV / JSON (Scoped Local Tool)
 * Geometric X/Y coordinate clustering over PDF.js text items per page,
 * live column/row tolerance sliders, inline editable preview tables,
 * and RFC-4180 CSV, TSV, JSON, Copy CSV, and multi-page ZIP export.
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
  openPdfJsDocument,
  downloadBlob,
  downloadZip,
  friendlyPdfError,
} from '../pdf-core.js';

initBarnPage({ slug: 'extract-tables-csv' });

renderSpeechTip(
  '#tbl-tip',
  '<strong>Barnaby’s Tip:</strong> If two narrow numeric columns ever lump together, drag <strong>Column Tolerance</strong> down to <code>8–12 pt</code>. Click any cell in the preview table to tweak values before exporting!'
);

const workspaceEl = document.getElementById('tbl-workspace');
const loadedTitleEl = document.getElementById('loaded-title');
const tablesSummaryBadge = document.getElementById('tables-summary-badge');
const colTolSlider = document.getElementById('col-tol-slider');
const colTolVal = document.getElementById('col-tol-val');
const rowTolSlider = document.getElementById('row-tol-slider');
const rowTolVal = document.getElementById('row-tol-val');
const minColsSelect = document.getElementById('min-cols-select');
const headerRowChk = document.getElementById('header-row-chk');
const addRowBtn = document.getElementById('add-row-btn');
const deleteLastRowBtn = document.getElementById('delete-last-row-btn');
const tableTabsEl = document.getElementById('table-tabs');
const emptyNoticeEl = document.getElementById('empty-tables-notice');
const activeTableSection = document.getElementById('active-table-section');
const activeTableTitle = document.getElementById('active-table-title');
const previewTableEl = document.getElementById('preview-table');
const dlCsvBtn = document.getElementById('dl-csv-btn');
const dlTsvBtn = document.getElementById('dl-tsv-btn');
const dlJsonBtn = document.getElementById('dl-json-btn');
const copyCsvBtn = document.getElementById('copy-csv-btn');
const dlZipBtn = document.getElementById('dl-zip-btn');
const swapPdfBtn = document.getElementById('swap-pdf-btn');

const progress = createProgressTrough('#tbl-progress');

let currentBaseName = 'porkfolio-tables';
/** @type {Array<{ pageNum: number, items: Array<{ str: string, x: number, y: number, width: number, height: number }> }>} */
let rawPageItems = [];
/** @type {Array<{ pageNum: number, rows: string[][] }>} */
let detectedTables = [];
let activeIdx = 0;

/**
 * Generate a realistic 2-page PDF containing well-aligned multi-column tables
 * for 1-click testing of geometric X/Y clustering and multi-page ZIP export.
 */
async function createSampleTablePdf() {
  const { PDFDocument, StandardFonts, rgb } = await ensurePdfLib();
  const doc = await PDFDocument.create();
  doc.setTitle('PorkFolio Barn Inventory & Feed Ledger');
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontReg = await doc.embedFont(StandardFonts.Helvetica);

  const drawGridTable = (page, title, cols, rows, startY) => {
    const { width, height } = page.getSize();
    page.drawRectangle({ x: 36, y: height - 90, width: width - 72, height: 52, color: rgb(0.76, 0.23, 0.17) });
    page.drawText(title, { x: 50, y: height - 68, size: 17, font: fontBold, color: rgb(1, 1, 1) });

    let y = startY;
    const rowH = 28;
    const tableW = cols.reduce((s, c) => s + c.w, 0);

    // Header row
    page.drawRectangle({ x: 42, y: y - rowH, width: tableW, height: rowH, color: rgb(0.95, 0.9, 0.82) });
    let x = 42;
    cols.forEach((col) => {
      page.drawText(col.label, { x: x + 6, y: y - 19, size: 10.5, font: fontBold, color: rgb(0.2, 0.14, 0.1) });
      x += col.w;
    });
    y -= rowH;

    // Data rows
    rows.forEach((row, rIdx) => {
      if (rIdx % 2 === 1) {
        page.drawRectangle({ x: 42, y: y - rowH, width: tableW, height: rowH, color: rgb(0.98, 0.97, 0.95) });
      }
      let cx = 42;
      row.forEach((cell, cIdx) => {
        page.drawText(cell, { x: cx + 6, y: y - 19, size: 10, font: fontReg, color: rgb(0.23, 0.16, 0.12) });
        cx += cols[cIdx].w;
      });
      page.drawLine({
        start: { x: 42, y: y - rowH },
        end: { x: 42 + tableW, y: y - rowH },
        thickness: 0.6,
        color: rgb(0.8, 0.74, 0.66),
      });
      y -= rowH;
    });
  };

  // Page 1: Barn Supply Inventory (5 columns)
  const p1 = doc.addPage([595.28, 841.89]);
  drawGridTable(
    p1,
    'Barn Supply Inventory — Q4 2026',
    [
      { label: 'Item Code', w: 80 },
      { label: 'Supply Name', w: 185 },
      { label: 'Category', w: 95 },
      { label: 'Qty', w: 60 },
      { label: 'Unit Price', w: 90 },
    ],
    [
      ['HAY-101', 'Golden Meadow Hay Bale', 'Feed', '45', '$12.00'],
      ['APL-204', 'Orchard Crisp Apples', 'Treats', '18', '$24.50'],
      ['TWN-309', 'Heavy Barn Twine Spool', 'Hardware', '12', '$8.75'],
      ['PNT-412', 'Barn Red Exterior Paint', 'Upkeep', '6', '$38.00'],
      ['LNT-515', 'Solar Pasture Lantern', 'Lighting', '10', '$19.50'],
      ['BKT-618', 'Galvanized Feed Bucket', 'Feed', '14', '$14.25'],
    ],
    715
  );

  // Page 2: Monthly Feed Ledger (4 columns)
  const p2 = doc.addPage([595.28, 841.89]);
  drawGridTable(
    p2,
    'Monthly Pasture Feed Ledger — 2026',
    [
      { label: 'Month', w: 130 },
      { label: 'Hay Bales', w: 120 },
      { label: 'Apples (kg)', w: 120 },
      { label: 'Total Cost', w: 140 },
    ],
    [
      ['July 2026', '38', '62', '$745.00'],
      ['August 2026', '42', '70', '$820.50'],
      ['September 2026', '40', '68', '$792.00'],
      ['October 2026', '46', '85', '$910.25'],
      ['November 2026', '50', '74', '$964.00'],
      ['December 2026', '54', '90', '$1,048.75'],
    ],
    715
  );

  const bytes = await doc.save();
  return new File([bytes], 'porkfolio-barn-tables.pdf', { type: 'application/pdf' });
}

/**
 * Geometric X/Y coordinate clustering over one page's PDF.js text items.
 */
function clusterPageIntoTable(items, { colTolerance, rowTolerance, minCols }) {
  if (!items || !items.length) return [];

  // 1. Group items into visual rows by Y proximity (PDF Y grows upwards, so sort descending)
  const sorted = items.slice().sort((a, b) => b.y - a.y || a.x - b.x);
  const rawRows = [];

  for (const it of sorted) {
    let row = null;
    for (let i = rawRows.length - 1; i >= Math.max(0, rawRows.length - 4); i--) {
      if (Math.abs(rawRows[i].y - it.y) <= rowTolerance) {
        row = rawRows[i];
        break;
      }
    }
    if (!row) {
      row = { y: it.y, items: [it] };
      rawRows.push(row);
    } else {
      row.items.push(it);
    }
  }

  rawRows.sort((a, b) => b.y - a.y);

  // 2. Within each row, merge fragments that are immediately adjacent horizontally into cell segments
  const segmentedRows = rawRows.map((row) => {
    row.items.sort((a, b) => a.x - b.x);
    const segments = [];
    for (const it of row.items) {
      const prev = segments[segments.length - 1];
      const gapThreshold = Math.max(4, Math.min(colTolerance * 0.65, (it.height || 10) * 1.1));
      if (prev && it.x - prev.endX <= gapThreshold) {
        const needsSpace = it.x - prev.endX > (it.height || 10) * 0.16 && !prev.text.endsWith(' ') && !it.str.startsWith(' ');
        prev.text += (needsSpace ? ' ' : '') + it.str;
        prev.endX = Math.max(prev.endX, it.x + it.width);
      } else {
        segments.push({
          x: it.x,
          endX: it.x + it.width,
          text: it.str,
        });
      }
    }
    return segments
      .map((s) => ({ ...s, text: s.text.trim() }))
      .filter((s) => s.text.length > 0);
  });

  // 3. Filter candidate table rows by minCols
  const candidateRows = segmentedRows.filter((segs) => segs.length >= minCols);
  if (!candidateRows.length) return [];

  // 4. Cluster segment X start positions into column anchor centroids
  const allXs = [];
  for (const segs of candidateRows) {
    for (const s of segs) allXs.push(s.x);
  }
  allXs.sort((a, b) => a - b);

  const clusters = [];
  for (const x of allXs) {
    const last = clusters[clusters.length - 1];
    if (last && x - last.mean <= colTolerance) {
      last.values.push(x);
      last.mean = last.values.reduce((sum, v) => sum + v, 0) / last.values.length;
    } else {
      clusters.push({ values: [x], mean: x });
    }
  }

  const colAnchors = clusters.map((c) => c.mean);
  const colCount = colAnchors.length;

  // 5. Assign each row's segments to nearest column anchor
  const matrix = candidateRows.map((segs) => {
    const rowArr = new Array(colCount).fill('');
    for (const seg of segs) {
      let bestCol = 0;
      let bestDist = Math.abs(seg.x - colAnchors[0]);
      for (let c = 1; c < colCount; c++) {
        const d = Math.abs(seg.x - colAnchors[c]);
        if (d < bestDist) {
          bestDist = d;
          bestCol = c;
        }
      }
      rowArr[bestCol] = rowArr[bestCol] ? `${rowArr[bestCol]} ${seg.text}` : seg.text;
    }
    return rowArr;
  });

  // 6. Drop completely empty columns
  const nonEmptyColIndices = [];
  for (let c = 0; c < colCount; c++) {
    if (matrix.some((r) => r[c].trim().length > 0)) {
      nonEmptyColIndices.push(c);
    }
  }
  return matrix.map((r) => nonEmptyColIndices.map((c) => r[c]));
}

function rebuildTablesFromRaw() {
  const colTolerance = Number(colTolSlider.value) || 18;
  const rowTolerance = Number(rowTolSlider.value) || 6;
  const minCols = Number(minColsSelect.value) || 2;

  detectedTables = [];
  for (const p of rawPageItems) {
    const rows = clusterPageIntoTable(p.items, { colTolerance, rowTolerance, minCols });
    if (rows.length > 0) {
      detectedTables.push({ pageNum: p.pageNum, rows });
    }
  }

  if (activeIdx >= detectedTables.length) activeIdx = 0;
  renderTabsAndActiveTable();
}

function renderTabsAndActiveTable() {
  const totalTables = detectedTables.length;
  tablesSummaryBadge.textContent = `${totalTables} table${totalTables === 1 ? '' : 's'} detected`;

  if (!totalTables) {
    tableTabsEl.innerHTML = '';
    emptyNoticeEl.classList.remove('hidden');
    activeTableSection.classList.add('hidden');
    return;
  }

  emptyNoticeEl.classList.add('hidden');
  activeTableSection.classList.remove('hidden');

  tableTabsEl.innerHTML = detectedTables
    .map(
      (t, idx) => `
      <button type="button" class="table-tab-btn ${idx === activeIdx ? 'is-active' : ''}" role="tab" aria-selected="${idx === activeIdx}" data-tab-idx="${idx}">
        Page ${t.pageNum} (${t.rows.length}×${t.rows[0]?.length || 0})
      </button>
    `
    )
    .join('');

  tableTabsEl.querySelectorAll('[data-tab-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeIdx = Number(btn.dataset.tabIdx);
      renderTabsAndActiveTable();
    });
  });

  renderActiveEditableTable();
}

function renderActiveEditableTable() {
  const tableObj = detectedTables[activeIdx];
  if (!tableObj) return;

  const hasHeader = Boolean(headerRowChk.checked);
  const rows = tableObj.rows;
  const colCount = rows[0]?.length || 0;

  activeTableTitle.textContent = `Page ${tableObj.pageNum} — ${rows.length} row${rows.length === 1 ? '' : 's'} × ${colCount} column${colCount === 1 ? '' : 's'}`;

  let html = '';
  if (hasHeader && rows.length > 0) {
    html += `<thead><tr><th class="row-num-col">#</th>${rows[0]
      .map(
        (cell, cIdx) =>
          `<th contenteditable="true" data-r="0" data-c="${cIdx}">${escapeHtml(cell)}</th>`
      )
      .join('')}</tr></thead>`;
  }

  const startBody = hasHeader ? 1 : 0;
  html += '<tbody>';
  for (let r = startBody; r < rows.length; r++) {
    html += `<tr><td class="row-num-col">${r + 1}</td>${rows[r]
      .map(
        (cell, cIdx) =>
          `<td contenteditable="true" data-r="${r}" data-c="${cIdx}">${escapeHtml(cell)}</td>`
      )
      .join('')}</tr>`;
  }
  html += '</tbody>';

  previewTableEl.innerHTML = html;

  previewTableEl.querySelectorAll('[contenteditable="true"]').forEach((cellEl) => {
    cellEl.addEventListener('input', () => {
      const r = Number(cellEl.dataset.r);
      const c = Number(cellEl.dataset.c);
      if (tableObj.rows[r] && c < tableObj.rows[r].length) {
        tableObj.rows[r][c] = cellEl.textContent || '';
      }
    });
  });
}

function serializeDelimited(rows, delimiter) {
  return rows
    .map((row) =>
      row
        .map((val) => {
          const s = String(val ?? '');
          if (delimiter === '\t') {
            return s.replace(/\t/g, ' ').replace(/\r?\n/g, ' ');
          }
          if (/[",\r\n]/.test(s)) {
            return `"${s.replace(/"/g, '""')}"`;
          }
          return s;
        })
        .join(delimiter)
    )
    .join('\r\n');
}

function serializeJson(rows, useHeader) {
  if (!useHeader || rows.length < 2) {
    return JSON.stringify(rows, null, 2);
  }
  const headers = rows[0].map((h, i) => (h.trim() ? h.trim() : `column_${i + 1}`));
  const records = rows.slice(1).map((r) => {
    const obj = {};
    headers.forEach((h, i) => {
      obj[h] = r[i] ?? '';
    });
    return obj;
  });
  return JSON.stringify(records, null, 2);
}

const dropzone = mountDropzone('#tbl-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'detective',
  title: 'Drop a PDF with tables to extract CSV / JSON',
  subtitle: 'Geometric X/Y clustering reconstructs rows & columns locally with live editing.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Sample Table PDF',
  onFiles: (files) => loadPdf(files[0]),
  onSample: async () => {
    progress.start('Baking a 2-page sample inventory & ledger PDF…');
    try {
      const sampleFile = await createSampleTablePdf();
      progress.hide();
      await loadPdf(sampleFile);
      showToast('Detected 2 sample tables! Tune tolerance, edit any cell, or download CSV/JSON/ZIP.', 'success');
    } catch (err) {
      progress.hide();
      showToast(friendlyPdfError(err), 'error');
    }
  },
});

swapPdfBtn?.addEventListener('click', () => dropzone?.openPicker());

async function loadPdf(file) {
  if (!file) return;
  progress.start(`Scanning coordinates in "${file.name}"…`);
  try {
    const bytes = await readFileAsBytes(file);
    const pdfJsDoc = await openPdfJsDocument(bytes);
    const total = pdfJsDoc.numPages;

    rawPageItems = [];
    try {
      for (let p = 1; p <= total; p++) {
        progress.update(
          Math.round((p / total) * 90),
          `Reading text coordinates on page ${p} of ${total}…`
        );
        const page = await pdfJsDoc.getPage(p);
        const tc = await page.getTextContent();
        const items = (tc.items || [])
          .filter((it) => typeof it.str === 'string' && it.str.trim().length > 0)
          .map((it) => {
            const tr = it.transform || [1, 0, 0, 1, 0, 0];
            return {
              str: it.str,
              x: tr[4],
              y: tr[5],
              width: it.width || Math.max(4, it.str.length * 5),
              height: Math.abs(tr[3]) || it.height || 10,
            };
          });
        rawPageItems.push({ pageNum: p, items });
      }
    } finally {
      await pdfJsDoc.destroy();
    }

    currentBaseName = file.name.replace(/\.pdf$/i, '') || 'porkfolio-tables';
    loadedTitleEl.textContent = `${file.name} (${formatBytes(bytes.byteLength)})`;
    activeIdx = 0;

    rebuildTablesFromRaw();
    workspaceEl.classList.remove('hidden');
    progress.done(`Scanned ${total} page${total === 1 ? '' : 's'} — found ${detectedTables.length} table${detectedTables.length === 1 ? '' : 's'}!`);
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

colTolSlider?.addEventListener('input', () => {
  colTolVal.textContent = `${colTolSlider.value} pt`;
  rebuildTablesFromRaw();
});
rowTolSlider?.addEventListener('input', () => {
  rowTolVal.textContent = `${rowTolSlider.value} pt`;
  rebuildTablesFromRaw();
});
minColsSelect?.addEventListener('change', rebuildTablesFromRaw);
headerRowChk?.addEventListener('change', renderActiveEditableTable);

addRowBtn?.addEventListener('click', () => {
  const t = detectedTables[activeIdx];
  if (!t || !t.rows.length) return;
  const cols = t.rows[0].length;
  t.rows.push(new Array(cols).fill(''));
  renderTabsAndActiveTable();
});

deleteLastRowBtn?.addEventListener('click', () => {
  const t = detectedTables[activeIdx];
  if (!t || t.rows.length <= 1) return;
  t.rows.pop();
  renderTabsAndActiveTable();
});

dlCsvBtn?.addEventListener('click', () => {
  const t = detectedTables[activeIdx];
  if (!t) return;
  const csv = '\uFEFF' + serializeDelimited(t.rows, ',');
  const name = `${currentBaseName}-page-${t.pageNum}.csv`;
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), name, 'text/csv;charset=utf-8');
  showToast(`Downloaded ${name}!`, 'success');
});

dlTsvBtn?.addEventListener('click', () => {
  const t = detectedTables[activeIdx];
  if (!t) return;
  const tsv = serializeDelimited(t.rows, '\t');
  const name = `${currentBaseName}-page-${t.pageNum}.tsv`;
  downloadBlob(new Blob([tsv], { type: 'text/tab-separated-values;charset=utf-8' }), name, 'text/tab-separated-values;charset=utf-8');
  showToast(`Downloaded ${name}!`, 'success');
});

dlJsonBtn?.addEventListener('click', () => {
  const t = detectedTables[activeIdx];
  if (!t) return;
  const json = serializeJson(t.rows, Boolean(headerRowChk.checked));
  const name = `${currentBaseName}-page-${t.pageNum}.json`;
  downloadBlob(new Blob([json], { type: 'application/json;charset=utf-8' }), name, 'application/json;charset=utf-8');
  showToast(`Downloaded ${name}!`, 'success');
});

copyCsvBtn?.addEventListener('click', async () => {
  const t = detectedTables[activeIdx];
  if (!t) return;
  const csv = serializeDelimited(t.rows, ',');
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(csv);
    } else {
      const ta = document.createElement('textarea');
      ta.value = csv;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    showToast('Copied table CSV to clipboard!', 'success');
  } catch {
    showToast('Could not access clipboard automatically.', 'error');
  }
});

dlZipBtn?.addEventListener('click', async () => {
  if (!detectedTables.length) return;
  dlZipBtn.disabled = true;
  try {
    const useHeader = Boolean(headerRowChk.checked);
    const entries = detectedTables.map((t) => ({
      name: `${currentBaseName}-page-${t.pageNum}.csv`,
      data: '\uFEFF' + serializeDelimited(t.rows, ','),
    }));
    const combinedJson = JSON.stringify(
      detectedTables.map((t) => ({
        page: t.pageNum,
        data: JSON.parse(serializeJson(t.rows, useHeader)),
      })),
      null,
      2
    );
    entries.push({ name: `${currentBaseName}-all-tables.json`, data: combinedJson });

    const zipName = `${currentBaseName}-tables.zip`;
    await downloadZip(entries, zipName);
    showToast(`Downloaded ${zipName} (${detectedTables.length} CSV table${detectedTables.length === 1 ? '' : 's'} + JSON)!`, 'success');
  } catch (err) {
    showToast(err?.message || 'Could not build ZIP bundle.', 'error');
  } finally {
    dlZipBtn.disabled = false;
  }
});

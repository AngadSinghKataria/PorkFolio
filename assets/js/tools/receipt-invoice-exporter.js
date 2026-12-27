/**
 * PorkFolio — Receipt & Invoice CSV / JSON Exporter
 * Batch-extracts text from digital invoice PDFs via pdf.js, parses vendor, invoice #,
 * date, currency, line items, tax/GST, and totals with client-side heuristics,
 * renders an editable accounting review table, and exports QuickBooks/Xero/Tally CSV or JSON.
 */

import {
  initBarnPage,
  mountDropzone,
  createProgressTrough,
  showToast,
  renderSpeechTip,
  escapeHtml,
} from '../barn-ui.js';

import {
  ensurePdfLib,
  readFileAsBytes,
  openPdfJsDocument,
  downloadBlob,
  friendlyPdfError,
} from '../pdf-core.js';

initBarnPage({ slug: 'receipt-invoice-exporter' });

renderSpeechTip(
  '#inv-tip',
  '<strong>Barnaby’s Tip:</strong> Click any cell in the accounting table to tweak a vendor name or tax figure — the summary totals and QuickBooks/Xero/Tally CSV export update instantaneously!'
);

const workspaceEl = document.getElementById('inv-workspace');
const tableBody = document.getElementById('inv-table-body');
const statCount = document.getElementById('stat-inv-count');
const statItems = document.getElementById('stat-inv-items');
const statTax = document.getElementById('stat-inv-tax');
const statTotal = document.getElementById('stat-inv-total');
const addMoreBtn = document.getElementById('inv-add-more-btn');
const clearBtn = document.getElementById('inv-clear-btn');
const exportCsvBtn = document.getElementById('inv-export-csv-btn');
const exportLinesCsvBtn = document.getElementById('inv-export-lines-csv-btn');
const exportJsonBtn = document.getElementById('inv-export-json-btn');

const progress = createProgressTrough('#inv-progress');

/** @type {Array<{ id: string, fileName: string, vendor: string, invoiceNumber: string, date: string, currency: string, subtotal: string, tax: string, total: string, notes: string, lineItems: Array<{ description: string, amount: string }>, expanded: boolean }>} */
let invoices = [];

/** Generate 3 realistic digital sample invoices with different vendors, currencies, GST/Tax, and line items */
async function createSampleInvoices() {
  const { PDFDocument, StandardFonts, rgb } = await ensurePdfLib();
  const specs = [
    {
      file: 'invoice-golden-pasture-hay.pdf',
      vendor: 'Golden Pasture Feed & Supply LLC',
      invNo: 'INV-2026-4108',
      date: '2026-12-12',
      currencySym: '$',
      currencyCode: 'USD',
      items: [
        ['Organic Clover Hay Bales (10 units)', '240.00'],
        ['Cedar Fence Posts (8 units)', '128.00'],
        ['Barn Door Steel Hinges (4 pairs)', '52.00'],
      ],
      subtotal: '420.00',
      taxLabel: 'Sales Tax (8%)',
      tax: '33.60',
      total: '453.60',
    },
    {
      file: 'invoice-saffron-cloud-india.pdf',
      vendor: 'Saffron Barn Tech Pvt. Ltd.',
      invNo: 'GST-26-0914',
      date: '2026-12-19',
      currencySym: 'INR ',
      currencyCode: 'INR',
      items: [
        ['Solar Fence Sensor Kit', '4500.00'],
        ['Weatherproof Junction Box', '1500.00'],
      ],
      subtotal: '6000.00',
      taxLabel: 'GST (18%)',
      tax: '1080.00',
      total: '7080.00',
    },
    {
      file: 'invoice-alpine-milling-eu.pdf',
      vendor: 'Alpine Grain & Milling GmbH',
      invNo: 'INV-EU-7721',
      date: '2026-12-24',
      currencySym: 'EUR ',
      currencyCode: 'EUR',
      items: [
        ['Stone-Milled Oat Mix 50kg', '185.00'],
        ['Eco Compostable Paper Sacks', '65.00'],
      ],
      subtotal: '250.00',
      taxLabel: 'VAT (19%)',
      tax: '47.50',
      total: '297.50',
    },
  ];

  const files = [];
  for (const s of specs) {
    const doc = await PDFDocument.create();
    const page = doc.addPage([595.28, 841.89]);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const reg = await doc.embedFont(StandardFonts.Helvetica);

    page.drawText(s.vendor, { x: 48, y: 780, size: 18, font: bold, color: rgb(0.2, 0.14, 0.1) });
    page.drawText('TAX INVOICE', { x: 430, y: 780, size: 16, font: bold, color: rgb(0.76, 0.23, 0.17) });
    page.drawText(`Invoice Number: ${s.invNo}`, { x: 48, y: 740, size: 11, font: reg });
    page.drawText(`Invoice Date: ${s.date}`, { x: 48, y: 720, size: 11, font: reg });
    page.drawText(`Currency: ${s.currencyCode}`, { x: 48, y: 700, size: 11, font: reg });

    page.drawText('Description', { x: 48, y: 650, size: 11, font: bold });
    page.drawText('Amount', { x: 455, y: 650, size: 11, font: bold });
    page.drawLine({ start: { x: 48, y: 642 }, end: { x: 540, y: 642 }, thickness: 1 });

    let y = 620;
    for (const [desc, amt] of s.items) {
      page.drawText(desc, { x: 48, y, size: 11, font: reg });
      page.drawText(`${s.currencySym}${amt}`, { x: 445, y, size: 11, font: reg });
      y -= 26;
    }

    y -= 24;
    page.drawLine({ start: { x: 310, y: y + 14 }, end: { x: 540, y: y + 14 }, thickness: 1 });
    page.drawText(`Subtotal: ${s.currencySym}${s.subtotal}`, { x: 340, y, size: 11, font: reg });
    y -= 24;
    page.drawText(`${s.taxLabel}: ${s.currencySym}${s.tax}`, { x: 340, y, size: 11, font: reg });
    y -= 28;
    page.drawText(`Grand Total: ${s.currencySym}${s.total}`, { x: 340, y, size: 13, font: bold, color: rgb(0.23, 0.49, 0.27) });

    const bytes = await doc.save();
    files.push(new File([bytes], s.file, { type: 'application/pdf' }));
  }
  return files;
}

const dropzone = mountDropzone('#inv-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: true,
  mascot: 'detective',
  title: 'Drop one or more invoice / receipt PDFs',
  subtitle: 'Batch-parse vendor, invoice #, date, GST/tax, line items, and totals locally.',
  buttonText: 'Choose Invoice PDFs',
  sampleLabel: 'Try with 3 Sample Invoices',
  onFiles: (files) => processInvoiceFiles(files),
  onSample: async () => {
    progress.start('Baking 3 realistic multi-currency sample invoices…');
    const files = await createSampleInvoices();
    progress.hide();
    await processInvoiceFiles(files);
    showToast('Parsed 3 sample invoices (USD, INR GST, EUR VAT)! Inspect or export CSV/JSON.', 'success');
  },
});

addMoreBtn?.addEventListener('click', () => dropzone?.openPicker());
clearBtn?.addEventListener('click', () => {
  invoices = [];
  renderTable();
  workspaceEl.classList.add('hidden');
});

/** Reconstruct visual text lines sorted top-to-bottom, left-to-right from PDF.js getTextContent() */
async function extractLinesFromPdf(bytes) {
  const doc = await openPdfJsDocument(bytes);
  const allLines = [];
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      const buckets = [];
      for (const item of content.items) {
        const str = (item.str || '').trim();
        if (!str) continue;
        const y = Math.round((item.transform?.[5] ?? 0) / 4) * 4;
        const x = item.transform?.[4] ?? 0;
        let bucket = buckets.find((b) => Math.abs(b.y - y) <= 5);
        if (!bucket) {
          bucket = { y, parts: [] };
          buckets.push(bucket);
        }
        bucket.parts.push({ x, str });
      }
      buckets.sort((a, b) => b.y - a.y);
      for (const b of buckets) {
        b.parts.sort((a, c) => a.x - c.x);
        allLines.push(b.parts.map((pt) => pt.str).join(' '));
      }
    }
  } finally {
    await doc.destroy();
  }
  return allLines;
}

function parseAmountNum(raw) {
  const cleaned = String(raw || '').replace(/[^\d.,-]/g, '').replace(/,(?=\d{3}(?:\D|$))/g, '');
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** Smart client-side accounting heuristic parser */
function parseInvoiceFromLines(lines, fileName) {
  const fullText = lines.join('\n');

  // 1. Vendor (first substantive non-header line)
  let vendor = '';
  for (const line of lines.slice(0, 6)) {
    const cleaned = line.replace(/\b(TAX\s+)?INVOICE\b|\bRECEIPT\b|\bBILL\b/gi, '').trim();
    if (cleaned.length >= 3 && !/^(invoice|date|bill to|page \d)/i.test(cleaned)) {
      vendor = cleaned;
      break;
    }
  }
  if (!vendor) vendor = fileName.replace(/\.pdf$/i, '');

  // 2. Invoice Number
  let invoiceNumber = '';
  const invMatch = fullText.match(/(?:invoice\s*(?:no\.?|number|#)|receipt\s*(?:no\.?|#)|bill\s*no\.?)\s*[:#-]?\s*([A-Z0-9][A-Z0-9/_-]{2,28})/i);
  if (invMatch) {
    invoiceNumber = invMatch[1].trim();
  } else {
    const fallbackId = fullText.match(/\b((?:INV|GST|REC|BILL)[-_][A-Z0-9-]{3,20})\b/i);
    if (fallbackId) invoiceNumber = fallbackId[1];
  }

  // 3. Date
  let date = '';
  const datePatterns = [
    /(?:invoice\s*date|date\s*of\s*issue|bill\s*date|date)\s*[:#-]?\s*(\d{4}[-/]\d{1,2}[-/]\d{1,2})/i,
    /(?:invoice\s*date|date)\s*[:#-]?\s*(\d{1,2}[-/]\d{1,2}[-/]\d{2,4})/i,
    /(?:invoice\s*date|date)\s*[:#-]?\s*([A-Z][a-z]{2,8}\s+\d{1,2},?\s+\d{4})/i,
    /\b(\d{4}-\d{2}-\d{2})\b/,
    /\b(\d{1,2}\/\d{1,2}\/\d{4})\b/,
  ];
  for (const re of datePatterns) {
    const m = fullText.match(re);
    if (m) {
      date = m[1].trim();
      break;
    }
  }

  // 4. Currency
  let currency = 'USD';
  if (/\bINR\b|₹|\bRs\.?\b/i.test(fullText)) currency = 'INR';
  else if (/\bEUR\b|€/i.test(fullText)) currency = 'EUR';
  else if (/\bGBP\b|£/i.test(fullText)) currency = 'GBP';
  else if (/\bCAD\b/i.test(fullText)) currency = 'CAD';
  else if (/\bAUD\b/i.test(fullText)) currency = 'AUD';
  else if (/\bUSD\b|\$/i.test(fullText)) currency = 'USD';

  // 5. Subtotal, Tax/GST, Grand Total
  const amountPattern = /(?:\$|€|£|₹|USD|INR|EUR|GBP|Rs\.?)?\s*([\d,]+(?:\.\d{1,2})?)/i;
  let subtotal = '';
  let tax = '';
  let total = '';
  const lineItems = [];

  for (const line of lines) {
    const lower = line.toLowerCase();
    const trailingAmt = line.match(/(?:\$|€|£|₹|USD|INR|EUR|GBP|Rs\.?)?\s*([\d,]+\.\d{2})\s*$/i);

    if (/\b(grand\s*total|total\s*due|amount\s*due|net\s*payable|balance\s*due|total\s*amount)\b/i.test(lower) || /^total\s*[:]/i.test(lower)) {
      const m = line.match(new RegExp(`(?:total|due|payable)[^\\d]*${amountPattern.source}`, 'i')) || trailingAmt;
      if (m) total = (parseAmountNum(m[1]) ?? '').toString();
    } else if (/\b(sub[\s-]*total|taxable\s*value)\b/i.test(lower)) {
      const m = line.match(new RegExp(`(?:sub[\\s-]*total|taxable)[^\\d]*${amountPattern.source}`, 'i')) || trailingAmt;
      if (m) subtotal = (parseAmountNum(m[1]) ?? '').toString();
    } else if (/\b(gst|cgst|sgst|igst|vat|sales\s*tax|tax)\b/i.test(lower) && !/\btax\s+invoice\b/i.test(lower)) {
      const m = trailingAmt || line.match(new RegExp(`(?:gst|vat|tax)[^\\d]*${amountPattern.source}`, 'i'));
      if (m) {
        const val = parseAmountNum(m[1]);
        if (val !== null) {
          const prev = parseAmountNum(tax) || 0;
          tax = (prev + val).toFixed(2);
        }
      }
    } else if (trailingAmt) {
      const desc = line.slice(0, trailingAmt.index).replace(/[:|-]+$/, '').trim();
      if (desc.length >= 3 && !/^(invoice|date|currency|page|description)/i.test(desc)) {
        lineItems.push({
          description: desc,
          amount: (parseAmountNum(trailingAmt[1]) ?? 0).toFixed(2),
        });
      }
    }
  }

  // Fallback total calculation if missing
  if (!subtotal && lineItems.length) {
    subtotal = lineItems.reduce((s, li) => s + (parseAmountNum(li.amount) || 0), 0).toFixed(2);
  }
  if (!total && subtotal) {
    total = ((parseAmountNum(subtotal) || 0) + (parseAmountNum(tax) || 0)).toFixed(2);
  }
  const fmt = (v) => {
    const n = parseAmountNum(v);
    return n !== null ? n.toFixed(2) : '';
  };

  return {
    id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    fileName,
    vendor,
    invoiceNumber: invoiceNumber || '—',
    date: date || '',
    currency,
    subtotal: fmt(subtotal),
    tax: fmt(tax) || '0.00',
    total: fmt(total),
    notes: lines.length === 0 ? 'Scanned image PDF? Try OCR stall first' : '',
    lineItems,
    expanded: false,
  };
}

async function processInvoiceFiles(files) {
  if (!files || !files.length) return;
  progress.start(`Parsing ${files.length} invoice PDF${files.length === 1 ? '' : 's'}…`);

  let added = 0;
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    progress.update(
      10 + Math.round(((i + 0.5) / files.length) * 85),
      `Extracting fields from "${file.name}" (${i + 1}/${files.length})…`
    );
    try {
      const bytes = await readFileAsBytes(file);
      const lines = await extractLinesFromPdf(bytes);
      const parsed = parseInvoiceFromLines(lines, file.name);
      invoices.push(parsed);
      added += 1;
    } catch (err) {
      showToast(`${file.name}: ${friendlyPdfError(err)}`, 'error', 6500);
    }
  }

  progress.hide();
  if (added > 0) {
    workspaceEl.classList.remove('hidden');
    renderTable();
  }
}

function updateSummaryStats() {
  const totalLines = invoices.reduce((sum, inv) => sum + inv.lineItems.length, 0);
  const sumTax = invoices.reduce((sum, inv) => sum + (parseAmountNum(inv.tax) || 0), 0);
  const sumTotal = invoices.reduce((sum, inv) => sum + (parseAmountNum(inv.total) || 0), 0);

  statCount.textContent = String(invoices.length);
  statItems.textContent = String(totalLines);
  statTax.textContent = sumTax.toFixed(2);
  statTotal.textContent = sumTotal.toFixed(2);
}

function renderTable() {
  if (!invoices.length) {
    tableBody.innerHTML = '';
    updateSummaryStats();
    return;
  }

  tableBody.innerHTML = invoices
    .map(
      (inv) => `
      <tr data-inv-id="${inv.id}">
        <td><input class="inv-cell-input" data-field="vendor" value="${escapeHtml(inv.vendor)}" aria-label="Vendor"></td>
        <td><input class="inv-cell-input mono" data-field="invoiceNumber" value="${escapeHtml(inv.invoiceNumber)}" aria-label="Invoice Number" style="min-width:110px;"></td>
        <td><input class="inv-cell-input mono" data-field="date" value="${escapeHtml(inv.date)}" aria-label="Date" style="min-width:102px;"></td>
        <td><input class="inv-cell-input mono" data-field="currency" value="${escapeHtml(inv.currency)}" aria-label="Currency" style="width:62px;"></td>
        <td><input class="inv-cell-input mono" data-field="subtotal" value="${escapeHtml(inv.subtotal)}" aria-label="Subtotal" style="width:86px;"></td>
        <td><input class="inv-cell-input mono" data-field="tax" value="${escapeHtml(inv.tax)}" aria-label="Tax or GST" style="width:82px;"></td>
        <td><input class="inv-cell-input mono" data-field="total" value="${escapeHtml(inv.total)}" aria-label="Grand Total" style="width:90px; font-weight:700;"></td>
        <td>
          <button type="button" class="btn btn-sm btn-paper" data-toggle-items="${inv.id}">
            ${inv.lineItems.length} item${inv.lineItems.length === 1 ? '' : 's'} ${inv.expanded ? '▴' : '▾'}
          </button>
        </td>
        <td><input class="inv-cell-input" data-field="notes" value="${escapeHtml(inv.notes)}" placeholder="Category / note" aria-label="Notes"></td>
        <td>
          <button type="button" class="btn btn-sm btn-barn btn-icon" data-remove-inv="${inv.id}" title="Remove row" aria-label="Remove invoice row">✕</button>
        </td>
      </tr>
      ${
        inv.expanded
          ? `<tr><td colspan="10" class="inv-items-drawer">
              <strong>Source File:</strong> <code>${escapeHtml(inv.fileName)}</code>
              ${
                inv.lineItems.length
                  ? `<ul class="inv-items-list">${inv.lineItems
                      .map((li) => `<li>${escapeHtml(li.description)} — <strong class="mono">${escapeHtml(inv.currency)} ${escapeHtml(li.amount)}</strong></li>`)
                      .join('')}</ul>`
                  : `<p class="mb-0 mt-1 text-muted">No separate line items detected on this PDF.</p>`
              }
            </td></tr>`
          : ''
      }
    `
    )
    .join('');

  tableBody.querySelectorAll('tr[data-inv-id] .inv-cell-input').forEach((input) => {
    input.addEventListener('input', () => {
      const id = input.closest('tr').dataset.invId;
      const target = invoices.find((x) => x.id === id);
      if (target) {
        target[input.dataset.field] = input.value;
        updateSummaryStats();
      }
    });
  });

  tableBody.querySelectorAll('[data-toggle-items]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = invoices.find((x) => x.id === btn.dataset.toggleItems);
      if (target) {
        target.expanded = !target.expanded;
        renderTable();
      }
    });
  });

  tableBody.querySelectorAll('[data-remove-inv]').forEach((btn) => {
    btn.addEventListener('click', () => {
      invoices = invoices.filter((x) => x.id !== btn.dataset.removeInv);
      renderTable();
      if (!invoices.length) workspaceEl.classList.add('hidden');
    });
  });

  updateSummaryStats();
}

function csvEscape(val) {
  const s = String(val ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

exportCsvBtn?.addEventListener('click', () => {
  if (!invoices.length) return;
  const headers = ['Date', 'InvoiceNumber', 'Vendor', 'Currency', 'Subtotal', 'TaxGST', 'GrandTotal', 'LineItemCount', 'FileName', 'Notes'];
  const lines = [headers.join(',')];
  for (const inv of invoices) {
    lines.push(
      [
        inv.date,
        inv.invoiceNumber,
        inv.vendor,
        inv.currency,
        inv.subtotal,
        inv.tax,
        inv.total,
        inv.lineItems.length,
        inv.fileName,
        inv.notes,
      ]
        .map(csvEscape)
        .join(',')
    );
  }
  downloadBlob(new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), 'porkfolio-invoices-accounting.csv', 'text/csv');
  showToast('Exported accounting CSV (QuickBooks/Xero/Tally compatible)!', 'success');
});

exportLinesCsvBtn?.addEventListener('click', () => {
  if (!invoices.length) return;
  const headers = ['Date', 'InvoiceNumber', 'Vendor', 'Currency', 'LineDescription', 'LineAmount', 'FileName'];
  const lines = [headers.join(',')];
  for (const inv of invoices) {
    const items = inv.lineItems.length ? inv.lineItems : [{ description: '(Summary Total)', amount: inv.total }];
    for (const li of items) {
      lines.push([inv.date, inv.invoiceNumber, inv.vendor, inv.currency, li.description, li.amount, inv.fileName].map(csvEscape).join(','));
    }
  }
  downloadBlob(new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), 'porkfolio-invoice-line-items.csv', 'text/csv');
  showToast('Exported detailed Line-Items CSV!', 'success');
});

exportJsonBtn?.addEventListener('click', () => {
  if (!invoices.length) return;
  const payload = {
    exportedAtUtc: new Date().toISOString(),
    tool: 'PorkFolio Receipt & Invoice Exporter (100% Local)',
    count: invoices.length,
    invoices: invoices.map(({ id, expanded, ...rest }) => rest),
  };
  downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), 'porkfolio-invoices.json', 'application/json');
  showToast('Exported structured accounting JSON!', 'success');
});

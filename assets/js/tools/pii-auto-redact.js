/**
 * PorkFolio — PII Auto-Redaction Scanner
 * Scans every PDF page via PDF.js for Aadhaar, PAN, US SSN, Luhn credit/debit cards,
 * Indian bank IFSC/account numbers, emails, and phone numbers — then permanently
 * raster-redacts all selected matches so underlying text is 100% destroyed.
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

initBarnPage({ slug: 'pii-auto-redact' });

renderSpeechTip(
  '#pii-tip',
  '<strong>Barnaby’s Detective Note:</strong> Credit &amp; debit card candidates pass a real <strong>Luhn checksum</strong>, and after pixel-burning every checked match, Barnaby re-scans the output PDF with <code>PDF.js</code> to verify zero redacted PII text survived!'
);

function luhnCheck(numStr) {
  const digits = numStr.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = parseInt(digits[i], 10);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

const PII_DETECTORS = [
  {
    type: 'card',
    label: 'Credit / Debit Card',
    regex: /(?<!\d)(?:\d[ -]?){13,19}(?!\d)/g,
    validate: (raw) => {
      const digits = raw.replace(/\D/g, '');
      return digits.length >= 13 && digits.length <= 19 && /^[23456]/.test(digits) && luhnCheck(digits);
    },
  },
  {
    type: 'aadhaar',
    label: 'Aadhaar (IN)',
    regex: /(?<!\d)[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}(?!\d)/g,
    validate: (raw) => raw.replace(/\D/g, '').length === 12,
  },
  {
    type: 'pan',
    label: 'PAN Card (IN)',
    regex: /\b[A-Z]{5}\d{4}[A-Z]\b/g,
  },
  {
    type: 'ssn',
    label: 'US SSN',
    regex: /\b(?!000|666|9\d\d)\d{3}[-\s](?!00)\d{2}[-\s](?!0000)\d{4}\b/g,
  },
  {
    type: 'ifsc',
    label: 'Bank IFSC (IN)',
    regex: /\b[A-Z]{4}0[A-Z0-9]{6}\b/g,
  },
  {
    type: 'bank_ac',
    label: 'Bank Account',
    regex: /(?:A\/C|Account|Acct|Acc\.?)\s*(?:No\.?|Number|#|:)?\s*[:#-]?\s*(\d{9,18})\b/gi,
    extractGroup: 1,
  },
  {
    type: 'email',
    label: 'Email',
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  },
  {
    type: 'phone',
    label: 'Phone',
    regex: /(?:\+91[\s-]?(?:[6-9]\d{4}[\s-]?\d{5}|[6-9]\d{9})\b|\+1[\s-]?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b|\(\d{3}\)\s?\d{3}[-\s]\d{4}\b|(?<!\d)[6-9]\d{9}(?!\d))/g,
  },
];

/** Build a 2-page synthetic PII test PDF containing ALL 7 categories (fake data only!) */
async function createSyntheticPiiSample() {
  const { PDFDocument, StandardFonts, rgb } = await ensurePdfLib();
  const doc = await PDFDocument.create();
  doc.setTitle('Synthetic KYC Compliance Test Sheet');
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const reg = await doc.embedFont(StandardFonts.Helvetica);

  const pagesData = [
    {
      heading: 'Page 1 — Synthetic KYC & Identity Profile (Fake Test Data)',
      lines: [
        'Applicant Name: Barnaby T. Pig (Test Record)',
        'Indian Aadhaar Number: 2345 6789 0123',
        'Indian PAN Card: ABCDE1234F',
        'US Social Security Number (SSN): 123-45-6789',
        'Primary Email: barnaby.pig@example.com',
        'Mobile Phone: +91 98765 43210',
      ],
    },
    {
      heading: 'Page 2 — Synthetic Banking & Payment Details (Fake Test Data)',
      lines: [
        'Corporate Visa Card (Luhn Test): 4532 0151 1283 0366',
        'State Barn Bank IFSC: SBIN0001234',
        'Settlement Bank Account No: 309845120045',
        'Secondary Contact Email: accounts.barn@porkfolio-demo.org',
        'US Office Phone: +1 (415) 555-0199',
        'Note: Every identifier above is 100% synthetic for offline testing.',
      ],
    },
  ];

  pagesData.forEach((pd, idx) => {
    const page = doc.addPage([595.28, 841.89]);
    const { width, height } = page.getSize();
    page.drawRectangle({ x: 36, y: height - 102, width: width - 72, height: 66, color: rgb(0.76, 0.23, 0.17) });
    page.drawText('PorkFolio PII Auto-Redact Test Document', {
      x: 52,
      y: height - 64,
      size: 19,
      font: bold,
      color: rgb(1, 1, 1),
    });
    page.drawText(`Page ${idx + 1} of ${pagesData.length}  |  100% Fake Synthetic PII`, {
      x: 52,
      y: height - 86,
      size: 11,
      font: reg,
      color: rgb(0.99, 0.94, 0.84),
    });

    page.drawText(pd.heading, { x: 52, y: height - 150, size: 14, font: bold, color: rgb(0.23, 0.16, 0.12) });
    pd.lines.forEach((line, lIdx) => {
      page.drawText(line, {
        x: 52,
        y: height - 196 - lIdx * 34,
        size: 12,
        font: reg,
        color: rgb(0.23, 0.16, 0.12),
      });
    });
  });

  const bytes = await doc.save();
  return new File([bytes], 'synthetic-pii-kyc-sample.pdf', { type: 'application/pdf' });
}

/**
 * Group pdf.js text items into visual lines with per-character normalized viewport boxes (0..1)
 */
async function extractPageLinesWithCharBoxes(pdfJsDoc, pageNum) {
  const page = await pdfJsDoc.getPage(pageNum);
  const vp = page.getViewport({ scale: 1 });
  const tc = await page.getTextContent();

  const rawItems = [];
  for (const it of tc.items) {
    if (!it.str) continue;
    const tx = it.transform; // [a, b, c, d, e, f]
    const fontHeight = Math.max(6, Math.hypot(tx[2], tx[3]) || it.height || 11);
    const widthPt = Math.max(it.width || it.str.length * fontHeight * 0.5, 2);
    const [vx1, vyBase] = vp.convertToViewportPoint(tx[4], tx[5]);
    const [vx2, vyTop] = vp.convertToViewportPoint(tx[4] + widthPt, tx[5] + fontHeight);
    const left = Math.min(vx1, vx2);
    const right = Math.max(vx1, vx2);
    const top = Math.min(vyTop, vyBase) - fontHeight * 0.15;
    const bottom = Math.max(vyTop, vyBase) + fontHeight * 0.25;
    rawItems.push({
      str: it.str,
      left,
      right,
      top,
      bottom,
      baseline: vyBase,
      fontHeight,
    });
  }

  // Group into lines by baseline proximity
  rawItems.sort((a, b) => a.baseline - b.baseline || a.left - b.left);
  const lines = [];
  for (const item of rawItems) {
    let line = lines.find((ln) => Math.abs(ln.baseline - item.baseline) <= Math.max(ln.fontHeight, item.fontHeight) * 0.55);
    if (!line) {
      line = { baseline: item.baseline, fontHeight: item.fontHeight, items: [] };
      lines.push(line);
    }
    line.items.push(item);
  }

  // Build concatenated text + charBoxes per line
  return lines.map((line) => {
    line.items.sort((a, b) => a.left - b.left);
    let text = '';
    const charBoxes = [];
    for (let idx = 0; idx < line.items.length; idx++) {
      const it = line.items[idx];
      if (idx > 0) {
        const prev = line.items[idx - 1];
        const gap = it.left - prev.right;
        if (gap > it.fontHeight * 0.18 && !text.endsWith(' ') && !it.str.startsWith(' ')) {
          text += ' ';
          charBoxes.push({
            x1: prev.right / vp.width,
            y1: Math.min(prev.top, it.top) / vp.height,
            x2: it.left / vp.width,
            y2: Math.max(prev.bottom, it.bottom) / vp.height,
          });
        }
      }
      const len = Math.max(1, it.str.length);
      const charW = (it.right - it.left) / len;
      for (let c = 0; c < it.str.length; c++) {
        text += it.str[c];
        charBoxes.push({
          x1: (it.left + c * charW) / vp.width,
          y1: it.top / vp.height,
          x2: (it.left + (c + 1) * charW) / vp.width,
          y2: it.bottom / vp.height,
        });
      }
    }
    return { text, charBoxes };
  });
}

function scanLinesForPii(lines, pageNum) {
  const found = [];

  lines.forEach((line, lineIdx) => {
    const lineHits = [];
    for (const det of PII_DETECTORS) {
      det.regex.lastIndex = 0;
      let m;
      while ((m = det.regex.exec(line.text)) !== null) {
        const matchedText = det.extractGroup ? m[det.extractGroup] : m[0];
        if (!matchedText) continue;
        if (det.validate && !det.validate(matchedText)) continue;

        const startOffset = det.extractGroup ? m.index + m[0].lastIndexOf(matchedText) : m.index;
        const endOffset = startOffset + matchedText.length;

        // Avoid overlapping a higher-priority match on the same line
        const overlaps = lineHits.some((h) => !(endOffset <= h.start || startOffset >= h.end));
        if (overlaps) continue;

        let minX = 1;
        let minY = 1;
        let maxX = 0;
        let maxY = 0;
        for (let k = startOffset; k < endOffset && k < line.charBoxes.length; k++) {
          const cb = line.charBoxes[k];
          if (cb.x1 < minX) minX = cb.x1;
          if (cb.y1 < minY) minY = cb.y1;
          if (cb.x2 > maxX) maxX = cb.x2;
          if (cb.y2 > maxY) maxY = cb.y2;
        }

        const padX = 0.005;
        const padY = 0.0035;
        const x = Math.max(0, minX - padX);
        const y = Math.max(0, minY - padY);
        const w = Math.min(1 - x, maxX - minX + padX * 2);
        const h = Math.min(1 - y, maxY - minY + padY * 2);

        const record = {
          id: `pii-${pageNum}-${lineIdx}-${startOffset}-${det.type}`,
          page: pageNum,
          type: det.type,
          label: det.label,
          value: matchedText.trim(),
          start: startOffset,
          end: endOffset,
          x,
          y,
          w,
          h,
          selected: true,
        };
        lineHits.push(record);
        found.push(record);
      }
    }
  });

  return found;
}

const workspaceEl = document.getElementById('pii-workspace');
const pdfCanvas = document.getElementById('pii-pdf-canvas');
const overlayCanvas = document.getElementById('pii-overlay-canvas');
const overlayCtx = overlayCanvas.getContext('2d');
const pageIndicator = document.getElementById('page-indicator');
const statTotal = document.getElementById('stat-total');
const statSelected = document.getElementById('stat-selected');
const statPages = document.getElementById('stat-pages');
const catChipsEl = document.getElementById('pii-cat-chips');
const matchesListEl = document.getElementById('pii-matches-list');
const dpiSelect = document.getElementById('pii-dpi');
const outputFilenameInput = document.getElementById('output-filename');
const redactBtn = document.getElementById('redact-pii-btn');
const resultBox = document.getElementById('pii-result');
const resultHeadline = document.getElementById('result-headline');
const resultMeta = document.getElementById('result-meta');
const verifyBadge = document.getElementById('verify-badge');
const downloadAgainBtn = document.getElementById('download-again-btn');
const startOverBtn = document.getElementById('start-over-btn');

const progress = createProgressTrough('#pii-progress');

let sourceBytes = null;
let pdfJsDoc = null;
let currentPage = 1;
let totalPages = 0;
let matches = [];
let lastOutBytes = null;
let lastOutName = 'porkfolio-pii-redacted.pdf';

const dropzone = mountDropzone('#pii-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'detective',
  title: 'Drop a PDF to scan & auto-redact sensitive PII',
  subtitle: 'Detects Aadhaar, PAN, SSN, Luhn cards, bank IFSC/accounts, emails & phones — 100% offline.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Sample PDF',
  onFiles: (files) => loadAndScanPdf(files[0]),
  onSample: async () => {
    progress.start('Baking a 2-page synthetic KYC sample PDF…');
    const file = await createSyntheticPiiSample();
    progress.hide();
    await loadAndScanPdf(file);
    showToast(`Scanned sample PDF and detected ${matches.length} PII items across all categories!`, 'success');
  },
});

async function loadAndScanPdf(file) {
  if (!file) return;
  resultBox.classList.add('hidden');
  progress.start(`Scanning "${file.name}" for sensitive PII…`);

  try {
    const bytes = await readFileAsBytes(file);
    await loadPdfLibDocument(bytes);
    if (pdfJsDoc) await pdfJsDoc.destroy().catch(() => {});
    pdfJsDoc = await openPdfJsDocument(bytes);
    sourceBytes = bytes;
    totalPages = pdfJsDoc.numPages;
    currentPage = 1;
    matches = [];

    for (let p = 1; p <= totalPages; p++) {
      progress.update(10 + Math.round((p / totalPages) * 80), `Scanning page ${p} of ${totalPages} for PII…`);
      const lines = await extractPageLinesWithCharBoxes(pdfJsDoc, p);
      const pageHits = scanLinesForPii(lines, p);
      matches.push(...pageHits);
    }

    const base = file.name.replace(/\.pdf$/i, '') || 'porkfolio';
    outputFilenameInput.value = `${base}-pii-redacted.pdf`;

    workspaceEl.classList.remove('hidden');
    await renderCurrentPage();
    renderMatchesSidebar();
    progress.hide();

    if (!matches.length) {
      showToast('No selectable PII patterns found. For image scans, try OCR first or Permanently Redact PDF.', 'info', 6000);
    }
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

async function renderCurrentPage() {
  if (!pdfJsDoc) return;
  await renderPageToCanvas(pdfJsDoc, currentPage, { maxWidth: 740, canvas: pdfCanvas });
  overlayCanvas.width = pdfCanvas.width;
  overlayCanvas.height = pdfCanvas.height;

  pageIndicator.textContent = `Page ${currentPage} / ${totalPages}`;
  document.getElementById('prev-page-btn').disabled = currentPage <= 1;
  document.getElementById('next-page-btn').disabled = currentPage >= totalPages;

  redrawOverlay();
}

function redrawOverlay() {
  const W = overlayCanvas.width;
  const H = overlayCanvas.height;
  overlayCtx.clearRect(0, 0, W, H);

  matches
    .filter((m) => m.page === currentPage)
    .forEach((m) => {
      const x = m.x * W;
      const y = m.y * H;
      const w = m.w * W;
      const h = m.h * H;
      overlayCtx.save();
      if (m.selected) {
        overlayCtx.fillStyle = 'rgba(194, 59, 43, 0.35)';
        overlayCtx.strokeStyle = '#97281C';
        overlayCtx.lineWidth = 2.2;
        overlayCtx.fillRect(x, y, w, h);
        overlayCtx.strokeRect(x, y, w, h);
      } else {
        overlayCtx.strokeStyle = 'rgba(107, 78, 64, 0.5)';
        overlayCtx.lineWidth = 1.5;
        overlayCtx.setLineDash([4, 3]);
        overlayCtx.strokeRect(x, y, w, h);
      }
      overlayCtx.restore();
    });
}

function renderMatchesSidebar() {
  const selected = matches.filter((m) => m.selected);
  const affectedPageSet = new Set(selected.map((m) => m.page));
  statTotal.textContent = String(matches.length);
  statSelected.textContent = String(selected.length);
  statPages.textContent = String(affectedPageSet.size);
  redactBtn.disabled = selected.length === 0;

  // Category quick toggle chips
  const typesPresent = [...new Set(matches.map((m) => m.type))];
  catChipsEl.innerHTML = typesPresent
    .map((type) => {
      const group = matches.filter((m) => m.type === type);
      const anyOn = group.some((m) => m.selected);
      return `<button type="button" class="pii-cat-chip ${anyOn ? 'is-on' : ''}" data-cat-toggle="${type}">${escapeHtml(group[0].label)} (${group.length})</button>`;
    })
    .join('');

  catChipsEl.querySelectorAll('[data-cat-toggle]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const t = chip.dataset.catToggle;
      const group = matches.filter((m) => m.type === t);
      const turnOn = !group.every((m) => m.selected);
      group.forEach((m) => {
        m.selected = turnOn;
      });
      resultBox.classList.add('hidden');
      renderMatchesSidebar();
      redrawOverlay();
    });
  });

  if (!matches.length) {
    matchesListEl.innerHTML = `<p class="text-muted mb-0" style="font-size:0.84rem;">No PII patterns matched in this PDF's text layer.</p>`;
    return;
  }

  matchesListEl.innerHTML = matches
    .map(
      (m) => `
      <label class="pii-match-card ${m.selected ? '' : 'is-unchecked'}">
        <input type="checkbox" data-match-id="${m.id}" ${m.selected ? 'checked' : ''} style="margin-top:0.2rem;">
        <div style="flex:1; min-width:0;">
          <div>
            <span class="pii-type-tag">${escapeHtml(m.label)}</span>
            <span class="text-soft" style="font-size:0.74rem;">Pg ${m.page}</span>
          </div>
          <div class="mono" style="font-weight:700; word-break:break-all; margin-top:0.2rem;">${escapeHtml(m.value)}</div>
        </div>
        ${
          m.page !== currentPage
            ? `<button type="button" class="btn btn-sm btn-paper" style="padding:0.18rem 0.45rem; font-size:0.72rem;" data-jump-pg="${m.page}">Go</button>`
            : ''
        }
      </label>
    `
    )
    .join('');

  matchesListEl.querySelectorAll('[data-match-id]').forEach((cb) => {
    cb.addEventListener('change', () => {
      const target = matches.find((m) => m.id === cb.dataset.matchId);
      if (target) target.selected = cb.checked;
      resultBox.classList.add('hidden');
      renderMatchesSidebar();
      redrawOverlay();
    });
  });

  matchesListEl.querySelectorAll('[data-jump-pg]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      currentPage = Number(btn.dataset.jumpPg);
      renderCurrentPage();
      renderMatchesSidebar();
    });
  });
}

document.getElementById('sel-all-pii-btn')?.addEventListener('click', () => {
  matches.forEach((m) => (m.selected = true));
  renderMatchesSidebar();
  redrawOverlay();
});
document.getElementById('sel-none-pii-btn')?.addEventListener('click', () => {
  matches.forEach((m) => (m.selected = false));
  renderMatchesSidebar();
  redrawOverlay();
});
document.getElementById('prev-page-btn')?.addEventListener('click', () => {
  if (currentPage > 1) {
    currentPage -= 1;
    renderCurrentPage();
    renderMatchesSidebar();
  }
});
document.getElementById('next-page-btn')?.addEventListener('click', () => {
  if (currentPage < totalPages) {
    currentPage += 1;
    renderCurrentPage();
    renderMatchesSidebar();
  }
});
document.getElementById('change-file-btn')?.addEventListener('click', () => dropzone?.openPicker());
startOverBtn?.addEventListener('click', () => {
  sourceBytes = null;
  matches = [];
  workspaceEl.classList.add('hidden');
  resultBox.classList.add('hidden');
  progress.hide();
});
downloadAgainBtn?.addEventListener('click', () => {
  if (lastOutBytes) downloadBlob(lastOutBytes, lastOutName, 'application/pdf');
});

async function canvasToPngBytes(canvas) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

// ---- Permanent Pixel-Burn Redaction + PDF.js Verification ----
redactBtn?.addEventListener('click', async () => {
  const chosen = matches.filter((m) => m.selected);
  if (!sourceBytes || !pdfJsDoc || !chosen.length) return;

  redactBtn.disabled = true;
  resultBox.classList.add('hidden');
  progress.start(`Permanently burning ${chosen.length} PII match${chosen.length === 1 ? '' : 'es'}…`);

  try {
    const { PDFDocument } = await ensurePdfLib();
    const srcDoc = await loadPdfLibDocument(sourceBytes);
    const outDoc = await PDFDocument.create();
    const dpi = Number(dpiSelect.value) || 200;
    const renderScale = dpi / 72;
    const redactedPages = [];

    for (let p = 1; p <= totalPages; p++) {
      const pageHits = chosen.filter((m) => m.page === p);
      progress.update(
        10 + Math.round((p / totalPages) * 74),
        pageHits.length ? `Pixel-burning ${pageHits.length} PII item(s) on page ${p}…` : `Copying clean page ${p}…`
      );

      if (pageHits.length > 0) {
        redactedPages.push(p);
        const jsPage = await pdfJsDoc.getPage(p);
        const baseVp = jsPage.getViewport({ scale: 1 });
        const { canvas } = await renderPageToCanvas(pdfJsDoc, p, { scale: renderScale });
        const ctx = canvas.getContext('2d');
        const W = canvas.width;
        const H = canvas.height;

        ctx.fillStyle = '#000000';
        for (const hit of pageHits) {
          const rx = Math.max(0, Math.floor(hit.x * W) - 3);
          const ry = Math.max(0, Math.floor(hit.y * H) - 3);
          const rw = Math.min(W - rx, Math.ceil(hit.w * W) + 6);
          const rh = Math.min(H - ry, Math.ceil(hit.h * H) + 6);
          ctx.fillRect(rx, ry, rw, rh);
        }

        const pngBytes = await canvasToPngBytes(canvas);
        const embeddedImg = await outDoc.embedPng(pngBytes);
        const newPage = outDoc.addPage([baseVp.width, baseVp.height]);
        newPage.drawImage(embeddedImg, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
      } else {
        const [copied] = await outDoc.copyPages(srcDoc, [p - 1]);
        outDoc.addPage(copied);
      }
    }

    // Scrub identifying metadata
    outDoc.setTitle('');
    outDoc.setAuthor('');
    outDoc.setSubject('');
    outDoc.setKeywords([]);
    outDoc.setCreator('');
    outDoc.setProducer('');

    progress.update(90, 'Running PDF.js zero-leak verification scan…');
    const outBytes = await outDoc.save();

    // Independent verification via PDF.js getTextContent()
    let remainingPiiHits = 0;
    const verifyDoc = await openPdfJsDocument(outBytes);
    for (const p of redactedPages) {
      const vpPage = await verifyDoc.getPage(p);
      const tc = await vpPage.getTextContent();
      const pageTxt = tc.items.map((it) => it.str || '').join(' ');
      for (const hit of chosen.filter((m) => m.page === p)) {
        if (pageTxt.includes(hit.value)) remainingPiiHits += 1;
      }
    }
    await verifyDoc.destroy();

    let filename = (outputFilenameInput.value || 'porkfolio-pii-redacted.pdf').trim();
    if (!filename.toLowerCase().endsWith('.pdf')) filename += '.pdf';

    lastOutBytes = outBytes;
    lastOutName = filename;

    progress.done(`Done! Destroyed ${chosen.length} PII match${chosen.length === 1 ? '' : 'es'} permanently`);
    downloadBlob(outBytes, filename, 'application/pdf');

    resultHeadline.textContent = `🎉 Permanently destroyed ${chosen.length} PII item${chosen.length === 1 ? '' : 's'}!`;
    resultMeta.textContent = `${filename} · ${formatBytes(outBytes.byteLength)} · ${redactedPages.length} page(s) pixel-burned at ${dpi} DPI.`;
    verifyBadge.textContent =
      remainingPiiHits === 0
        ? `✅ Verified via PDF.js: 0 of ${chosen.length} redacted PII strings remain in output PDF!`
        : `⚠️ ${remainingPiiHits} string(s) still detected — check output.`;
    resultBox.classList.remove('hidden');
    showToast(`Downloaded PII-redacted ${filename}!`, 'success');
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  } finally {
    redactBtn.disabled = matches.filter((m) => m.selected).length === 0;
  }
});

/**
 * PorkFolio — Compare Two PDFs (Visual Pixel-Diff + Word-by-Word Redline)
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
  ensureDiff,
  readFileAsBytes,
  openPdfJsDocument,
  renderPageToCanvas,
  downloadBlob,
  friendlyPdfError,
} from '../pdf-core.js';

initBarnPage({ slug: 'compare-pdf' });

renderSpeechTip(
  '#compare-tip',
  '<strong>Barnaby’s Tip:</strong> Yellow page pills highlight pages where either pixels OR words changed — click any pill to inspect its red/green pixel overlay and word redline!'
);

const slotA = document.getElementById('slot-a');
const slotB = document.getElementById('slot-b');
const slotAMeta = document.getElementById('slot-a-meta');
const slotBMeta = document.getElementById('slot-b-meta');
const inputA = document.getElementById('input-pdf-a');
const inputB = document.getElementById('input-pdf-b');
const samplePairBtn = document.getElementById('load-sample-pair-btn');
const sensitivitySlider = document.getElementById('diff-sensitivity');
const sensitivityVal = document.getElementById('diff-sensitivity-val');
const compareBtn = document.getElementById('compare-now-btn');
const exportBtn = document.getElementById('export-diff-report-btn');
const resultsEl = document.getElementById('compare-results');
const statTotalPages = document.getElementById('stat-total-pages');
const statChangedPages = document.getElementById('stat-changed-pages');
const statWordDelta = document.getElementById('stat-word-delta');
const statPixelDelta = document.getElementById('stat-pixel-delta');
const pillsEl = document.getElementById('page-diff-pills');
const canvasA = document.getElementById('canvas-a');
const canvasB = document.getElementById('canvas-b');
const canvasDiff = document.getElementById('canvas-diff');
const paneATag = document.getElementById('pane-a-tag');
const paneBTag = document.getElementById('pane-b-tag');
const paneDiffTag = document.getElementById('pane-diff-tag');
const textDiffPageNum = document.getElementById('text-diff-page-num');
const textDiffBox = document.getElementById('text-diff-box');

const progress = createProgressTrough('#compare-progress');

let fileA = null; // { name, bytes, doc }
let fileB = null;
/** @type {Array<{ page: number, changed: boolean, pixelPct: number, addedWords: number, removedWords: number, parts: any[], textA: string, textB: string, imgA: HTMLCanvasElement|null, imgB: HTMLCanvasElement|null, imgDiff: HTMLCanvasElement }>} */
let pageComparisons = [];
let activePage = 1;

sensitivitySlider?.addEventListener('input', () => {
  sensitivityVal.textContent = sensitivitySlider.value;
});

async function loadSlot(which, file) {
  if (!file) return;
  try {
    const bytes = await readFileAsBytes(file);
    const doc = await openPdfJsDocument(bytes);
    const entry = { name: file.name, bytes, doc };
    if (which === 'a') {
      if (fileA?.doc) try { await fileA.doc.destroy(); } catch {}
      fileA = entry;
      slotA.classList.add('has-file');
      slotAMeta.textContent = `${file.name} · ${doc.numPages} page(s) · ${formatBytes(bytes.byteLength)}`;
    } else {
      if (fileB?.doc) try { await fileB.doc.destroy(); } catch {}
      fileB = entry;
      slotB.classList.add('has-file');
      slotBMeta.textContent = `${file.name} · ${doc.numPages} page(s) · ${formatBytes(bytes.byteLength)}`;
    }
    compareBtn.disabled = !(fileA && fileB);
  } catch (err) {
    showToast(`${file.name}: ${friendlyPdfError(err)}`, 'error', 6500);
  }
}

inputA?.addEventListener('change', () => {
  if (inputA.files?.[0]) loadSlot('a', inputA.files[0]);
  inputA.value = '';
});
inputB?.addEventListener('change', () => {
  if (inputB.files?.[0]) loadSlot('b', inputB.files[0]);
  inputB.value = '';
});

/** Build 2 sample PDFs with real textual & visual differences */
async function buildSampleDraftPdf(variant) {
  const { PDFDocument, StandardFonts, rgb } = await ensurePdfLib();
  const doc = await PDFDocument.create();
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const reg = await doc.embedFont(StandardFonts.Helvetica);

  const isRev = variant === 'b';

  // Page 1: Modified pricing, date, and visual banner color
  const p1 = doc.addPage([595.28, 841.89]);
  p1.drawRectangle({
    x: 36,
    y: 735,
    width: 523,
    height: 70,
    color: isRev ? rgb(0.23, 0.49, 0.27) : rgb(0.76, 0.23, 0.17),
  });
  p1.drawText(isRev ? 'BARN SUPPLY AGREEMENT (DRAFT v2)' : 'BARN SUPPLY AGREEMENT (DRAFT v1)', {
    x: 54,
    y: 765,
    size: 19,
    font: bold,
    color: rgb(1, 1, 1),
  });

  const p1Lines = isRev
    ? [
        'Effective Date: January 15, 2027',
        'Supplier: Golden Pasture Hay Co.',
        'Delivery Schedule: Twice weekly every Monday and Thursday morning.',
        'Monthly Retainer Fee: $1,450.00 USD (includes organic clover upgrade).',
        'Late Delivery Penalty: 10% credit applied automatically to next invoice.',
        'Cancellation Notice: 30 calendar days written notice by either party.',
      ]
    : [
        'Effective Date: January 01, 2027',
        'Supplier: Golden Pasture Hay Co.',
        'Delivery Schedule: Weekly every Monday morning.',
        'Monthly Retainer Fee: $1,200.00 USD (standard timothy hay).',
        'Late Delivery Penalty: 5% credit upon request.',
        'Cancellation Notice: 14 calendar days written notice by either party.',
      ];

  p1Lines.forEach((line, i) => {
    p1.drawText(line, { x: 54, y: 680 - i * 32, size: 12, font: reg, color: rgb(0.2, 0.14, 0.11) });
  });

  p1.drawRectangle({
    x: 54,
    y: 360,
    width: isRev ? 340 : 250,
    height: 60,
    color: isRev ? rgb(0.91, 0.96, 0.91) : rgb(0.99, 0.95, 0.85),
    borderColor: rgb(0.23, 0.16, 0.12),
    borderWidth: 2,
  });
  p1.drawText(isRev ? 'STATUS: APPROVED BY BARNABY' : 'STATUS: INITIAL REVIEW', {
    x: 72,
    y: 384,
    size: 13,
    font: bold,
    color: rgb(0.2, 0.14, 0.11),
  });

  // Page 2: Identical page so user sees both changed & unchanged badges
  const p2 = doc.addPage([595.28, 841.89]);
  p2.drawText('Appendix A — Standard Barn Privacy Terms', { x: 54, y: 760, size: 17, font: bold, color: rgb(0.23, 0.16, 0.12) });
  p2.drawText('All documents remain 100% offline inside PorkFolio.', { x: 54, y: 718, size: 12, font: reg, color: rgb(0.28, 0.2, 0.16) });
  p2.drawText('This appendix is intentionally identical in both Draft v1 and Draft v2.', { x: 54, y: 690, size: 12, font: reg, color: rgb(0.28, 0.2, 0.16) });

  const bytes = await doc.save();
  return new File([bytes], isRev ? 'barn-agreement-v2.pdf' : 'barn-agreement-v1.pdf', { type: 'application/pdf' });
}

samplePairBtn?.addEventListener('click', async () => {
  samplePairBtn.disabled = true;
  progress.start('Baking 2 sample PDF drafts with real differences…');
  try {
    const fA = await buildSampleDraftPdf('a');
    const fB = await buildSampleDraftPdf('b');
    await loadSlot('a', fA);
    await loadSlot('b', fB);
    progress.hide();
    await runComparison();
    showToast('Compared Sample Draft v1 vs v2! Check Page 1 (changed) and Page 2 (identical).', 'success');
  } catch (err) {
    progress.hide();
    showToast(err?.message || 'Could not create sample pair.', 'error');
  } finally {
    samplePairBtn.disabled = false;
  }
});

async function extractPageText(doc, pageNum) {
  if (!doc || pageNum > doc.numPages) return '';
  const page = await doc.getPage(pageNum);
  const content = await page.getTextContent();
  return content.items
    .map((item) => item.str || '')
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildPixelDiffCanvas(cA, cB, threshold) {
  const w = Math.max(cA?.width || 0, cB?.width || 0, 1);
  const h = Math.max(cA?.height || 0, cB?.height || 0, 1);

  const normA = document.createElement('canvas');
  normA.width = w;
  normA.height = h;
  const ctxA = normA.getContext('2d', { willReadFrequently: true });
  ctxA.fillStyle = '#FFFFFF';
  ctxA.fillRect(0, 0, w, h);
  if (cA) ctxA.drawImage(cA, 0, 0);

  const normB = document.createElement('canvas');
  normB.width = w;
  normB.height = h;
  const ctxB = normB.getContext('2d', { willReadFrequently: true });
  ctxB.fillStyle = '#FFFFFF';
  ctxB.fillRect(0, 0, w, h);
  if (cB) ctxB.drawImage(cB, 0, 0);

  const dA = ctxA.getImageData(0, 0, w, h).data;
  const dB = ctxB.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const ctxOut = outCanvas.getContext('2d');
  const outImg = ctxOut.createImageData(w, h);
  const out = outImg.data;

  let diffPixels = 0;
  const totalPixels = w * h;

  for (let i = 0; i < dA.length; i += 4) {
    const rA = dA[i], gA = dA[i + 1], bA = dA[i + 2];
    const rB = dB[i], gB = dB[i + 1], bB = dB[i + 2];
    const delta = Math.abs(rA - rB) + Math.abs(gA - gB) + Math.abs(bA - bB);

    if (delta > threshold * 3) {
      diffPixels += 1;
      const lumA = 0.299 * rA + 0.587 * gA + 0.114 * bA;
      const lumB = 0.299 * rB + 0.587 * gB + 0.114 * bB;
      if (lumA < lumB - 12) {
        // Ink present in A removed in B -> vivid red
        out[i] = 218;
        out[i + 1] = 48;
        out[i + 2] = 42;
      } else if (lumB < lumA - 12) {
        // Ink added in B -> vivid green
        out[i] = 38;
        out[i + 1] = 152;
        out[i + 2] = 66;
      } else {
        // Color/fill change -> amber-green blend
        out[i] = 230;
        out[i + 1] = 148;
        out[i + 2] = 28;
      }
      out[i + 3] = 255;
    } else {
      // Softly faded unchanged background
      const avg = Math.round(((rA + gA + bA) / 3) * 0.28 + 255 * 0.72);
      out[i] = avg;
      out[i + 1] = avg;
      out[i + 2] = avg;
      out[i + 3] = 255;
    }
  }

  ctxOut.putImageData(outImg, 0, 0);
  const pct = totalPixels > 0 ? (diffPixels / totalPixels) * 100 : 0;
  return { canvas: outCanvas, pixelPct: pct };
}

async function runComparison() {
  if (!fileA || !fileB) return;
  compareBtn.disabled = true;
  exportBtn.disabled = true;
  pageComparisons = [];
  const threshold = Number(sensitivitySlider.value) || 28;

  progress.start('Loading diff engine and comparing pages…');
  try {
    const Diff = await ensureDiff();
    const maxPages = Math.max(fileA.doc.numPages, fileB.doc.numPages);

    let totalAdded = 0;
    let totalRemoved = 0;
    let changedPagesCount = 0;

    for (let p = 1; p <= maxPages; p++) {
      progress.update(
        10 + Math.round(((p - 1) / maxPages) * 85),
        `Comparing page ${p} of ${maxPages} (visual + text)…`
      );

      let cA = null;
      let cB = null;
      if (p <= fileA.doc.numPages) {
        cA = (await renderPageToCanvas(fileA.doc, p, { maxWidth: 480 })).canvas;
      }
      if (p <= fileB.doc.numPages) {
        cB = (await renderPageToCanvas(fileB.doc, p, { maxWidth: 480 })).canvas;
      }

      const { canvas: imgDiff, pixelPct } = buildPixelDiffCanvas(cA, cB, threshold);
      const textA = await extractPageText(fileA.doc, p);
      const textB = await extractPageText(fileB.doc, p);
      const parts = Diff.diffWords(textA, textB);

      let addedWords = 0;
      let removedWords = 0;
      for (const part of parts) {
        const wc = part.value.trim() ? part.value.trim().split(/\s+/).length : 0;
        if (part.added) addedWords += wc;
        if (part.removed) removedWords += wc;
      }

      const changed = pixelPct > 0.05 || addedWords > 0 || removedWords > 0 || !cA || !cB;
      if (changed) changedPagesCount += 1;
      totalAdded += addedWords;
      totalRemoved += removedWords;

      pageComparisons.push({
        page: p,
        changed,
        pixelPct,
        addedWords,
        removedWords,
        parts,
        textA,
        textB,
        imgA: cA,
        imgB: cB,
        imgDiff,
      });
    }

    statTotalPages.textContent = String(maxPages);
    statChangedPages.textContent = `${changedPagesCount} of ${maxPages}`;
    statWordDelta.textContent = `+${totalAdded} / -${totalRemoved}`;
    resultsEl.classList.remove('hidden');
    exportBtn.disabled = false;

    const firstChanged = pageComparisons.find((x) => x.changed)?.page || 1;
    renderPageComparison(firstChanged);
    progress.done(`Comparison finished! Found changes on ${changedPagesCount} of ${maxPages} page(s).`);
  } catch (err) {
    progress.hide();
    showToast(`Comparison failed: ${err?.message || err}`, 'error', 6500);
  } finally {
    compareBtn.disabled = false;
  }
}

function drawToTargetCanvas(src, target, fallbackLabel) {
  const ctx = target.getContext('2d');
  if (src) {
    target.width = src.width;
    target.height = src.height;
    ctx.drawImage(src, 0, 0);
  } else {
    target.width = 360;
    target.height = 480;
    ctx.fillStyle = '#F5EFE4';
    ctx.fillRect(0, 0, 360, 480);
    ctx.fillStyle = '#8E7162';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(fallbackLabel, 180, 240);
  }
}

function renderPageComparison(pageNum) {
  activePage = pageNum;
  const item = pageComparisons.find((x) => x.page === pageNum);
  if (!item) return;

  pillsEl.innerHTML = pageComparisons
    .map(
      (x) => `
      <button type="button" class="diff-pill${x.changed ? ' is-changed' : ''}${x.page === activePage ? ' is-active' : ''}" data-p="${x.page}">
        Page ${x.page}: ${x.changed ? `Changed (${x.pixelPct.toFixed(1)}%)` : 'Identical ✓'}
      </button>`
    )
    .join('');

  pillsEl.querySelectorAll('[data-p]').forEach((btn) => {
    btn.addEventListener('click', () => renderPageComparison(Number(btn.dataset.p)));
  });

  paneATag.textContent = item.imgA ? `Page ${item.page}` : 'Missing';
  paneBTag.textContent = item.imgB ? `Page ${item.page}` : 'Missing';
  paneDiffTag.textContent = `${item.pixelPct.toFixed(2)}% pixels changed`;
  statPixelDelta.textContent = `${item.pixelPct.toFixed(2)}%`;

  drawToTargetCanvas(item.imgA, canvasA, 'Page absent in Doc A');
  drawToTargetCanvas(item.imgB, canvasB, 'Page absent in Doc B');
  drawToTargetCanvas(item.imgDiff, canvasDiff, 'No diff');

  textDiffPageNum.textContent = String(item.page);
  if (!item.textA && !item.textB) {
    textDiffBox.innerHTML = '<em class="text-muted">No selectable text layer on this page (visual pixel diff above still shows every visual change!).</em>';
  } else if (item.addedWords === 0 && item.removedWords === 0) {
    textDiffBox.innerHTML = `<strong>✓ Text is identical on Page ${item.page}:</strong>\n\n${escapeHtml(item.textA)}`;
  } else {
    textDiffBox.innerHTML = item.parts
      .map((part) => {
        const safe = escapeHtml(part.value);
        if (part.added) return `<ins class="diff-add">${safe}</ins>`;
        if (part.removed) return `<del class="diff-del">${safe}</del>`;
        return safe;
      })
      .join('');
  }
}

compareBtn?.addEventListener('click', runComparison);

exportBtn?.addEventListener('click', () => {
  if (!pageComparisons.length) return;
  const lines = [
    `PorkFolio PDF Comparison Report`,
    `Document A: ${fileA.name}`,
    `Document B: ${fileB.name}`,
    `Generated: ${new Date().toISOString()}`,
    `========================================`,
  ];
  for (const item of pageComparisons) {
    lines.push(`\n--- Page ${item.page} (${item.changed ? 'CHANGED' : 'IDENTICAL'} · ${item.pixelPct.toFixed(2)}% visual delta · +${item.addedWords}/-${item.removedWords} words) ---`);
    if (item.changed) {
      const rendered = item.parts
        .map((p) => (p.added ? `[+${p.value}]` : p.removed ? `[-${p.value}]` : p.value))
        .join('');
      lines.push(rendered || '(Visual change only)');
    }
  }
  downloadBlob(new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }), 'porkfolio-pdf-diff-report.txt', 'text/plain');
  showToast('Downloaded text diff report!', 'success');
});

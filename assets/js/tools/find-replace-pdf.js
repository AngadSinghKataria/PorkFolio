/**
 * PorkFolio — Find & Replace PDF Text (Scoped B1)
 * Searches selectable text across pages via PDF.js with exact coordinate boxes,
 * auto-samples background color from rendered page pixels, and covers + overlays
 * replacement text cleanly via pdf-lib.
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

initBarnPage({ slug: 'find-replace-pdf' });

renderSpeechTip(
  '#fr-tip',
  '<strong>Barnaby’s Tip:</strong> Keep <strong>Auto-sample background</strong> ticked — Barnaby peeks at the actual page pixels bordering each match so colored banners and cream cards match seamlessly!'
);

function hexToRgb255(hex) {
  const clean = String(hex || '#FFFFFF').replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16) || 0;
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgb255ToCss({ r, g, b }) {
  return `rgb(${r}, ${g}, ${b})`;
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Extract visual lines + per-character viewport boxes (0..1) + font size in pt
 */
async function extractPageLines(pdfJsDoc, pageNum) {
  const page = await pdfJsDoc.getPage(pageNum);
  const vp = page.getViewport({ scale: 1 });
  const tc = await page.getTextContent();

  const rawItems = [];
  for (const it of tc.items) {
    if (!it.str) continue;
    const tx = it.transform;
    const fontHeight = Math.max(6, Math.hypot(tx[2], tx[3]) || it.height || 11);
    const widthPt = Math.max(it.width || it.str.length * fontHeight * 0.5, 2);
    const [vx1, vyBase] = vp.convertToViewportPoint(tx[4], tx[5]);
    const [vx2, vyTop] = vp.convertToViewportPoint(tx[4] + widthPt, tx[5] + fontHeight);
    rawItems.push({
      str: it.str,
      left: Math.min(vx1, vx2),
      right: Math.max(vx1, vx2),
      top: Math.min(vyTop, vyBase) - fontHeight * 0.14,
      bottom: Math.max(vyTop, vyBase) + fontHeight * 0.22,
      baseline: vyBase,
      fontHeight,
    });
  }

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
            baseY: it.baseline / vp.height,
            fontPt: it.fontHeight,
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
          baseY: it.baseline / vp.height,
          fontPt: it.fontHeight,
        });
      }
    }
    return { text, charBoxes };
  });
}

/** Sample median background color directly outside a box on a rendered page canvas */
function sampleBackgroundAroundBox(canvas, box) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const W = canvas.width;
  const H = canvas.height;
  const x1 = Math.max(1, Math.floor(box.x * W) - 2);
  const y1 = Math.max(1, Math.floor(box.y * H) - 2);
  const x2 = Math.min(W - 2, Math.ceil((box.x + box.w) * W) + 2);
  const y2 = Math.min(H - 2, Math.ceil((box.y + box.h) * H) + 2);

  const pts = [
    [x1, y1],
    [x2, y1],
    [x1, y2],
    [x2, y2],
    [Math.floor((x1 + x2) / 2), y1],
    [Math.floor((x1 + x2) / 2), y2],
  ];
  const rs = [];
  const gs = [];
  const bs = [];
  for (const [px, py] of pts) {
    const d = ctx.getImageData(px, py, 1, 1).data;
    rs.push(d[0]);
    gs.push(d[1]);
    bs.push(d[2]);
  }
  const median = (arr) => {
    const s = [...arr].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  };
  return { r: median(rs), g: median(gs), b: median(bs) };
}

const workspaceEl = document.getElementById('fr-workspace');
const pdfCanvas = document.getElementById('fr-pdf-canvas');
const overlayCanvas = document.getElementById('fr-overlay-canvas');
const overlayCtx = overlayCanvas.getContext('2d');
const pageIndicator = document.getElementById('page-indicator');
const findInput = document.getElementById('find-input');
const replaceAllInput = document.getElementById('replace-all-input');
const caseSensitiveCheck = document.getElementById('case-sensitive-check');
const wholeWordCheck = document.getElementById('whole-word-check');
const previewReplaceCheck = document.getElementById('preview-replace-check');
const matchBadge = document.getElementById('fr-match-badge');
const matchesListEl = document.getElementById('fr-matches-list');
const fontSelect = document.getElementById('fr-font-select');
const textColorInput = document.getElementById('fr-text-color');
const autoBgCheck = document.getElementById('auto-bg-check');
const manualBgColor = document.getElementById('manual-bg-color');
const outputFilenameInput = document.getElementById('output-filename');
const saveBtn = document.getElementById('save-replace-btn');
const resultBox = document.getElementById('fr-result');
const resultHeadline = document.getElementById('result-headline');
const resultMeta = document.getElementById('result-meta');
const downloadAgainBtn = document.getElementById('download-again-btn');
const startOverBtn = document.getElementById('start-over-btn');

const progress = createProgressTrough('#fr-progress');

let sourceBytes = null;
let pdfJsDoc = null;
let currentPage = 1;
let totalPages = 0;
let currentScale = 1;
let pageLinesCache = []; // indexed 1..totalPages
let pageSampleCanvases = new Map(); // pageNum -> offscreen canvas for color sampling
let matches = [];
let lastOutBytes = null;
let lastOutName = 'porkfolio-replaced.pdf';

const dropzone = mountDropzone('#fr-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'detective',
  title: 'Drop a digital PDF to find and replace words',
  subtitle: 'Works best on single-line digital PDFs — samples page background colors automatically.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Sample PDF',
  onFiles: (files) => loadPdf(files[0], false),
  onSample: async () => {
    progress.start('Baking a 2-page digital sample document…');
    const sample = await createSamplePdf({
      title: 'Barn Supply Agreement 2026',
      pages: 2,
      accentRgb: [0.23, 0.49, 0.27],
      filename: 'barn-supply-agreement.pdf',
    });
    progress.hide();
    await loadPdf(sample.file, true);
    showToast('Loaded sample PDF and found "2026-12-27" — edit the replacement or click Apply Replacements!', 'success');
  },
});

async function loadPdf(file, isSample = false) {
  if (!file) return;
  resultBox.classList.add('hidden');
  progress.start(`Indexing selectable text inside "${file.name}"…`);

  try {
    const bytes = await readFileAsBytes(file);
    await loadPdfLibDocument(bytes);
    if (pdfJsDoc) await pdfJsDoc.destroy().catch(() => {});
    pdfJsDoc = await openPdfJsDocument(bytes);
    sourceBytes = bytes;
    totalPages = pdfJsDoc.numPages;
    currentPage = 1;
    pageLinesCache = [];
    pageSampleCanvases.clear();
    matches = [];

    for (let p = 1; p <= totalPages; p++) {
      progress.update(10 + Math.round((p / totalPages) * 78), `Indexing text on page ${p} of ${totalPages}…`);
      pageLinesCache[p] = await extractPageLines(pdfJsDoc, p);
    }

    const base = file.name.replace(/\.pdf$/i, '') || 'porkfolio';
    outputFilenameInput.value = `${base}-replaced.pdf`;

    if (isSample) {
      findInput.value = '2026-12-27';
      replaceAllInput.value = '2027-01-15';
      await runSearch();
    } else {
      renderMatchesList();
    }
    workspaceEl.classList.remove('hidden');
    await renderCurrentPage();
    progress.hide();
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

async function getSamplingCanvas(pageNum) {
  if (pageSampleCanvases.has(pageNum)) return pageSampleCanvases.get(pageNum);
  const { canvas } = await renderPageToCanvas(pdfJsDoc, pageNum, { maxWidth: 680 });
  pageSampleCanvases.set(pageNum, canvas);
  return canvas;
}

async function runSearch() {
  if (!pdfJsDoc) return;
  const query = findInput.value;
  if (!query) {
    matches = [];
    renderMatchesList();
    redrawOverlay();
    return;
  }

  const flags = caseSensitiveCheck.checked ? 'g' : 'gi';
  const pattern = wholeWordCheck.checked ? `\\b${escapeRegExp(query)}\\b` : escapeRegExp(query);
  const rx = new RegExp(pattern, flags);
  const defaultRepl = replaceAllInput.value;

  const found = [];
  for (let p = 1; p <= totalPages; p++) {
    const lines = pageLinesCache[p] || [];
    let sampleCanvas = null;

    for (let lIdx = 0; lIdx < lines.length; lIdx++) {
      const line = lines[lIdx];
      rx.lastIndex = 0;
      let m;
      while ((m = rx.exec(line.text)) !== null) {
        if (!m[0].length) break;
        const start = m.index;
        const end = start + m[0].length;

        let minX = 1;
        let minY = 1;
        let maxX = 0;
        let maxY = 0;
        let baseSum = 0;
        let fontSum = 0;
        let cnt = 0;
        for (let k = start; k < end && k < line.charBoxes.length; k++) {
          const cb = line.charBoxes[k];
          if (cb.x1 < minX) minX = cb.x1;
          if (cb.y1 < minY) minY = cb.y1;
          if (cb.x2 > maxX) maxX = cb.x2;
          if (cb.y2 > maxY) maxY = cb.y2;
          baseSum += cb.baseY;
          fontSum += cb.fontPt;
          cnt += 1;
        }
        if (!cnt) continue;

        const padX = 0.0025;
        const padY = 0.002;
        const box = {
          x: Math.max(0, minX - padX),
          y: Math.max(0, minY - padY),
          w: Math.min(1 - Math.max(0, minX - padX), maxX - minX + padX * 2),
          h: Math.min(1 - Math.max(0, minY - padY), maxY - minY + padY * 2),
        };

        if (!sampleCanvas) sampleCanvas = await getSamplingCanvas(p);
        const sampledBg = sampleBackgroundAroundBox(sampleCanvas, box);

        const ctxStart = Math.max(0, start - 18);
        const ctxEnd = Math.min(line.text.length, end + 18);
        found.push({
          id: `fr-${p}-${lIdx}-${start}`,
          page: p,
          matched: m[0],
          replacement: defaultRepl,
          beforeCtx: line.text.slice(ctxStart, start),
          afterCtx: line.text.slice(end, ctxEnd),
          ...box,
          baseY: baseSum / cnt,
          fontPt: fontSum / cnt,
          sampledBg,
          enabled: true,
        });
      }
    }
  }

  matches = found;
  resultBox.classList.add('hidden');
  renderMatchesList();
  redrawOverlay();
}

async function renderCurrentPage() {
  if (!pdfJsDoc) return;
  const { viewport } = await renderPageToCanvas(pdfJsDoc, currentPage, { maxWidth: 740, canvas: pdfCanvas });
  currentScale = viewport.scale;
  overlayCanvas.width = pdfCanvas.width;
  overlayCanvas.height = pdfCanvas.height;

  pageIndicator.textContent = `Page ${currentPage} / ${totalPages}`;
  document.getElementById('prev-page-btn').disabled = currentPage <= 1;
  document.getElementById('next-page-btn').disabled = currentPage >= totalPages;

  redrawOverlay();
}

function getEffectiveBg(match) {
  return autoBgCheck.checked ? match.sampledBg : hexToRgb255(manualBgColor.value);
}

function redrawOverlay() {
  const W = overlayCanvas.width;
  const H = overlayCanvas.height;
  overlayCtx.clearRect(0, 0, W, H);
  const showSim = previewReplaceCheck.checked;
  const fontFam =
    fontSelect.value === 'TimesRoman'
      ? 'Georgia, "Times New Roman", serif'
      : fontSelect.value === 'Courier'
      ? '"JetBrains Mono", monospace'
      : 'Helvetica, Arial, sans-serif';

  matches
    .filter((m) => m.page === currentPage)
    .forEach((m) => {
      const x = m.x * W;
      const y = m.y * H;
      const w = m.w * W;
      const h = m.h * H;
      overlayCtx.save();
      if (m.enabled && showSim) {
        const bg = getEffectiveBg(m);
        overlayCtx.fillStyle = rgb255ToCss(bg);
        overlayCtx.fillRect(x, y, w, h);
        overlayCtx.strokeStyle = '#3A7D44';
        overlayCtx.lineWidth = 1.5;
        overlayCtx.strokeRect(x, y, w, h);

        const pxSize = Math.max(8, m.fontPt * currentScale);
        overlayCtx.font = `${pxSize}px ${fontFam}`;
        overlayCtx.fillStyle = textColorInput.value || '#3B2820';
        overlayCtx.textBaseline = 'alphabetic';
        overlayCtx.fillText(m.replacement, x + 2, m.baseY * H, Math.max(12, w * 1.45));
      } else {
        overlayCtx.fillStyle = m.enabled ? 'rgba(29, 108, 212, 0.24)' : 'rgba(139, 94, 60, 0.14)';
        overlayCtx.strokeStyle = m.enabled ? '#1D6CD4' : '#8E7162';
        overlayCtx.lineWidth = 1.8;
        overlayCtx.fillRect(x, y, w, h);
        overlayCtx.strokeRect(x, y, w, h);
      }
      overlayCtx.restore();
    });
}

function renderMatchesList() {
  const activeCount = matches.filter((m) => m.enabled).length;
  matchBadge.textContent = `${matches.length} match${matches.length === 1 ? '' : 'es'} (${activeCount} active)`;
  saveBtn.disabled = activeCount === 0;

  if (!matches.length) {
    matchesListEl.innerHTML = `<p class="text-muted mb-0" style="font-size:0.83rem;">${
      findInput.value ? 'No matches found for that search.' : 'Enter a word above and click <strong>Find Matches</strong>.'
    }</p>`;
    return;
  }

  matchesListEl.innerHTML = matches
    .map(
      (m, idx) => `
      <div class="fr-match-row ${m.enabled ? '' : 'is-unchecked'}">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem;">
          <label style="display:inline-flex; align-items:center; gap:0.4rem; font-weight:700; cursor:pointer;">
            <input type="checkbox" data-fr-toggle="${idx}" ${m.enabled ? 'checked' : ''}>
            <span>Match #${idx + 1} · Pg ${m.page}</span>
          </label>
          ${
            m.page !== currentPage
              ? `<button type="button" class="btn btn-sm btn-paper" style="padding:0.15rem 0.45rem; font-size:0.72rem;" data-jump-pg="${m.page}">Go</button>`
              : ''
          }
        </div>
        <div class="fr-context">…${escapeHtml(m.beforeCtx)}<mark>${escapeHtml(m.matched)}</mark>${escapeHtml(m.afterCtx)}…</div>
        <input
          type="text"
          class="barn-input"
          style="padding:0.32rem 0.55rem; font-size:0.83rem;"
          value="${escapeHtml(m.replacement)}"
          placeholder="Replacement text…"
          data-fr-val="${idx}"
          aria-label="Replacement for match ${idx + 1}"
        >
      </div>
    `
    )
    .join('');

  matchesListEl.querySelectorAll('[data-fr-toggle]').forEach((cb) => {
    cb.addEventListener('change', () => {
      matches[Number(cb.dataset.frToggle)].enabled = cb.checked;
      renderMatchesList();
      redrawOverlay();
    });
  });

  matchesListEl.querySelectorAll('[data-fr-val]').forEach((inp) => {
    inp.addEventListener('input', () => {
      matches[Number(inp.dataset.frVal)].replacement = inp.value;
      redrawOverlay();
    });
  });

  matchesListEl.querySelectorAll('[data-jump-pg]').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentPage = Number(btn.dataset.jumpPg);
      renderCurrentPage();
      renderMatchesList();
    });
  });
}

document.getElementById('find-btn')?.addEventListener('click', runSearch);
findInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    runSearch();
  }
});
document.getElementById('apply-all-text-btn')?.addEventListener('click', () => {
  const val = replaceAllInput.value;
  matches.forEach((m) => {
    if (m.enabled) m.replacement = val;
  });
  renderMatchesList();
  redrawOverlay();
  showToast(`Applied "${val}" to all checked matches!`, 'info');
});

[caseSensitiveCheck, wholeWordCheck].forEach((c) => c.addEventListener('change', runSearch));
[previewReplaceCheck, fontSelect, textColorInput, autoBgCheck, manualBgColor].forEach((el) =>
  el.addEventListener('input', redrawOverlay)
);

document.getElementById('prev-page-btn')?.addEventListener('click', () => {
  if (currentPage > 1) {
    currentPage -= 1;
    renderCurrentPage();
    renderMatchesList();
  }
});
document.getElementById('next-page-btn')?.addEventListener('click', () => {
  if (currentPage < totalPages) {
    currentPage += 1;
    renderCurrentPage();
    renderMatchesList();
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

// ---- Apply Cover + Overlay Replacements via pdf-lib ----
saveBtn?.addEventListener('click', async () => {
  const chosen = matches.filter((m) => m.enabled);
  if (!sourceBytes || !pdfJsDoc || !chosen.length) return;

  saveBtn.disabled = true;
  resultBox.classList.add('hidden');
  progress.start(`Replacing ${chosen.length} occurrence${chosen.length === 1 ? '' : 's'} cleanly…`);

  try {
    const { StandardFonts, rgb } = await ensurePdfLib();
    const doc = await loadPdfLibDocument(sourceBytes);
    doc.setProducer('PorkFolio — The Offline PDF Barn');

    const stdMap = {
      Helvetica: StandardFonts.Helvetica,
      TimesRoman: StandardFonts.TimesRoman,
      Courier: StandardFonts.Courier,
    };
    const font = await doc.embedFont(stdMap[fontSelect.value] || StandardFonts.Helvetica);
    const tc255 = hexToRgb255(textColorInput.value || '#3B2820');
    const textRgb = rgb(tc255.r / 255, tc255.g / 255, tc255.b / 255);

    const pagesToTouch = [...new Set(chosen.map((m) => m.page))];
    for (let i = 0; i < pagesToTouch.length; i++) {
      const pNum = pagesToTouch[i];
      progress.update(15 + Math.round(((i + 1) / pagesToTouch.length) * 75), `Updating page ${pNum}…`);
      const jsPage = await pdfJsDoc.getPage(pNum);
      const vp = jsPage.getViewport({ scale: 1 });
      const libPage = doc.getPage(pNum - 1);

      for (const m of chosen.filter((item) => item.page === pNum)) {
        const [px1, py1] = vp.convertToPdfPoint(m.x * vp.width, m.y * vp.height);
        const [px2, py2] = vp.convertToPdfPoint((m.x + m.w) * vp.width, (m.y + m.h) * vp.height);
        const [baseX, baseY] = vp.convertToPdfPoint(m.x * vp.width, m.baseY * vp.height);

        const rx = Math.min(px1, px2);
        const ry = Math.min(py1, py2);
        const rw = Math.abs(px2 - px1);
        const rh = Math.abs(py2 - py1);

        const bg = getEffectiveBg(m);
        libPage.drawRectangle({
          x: rx,
          y: ry,
          width: rw,
          height: rh,
          color: rgb(bg.r / 255, bg.g / 255, bg.b / 255),
        });

        const replText = String(m.replacement ?? '');
        if (replText.length) {
          let fontSize = Math.max(7, Math.min(48, m.fontPt));
          const measured = font.widthOfTextAtSize(replText, fontSize);
          // Gently fit slightly wider replacements inside the box without overflowing neighbors
          if (measured > rw * 1.05 && rw > 12) {
            fontSize = Math.max(6.5, fontSize * ((rw * 1.04) / measured));
          }
          libPage.drawText(replText, {
            x: baseX + 1,
            y: baseY,
            size: fontSize,
            font,
            color: textRgb,
          });
        }
      }
    }

    progress.update(95, 'Saving your updated PDF…');
    const outBytes = await doc.save();
    let filename = (outputFilenameInput.value || 'porkfolio-replaced.pdf').trim();
    if (!filename.toLowerCase().endsWith('.pdf')) filename += '.pdf';

    lastOutBytes = outBytes;
    lastOutName = filename;

    progress.done(`Done! Applied ${chosen.length} replacement${chosen.length === 1 ? '' : 's'} into ${filename}`);
    downloadBlob(outBytes, filename, 'application/pdf');

    resultHeadline.textContent = `🎉 Replaced ${chosen.length} match${chosen.length === 1 ? '' : 'es'} across ${pagesToTouch.length} page${pagesToTouch.length === 1 ? '' : 's'}!`;
    resultMeta.textContent = `${filename} · ${formatBytes(outBytes.byteLength)} · Zero bytes uploaded.`;
    resultBox.classList.remove('hidden');
    showToast(`Downloaded ${filename}!`, 'success');
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  } finally {
    saveBtn.disabled = matches.filter((m) => m.enabled).length === 0;
  }
});

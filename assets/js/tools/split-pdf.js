/**
 * PorkFolio — Split PDF by Page Range
 * 100% browser-local PDF splitting: custom ranges, fixed N-page chunks, or single-page burst.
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
  parsePageRanges,
  createSamplePdf,
  downloadBlob,
  downloadZip,
  friendlyPdfError,
} from '../pdf-core.js';

initBarnPage({ slug: 'split-pdf' });

renderSpeechTip(
  '#split-tip',
  '<strong>Barnaby’s Tip:</strong> Enter comma-separated ranges like <code>1-2, 3-4, 5-6</code> to slice one document into three clean PDFs in a single ZIP — or tick <strong>Combine</strong> to keep just those pages together!'
);

const PALETTE = ['#E7F4E8', '#FFF5D8', '#FFF0F4', '#E6F0FF', '#F3E8FF', '#FCE8E5'];

const workspaceEl = document.getElementById('split-workspace');
const fileNameEl = document.getElementById('split-file-name');
const pageBadgeEl = document.getElementById('split-page-badge');
const rangesInput = document.getElementById('ranges-input');
const mergeRangesCheck = document.getElementById('merge-ranges-check');
const chunkSizeInput = document.getElementById('chunk-size-input');
const fixedSummaryHint = document.getElementById('fixed-summary-hint');
const planCountBadge = document.getElementById('split-plan-count');
const planErrorEl = document.getElementById('split-plan-error');
const planListEl = document.getElementById('split-plan-list');
const outputPrefixInput = document.getElementById('output-prefix');
const splitNowBtn = document.getElementById('split-now-btn');
const pageGridEl = document.getElementById('split-page-grid');
const resultBox = document.getElementById('split-result');
const resultHeadline = document.getElementById('result-headline');
const resultMeta = document.getElementById('result-meta');
const downloadAgainBtn = document.getElementById('download-again-btn');
const startOverBtn = document.getElementById('start-over-btn');
const individualDownloadsEl = document.getElementById('individual-downloads');

const progress = createProgressTrough('#split-progress');

let currentFile = null; // { name, bytes, pageCount, thumbs: string[] }
let mode = 'ranges';
let lastOutputs = []; // [{ name, data: Uint8Array }]
let lastDownloadMode = 'zip'; // 'single' | 'zip'
let lastZipName = 'barn-split.zip';

const dropzone = mountDropzone('#split-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'scissors',
  title: 'Drop a PDF through the barn doors to split it',
  subtitle: 'Slice by custom page ranges, every N pages, or burst every page — zero uploads.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Sample PDF',
  onFiles: (files) => loadPdf(files[0]),
  onSample: async () => {
    progress.start('Baking a 6-page sample harvest ledger…');
    const sample = await createSamplePdf({
      title: 'Barn Harvest Ledger',
      pages: 6,
      accentRgb: [0.76, 0.23, 0.17],
      filename: 'barn-harvest-ledger.pdf',
    });
    progress.hide();
    await loadPdf(sample.file);
    showToast('Loaded 6-page sample PDF! Preview the split plan or click Split PDF Now.', 'success');
  },
});

async function loadPdf(file) {
  if (!file) return;
  resultBox.classList.add('hidden');
  progress.start(`Opening "${file.name}"…`);

  try {
    const bytes = await readFileAsBytes(file);
    const pdfDoc = await loadPdfLibDocument(bytes);
    const pageCount = pdfDoc.getPageCount();
    const baseName = file.name.replace(/\.pdf$/i, '') || 'barn-split';

    const thumbs = [];
    const pdfJsDoc = await openPdfJsDocument(bytes);
    const maxPreview = Math.min(pageCount, 36);
    for (let p = 1; p <= maxPreview; p++) {
      progress.update(10 + Math.round((p / maxPreview) * 80), `Rendering page ${p} of ${pageCount}…`);
      const { canvas } = await renderPageToCanvas(pdfJsDoc, p, { maxWidth: 180 });
      thumbs.push(canvas.toDataURL('image/png'));
    }
    await pdfJsDoc.destroy();

    currentFile = { name: file.name, bytes, pageCount, thumbs };
    fileNameEl.textContent = file.name;
    pageBadgeEl.textContent = `${pageCount} page${pageCount === 1 ? '' : 's'} · ${formatBytes(bytes.byteLength)}`;
    outputPrefixInput.value = `${baseName}-part`;

    // Sensible default range covering the whole document in 2-3 chunks
    if (pageCount >= 4) {
      const mid = Math.ceil(pageCount / 2);
      rangesInput.value = `1-${mid}, ${mid + 1}-${pageCount}`;
    } else if (pageCount > 1) {
      rangesInput.value = `1, 2-${pageCount}`;
    } else {
      rangesInput.value = '1';
    }
    chunkSizeInput.max = String(pageCount);
    chunkSizeInput.value = String(Math.min(2, pageCount));

    workspaceEl.classList.remove('hidden');
    progress.hide();
    updatePlanAndPreview();
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

function computeSplitGroups() {
  if (!currentFile) return { groups: [], error: null };
  const total = currentFile.pageCount;

  if (mode === 'burst') {
    const groups = [];
    for (let p = 1; p <= total; p++) {
      groups.push({ label: `Page ${p}`, pages: [p] });
    }
    return { groups, error: null };
  }

  if (mode === 'fixed') {
    const n = parseInt(chunkSizeInput.value, 10);
    if (!Number.isFinite(n) || n < 1) {
      return { groups: [], error: 'Enter at least 1 page per chunk.' };
    }
    const groups = [];
    for (let start = 1; start <= total; start += n) {
      const end = Math.min(total, start + n - 1);
      const pages = [];
      for (let p = start; p <= end; p++) pages.push(p);
      groups.push({ label: start === end ? `Page ${start}` : `Pages ${start}-${end}`, pages });
    }
    return { groups, error: null };
  }

  // Custom ranges mode
  const raw = rangesInput.value.trim();
  if (!raw) {
    return { groups: [], error: `Enter at least one range between 1 and ${total} (e.g. 1-2, 3-${total}).` };
  }

  try {
    if (mergeRangesCheck.checked) {
      const pages = parsePageRanges(raw, total);
      return { groups: [{ label: `Combined (${raw})`, pages }], error: null };
    }
    const parts = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!parts.length) {
      return { groups: [], error: `Enter at least one page range between 1 and ${total}.` };
    }
    const groups = parts.map((token) => {
      const pages = parsePageRanges(token, total);
      return { label: `Range ${token}`, pages };
    });
    return { groups, error: null };
  } catch (err) {
    return { groups: [], error: err.message };
  }
}

function updatePlanAndPreview() {
  if (!currentFile) return;
  const { groups, error } = computeSplitGroups();

  if (mode === 'fixed') {
    const n = parseInt(chunkSizeInput.value, 10) || 1;
    fixedSummaryHint.textContent = `Every ${n} page${n === 1 ? '' : 's'} will become a separate PDF (${groups.length} file${groups.length === 1 ? '' : 's'} total).`;
  }

  if (error) {
    planErrorEl.textContent = error;
    planErrorEl.classList.remove('hidden');
    planListEl.innerHTML = '';
    planCountBadge.textContent = 'Check range';
    splitNowBtn.disabled = true;
  } else {
    planErrorEl.classList.add('hidden');
    planCountBadge.textContent = `${groups.length} output PDF${groups.length === 1 ? '' : 's'}`;
    splitNowBtn.disabled = groups.length === 0;

    const previewGroups = groups.slice(0, 10);
    planListEl.innerHTML =
      previewGroups
        .map((g, idx) => {
          const color = PALETTE[idx % PALETTE.length];
          const prefix = (outputPrefixInput.value || 'barn-split').trim();
          const pad = String(idx + 1).padStart(2, '0');
          return `
            <div class="split-plan-chip">
              <span>
                <span class="split-color-dot" style="background:${color};"></span>
                <strong>${escapeHtml(prefix)}-${pad}.pdf</strong>
                <span class="text-soft">(${escapeHtml(g.label)})</span>
              </span>
              <span class="mono" style="font-size:0.8rem;">${g.pages.length} page${g.pages.length === 1 ? '' : 's'}</span>
            </div>
          `;
        })
        .join('') +
      (groups.length > 10
        ? `<div class="text-muted" style="font-size:0.84rem; padding:0.25rem 0.4rem;">…and ${groups.length - 10} more PDF file(s) included in the ZIP.</div>`
        : '');
  }

  renderPageGrid(groups);
}

function renderPageGrid(groups) {
  if (!currentFile) return;
  const pageToGroup = new Map();
  groups.forEach((g, gIdx) => {
    g.pages.forEach((p) => {
      if (!pageToGroup.has(p)) pageToGroup.set(p, gIdx);
    });
  });

  const shownCount = currentFile.thumbs.length;
  let html = '';
  for (let p = 1; p <= shownCount; p++) {
    const gIdx = pageToGroup.get(p);
    const inPlan = gIdx !== undefined;
    const bg = inPlan ? PALETTE[gIdx % PALETTE.length] : '#F2E9D8';
    const badgeText = inPlan ? `Part ${gIdx + 1}` : 'Excluded';
    html += `
      <div class="page-tile" style="${inPlan ? '' : 'opacity:0.55;'}">
        <div class="page-tile-canvas">
          <img src="${currentFile.thumbs[p - 1]}" alt="Page ${p} preview" style="width:100%; height:100%; object-fit:contain;">
        </div>
        <div style="display:flex; justify-content:space-between; align-items:center; gap:0.35rem;">
          <span class="mono" style="font-size:0.8rem; font-weight:700;">Pg ${p}</span>
          <span class="split-tile-badge" style="background:${bg};">${badgeText}</span>
        </div>
      </div>
    `;
  }
  if (currentFile.pageCount > shownCount) {
    html += `<div class="page-tile" style="justify-content:center; align-items:center; text-align:center;">
      <strong class="mono">+${currentFile.pageCount - shownCount}</strong>
      <span class="text-soft" style="font-size:0.82rem;">more pages will also be split</span>
    </div>`;
  }
  pageGridEl.innerHTML = html;
}

// Mode tab switching
document.querySelectorAll('.split-mode-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    mode = btn.dataset.mode;
    document.querySelectorAll('.split-mode-btn').forEach((b) => {
      const active = b === btn;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', String(active));
    });
    document.getElementById('panel-ranges').classList.toggle('hidden', mode !== 'ranges');
    document.getElementById('panel-fixed').classList.toggle('hidden', mode !== 'fixed');
    document.getElementById('panel-burst').classList.toggle('hidden', mode !== 'burst');
    updatePlanAndPreview();
  });
});

rangesInput.addEventListener('input', updatePlanAndPreview);
mergeRangesCheck.addEventListener('change', updatePlanAndPreview);
chunkSizeInput.addEventListener('input', updatePlanAndPreview);
outputPrefixInput.addEventListener('input', updatePlanAndPreview);

document.getElementById('change-file-btn')?.addEventListener('click', () => dropzone?.openPicker());
startOverBtn?.addEventListener('click', () => {
  currentFile = null;
  lastOutputs = [];
  resultBox.classList.add('hidden');
  workspaceEl.classList.add('hidden');
  progress.hide();
});

downloadAgainBtn?.addEventListener('click', async () => {
  if (!lastOutputs.length) return;
  if (lastDownloadMode === 'single') {
    downloadBlob(lastOutputs[0].data, lastOutputs[0].name, 'application/pdf');
  } else {
    await downloadZip(lastOutputs, lastZipName);
  }
});

splitNowBtn?.addEventListener('click', async () => {
  if (!currentFile) return;
  const { groups, error } = computeSplitGroups();
  if (error || !groups.length) {
    showToast(error || 'Nothing selected to split.', 'error');
    return;
  }

  splitNowBtn.disabled = true;
  resultBox.classList.add('hidden');
  progress.start(`Slicing ${groups.length} fresh PDF${groups.length === 1 ? '' : 's'}…`);

  try {
    const { PDFDocument } = await ensurePdfLib();
    const srcDoc = await loadPdfLibDocument(currentFile.bytes);
    const prefix = (outputPrefixInput.value || 'barn-split').trim().replace(/\.pdf$/i, '');
    const outputs = [];

    for (let i = 0; i < groups.length; i++) {
      const grp = groups[i];
      progress.update(12 + Math.round((i / groups.length) * 76), `Building part ${i + 1} of ${groups.length}…`);
      const outDoc = await PDFDocument.create();
      outDoc.setProducer('PorkFolio — The Offline PDF Barn');
      const copied = await outDoc.copyPages(srcDoc, grp.pages.map((p) => p - 1));
      copied.forEach((page) => outDoc.addPage(page));
      const outBytes = await outDoc.save();
      const pad = String(i + 1).padStart(2, '0');
      const name = groups.length === 1 ? `${prefix}.pdf` : `${prefix}-${pad}.pdf`;
      outputs.push({ name, data: outBytes, pageCount: grp.pages.length });
    }

    lastOutputs = outputs;
    const totalBytes = outputs.reduce((sum, o) => sum + o.data.byteLength, 0);

    if (outputs.length === 1) {
      lastDownloadMode = 'single';
      progress.done(`Done! Created ${outputs[0].name}`);
      downloadBlob(outputs[0].data, outputs[0].name, 'application/pdf');
      resultHeadline.textContent = `🎉 Split 1 crisp PDF (${outputs[0].pageCount} pages)!`;
      resultMeta.textContent = `${outputs[0].name} · ${formatBytes(outputs[0].data.byteLength)} · Zero bytes uploaded.`;
      downloadAgainBtn.textContent = '⬇️ Download Split PDF';
    } else {
      lastDownloadMode = 'zip';
      lastZipName = `${prefix}-bundle.zip`;
      progress.update(94, `Packing ${outputs.length} PDFs into ${lastZipName}…`);
      await downloadZip(outputs, lastZipName);
      progress.done(`Done! Packed ${outputs.length} PDFs into ${lastZipName}`);
      resultHeadline.textContent = `🎉 Split into ${outputs.length} PDFs inside a tidy ZIP!`;
      resultMeta.textContent = `${lastZipName} · ${formatBytes(totalBytes)} total PDFs · Zero bytes uploaded.`;
      downloadAgainBtn.textContent = '⬇️ Download ZIP Bundle';
    }

    // Individual part download buttons (up to 8 shown directly)
    individualDownloadsEl.innerHTML = outputs
      .slice(0, 8)
      .map(
        (o, idx) =>
          `<button type="button" class="btn btn-sm btn-paper" data-part-idx="${idx}">📄 ${escapeHtml(o.name)} (${o.pageCount}p)</button>`
      )
      .join('');
    individualDownloadsEl.querySelectorAll('[data-part-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const part = lastOutputs[Number(btn.dataset.partIdx)];
        if (part) downloadBlob(part.data, part.name, 'application/pdf');
      });
    });

    resultBox.classList.remove('hidden');
    showToast(
      outputs.length === 1
        ? `Downloaded ${outputs[0].name}!`
        : `Downloaded ${lastZipName} with ${outputs.length} PDFs!`,
      'success'
    );
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  } finally {
    splitNowBtn.disabled = false;
  }
});

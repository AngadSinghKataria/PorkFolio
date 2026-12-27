/**
 * PorkFolio — Merge PDFs Tool (Golden Exemplar Implementation)
 * 100% browser-local PDF merging via vendored pdf-lib + PDF.js thumbnails.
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
  friendlyPdfError,
} from '../pdf-core.js';

initBarnPage({ slug: 'merge-pdf' });

renderSpeechTip(
  '#merge-tip',
  '<strong>Barnaby’s Tip:</strong> Need only a few pages from a big PDF? Type something like <code>1-2, 4</code> in that file’s <strong>Pages</strong> box — leave it blank to include every page!'
);

const workspaceEl = document.getElementById('merge-workspace');
const fileListEl = document.getElementById('merge-file-list');
const summaryBadge = document.getElementById('queue-summary-badge');
const outputFilenameInput = document.getElementById('output-filename');
const mergeNowBtn = document.getElementById('merge-now-btn');
const resultBox = document.getElementById('merge-result');
const resultHeadline = document.getElementById('result-headline');
const resultMeta = document.getElementById('result-meta');
const downloadAgainBtn = document.getElementById('download-again-btn');
const startOverBtn = document.getElementById('start-over-btn');

const progress = createProgressTrough('#merge-progress');

/** @type {Array<{ id: string, name: string, size: number, bytes: Uint8Array, pageCount: number, rangeStr: string, thumbUrl: string|null }>} */
let queue = [];
let lastMergedBytes = null;
let lastMergedName = 'porkfolio-merged.pdf';
let dragSourceId = null;

const dropzone = mountDropzone('#merge-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: true,
  mascot: 'merge',
  title: 'Drop 2 or more PDFs through the barn doors',
  subtitle: 'Stack them in any order — everything stays 100% inside your own browser.',
  buttonText: 'Choose PDF Files',
  sampleLabel: 'Try with 2 Sample PDFs',
  onFiles: (files) => addPdfFiles(files),
  onSample: async () => {
    progress.start('Baking 2 fresh sample PDFs in the barn…');
    const s1 = await createSamplePdf({
      title: 'Barn Morning Checklist',
      pages: 2,
      accentRgb: [0.76, 0.23, 0.17],
      filename: 'barn-morning-checklist.pdf',
    });
    const s2 = await createSamplePdf({
      title: 'Pasture Picnic Plan',
      pages: 3,
      accentRgb: [0.23, 0.49, 0.27],
      filename: 'pasture-picnic-plan.pdf',
    });
    progress.hide();
    await addPdfFiles([s1.file, s2.file]);
    showToast('Loaded 2 sample PDFs! Try dragging them or click Merge PDFs Now.', 'success');
  },
});

async function generateFirstPageThumb(bytes) {
  try {
    const pdfJsDoc = await openPdfJsDocument(bytes);
    const { canvas } = await renderPageToCanvas(pdfJsDoc, 1, { maxWidth: 148 });
    const url = canvas.toDataURL('image/png');
    await pdfJsDoc.destroy();
    return url;
  } catch {
    return null;
  }
}

async function addPdfFiles(files) {
  if (!files || !files.length) return;
  resultBox.classList.add('hidden');
  progress.start(`Sniffing ${files.length} PDF file${files.length > 1 ? 's' : ''}…`);

  let added = 0;
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    progress.update(Math.round(((i + 0.5) / files.length) * 90), `Reading "${file.name}"…`);
    try {
      const bytes = await readFileAsBytes(file);
      const doc = await loadPdfLibDocument(bytes);
      const pageCount = doc.getPageCount();
      const thumbUrl = await generateFirstPageThumb(bytes);
      queue.push({
        id: `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: file.name,
        size: file.size || bytes.byteLength,
        bytes,
        pageCount,
        rangeStr: '',
        thumbUrl,
      });
      added += 1;
    } catch (err) {
      showToast(`${file.name}: ${friendlyPdfError(err)}`, 'error', 6500);
    }
  }

  progress.hide();
  if (added > 0) {
    renderQueue();
    workspaceEl.classList.remove('hidden');
  }
}

function renderQueue() {
  const totalPages = queue.reduce((sum, item) => sum + item.pageCount, 0);
  const totalBytes = queue.reduce((sum, item) => sum + item.size, 0);
  summaryBadge.textContent = `${queue.length} file${queue.length === 1 ? '' : 's'} · ${totalPages} page${totalPages === 1 ? '' : 's'} · ${formatBytes(totalBytes)}`;
  mergeNowBtn.disabled = queue.length < 2;

  if (!queue.length) {
    workspaceEl.classList.add('hidden');
    fileListEl.innerHTML = '';
    return;
  }

  fileListEl.innerHTML = queue
    .map(
      (item, index) => `
      <div class="file-item" draggable="true" data-id="${item.id}">
        <div class="file-thumb-box" title="Preview of page 1">
          ${
            item.thumbUrl
              ? `<img src="${item.thumbUrl}" alt="First page preview of ${escapeHtml(item.name)}">`
              : `<span class="mono" style="font-size:0.75rem;">PDF</span>`
          }
        </div>
        <div class="file-item-info">
          <div class="file-item-name" title="${escapeHtml(item.name)}">
            <span class="mono" style="color:var(--barn-red);">#${index + 1}</span> ${escapeHtml(item.name)}
          </div>
          <div class="file-item-meta">
            <span>📄 ${item.pageCount} page${item.pageCount === 1 ? '' : 's'}</span>
            <span>📦 ${formatBytes(item.size)}</span>
          </div>
          <div style="margin-top:0.5rem; display:flex; align-items:center; gap:0.5rem; max-width:290px;">
            <label for="range-${item.id}" style="font-size:0.8rem; font-weight:700; white-space:nowrap;">Pages:</label>
            <input
              id="range-${item.id}"
              type="text"
              class="barn-input mono"
              style="padding:0.32rem 0.55rem; font-size:0.82rem;"
              placeholder="All (1-${item.pageCount})"
              value="${escapeHtml(item.rangeStr)}"
              data-range-id="${item.id}"
            >
          </div>
        </div>
        <div class="file-item-actions">
          <button type="button" class="btn btn-sm btn-paper btn-icon" data-move-up="${item.id}" ${index === 0 ? 'disabled' : ''} title="Move up" aria-label="Move ${escapeHtml(item.name)} up">↑</button>
          <button type="button" class="btn btn-sm btn-paper btn-icon" data-move-down="${item.id}" ${index === queue.length - 1 ? 'disabled' : ''} title="Move down" aria-label="Move ${escapeHtml(item.name)} down">↓</button>
          <button type="button" class="btn btn-sm btn-barn btn-icon" data-remove="${item.id}" title="Remove file" aria-label="Remove ${escapeHtml(item.name)}">✕</button>
        </div>
      </div>
    `
    )
    .join('');

  // Bind range inputs
  fileListEl.querySelectorAll('[data-range-id]').forEach((input) => {
    input.addEventListener('input', () => {
      const target = queue.find((q) => q.id === input.dataset.rangeId);
      if (target) target.rangeStr = input.value;
    });
  });

  // Bind up/down/remove buttons
  fileListEl.querySelectorAll('[data-move-up]').forEach((btn) => {
    btn.addEventListener('click', () => moveItem(btn.dataset.moveUp, -1));
  });
  fileListEl.querySelectorAll('[data-move-down]').forEach((btn) => {
    btn.addEventListener('click', () => moveItem(btn.dataset.moveDown, 1));
  });
  fileListEl.querySelectorAll('[data-remove]').forEach((btn) => {
    btn.addEventListener('click', () => {
      queue = queue.filter((q) => q.id !== btn.dataset.remove);
      resultBox.classList.add('hidden');
      renderQueue();
    });
  });

  // Bind HTML5 drag-and-drop reordering
  fileListEl.querySelectorAll('.file-item').forEach((card) => {
    card.addEventListener('dragstart', (e) => {
      dragSourceId = card.dataset.id;
      card.classList.add('is-dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', dragSourceId);
      }
    });
    card.addEventListener('dragend', () => {
      card.classList.remove('is-dragging');
      fileListEl.querySelectorAll('.is-drop-target').forEach((el) => el.classList.remove('is-drop-target'));
      dragSourceId = null;
    });
    card.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (dragSourceId && dragSourceId !== card.dataset.id) {
        card.classList.add('is-drop-target');
      }
    });
    card.addEventListener('dragleave', () => {
      card.classList.remove('is-drop-target');
    });
    card.addEventListener('drop', (e) => {
      e.preventDefault();
      card.classList.remove('is-drop-target');
      const targetId = card.dataset.id;
      if (!dragSourceId || dragSourceId === targetId) return;
      const fromIdx = queue.findIndex((q) => q.id === dragSourceId);
      const toIdx = queue.findIndex((q) => q.id === targetId);
      if (fromIdx === -1 || toIdx === -1) return;
      const [moved] = queue.splice(fromIdx, 1);
      queue.splice(toIdx, 0, moved);
      renderQueue();
    });
  });
}

function moveItem(id, delta) {
  const idx = queue.findIndex((q) => q.id === id);
  const next = idx + delta;
  if (idx === -1 || next < 0 || next >= queue.length) return;
  [queue[idx], queue[next]] = [queue[next], queue[idx]];
  renderQueue();
}

document.getElementById('add-more-btn')?.addEventListener('click', () => dropzone?.openPicker());
document.getElementById('sort-az-btn')?.addEventListener('click', () => {
  queue.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  renderQueue();
});
document.getElementById('reverse-order-btn')?.addEventListener('click', () => {
  queue.reverse();
  renderQueue();
});
document.getElementById('clear-all-btn')?.addEventListener('click', () => {
  queue = [];
  lastMergedBytes = null;
  resultBox.classList.add('hidden');
  renderQueue();
});

startOverBtn?.addEventListener('click', () => {
  queue = [];
  lastMergedBytes = null;
  resultBox.classList.add('hidden');
  progress.hide();
  renderQueue();
});

downloadAgainBtn?.addEventListener('click', () => {
  if (lastMergedBytes) {
    downloadBlob(lastMergedBytes, lastMergedName, 'application/pdf');
  }
});

mergeNowBtn?.addEventListener('click', async () => {
  if (queue.length < 2) {
    showToast('Add at least 2 PDFs so Barnaby has something to stack together!', 'info');
    return;
  }

  mergeNowBtn.disabled = true;
  resultBox.classList.add('hidden');
  progress.start('Preparing a fresh merged PDF binder…');

  try {
    const { PDFDocument } = await ensurePdfLib();
    const mergedDoc = await PDFDocument.create();
    mergedDoc.setProducer('PorkFolio — The Offline PDF Barn');

    let totalCopied = 0;
    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      progress.update(
        10 + Math.round((i / queue.length) * 75),
        `Stacking "${item.name}" (${i + 1} of ${queue.length})…`
      );

      const srcDoc = await loadPdfLibDocument(item.bytes);
      const selectedPages = item.rangeStr.trim()
        ? parsePageRanges(item.rangeStr, item.pageCount)
        : Array.from({ length: item.pageCount }, (_, idx) => idx + 1);

      const zeroBased = selectedPages.map((p) => p - 1);
      const copiedPages = await mergedDoc.copyPages(srcDoc, zeroBased);
      copiedPages.forEach((p) => mergedDoc.addPage(p));
      totalCopied += copiedPages.length;
    }

    progress.update(92, 'Tying the twine around your new PDF…');
    const outBytes = await mergedDoc.save();
    let filename = (outputFilenameInput.value || 'porkfolio-merged.pdf').trim();
    if (!filename.toLowerCase().endsWith('.pdf')) filename += '.pdf';

    lastMergedBytes = outBytes;
    lastMergedName = filename;

    progress.done(`Done! Combined ${totalCopied} pages into ${filename}`);
    downloadBlob(outBytes, filename, 'application/pdf');

    resultHeadline.textContent = `🎉 Merged ${queue.length} PDFs into ${totalCopied} pages!`;
    resultMeta.textContent = `${filename} · ${formatBytes(outBytes.byteLength)} · Zero bytes uploaded.`;
    resultBox.classList.remove('hidden');
    showToast(`Downloaded ${filename} (${totalCopied} pages)!`, 'success');
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  } finally {
    mergeNowBtn.disabled = queue.length < 2;
  }
});

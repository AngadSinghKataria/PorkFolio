/**
 * PorkFolio — Organize Pages Studio
 * Reorder (drag & buttons), duplicate, insert blank pages, rotate individual pages, and delete pages.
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

initBarnPage({ slug: 'organize-pages' });

renderSpeechTip(
  '#org-tip',
  '<strong>Barnaby’s Tip:</strong> Drag any page card to move it around, click <strong>Dup</strong> to clone a page, or tap <strong>+Blank</strong> right beneath a page to slip in a fresh sheet!'
);

const PAGE_SIZES = {
  a4: { width: 595.28, height: 841.89, label: 'A4' },
  letter: { width: 612, height: 792, label: 'US Letter' },
};

const workspaceEl = document.getElementById('org-workspace');
const gridEl = document.getElementById('org-page-grid');
const summaryBadge = document.getElementById('org-summary-badge');
const blankSizeSelect = document.getElementById('blank-size-select');
const undoBtn = document.getElementById('undo-btn');
const outputFilenameInput = document.getElementById('output-filename');
const saveBtn = document.getElementById('save-org-btn');
const resultBox = document.getElementById('org-result');
const resultHeadline = document.getElementById('result-headline');
const resultMeta = document.getElementById('result-meta');
const downloadAgainBtn = document.getElementById('download-again-btn');
const startOverBtn = document.getElementById('start-over-btn');

const progress = createProgressTrough('#org-progress');

let sourceBytes = null;
let sourceName = '';
let originalPages = []; // snapshot of initial page cards
/** @type {Array<{ uid: string, kind: 'source'|'blank', srcIndex?: number, origNum?: number, rotation: number, width: number, height: number, thumbUrl?: string, blankLabel?: string }>} */
let pages = [];
let historyStack = [];
let dragUid = null;
let lastOutBytes = null;
let lastOutName = 'porkfolio-organized.pdf';

function makeUid() {
  return `pg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function pushUndo() {
  historyStack.push(pages.map((p) => ({ ...p })));
  if (historyStack.length > 30) historyStack.shift();
  undoBtn.disabled = historyStack.length === 0;
}

const dropzone = mountDropzone('#org-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'merge',
  title: 'Drop a PDF to organize, reorder, or prune its pages',
  subtitle: 'Drag pages, duplicate, rotate, insert blank sheets, or delete extras — 100% offline.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Sample PDF',
  onFiles: (files) => loadPdf(files[0]),
  onSample: async () => {
    progress.start('Baking a 4-page barn handbook…');
    const sample = await createSamplePdf({
      title: 'Barn Chore Almanac',
      pages: 4,
      accentRgb: [0.23, 0.49, 0.27],
      filename: 'barn-chore-almanac.pdf',
    });
    progress.hide();
    await loadPdf(sample.file);
    showToast('Loaded 4-page sample PDF! Drag cards, rotate, duplicate, or insert a blank page.', 'success');
  },
});

async function loadPdf(file) {
  if (!file) return;
  resultBox.classList.add('hidden');
  progress.start(`Loading "${file.name}"…`);

  try {
    const bytes = await readFileAsBytes(file);
    const pdfDoc = await loadPdfLibDocument(bytes);
    const count = pdfDoc.getPageCount();
    const pdfJsDoc = await openPdfJsDocument(bytes);

    const loaded = [];
    for (let i = 0; i < count; i++) {
      progress.update(10 + Math.round(((i + 1) / count) * 82), `Rendering page ${i + 1} of ${count}…`);
      const libPage = pdfDoc.getPage(i);
      const { width, height } = libPage.getSize();
      const { canvas } = await renderPageToCanvas(pdfJsDoc, i + 1, { maxWidth: 190 });
      loaded.push({
        uid: makeUid(),
        kind: 'source',
        srcIndex: i,
        origNum: i + 1,
        rotation: 0, // delta degrees (0, 90, 180, 270)
        width,
        height,
        thumbUrl: canvas.toDataURL('image/png'),
      });
    }
    await pdfJsDoc.destroy();

    sourceBytes = bytes;
    sourceName = file.name;
    pages = loaded;
    originalPages = loaded.map((p) => ({ ...p }));
    historyStack = [];
    undoBtn.disabled = true;

    const base = file.name.replace(/\.pdf$/i, '') || 'porkfolio';
    outputFilenameInput.value = `${base}-organized.pdf`;

    workspaceEl.classList.remove('hidden');
    progress.hide();
    renderGrid();
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

function getBlankSpec(neighborPage) {
  const sel = blankSizeSelect.value;
  if (sel === 'a4') return { ...PAGE_SIZES.a4 };
  if (sel === 'letter') return { ...PAGE_SIZES.letter };
  if (neighborPage) {
    return {
      width: neighborPage.width,
      height: neighborPage.height,
      label: `Match (${Math.round(neighborPage.width)}×${Math.round(neighborPage.height)} pt)`,
    };
  }
  return { ...PAGE_SIZES.a4 };
}

function renderGrid() {
  summaryBadge.textContent = `${pages.length} page${pages.length === 1 ? '' : 's'} in deck`;
  saveBtn.disabled = pages.length === 0;

  if (!pages.length) {
    gridEl.innerHTML = `<div class="wood-banner" style="grid-column:1 / -1; text-align:center;">All pages removed! Click <strong>Undo</strong>, <strong>Reset</strong>, or <strong>Insert Blank Page</strong> to keep going.</div>`;
    return;
  }

  gridEl.innerHTML = pages
    .map((item, idx) => {
      const rotBadge = item.rotation ? ` · ↻${item.rotation}°` : '';
      const origLabel =
        item.kind === 'blank'
          ? `Blank (${escapeHtml(item.blankLabel || 'A4')})`
          : `Orig #${item.origNum}${rotBadge}`;

      return `
        <div class="page-tile org-tile" draggable="true" data-uid="${item.uid}">
          <div class="org-page-head">
            <span class="mono" style="color:var(--barn-red);">#${idx + 1}</span>
            <span class="text-soft" style="font-size:0.74rem;">${origLabel}</span>
          </div>
          <div class="page-tile-canvas org-tile-canvas">
            ${
              item.kind === 'blank'
                ? `<div class="org-blank-preview"><span>📄 Blank Page</span><span>${escapeHtml(item.blankLabel || 'A4')}</span></div>`
                : `<img src="${item.thumbUrl}" alt="Page ${idx + 1}" style="transform: rotate(${item.rotation}deg);">`
            }
          </div>
          <div class="org-actions-row">
            <button type="button" class="org-mini-btn" data-act="left" data-uid="${item.uid}" ${idx === 0 ? 'disabled' : ''} title="Move left" aria-label="Move page ${idx + 1} left">←</button>
            <button type="button" class="org-mini-btn" data-act="rot" data-uid="${item.uid}" title="Rotate 90° clockwise" aria-label="Rotate page ${idx + 1}">↻ 90°</button>
            <button type="button" class="org-mini-btn" data-act="right" data-uid="${item.uid}" ${idx === pages.length - 1 ? 'disabled' : ''} title="Move right" aria-label="Move page ${idx + 1} right">→</button>
            <button type="button" class="org-mini-btn" data-act="dup" data-uid="${item.uid}" title="Duplicate page" aria-label="Duplicate page ${idx + 1}">Dup</button>
            <button type="button" class="org-mini-btn" data-act="blank" data-uid="${item.uid}" title="Insert blank page after" aria-label="Insert blank page after page ${idx + 1}">+Blank</button>
            <button type="button" class="org-mini-btn is-danger" data-act="del" data-uid="${item.uid}" title="Delete page" aria-label="Delete page ${idx + 1}">✕</button>
          </div>
        </div>
      `;
    })
    .join('');

  // Action buttons
  gridEl.querySelectorAll('[data-act]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const uid = btn.dataset.uid;
      const idx = pages.findIndex((p) => p.uid === uid);
      if (idx === -1) return;
      const act = btn.dataset.act;
      resultBox.classList.add('hidden');

      if (act === 'left' && idx > 0) {
        pushUndo();
        [pages[idx - 1], pages[idx]] = [pages[idx], pages[idx - 1]];
      } else if (act === 'right' && idx < pages.length - 1) {
        pushUndo();
        [pages[idx], pages[idx + 1]] = [pages[idx + 1], pages[idx]];
      } else if (act === 'rot') {
        pushUndo();
        pages[idx].rotation = (pages[idx].rotation + 90) % 360;
      } else if (act === 'dup') {
        pushUndo();
        const copy = { ...pages[idx], uid: makeUid() };
        pages.splice(idx + 1, 0, copy);
      } else if (act === 'blank') {
        pushUndo();
        const spec = getBlankSpec(pages[idx]);
        pages.splice(idx + 1, 0, {
          uid: makeUid(),
          kind: 'blank',
          rotation: 0,
          width: spec.width,
          height: spec.height,
          blankLabel: spec.label,
        });
      } else if (act === 'del') {
        pushUndo();
        pages.splice(idx, 1);
      }
      renderGrid();
    });
  });

  // Drag-and-drop reordering
  gridEl.querySelectorAll('.org-tile').forEach((card) => {
    card.addEventListener('dragstart', (e) => {
      dragUid = card.dataset.uid;
      card.classList.add('is-dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', dragUid);
      }
    });
    card.addEventListener('dragend', () => {
      card.classList.remove('is-dragging');
      gridEl.querySelectorAll('.is-drop-target').forEach((el) => el.classList.remove('is-drop-target'));
      dragUid = null;
    });
    card.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (dragUid && dragUid !== card.dataset.uid) {
        card.classList.add('is-drop-target');
      }
    });
    card.addEventListener('dragleave', () => card.classList.remove('is-drop-target'));
    card.addEventListener('drop', (e) => {
      e.preventDefault();
      card.classList.remove('is-drop-target');
      const targetUid = card.dataset.uid;
      if (!dragUid || dragUid === targetUid) return;
      const fromIdx = pages.findIndex((p) => p.uid === dragUid);
      const toIdx = pages.findIndex((p) => p.uid === targetUid);
      if (fromIdx === -1 || toIdx === -1) return;
      pushUndo();
      const [moved] = pages.splice(fromIdx, 1);
      pages.splice(toIdx, 0, moved);
      resultBox.classList.add('hidden');
      renderGrid();
    });
  });
}

document.getElementById('add-blank-end-btn')?.addEventListener('click', () => {
  pushUndo();
  const spec = getBlankSpec(pages[pages.length - 1] || originalPages[0]);
  pages.push({
    uid: makeUid(),
    kind: 'blank',
    rotation: 0,
    width: spec.width,
    height: spec.height,
    blankLabel: spec.label,
  });
  resultBox.classList.add('hidden');
  renderGrid();
  showToast(`Inserted a blank ${spec.label} page at the end.`, 'info');
});

document.getElementById('reverse-pages-btn')?.addEventListener('click', () => {
  if (pages.length < 2) return;
  pushUndo();
  pages.reverse();
  resultBox.classList.add('hidden');
  renderGrid();
});

undoBtn?.addEventListener('click', () => {
  if (!historyStack.length) return;
  pages = historyStack.pop();
  undoBtn.disabled = historyStack.length === 0;
  resultBox.classList.add('hidden');
  renderGrid();
});

document.getElementById('reset-btn')?.addEventListener('click', () => {
  if (!originalPages.length) return;
  pushUndo();
  pages = originalPages.map((p) => ({ ...p, uid: makeUid() }));
  resultBox.classList.add('hidden');
  renderGrid();
  showToast('Restored original page order and rotations.', 'info');
});

document.getElementById('change-file-btn')?.addEventListener('click', () => dropzone?.openPicker());
startOverBtn?.addEventListener('click', () => {
  sourceBytes = null;
  pages = [];
  originalPages = [];
  historyStack = [];
  workspaceEl.classList.add('hidden');
  resultBox.classList.add('hidden');
  progress.hide();
});

downloadAgainBtn?.addEventListener('click', () => {
  if (lastOutBytes) downloadBlob(lastOutBytes, lastOutName, 'application/pdf');
});

saveBtn?.addEventListener('click', async () => {
  if (!sourceBytes || !pages.length) return;
  saveBtn.disabled = true;
  resultBox.classList.add('hidden');
  progress.start('Rebuilding your organized PDF…');

  try {
    const { PDFDocument, degrees } = await ensurePdfLib();
    const srcDoc = await loadPdfLibDocument(sourceBytes);
    const outDoc = await PDFDocument.create();
    outDoc.setProducer('PorkFolio — The Offline PDF Barn');

    for (let i = 0; i < pages.length; i++) {
      const item = pages[i];
      progress.update(12 + Math.round((i / pages.length) * 78), `Placing page ${i + 1} of ${pages.length}…`);
      if (item.kind === 'blank') {
        const blankPage = outDoc.addPage([item.width, item.height]);
        if (item.rotation) {
          blankPage.setRotation(degrees(item.rotation % 360));
        }
      } else {
        const [copied] = await outDoc.copyPages(srcDoc, [item.srcIndex]);
        if (item.rotation) {
          const currentRot = copied.getRotation().angle || 0;
          copied.setRotation(degrees((currentRot + item.rotation) % 360));
        }
        outDoc.addPage(copied);
      }
    }

    progress.update(94, 'Wrapping up your fresh PDF…');
    const outBytes = await outDoc.save();
    let filename = (outputFilenameInput.value || 'porkfolio-organized.pdf').trim();
    if (!filename.toLowerCase().endsWith('.pdf')) filename += '.pdf';

    lastOutBytes = outBytes;
    lastOutName = filename;

    progress.done(`Saved ${pages.length} organized pages into ${filename}`);
    downloadBlob(outBytes, filename, 'application/pdf');

    resultHeadline.textContent = `🎉 Organized ${pages.length} page${pages.length === 1 ? '' : 's'} cleanly!`;
    resultMeta.textContent = `${filename} · ${formatBytes(outBytes.byteLength)} · Source "${sourceName}" untouched.`;
    resultBox.classList.remove('hidden');
    showToast(`Downloaded ${filename}!`, 'success');
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  } finally {
    saveBtn.disabled = pages.length === 0;
  }
});

/**
 * PorkFolio — Edit PDF Studio
 * Interactive page canvas editor: text boxes, cropped/resized images, vector shapes & arrows, whiteout.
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

initBarnPage({ slug: 'edit-pdf' });

renderSpeechTip(
  '#edit-tip',
  '<strong>Barnaby’s Tip:</strong> Switch to <strong>👆 Select / Move</strong> anytime to drag any text, cropped image, or shape around — grab the little gold corner square to resize it!'
);

function hexToRgb01(hex) {
  const clean = String(hex || '#000000').replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16) || 0;
  return {
    r: ((n >> 16) & 255) / 255,
    g: ((n >> 8) & 255) / 255,
    b: (n & 255) / 255,
  };
}

const workspaceEl = document.getElementById('edit-workspace');
const pdfCanvas = document.getElementById('edit-pdf-canvas');
const overlayCanvas = document.getElementById('edit-overlay-canvas');
const overlayCtx = overlayCanvas.getContext('2d');
const pageIndicator = document.getElementById('page-indicator');
const sidebarPageNum = document.getElementById('sidebar-page-num');
const totalEditsBadge = document.getElementById('total-edits-badge');
const pageItemsList = document.getElementById('page-items-list');
const canvasHint = document.getElementById('canvas-hint');
const undoBtn = document.getElementById('edit-undo-btn');
const outputFilenameInput = document.getElementById('output-filename');
const saveBtn = document.getElementById('save-edit-btn');
const resultBox = document.getElementById('edit-result');
const resultHeadline = document.getElementById('result-headline');
const resultMeta = document.getElementById('result-meta');
const downloadAgainBtn = document.getElementById('download-again-btn');
const startOverBtn = document.getElementById('start-over-btn');

// Property controls
const propTextContent = document.getElementById('prop-text-content');
const propFont = document.getElementById('prop-font');
const propFontSize = document.getElementById('prop-font-size');
const propTextColor = document.getElementById('prop-text-color');
const propTextBold = document.getElementById('prop-text-bold');
const propStrokeColor = document.getElementById('prop-stroke-color');
const propStrokeWidth = document.getElementById('prop-stroke-width');
const propFillColor = document.getElementById('prop-fill-color');
const propFillEnabled = document.getElementById('prop-fill-enabled');
const propWhiteoutColor = document.getElementById('prop-whiteout-color');

// Image crop controls
const imageFileInput = document.getElementById('image-file-input');
const imageCropPanel = document.getElementById('image-crop-panel');
const cropPreviewCanvas = document.getElementById('crop-preview-canvas');
const cropTop = document.getElementById('crop-top');
const cropBottom = document.getElementById('crop-bottom');
const cropLeft = document.getElementById('crop-left');
const cropRight = document.getElementById('crop-right');

const progress = createProgressTrough('#edit-progress');

let sourceBytes = null;
let pdfJsDoc = null;
let currentPage = 1;
let totalPages = 0;
let currentViewport = null;
let activeTool = 'select';
let selectedId = null;
let lastOutBytes = null;
let lastOutName = 'porkfolio-edited.pdf';

/**
 * Each item stored in normalized viewport fractions (0..1):
 * {
 *   id, page (1-based), type: 'text'|'image'|'rect'|'ellipse'|'line'|'arrow'|'whiteout',
 *   x, y, w, h,  // for line/arrow: (x, y) is start, (x2, y2) is end
 *   x2, y2,
 *   text, font, fontSize, color, bold,
 *   strokeColor, strokeWidth, fillColor, fillEnabled,
 *   imgDataUrl, imgEl
 * }
 */
let items = [];
let undoStack = [];
let stagedImage = null; // HTMLImageElement currently being cropped

let pointerState = null; // { mode: 'draw'|'move'|'resize', startX, startY, itemId, origItem, draft }

function makeId() {
  return `ed-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function pushUndo() {
  undoStack.push(items.map((it) => ({ ...it })));
  if (undoStack.length > 30) undoStack.shift();
  undoBtn.disabled = undoStack.length === 0;
}

const dropzone = mountDropzone('#edit-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'paint',
  title: 'Drop a PDF into the Drafting Loft to start editing',
  subtitle: 'Add text boxes, cropped images, vector shapes, arrows, and whiteout — 100% offline.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Sample PDF',
  onFiles: (files) => loadPdf(files[0]),
  onSample: async () => {
    progress.start('Baking a 2-page drafting sheet…');
    const sample = await createSamplePdf({
      title: 'Barn Renovation Blueprint',
      pages: 2,
      accentRgb: [0.76, 0.23, 0.17],
      filename: 'barn-renovation-blueprint.pdf',
    });
    progress.hide();
    await loadPdf(sample.file);
    showToast('Loaded 2-page sample PDF! Try placing Text, Shapes, Whiteout, or the Sample Barn Stamp.', 'success');
  },
});

async function loadPdf(file) {
  if (!file) return;
  resultBox.classList.add('hidden');
  progress.start(`Opening "${file.name}"…`);

  try {
    const bytes = await readFileAsBytes(file);
    await loadPdfLibDocument(bytes);
    if (pdfJsDoc) {
      await pdfJsDoc.destroy().catch(() => {});
    }
    pdfJsDoc = await openPdfJsDocument(bytes);
    sourceBytes = bytes;
    totalPages = pdfJsDoc.numPages;
    currentPage = 1;
    items = [];
    undoStack = [];
    selectedId = null;
    undoBtn.disabled = true;

    const base = file.name.replace(/\.pdf$/i, '') || 'porkfolio';
    outputFilenameInput.value = `${base}-edited.pdf`;

    workspaceEl.classList.remove('hidden');
    await renderCurrentPage();
    progress.hide();
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

async function renderCurrentPage() {
  if (!pdfJsDoc) return;
  const { viewport } = await renderPageToCanvas(pdfJsDoc, currentPage, { maxWidth: 740, canvas: pdfCanvas });
  currentViewport = viewport;
  overlayCanvas.width = pdfCanvas.width;
  overlayCanvas.height = pdfCanvas.height;

  pageIndicator.textContent = `Page ${currentPage} / ${totalPages}`;
  sidebarPageNum.textContent = String(currentPage);
  document.getElementById('prev-page-btn').disabled = currentPage <= 1;
  document.getElementById('next-page-btn').disabled = currentPage >= totalPages;

  redrawOverlay();
  renderSidebarItems();
}

function getCanvasPoint(evt) {
  const rect = overlayCanvas.getBoundingClientRect();
  const scaleX = overlayCanvas.width / Math.max(1, rect.width);
  const scaleY = overlayCanvas.height / Math.max(1, rect.height);
  return {
    x: (evt.clientX - rect.left) * scaleX,
    y: (evt.clientY - rect.top) * scaleY,
  };
}

function drawItemOnCtx(ctx, item, W, H, isSelected) {
  ctx.save();
  if (item.type === 'whiteout') {
    const x = item.x * W;
    const y = item.y * H;
    const w = item.w * W;
    const h = item.h * H;
    ctx.fillStyle = item.fillColor || '#FFFFFF';
    ctx.fillRect(x, y, w, h);
    if (isSelected) {
      ctx.strokeStyle = '#3A7D44';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 3]);
      ctx.strokeRect(x, y, w, h);
    } else {
      ctx.strokeStyle = 'rgba(59,40,32,0.22)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, w, h);
    }
  } else if (item.type === 'rect') {
    const x = item.x * W;
    const y = item.y * H;
    const w = item.w * W;
    const h = item.h * H;
    if (item.fillEnabled) {
      ctx.fillStyle = item.fillColor;
      ctx.fillRect(x, y, w, h);
    }
    ctx.strokeStyle = item.strokeColor;
    ctx.lineWidth = (item.strokeWidth || 3) * (currentViewport?.scale || 1);
    ctx.strokeRect(x, y, w, h);
  } else if (item.type === 'ellipse') {
    const cx = (item.x + item.w / 2) * W;
    const cy = (item.y + item.h / 2) * H;
    const rx = Math.max(1, Math.abs(item.w * W) / 2);
    const ry = Math.max(1, Math.abs(item.h * H) / 2);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    if (item.fillEnabled) {
      ctx.fillStyle = item.fillColor;
      ctx.fill();
    }
    ctx.strokeStyle = item.strokeColor;
    ctx.lineWidth = (item.strokeWidth || 3) * (currentViewport?.scale || 1);
    ctx.stroke();
  } else if (item.type === 'line' || item.type === 'arrow') {
    const x1 = item.x * W;
    const y1 = item.y * H;
    const x2 = item.x2 * W;
    const y2 = item.y2 * H;
    const lw = (item.strokeWidth || 3) * (currentViewport?.scale || 1);
    ctx.strokeStyle = item.strokeColor;
    ctx.fillStyle = item.strokeColor;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    if (item.type === 'arrow') {
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const headLen = Math.max(12, lw * 4);
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
      ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
      ctx.closePath();
      ctx.fill();
    }
  } else if (item.type === 'image' && item.imgEl) {
    ctx.drawImage(item.imgEl, item.x * W, item.y * H, item.w * W, item.h * H);
  } else if (item.type === 'text') {
    const pxSize = (item.fontSize || 16) * (currentViewport?.scale || 1);
    const family =
      item.font === 'TimesRoman'
        ? 'Georgia, "Times New Roman", serif'
        : item.font === 'Courier'
        ? '"JetBrains Mono", monospace'
        : 'Helvetica, Arial, sans-serif';
    ctx.font = `${item.bold ? 'bold ' : ''}${pxSize}px ${family}`;
    ctx.fillStyle = item.color || '#3B2820';
    ctx.textBaseline = 'top';
    const lines = String(item.text || '').split('\n');
    const lineH = pxSize * 1.25;
    lines.forEach((line, idx) => {
      ctx.fillText(line, item.x * W, item.y * H + idx * lineH);
    });
  }

  // Selection box + resize handle
  if (isSelected) {
    const b = getItemPixelBounds(item, W, H);
    ctx.strokeStyle = '#3A7D44';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 3]);
    ctx.strokeRect(b.x - 3, b.y - 3, b.w + 6, b.h + 6);
    ctx.setLineDash([]);
    // Bottom-right resize handle
    if (item.type !== 'text') {
      ctx.fillStyle = '#F4C44E';
      ctx.strokeStyle = '#3B2820';
      ctx.lineWidth = 2;
      ctx.fillRect(b.x + b.w - 4, b.y + b.h - 4, 12, 12);
      ctx.strokeRect(b.x + b.w - 4, b.y + b.h - 4, 12, 12);
    }
  }
  ctx.restore();
}

function getItemPixelBounds(item, W, H) {
  if (item.type === 'line' || item.type === 'arrow') {
    const x1 = item.x * W;
    const y1 = item.y * H;
    const x2 = item.x2 * W;
    const y2 = item.y2 * H;
    return {
      x: Math.min(x1, x2),
      y: Math.min(y1, y2),
      w: Math.max(14, Math.abs(x2 - x1)),
      h: Math.max(14, Math.abs(y2 - y1)),
    };
  }
  if (item.type === 'text') {
    const pxSize = (item.fontSize || 16) * (currentViewport?.scale || 1);
    const lines = String(item.text || 'Text').split('\n');
    const maxChars = Math.max(...lines.map((l) => l.length), 4);
    return {
      x: item.x * W,
      y: item.y * H,
      w: Math.max(48, maxChars * pxSize * 0.58),
      h: Math.max(pxSize * 1.2, lines.length * pxSize * 1.25),
    };
  }
  return { x: item.x * W, y: item.y * H, w: item.w * W, h: item.h * H };
}

function redrawOverlay() {
  const W = overlayCanvas.width;
  const H = overlayCanvas.height;
  overlayCtx.clearRect(0, 0, W, H);
  const pageItems = items.filter((it) => it.page === currentPage);
  pageItems.forEach((it) => drawItemOnCtx(overlayCtx, it, W, H, it.id === selectedId));
  if (pointerState?.draft) {
    drawItemOnCtx(overlayCtx, pointerState.draft, W, H, false);
  }
}

function renderSidebarItems() {
  totalEditsBadge.textContent = `${items.length} total`;
  const pageItems = items.filter((it) => it.page === currentPage);
  if (!pageItems.length) {
    pageItemsList.innerHTML = `<p class="text-muted mb-0" style="font-size:0.83rem;">No edits placed on this page yet.</p>`;
    return;
  }
  const icons = {
    text: '🔤',
    image: '🖼️',
    rect: '▭',
    ellipse: '◯',
    line: '╱',
    arrow: '➜',
    whiteout: '⬜',
  };
  pageItemsList.innerHTML = pageItems
    .map((it, idx) => {
      const label =
        it.type === 'text'
          ? `"${escapeHtml((it.text || '').slice(0, 22))}"`
          : `${it.type.charAt(0).toUpperCase() + it.type.slice(1)} #${idx + 1}`;
      return `
        <div class="edit-item-row ${it.id === selectedId ? 'is-selected' : ''}" data-sel-id="${it.id}">
          <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${icons[it.type] || '•'} ${label}</span>
          <button type="button" class="btn btn-sm btn-barn btn-icon" style="min-width:26px; min-height:26px; padding:0.15rem 0.35rem; font-size:0.74rem;" data-del-id="${it.id}" aria-label="Delete edit">✕</button>
        </div>
      `;
    })
    .join('');

  pageItemsList.querySelectorAll('[data-sel-id]').forEach((row) => {
    row.addEventListener('click', (e) => {
      if (e.target.closest('[data-del-id]')) return;
      selectItem(row.dataset.selId);
    });
  });
  pageItemsList.querySelectorAll('[data-del-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      pushUndo();
      items = items.filter((it) => it.id !== btn.dataset.delId);
      if (selectedId === btn.dataset.delId) selectedId = null;
      redrawOverlay();
      renderSidebarItems();
    });
  });
}

function selectItem(id) {
  selectedId = id;
  const it = items.find((x) => x.id === id);
  if (it && it.type === 'text') {
    propTextContent.value = it.text || '';
    propFont.value = it.font || 'Helvetica';
    propFontSize.value = String(it.fontSize || 16);
    propTextColor.value = it.color || '#C23B2B';
    propTextBold.checked = Boolean(it.bold);
    showPropertyPanel('text');
  }
  redrawOverlay();
  renderSidebarItems();
}

function showPropertyPanel(tool) {
  document.getElementById('props-text').classList.toggle('hidden', tool !== 'text' && tool !== 'select');
  document.getElementById('props-image').classList.toggle('hidden', tool !== 'image');
  document.getElementById('props-shape').classList.toggle('hidden', !['rect', 'ellipse', 'line', 'arrow'].includes(tool));
  document.getElementById('props-whiteout').classList.toggle('hidden', tool !== 'whiteout');
}

function setActiveTool(tool) {
  activeTool = tool;
  document.querySelectorAll('.edit-tool-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.tool === tool));
  overlayCanvas.classList.toggle('mode-select', tool === 'select');
  showPropertyPanel(tool);

  const hints = {
    select: 'Click any item to select, drag to move, or pull its gold corner square to resize.',
    text: 'Click anywhere on the page to place a text box (or click Place Text in the sidebar).',
    image: 'Upload an image (or Sample Barn Stamp), crop it in the sidebar, then click Place Cropped Image.',
    rect: 'Click and drag across the page to draw a vector rectangle.',
    ellipse: 'Click and drag across the page to draw a circle or ellipse.',
    line: 'Click and drag across the page to draw a straight vector line.',
    arrow: 'Click and drag from start to tip to draw a crisp arrow.',
    whiteout: 'Click and drag across any region to place an opaque whiteout box.',
  };
  canvasHint.textContent = hints[tool] || '';
}

document.querySelectorAll('.edit-tool-btn').forEach((btn) => {
  btn.addEventListener('click', () => setActiveTool(btn.dataset.tool));
});

// Live-edit selected text box properties
[propTextContent, propFont, propFontSize, propTextColor, propTextBold].forEach((ctrl) => {
  ctrl.addEventListener('input', () => {
    const sel = items.find((it) => it.id === selectedId && it.type === 'text');
    if (!sel) return;
    sel.text = propTextContent.value;
    sel.font = propFont.value;
    sel.fontSize = Math.max(8, Math.min(72, Number(propFontSize.value) || 16));
    sel.color = propTextColor.value;
    sel.bold = propTextBold.checked;
    redrawOverlay();
    renderSidebarItems();
  });
});

function placeTextAt(nx, ny) {
  pushUndo();
  const item = {
    id: makeId(),
    page: currentPage,
    type: 'text',
    x: Math.max(0.02, Math.min(0.85, nx)),
    y: Math.max(0.02, Math.min(0.92, ny)),
    w: 0.25,
    h: 0.05,
    text: propTextContent.value || 'Barnaby Note',
    font: propFont.value,
    fontSize: Math.max(8, Math.min(72, Number(propFontSize.value) || 16)),
    color: propTextColor.value,
    bold: propTextBold.checked,
  };
  items.push(item);
  selectedId = item.id;
  setActiveTool('select');
  redrawOverlay();
  renderSidebarItems();
}

document.getElementById('quick-add-text-btn')?.addEventListener('click', () => {
  placeTextAt(0.12, 0.56);
  showToast('Placed text box! Drag it anywhere on the page or edit it in the sidebar.', 'info');
});

// ---- Image Upload + Live Cropper ----
function updateCropPreview() {
  if (!stagedImage) return;
  const t = Number(cropTop.value) / 100;
  const b = Number(cropBottom.value) / 100;
  const l = Number(cropLeft.value) / 100;
  const r = Number(cropRight.value) / 100;
  document.getElementById('crop-top-val').textContent = `${cropTop.value}%`;
  document.getElementById('crop-bottom-val').textContent = `${cropBottom.value}%`;
  document.getElementById('crop-left-val').textContent = `${cropLeft.value}%`;
  document.getElementById('crop-right-val').textContent = `${cropRight.value}%`;

  const sx = Math.round(stagedImage.naturalWidth * l);
  const sy = Math.round(stagedImage.naturalHeight * t);
  const sw = Math.max(8, Math.round(stagedImage.naturalWidth * (1 - l - r)));
  const sh = Math.max(8, Math.round(stagedImage.naturalHeight * (1 - t - b)));

  cropPreviewCanvas.width = sw;
  cropPreviewCanvas.height = sh;
  const ctx = cropPreviewCanvas.getContext('2d');
  ctx.clearRect(0, 0, sw, sh);
  ctx.drawImage(stagedImage, sx, sy, sw, sh, 0, 0, sw, sh);
}

[cropTop, cropBottom, cropLeft, cropRight].forEach((slider) => {
  slider.addEventListener('input', updateCropPreview);
});

function stageImageFromDataUrl(dataUrl) {
  const img = new Image();
  img.onload = () => {
    stagedImage = img;
    cropTop.value = '0';
    cropBottom.value = '0';
    cropLeft.value = '0';
    cropRight.value = '0';
    imageCropPanel.classList.remove('hidden');
    updateCropPreview();
  };
  img.src = dataUrl;
}

document.getElementById('pick-image-btn')?.addEventListener('click', () => imageFileInput.click());
imageFileInput?.addEventListener('change', () => {
  const file = imageFileInput.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => stageImageFromDataUrl(reader.result);
  reader.readAsDataURL(file);
  imageFileInput.value = '';
});

document.getElementById('insert-sample-stamp-btn')?.addEventListener('click', () => {
  // Draw a crisp PorkFolio Barn Approved Stamp onto an offscreen canvas
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 140;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#FFF5D8';
  ctx.fillRect(6, 6, 308, 128);
  ctx.strokeStyle = '#C23B2B';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 300, 120);
  ctx.fillStyle = '#C23B2B';
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('BARN APPROVED', 160, 68);
  ctx.fillStyle = '#3A7D44';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('100% OFFLINE · PORKFOLIO', 160, 104);
  stageImageFromDataUrl(c.toDataURL('image/png'));
  showToast('Sample stamp loaded! Adjust crop sliders if you like, then click Place Cropped Image.', 'info');
});

document.getElementById('place-cropped-img-btn')?.addEventListener('click', () => {
  if (!stagedImage) return;
  const dataUrl = cropPreviewCanvas.toDataURL('image/png');
  const imgEl = new Image();
  imgEl.onload = () => {
    pushUndo();
    const aspect = imgEl.naturalHeight / Math.max(1, imgEl.naturalWidth);
    const nw = 0.28;
    const pageAspect = overlayCanvas.width / Math.max(1, overlayCanvas.height);
    const nh = Math.min(0.45, nw * aspect * pageAspect);
    const item = {
      id: makeId(),
      page: currentPage,
      type: 'image',
      x: 0.62,
      y: 0.52,
      w: nw,
      h: nh,
      imgDataUrl: dataUrl,
      imgEl,
    };
    items.push(item);
    selectedId = item.id;
    setActiveTool('select');
    redrawOverlay();
    renderSidebarItems();
    showToast('Placed cropped image! Drag to move or pull the gold corner to resize.', 'success');
  };
  imgEl.src = dataUrl;
});

// ---- Canvas Pointer Interactions (Draw / Select / Move / Resize) ----
overlayCanvas.addEventListener('pointerdown', (evt) => {
  if (!pdfJsDoc) return;
  overlayCanvas.setPointerCapture(evt.pointerId);
  const pt = getCanvasPoint(evt);
  const W = overlayCanvas.width;
  const H = overlayCanvas.height;
  const nx = pt.x / W;
  const ny = pt.y / H;

  if (activeTool === 'text') {
    placeTextAt(nx, ny);
    return;
  }

  if (activeTool === 'select') {
    // Check resize handle on currently selected item first
    const sel = items.find((it) => it.id === selectedId && it.page === currentPage);
    if (sel && sel.type !== 'text') {
      const b = getItemPixelBounds(sel, W, H);
      if (pt.x >= b.x + b.w - 10 && pt.x <= b.x + b.w + 14 && pt.y >= b.y + b.h - 10 && pt.y <= b.y + b.h + 14) {
        pushUndo();
        pointerState = { mode: 'resize', startX: nx, startY: ny, itemId: sel.id, orig: { ...sel } };
        return;
      }
    }
    // Hit test items from top to bottom
    const pageItems = items.filter((it) => it.page === currentPage).reverse();
    const hit = pageItems.find((it) => {
      const b = getItemPixelBounds(it, W, H);
      return pt.x >= b.x - 6 && pt.x <= b.x + b.w + 6 && pt.y >= b.y - 6 && pt.y <= b.y + b.h + 6;
    });
    if (hit) {
      selectItem(hit.id);
      pushUndo();
      pointerState = { mode: 'move', startX: nx, startY: ny, itemId: hit.id, orig: { ...hit } };
    } else {
      selectedId = null;
      redrawOverlay();
      renderSidebarItems();
    }
    return;
  }

  if (['rect', 'ellipse', 'line', 'arrow', 'whiteout'].includes(activeTool)) {
    const draft = {
      id: makeId(),
      page: currentPage,
      type: activeTool,
      x: nx,
      y: ny,
      w: 0.01,
      h: 0.01,
      x2: nx,
      y2: ny,
      strokeColor: propStrokeColor.value,
      strokeWidth: Math.max(1, Number(propStrokeWidth.value) || 3),
      fillColor: activeTool === 'whiteout' ? propWhiteoutColor.value : propFillColor.value,
      fillEnabled: activeTool === 'whiteout' ? true : propFillEnabled.checked,
    };
    pointerState = { mode: 'draw', startX: nx, startY: ny, draft };
    redrawOverlay();
  }
});

overlayCanvas.addEventListener('pointermove', (evt) => {
  if (!pointerState) return;
  const pt = getCanvasPoint(evt);
  const nx = Math.max(0, Math.min(1, pt.x / overlayCanvas.width));
  const ny = Math.max(0, Math.min(1, pt.y / overlayCanvas.height));

  if (pointerState.mode === 'draw') {
    const d = pointerState.draft;
    if (d.type === 'line' || d.type === 'arrow') {
      d.x2 = nx;
      d.y2 = ny;
    } else {
      d.x = Math.min(pointerState.startX, nx);
      d.y = Math.min(pointerState.startY, ny);
      d.w = Math.max(0.01, Math.abs(nx - pointerState.startX));
      d.h = Math.max(0.01, Math.abs(ny - pointerState.startY));
    }
    redrawOverlay();
  } else if (pointerState.mode === 'move') {
    const it = items.find((x) => x.id === pointerState.itemId);
    if (!it) return;
    const dx = nx - pointerState.startX;
    const dy = ny - pointerState.startY;
    it.x = pointerState.orig.x + dx;
    it.y = pointerState.orig.y + dy;
    if (it.type === 'line' || it.type === 'arrow') {
      it.x2 = pointerState.orig.x2 + dx;
      it.y2 = pointerState.orig.y2 + dy;
    }
    redrawOverlay();
  } else if (pointerState.mode === 'resize') {
    const it = items.find((x) => x.id === pointerState.itemId);
    if (!it) return;
    if (it.type === 'line' || it.type === 'arrow') {
      it.x2 = nx;
      it.y2 = ny;
    } else {
      it.w = Math.max(0.03, pointerState.orig.w + (nx - pointerState.startX));
      it.h = Math.max(0.02, pointerState.orig.h + (ny - pointerState.startY));
    }
    redrawOverlay();
  }
});

overlayCanvas.addEventListener('pointerup', () => {
  if (!pointerState) return;
  if (pointerState.mode === 'draw' && pointerState.draft) {
    const d = pointerState.draft;
    const tooTiny =
      d.type === 'line' || d.type === 'arrow'
        ? Math.hypot(d.x2 - d.x, d.y2 - d.y) < 0.015
        : d.w < 0.015 && d.h < 0.015;
    if (!tooTiny) {
      pushUndo();
      items.push(d);
      selectedId = d.id;
    }
  }
  pointerState = null;
  redrawOverlay();
  renderSidebarItems();
});

// Page navigation & actions
document.getElementById('prev-page-btn')?.addEventListener('click', () => {
  if (currentPage > 1) {
    currentPage -= 1;
    selectedId = null;
    renderCurrentPage();
  }
});
document.getElementById('next-page-btn')?.addEventListener('click', () => {
  if (currentPage < totalPages) {
    currentPage += 1;
    selectedId = null;
    renderCurrentPage();
  }
});
undoBtn?.addEventListener('click', () => {
  if (!undoStack.length) return;
  items = undoStack.pop();
  undoBtn.disabled = undoStack.length === 0;
  selectedId = null;
  redrawOverlay();
  renderSidebarItems();
});
document.getElementById('edit-clear-page-btn')?.addEventListener('click', () => {
  if (!items.some((it) => it.page === currentPage)) return;
  pushUndo();
  items = items.filter((it) => it.page !== currentPage);
  selectedId = null;
  redrawOverlay();
  renderSidebarItems();
});
document.getElementById('change-file-btn')?.addEventListener('click', () => dropzone?.openPicker());
startOverBtn?.addEventListener('click', () => {
  sourceBytes = null;
  items = [];
  undoStack = [];
  workspaceEl.classList.add('hidden');
  resultBox.classList.add('hidden');
  progress.hide();
});
downloadAgainBtn?.addEventListener('click', () => {
  if (lastOutBytes) downloadBlob(lastOutBytes, lastOutName, 'application/pdf');
});

// ---- Save Permanently via pdf-lib ----
saveBtn?.addEventListener('click', async () => {
  if (!sourceBytes || !pdfJsDoc) return;
  saveBtn.disabled = true;
  resultBox.classList.add('hidden');
  progress.start('Baking your edits permanently into the PDF…');

  try {
    const { StandardFonts, rgb } = await ensurePdfLib();
    const doc = await loadPdfLibDocument(sourceBytes);
    doc.setProducer('PorkFolio — The Offline PDF Barn');

    const fontCache = {};
    async function getEmbeddedFont(family, bold) {
      const key = `${family}-${bold ? 'B' : 'R'}`;
      if (fontCache[key]) return fontCache[key];
      let std = StandardFonts.Helvetica;
      if (family === 'Helvetica') std = bold ? StandardFonts.HelveticaBold : StandardFonts.Helvetica;
      else if (family === 'TimesRoman') std = bold ? StandardFonts.TimesRomanBold : StandardFonts.TimesRoman;
      else if (family === 'Courier') std = bold ? StandardFonts.CourierBold : StandardFonts.Courier;
      fontCache[key] = await doc.embedFont(std);
      return fontCache[key];
    }

    // Group items by page so we fetch each pdf.js page viewport once
    const pagesToProcess = [...new Set(items.map((it) => it.page))];
    for (let idx = 0; idx < pagesToProcess.length; idx++) {
      const pNum = pagesToProcess[idx];
      progress.update(15 + Math.round(((idx + 1) / Math.max(1, pagesToProcess.length)) * 75), `Writing edits onto page ${pNum}…`);
      const jsPage = await pdfJsDoc.getPage(pNum);
      const vp = jsPage.getViewport({ scale: 1 });
      const libPage = doc.getPage(pNum - 1);
      const pageItems = items.filter((it) => it.page === pNum);

      for (const it of pageItems) {
        if (it.type === 'whiteout' || it.type === 'rect') {
          const [px1, py1] = vp.convertToPdfPoint(it.x * vp.width, it.y * vp.height);
          const [px2, py2] = vp.convertToPdfPoint((it.x + it.w) * vp.width, (it.y + it.h) * vp.height);
          const rx = Math.min(px1, px2);
          const ry = Math.min(py1, py2);
          const rw = Math.abs(px2 - px1);
          const rh = Math.abs(py2 - py1);
          const opts = { x: rx, y: ry, width: rw, height: rh };
          if (it.type === 'whiteout') {
            const c = hexToRgb01(it.fillColor || '#FFFFFF');
            opts.color = rgb(c.r, c.g, c.b);
          } else {
            const sc = hexToRgb01(it.strokeColor);
            opts.borderColor = rgb(sc.r, sc.g, sc.b);
            opts.borderWidth = it.strokeWidth || 3;
            if (it.fillEnabled) {
              const fc = hexToRgb01(it.fillColor);
              opts.color = rgb(fc.r, fc.g, fc.b);
            }
          }
          libPage.drawRectangle(opts);
        } else if (it.type === 'ellipse') {
          const [px1, py1] = vp.convertToPdfPoint(it.x * vp.width, it.y * vp.height);
          const [px2, py2] = vp.convertToPdfPoint((it.x + it.w) * vp.width, (it.y + it.h) * vp.height);
          const sc = hexToRgb01(it.strokeColor);
          const opts = {
            x: (px1 + px2) / 2,
            y: (py1 + py2) / 2,
            xScale: Math.abs(px2 - px1) / 2,
            yScale: Math.abs(py2 - py1) / 2,
            borderColor: rgb(sc.r, sc.g, sc.b),
            borderWidth: it.strokeWidth || 3,
          };
          if (it.fillEnabled) {
            const fc = hexToRgb01(it.fillColor);
            opts.color = rgb(fc.r, fc.g, fc.b);
          }
          libPage.drawEllipse(opts);
        } else if (it.type === 'line' || it.type === 'arrow') {
          const [sx, sy] = vp.convertToPdfPoint(it.x * vp.width, it.y * vp.height);
          const [ex, ey] = vp.convertToPdfPoint(it.x2 * vp.width, it.y2 * vp.height);
          const sc = hexToRgb01(it.strokeColor);
          const col = rgb(sc.r, sc.g, sc.b);
          const lw = it.strokeWidth || 3;
          libPage.drawLine({ start: { x: sx, y: sy }, end: { x: ex, y: ey }, thickness: lw, color: col });

          if (it.type === 'arrow') {
            const angle = Math.atan2(ey - sy, ex - sx);
            const headLen = Math.max(10, lw * 3.8);
            const leftX = ex - headLen * Math.cos(angle - Math.PI / 6);
            const leftY = ey - headLen * Math.sin(angle - Math.PI / 6);
            const rightX = ex - headLen * Math.cos(angle + Math.PI / 6);
            const rightY = ey - headLen * Math.sin(angle + Math.PI / 6);
            libPage.drawLine({ start: { x: ex, y: ey }, end: { x: leftX, y: leftY }, thickness: lw, color: col });
            libPage.drawLine({ start: { x: ex, y: ey }, end: { x: rightX, y: rightY }, thickness: lw, color: col });
          }
        } else if (it.type === 'image' && it.imgDataUrl) {
          const [px1, py1] = vp.convertToPdfPoint(it.x * vp.width, it.y * vp.height);
          const [px2, py2] = vp.convertToPdfPoint((it.x + it.w) * vp.width, (it.y + it.h) * vp.height);
          const embedded = await doc.embedPng(it.imgDataUrl);
          libPage.drawImage(embedded, {
            x: Math.min(px1, px2),
            y: Math.min(py1, py2),
            width: Math.abs(px2 - px1),
            height: Math.abs(py2 - py1),
          });
        } else if (it.type === 'text') {
          const font = await getEmbeddedFont(it.font || 'Helvetica', Boolean(it.bold));
          const size = it.fontSize || 16;
          const col = hexToRgb01(it.color || '#3B2820');
          const [px, pyTop] = vp.convertToPdfPoint(it.x * vp.width, it.y * vp.height);
          const lines = String(it.text || '').split('\n');
          lines.forEach((line, lIdx) => {
            libPage.drawText(line, {
              x: px,
              y: pyTop - size * 0.85 - lIdx * size * 1.25,
              size,
              font,
              color: rgb(col.r, col.g, col.b),
            });
          });
        }
      }
    }

    progress.update(95, 'Saving your fresh edited PDF…');
    const outBytes = await doc.save();
    let filename = (outputFilenameInput.value || 'porkfolio-edited.pdf').trim();
    if (!filename.toLowerCase().endsWith('.pdf')) filename += '.pdf';

    lastOutBytes = outBytes;
    lastOutName = filename;

    progress.done(`Done! Saved ${items.length} edit${items.length === 1 ? '' : 's'} into ${filename}`);
    downloadBlob(outBytes, filename, 'application/pdf');

    resultHeadline.textContent = `🎉 Saved ${items.length} edit${items.length === 1 ? '' : 's'} into your PDF!`;
    resultMeta.textContent = `${filename} · ${formatBytes(outBytes.byteLength)} · Zero bytes uploaded.`;
    resultBox.classList.remove('hidden');
    showToast(`Downloaded ${filename}!`, 'success');
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  } finally {
    saveBtn.disabled = false;
  }
});

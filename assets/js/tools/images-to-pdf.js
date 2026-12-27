/**
 * PorkFolio — Convert Images to PDF
 * Supports JPG, PNG, and WebP with drag/button reorder, per-image rotation,
 * Fit-to-Image / A4 / US Letter, orientation, margins, and pdf-lib compilation.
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

import { ensurePdfLib, downloadBlob, friendlyPdfError } from '../pdf-core.js';

initBarnPage({ slug: 'images-to-pdf' });

renderSpeechTip(
  '#i2p-tip',
  '<strong>Barnaby’s Tip:</strong> Pick <strong>Auto (Match each image)</strong> under Orientation so portrait phone receipts stand tall while wide landscape photos automatically lie flat!'
);

const workspaceEl = document.getElementById('i2p-workspace');
const imgGridEl = document.getElementById('img-grid');
const queueBadge = document.getElementById('queue-badge');
const pageSizeSelect = document.getElementById('page-size');
const orientationGroup = document.getElementById('orientation-group');
const orientationSelect = document.getElementById('page-orientation');
const marginSelect = document.getElementById('page-margin');
const fitModeGroup = document.getElementById('fit-mode-group');
const imageFitSelect = document.getElementById('image-fit');
const outputFilenameInput = document.getElementById('output-filename');
const buildPdfBtn = document.getElementById('build-pdf-btn');
const resultBox = document.getElementById('i2p-result');
const resultHeadline = document.getElementById('result-headline');
const resultMeta = document.getElementById('result-meta');
const downloadAgainBtn = document.getElementById('download-again-btn');
const startOverBtn = document.getElementById('start-over-btn');

const progress = createProgressTrough('#i2p-progress');

/** @type {Array<{ id: string, file: File, name: string, size: number, type: string, url: string, width: number, height: number, rotation: number }>} */
let items = [];
let dragSourceId = null;
let lastPdfBytes = null;
let lastPdfName = 'porkfolio-photos.pdf';

function canvasToFile(canvas, filename, mime, quality) {
  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          canvas.toBlob((pngBlob) => {
            resolve(new File([pngBlob], filename.replace(/\.\w+$/, '.png'), { type: 'image/png' }));
          }, 'image/png');
          return;
        }
        resolve(new File([blob], filename, { type: blob.type || mime }));
      },
      mime,
      quality
    );
  });
}

async function createSampleImages() {
  const specs = [
    {
      name: 'red-barn-sunrise.png',
      mime: 'image/png',
      w: 900,
      h: 640,
      bg1: '#F4C44E',
      bg2: '#DF5A43',
      title: '1. Red Barn Sunrise (PNG)',
      sub: 'Landscape illustration · 900×640',
    },
    {
      name: 'pasture-checklist.jpg',
      mime: 'image/jpeg',
      w: 640,
      h: 880,
      bg1: '#E7F4E8',
      bg2: '#64A46B',
      title: '2. Pasture Checklist (JPG)',
      sub: 'Portrait photo card · 640×880',
    },
    {
      name: 'golden-hay-bale.webp',
      mime: 'image/webp',
      w: 840,
      h: 600,
      bg1: '#FFF5D8',
      bg2: '#C6986B',
      title: '3. Golden Hay Bale (WebP)',
      sub: 'Modern WebP format · 840×600',
    },
  ];

  const files = [];
  for (const s of specs) {
    const c = document.createElement('canvas');
    c.width = s.w;
    c.height = s.h;
    const ctx = c.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, s.w, s.h);
    grad.addColorStop(0, s.bg1);
    grad.addColorStop(1, s.bg2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s.w, s.h);

    ctx.strokeStyle = '#3B2820';
    ctx.lineWidth = 10;
    ctx.strokeRect(24, 24, s.w - 48, s.h - 48);

    ctx.fillStyle = '#FFFDF8';
    ctx.fillRect(54, s.h * 0.34, s.w - 108, 170);
    ctx.strokeStyle = '#3B2820';
    ctx.lineWidth = 5;
    ctx.strokeRect(54, s.h * 0.34, s.w - 108, 170);

    ctx.fillStyle = '#3B2820';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(s.title, 82, s.h * 0.34 + 68);
    ctx.font = '22px sans-serif';
    ctx.fillStyle = '#6B4E40';
    ctx.fillText(s.sub, 82, s.h * 0.34 + 114);
    ctx.fillText('PorkFolio Offline Image-to-PDF Sample', 82, s.h * 0.34 + 148);

    files.push(await canvasToFile(c, s.name, s.mime, 0.9));
  }
  return files;
}

const dropzone = mountDropzone('#i2p-dropzone', {
  accept: 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp',
  multiple: true,
  mascot: 'baler',
  title: 'Drop JPG, PNG, or WebP images through the barn doors',
  subtitle: 'Reorder, rotate, choose page size & margins — compiled 100% locally in your browser.',
  buttonText: 'Choose Image Files',
  sampleLabel: 'Try with 3 Sample Photos',
  onFiles: (files) => addImageFiles(files),
  onSample: async () => {
    progress.start('Painting 3 sample barn photos (PNG, JPG & WebP)…');
    const sampleFiles = await createSampleImages();
    progress.hide();
    await addImageFiles(sampleFiles);
    showToast('Loaded 3 sample images! Drag to reorder, rotate, or click Create PDF Now.', 'success');
  },
});

function loadImageElement(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image file.'));
    img.src = url;
  });
}

async function addImageFiles(fileList) {
  if (!fileList || !fileList.length) return;
  resultBox.classList.add('hidden');
  progress.start(`Loading ${fileList.length} image${fileList.length > 1 ? 's' : ''}…`);

  let added = 0;
  for (let i = 0; i < fileList.length; i++) {
    const file = fileList[i];
    try {
      const url = URL.createObjectURL(file);
      const img = await loadImageElement(url);
      items.push({
        id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        name: file.name,
        size: file.size,
        type: file.type || 'image/jpeg',
        url,
        width: img.naturalWidth,
        height: img.naturalHeight,
        rotation: 0,
      });
      added += 1;
    } catch {
      showToast(`Skipped "${file.name}" — unsupported or corrupted image.`, 'error');
    }
  }

  progress.hide();
  if (added > 0) {
    renderGrid();
    workspaceEl.classList.remove('hidden');
  }
}

function updatePageSizeControls() {
  const isFit = pageSizeSelect.value === 'fit';
  orientationGroup.style.opacity = isFit ? '0.45' : '1';
  orientationSelect.disabled = isFit;
  fitModeGroup.style.opacity = isFit ? '0.45' : '1';
  imageFitSelect.disabled = isFit;
}
pageSizeSelect?.addEventListener('change', updatePageSizeControls);
updatePageSizeControls();

function renderGrid() {
  const totalBytes = items.reduce((s, it) => s + it.size, 0);
  queueBadge.textContent = `${items.length} image${items.length === 1 ? '' : 's'} · ${formatBytes(totalBytes)}`;
  buildPdfBtn.disabled = items.length === 0;

  if (!items.length) {
    workspaceEl.classList.add('hidden');
    imgGridEl.innerHTML = '';
    return;
  }

  imgGridEl.innerHTML = items
    .map(
      (it, idx) => `
      <div class="img-card" draggable="true" data-id="${it.id}">
        <div class="img-preview-stage">
          <img src="${it.url}" alt="${escapeHtml(it.name)}" style="transform:rotate(${it.rotation}deg);">
        </div>
        <div class="img-card-title" title="${escapeHtml(it.name)}">
          <span class="mono" style="color:var(--barn-red);">#${idx + 1}</span> ${escapeHtml(it.name)}
        </div>
        <div class="img-card-meta">${it.width}×${it.height}px · ${formatBytes(it.size)} · ${it.rotation}°</div>
        <div class="img-card-actions">
          <div style="display:flex; gap:0.25rem;">
            <button type="button" class="btn btn-sm btn-paper btn-icon" data-move-left="${it.id}" ${idx === 0 ? 'disabled' : ''} title="Move earlier" aria-label="Move ${escapeHtml(it.name)} earlier">←</button>
            <button type="button" class="btn btn-sm btn-paper btn-icon" data-move-right="${it.id}" ${idx === items.length - 1 ? 'disabled' : ''} title="Move later" aria-label="Move ${escapeHtml(it.name)} later">→</button>
          </div>
          <div style="display:flex; gap:0.25rem;">
            <button type="button" class="btn btn-sm btn-paper btn-icon" data-rot-left="${it.id}" title="Rotate 90° left" aria-label="Rotate ${escapeHtml(it.name)} left">↺</button>
            <button type="button" class="btn btn-sm btn-paper btn-icon" data-rot-right="${it.id}" title="Rotate 90° right" aria-label="Rotate ${escapeHtml(it.name)} right">↻</button>
            <button type="button" class="btn btn-sm btn-barn btn-icon" data-remove="${it.id}" title="Remove image" aria-label="Remove ${escapeHtml(it.name)}">✕</button>
          </div>
        </div>
      </div>
    `
    )
    .join('');

  imgGridEl.querySelectorAll('[data-move-left]').forEach((b) =>
    b.addEventListener('click', () => moveItem(b.dataset.moveLeft, -1))
  );
  imgGridEl.querySelectorAll('[data-move-right]').forEach((b) =>
    b.addEventListener('click', () => moveItem(b.dataset.moveRight, 1))
  );
  imgGridEl.querySelectorAll('[data-rot-left]').forEach((b) =>
    b.addEventListener('click', () => rotateItem(b.dataset.rotLeft, -90))
  );
  imgGridEl.querySelectorAll('[data-rot-right]').forEach((b) =>
    b.addEventListener('click', () => rotateItem(b.dataset.rotRight, 90))
  );
  imgGridEl.querySelectorAll('[data-remove]').forEach((b) =>
    b.addEventListener('click', () => {
      const target = items.find((x) => x.id === b.dataset.remove);
      if (target) URL.revokeObjectURL(target.url);
      items = items.filter((x) => x.id !== b.dataset.remove);
      renderGrid();
    })
  );

  // Drag-and-drop reorder
  imgGridEl.querySelectorAll('.img-card').forEach((card) => {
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
      imgGridEl.querySelectorAll('.is-drop-target').forEach((el) => el.classList.remove('is-drop-target'));
      dragSourceId = null;
    });
    card.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (dragSourceId && dragSourceId !== card.dataset.id) {
        card.classList.add('is-drop-target');
      }
    });
    card.addEventListener('dragleave', () => card.classList.remove('is-drop-target'));
    card.addEventListener('drop', (e) => {
      e.preventDefault();
      card.classList.remove('is-drop-target');
      const targetId = card.dataset.id;
      if (!dragSourceId || dragSourceId === targetId) return;
      const from = items.findIndex((x) => x.id === dragSourceId);
      const to = items.findIndex((x) => x.id === targetId);
      if (from === -1 || to === -1) return;
      const [moved] = items.splice(from, 1);
      items.splice(to, 0, moved);
      renderGrid();
    });
  });
}

function moveItem(id, delta) {
  const idx = items.findIndex((x) => x.id === id);
  const next = idx + delta;
  if (idx === -1 || next < 0 || next >= items.length) return;
  [items[idx], items[next]] = [items[next], items[idx]];
  renderGrid();
}

function rotateItem(id, delta) {
  const target = items.find((x) => x.id === id);
  if (!target) return;
  target.rotation = (target.rotation + delta + 360) % 360;
  renderGrid();
}

document.getElementById('add-more-btn')?.addEventListener('click', () => dropzone?.openPicker());
document.getElementById('sort-az-btn')?.addEventListener('click', () => {
  items.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  renderGrid();
});
document.getElementById('reverse-btn')?.addEventListener('click', () => {
  items.reverse();
  renderGrid();
});
document.getElementById('clear-all-btn')?.addEventListener('click', clearAll);
startOverBtn?.addEventListener('click', clearAll);

function clearAll() {
  items.forEach((it) => URL.revokeObjectURL(it.url));
  items = [];
  lastPdfBytes = null;
  resultBox.classList.add('hidden');
  progress.hide();
  renderGrid();
}

downloadAgainBtn?.addEventListener('click', () => {
  if (lastPdfBytes) downloadBlob(lastPdfBytes, lastPdfName, 'application/pdf');
});

function dataUrlToBytes(dataUrl) {
  const base64 = dataUrl.split(',')[1];
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Normalize an image (handling WebP conversion and exact 90° rotations)
 * into clean PNG or JPEG bytes ready for pdf-lib embedding.
 */
async function prepareImageForPdf(item) {
  const isPng = item.type === 'image/png' || item.name.toLowerCase().endsWith('.png');
  const isJpg =
    item.type === 'image/jpeg' ||
    item.name.toLowerCase().endsWith('.jpg') ||
    item.name.toLowerCase().endsWith('.jpeg');

  // Direct fast-path when unrotated native JPG or PNG
  if (item.rotation === 0 && (isPng || isJpg)) {
    const raw = new Uint8Array(await item.file.arrayBuffer());
    return {
      format: isPng ? 'png' : 'jpg',
      bytes: raw,
      width: item.width,
      height: item.height,
    };
  }

  // Otherwise render onto an offscreen canvas (applies rotation and converts WebP)
  const img = await loadImageElement(item.url);
  const swapped = item.rotation === 90 || item.rotation === 270;
  const outW = swapped ? img.naturalHeight : img.naturalWidth;
  const outH = swapped ? img.naturalWidth : img.naturalHeight;

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');

  if (!isPng) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, outW, outH);
  }

  ctx.save();
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate((item.rotation * Math.PI) / 180);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  ctx.restore();

  if (isPng) {
    return {
      format: 'png',
      bytes: dataUrlToBytes(canvas.toDataURL('image/png')),
      width: outW,
      height: outH,
    };
  }
  return {
    format: 'jpg',
    bytes: dataUrlToBytes(canvas.toDataURL('image/jpeg', 0.92)),
    width: outW,
    height: outH,
  };
}

const PAPER_SIZES = {
  a4: [595.28, 841.89],
  letter: [612, 792],
};

buildPdfBtn?.addEventListener('click', async () => {
  if (!items.length) return;

  buildPdfBtn.disabled = true;
  resultBox.classList.add('hidden');
  progress.start(`Packing ${items.length} image${items.length > 1 ? 's' : ''} into your PDF…`);

  try {
    const { PDFDocument } = await ensurePdfLib();
    const pdfDoc = await PDFDocument.create();
    pdfDoc.setProducer('PorkFolio — The Offline PDF Barn');

    const sizeKey = pageSizeSelect.value;
    const orientMode = orientationSelect.value;
    const margin = Number(marginSelect.value) || 0;
    const fitMode = imageFitSelect.value;

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      progress.update(
        10 + Math.round((i / items.length) * 80),
        `Placing "${it.name}" (${i + 1} of ${items.length})…`
      );

      const prepared = await prepareImageForPdf(it);
      const embedded =
        prepared.format === 'png'
          ? await pdfDoc.embedPng(prepared.bytes)
          : await pdfDoc.embedJpg(prepared.bytes);

      if (sizeKey === 'fit') {
        // Fit to Image: map pixels at 72 pt/in (or capped cleanly) + optional margin
        const imgW = prepared.width;
        const imgH = prepared.height;
        const pageW = imgW + margin * 2;
        const pageH = imgH + margin * 2;
        const page = pdfDoc.addPage([pageW, pageH]);
        page.drawImage(embedded, { x: margin, y: margin, width: imgW, height: imgH });
      } else {
        const [baseW, baseH] = PAPER_SIZES[sizeKey] || PAPER_SIZES.a4;
        const imgIsLandscape = prepared.width > prepared.height;
        const useLandscape =
          orientMode === 'landscape' || (orientMode === 'auto' && imgIsLandscape);
        const pageW = useLandscape ? baseH : baseW;
        const pageH = useLandscape ? baseW : baseH;
        const page = pdfDoc.addPage([pageW, pageH]);

        const availW = Math.max(20, pageW - margin * 2);
        const availH = Math.max(20, pageH - margin * 2);
        const scaleX = availW / prepared.width;
        const scaleY = availH / prepared.height;
        const scale = fitMode === 'cover' ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY);

        const drawW = prepared.width * scale;
        const drawH = prepared.height * scale;
        const x = (pageW - drawW) / 2;
        const y = (pageH - drawH) / 2;

        page.drawImage(embedded, { x, y, width: drawW, height: drawH });
      }
    }

    progress.update(94, 'Binding pages cleanly…');
    const outBytes = await pdfDoc.save({ useObjectStreams: true });

    let filename = (outputFilenameInput.value || 'porkfolio-photos.pdf').trim();
    if (!filename.toLowerCase().endsWith('.pdf')) filename += '.pdf';

    lastPdfBytes = outBytes;
    lastPdfName = filename;

    progress.done(`Done! Created ${filename} (${items.length} page${items.length > 1 ? 's' : ''})`);
    downloadBlob(outBytes, filename, 'application/pdf');

    resultHeadline.textContent = `🎉 Packed ${items.length} image${items.length > 1 ? 's' : ''} into ${filename}!`;
    resultMeta.textContent = `${formatBytes(outBytes.byteLength)} · ${sizeKey.toUpperCase()} layout · Zero images uploaded.`;
    resultBox.classList.remove('hidden');
    showToast(`Downloaded ${filename} (${formatBytes(outBytes.byteLength)})!`, 'success');
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  } finally {
    buildPdfBtn.disabled = items.length === 0;
  }
});

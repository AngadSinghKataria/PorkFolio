/**
 * PorkFolio — Offline Static QR Code PDF Embedder
 * Uses vendored qrcode.min.js + pdf.js interactive drag/resize placement + pdf-lib permanent embed.
 */

import {
  initBarnPage,
  mountDropzone,
  createProgressTrough,
  showToast,
  renderSpeechTip,
  formatBytes,
} from '../barn-ui.js';

import {
  ensureQrCode,
  readFileAsBytes,
  loadPdfLibDocument,
  openPdfJsDocument,
  renderPageToCanvas,
  createSamplePdf,
  downloadBlob,
  friendlyPdfError,
} from '../pdf-core.js';

initBarnPage({ slug: 'qr-embed-pdf' });

renderSpeechTip(
  '#qr-tip',
  '<strong>Barnaby’s Tip:</strong> Sending an invoice? Switch QR Content Type to <strong>UPI / Payment Link</strong>, type your UPI ID, and drag the QR right into the bottom corner — zero tracking servers and zero expiry!'
);

const workspaceEl = document.getElementById('qr-workspace');
const fileNameEl = document.getElementById('qr-file-name');
const pageSelect = document.getElementById('qr-page-select');
const changeBtn = document.getElementById('qr-change-btn');
const stageWrap = document.getElementById('qr-stage-wrap');
const pdfCanvas = document.getElementById('qr-pdf-canvas');
const qrBox = document.getElementById('qr-draggable-box');
const qrBoxImg = document.getElementById('qr-box-img');
const qrResizeHandle = document.getElementById('qr-resize-handle');
const qrMiniPreview = document.getElementById('qr-mini-preview');
const payloadSummary = document.getElementById('qr-payload-summary');

const typeSelect = document.getElementById('qr-type');
const labelInput = document.getElementById('qr-label-text');
const fgColorInput = document.getElementById('qr-fg-color');
const bgColorInput = document.getElementById('qr-bg-color');
const sizeSlider = document.getElementById('qr-size-slider');
const sizeValEl = document.getElementById('qr-size-val');
const applyScopeSelect = document.getElementById('qr-apply-scope');
const embedNowBtn = document.getElementById('qr-embed-now-btn');
const savePngBtn = document.getElementById('qr-save-png-btn');
const resultBox = document.getElementById('qr-result');
const resultMeta = document.getElementById('qr-result-meta');
const downloadAgainBtn = document.getElementById('qr-download-again-btn');

const progress = createProgressTrough('#qr-progress');

let pdfBytes = null;
let pdfName = '';
let pdfJsDoc = null;
let totalPages = 1;
let currentPage = 1;
let qrDataUrl = '';
let qrPngBytes = null;
let qrAspectRatio = 1; // height / width (slightly > 1 when label is shown)

// Normalized box placement on current page (0..1)
let boxX = 0.76;
let boxY = 0.74;
let boxW = 0.18;

let lastOutBytes = null;
let lastOutName = 'document-qr.pdf';

const dropzone = mountDropzone('#qr-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'lantern',
  title: 'Drop a PDF to embed a private static QR code',
  subtitle: 'Drag & resize directly on any page — 100% offline with no tracking server.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Sample Invoice PDF',
  onFiles: (files) => loadPdf(files[0]),
  onSample: async () => {
    const sample = await createSamplePdf({
      title: 'Barn Invoice #2026-QR',
      pages: 2,
      accentRgb: [0.23, 0.49, 0.27],
      filename: 'barn-invoice-qr-sample.pdf',
    });
    await loadPdf(sample.file);
    showToast('Loaded sample PDF! Drag or resize the QR box, then click Embed QR into PDF.', 'success');
  },
});

changeBtn?.addEventListener('click', () => dropzone?.openPicker());

async function loadPdf(file) {
  if (!file) return;
  resultBox.classList.add('hidden');
  lastOutBytes = null;
  progress.start(`Opening "${file.name}"…`);
  try {
    const bytes = await readFileAsBytes(file);
    const doc = await loadPdfLibDocument(bytes);
    if (pdfJsDoc) try { await pdfJsDoc.destroy(); } catch {}
    pdfJsDoc = await openPdfJsDocument(bytes);
    pdfBytes = bytes;
    pdfName = file.name;
    totalPages = doc.getPageCount();
    currentPage = 1;

    fileNameEl.textContent = pdfName;
    pageSelect.innerHTML = Array.from({ length: totalPages }, (_, i) => `<option value="${i + 1}">Page ${i + 1} of ${totalPages}</option>`).join('');
    pageSelect.value = '1';

    workspaceEl.classList.remove('hidden');
    await renderPreviewPage();
    await refreshQrGraphic();
    progress.hide();
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

async function renderPreviewPage() {
  if (!pdfJsDoc) return;
  await renderPageToCanvas(pdfJsDoc, currentPage, { maxWidth: 640, canvas: pdfCanvas });
  positionQrBox();
}

function getQrPayloadString() {
  const mode = typeSelect.value;
  if (mode === 'url') {
    return (document.getElementById('qr-url-val').value || '').trim() || 'https://angadsinghkataria.github.io/PorkFolio/';
  }
  if (mode === 'text') {
    return (document.getElementById('qr-text-val').value || '').trim() || 'PorkFolio Offline QR';
  }
  if (mode === 'upi') {
    const pa = encodeURIComponent((document.getElementById('qr-upi-pa').value || 'barnaby@upi').trim());
    const pn = encodeURIComponent((document.getElementById('qr-upi-pn').value || 'PorkFolio').trim());
    const am = (document.getElementById('qr-upi-am').value || '').trim();
    const tn = encodeURIComponent((document.getElementById('qr-upi-tn').value || '').trim());
    let uri = `upi://pay?pa=${pa}&pn=${pn}&cu=INR`;
    if (am) uri += `&am=${encodeURIComponent(am)}`;
    if (tn) uri += `&tn=${tn}`;
    return uri;
  }
  if (mode === 'wifi') {
    const ssid = (document.getElementById('qr-wifi-ssid').value || '').replace(/([\\;,:"])/g, '\\$1');
    const pass = (document.getElementById('qr-wifi-pass').value || '').replace(/([\\;,:"])/g, '\\$1');
    const sec = document.getElementById('qr-wifi-sec').value || 'WPA';
    return `WIFI:T:${sec};S:${ssid};P:${sec === 'nopass' ? '' : pass};;`;
  }
  if (mode === 'email') {
    const to = (document.getElementById('qr-email-to').value || 'barnaby@example.com').trim();
    const subj = (document.getElementById('qr-email-subj').value || '').trim();
    return subj ? `mailto:${to}?subject=${encodeURIComponent(subj)}` : `mailto:${to}`;
  }
  return 'PorkFolio';
}

function syncModeFieldVisibility() {
  const mode = typeSelect.value;
  ['url', 'text', 'upi', 'wifi', 'email'].forEach((k) => {
    document.getElementById(`qr-fields-${k}`)?.classList.toggle('hidden', k !== mode);
  });
}

async function refreshQrGraphic() {
  try {
    const qrcode = await ensureQrCode();
    if (qrcode.stringToBytesFuncs && qrcode.stringToBytesFuncs['UTF-8']) {
      qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
    }
    const payload = getQrPayloadString();
    const qr = qrcode(0, 'M');
    qr.addData(payload);
    qr.make();

    const count = qr.getModuleCount();
    const modulePx = 12;
    const quiet = 3;
    const qrSize = (count + quiet * 2) * modulePx;
    const label = (labelInput.value || '').trim();
    const labelH = label ? Math.round(qrSize * 0.16) : 0;
    const totalH = qrSize + labelH;

    const c = document.createElement('canvas');
    c.width = qrSize;
    c.height = totalH;
    const ctx = c.getContext('2d');

    ctx.fillStyle = bgColorInput.value || '#FFFFFF';
    ctx.fillRect(0, 0, qrSize, totalH);

    ctx.fillStyle = fgColorInput.value || '#3B2820';
    for (let r = 0; r < count; r++) {
      for (let col = 0; col < count; col++) {
        if (qr.isDark(r, col)) {
          ctx.fillRect((col + quiet) * modulePx, (r + quiet) * modulePx, modulePx, modulePx);
        }
      }
    }

    if (label) {
      ctx.fillStyle = fgColorInput.value || '#3B2820';
      const fontSize = Math.max(18, Math.round(labelH * 0.56));
      ctx.font = `bold ${fontSize}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label.slice(0, 32), qrSize / 2, qrSize + labelH * 0.44, qrSize - 24);
    }

    qrAspectRatio = totalH / qrSize;
    qrDataUrl = c.toDataURL('image/png');
    const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/png'));
    qrPngBytes = new Uint8Array(await blob.arrayBuffer());

    qrBoxImg.src = qrDataUrl;
    qrMiniPreview.src = qrDataUrl;
    payloadSummary.textContent = payload.length > 52 ? `${payload.slice(0, 52)}…` : payload;
    positionQrBox();
  } catch (err) {
    payloadSummary.textContent = `QR error: ${err?.message || err}`;
  }
}

function positionQrBox() {
  const cw = pdfCanvas.clientWidth || pdfCanvas.width;
  const ch = pdfCanvas.clientHeight || pdfCanvas.height;
  if (!cw || !ch) return;

  const boxPxW = boxW * cw;
  const boxPxH = boxPxW * qrAspectRatio;
  const boxHPct = boxPxH / ch;

  boxX = Math.max(0.01, Math.min(0.99 - boxW, boxX));
  boxY = Math.max(0.01, Math.min(0.99 - boxHPct, boxY));

  qrBox.style.left = `${boxX * 100}%`;
  qrBox.style.top = `${boxY * 100}%`;
  qrBox.style.width = `${boxW * 100}%`;
  qrBox.style.height = `${boxHPct * 100}%`;
  sizeSlider.value = String(Math.round(boxW * 100));
  sizeValEl.textContent = `${Math.round(boxW * 100)}%`;
}

// Dragging the QR box
qrBox?.addEventListener('pointerdown', (e) => {
  if (e.target === qrResizeHandle) return;
  e.preventDefault();
  const rect = stageWrap.getBoundingClientRect();
  const startX = e.clientX;
  const startY = e.clientY;
  const origX = boxX;
  const origY = boxY;

  const onMove = (mv) => {
    boxX = origX + (mv.clientX - startX) / Math.max(1, rect.width);
    boxY = origY + (mv.clientY - startY) / Math.max(1, rect.height);
    positionQrBox();
  };
  const onUp = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
});

// Resizing the QR box via bottom-right corner handle
qrResizeHandle?.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  e.preventDefault();
  const rect = stageWrap.getBoundingClientRect();
  const startX = e.clientX;
  const origW = boxW;

  const onMove = (mv) => {
    const dw = (mv.clientX - startX) / Math.max(1, rect.width);
    boxW = Math.max(0.08, Math.min(0.5, origW + dw));
    positionQrBox();
  };
  const onUp = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
});

sizeSlider?.addEventListener('input', () => {
  boxW = Math.max(0.08, Math.min(0.5, Number(sizeSlider.value) / 100));
  positionQrBox();
});

pageSelect?.addEventListener('change', () => {
  currentPage = Number(pageSelect.value) || 1;
  renderPreviewPage();
});

typeSelect?.addEventListener('change', () => {
  syncModeFieldVisibility();
  refreshQrGraphic();
});

[
  'qr-url-val',
  'qr-text-val',
  'qr-upi-pa',
  'qr-upi-pn',
  'qr-upi-am',
  'qr-upi-tn',
  'qr-wifi-ssid',
  'qr-wifi-pass',
  'qr-wifi-sec',
  'qr-email-to',
  'qr-email-subj',
  'qr-label-text',
  'qr-fg-color',
  'qr-bg-color',
].forEach((id) => {
  const el = document.getElementById(id);
  el?.addEventListener('input', refreshQrGraphic);
  el?.addEventListener('change', refreshQrGraphic);
});

savePngBtn?.addEventListener('click', () => {
  if (!qrPngBytes) return;
  downloadBlob(qrPngBytes, 'porkfolio-static-qr.png', 'image/png');
  showToast('Saved standalone static QR PNG!', 'success');
});

embedNowBtn?.addEventListener('click', async () => {
  if (!pdfBytes || !qrPngBytes) return;
  embedNowBtn.disabled = true;
  resultBox.classList.add('hidden');
  progress.start('Embedding crisp static QR code into PDF…');

  try {
    const doc = await loadPdfLibDocument(pdfBytes);
    const qrImg = await doc.embedPng(qrPngBytes);
    const scope = applyScopeSelect.value;
    const pagesToStamp =
      scope === 'all'
        ? Array.from({ length: doc.getPageCount() }, (_, i) => i)
        : [currentPage - 1];

    for (let i = 0; i < pagesToStamp.length; i++) {
      const idx = pagesToStamp[i];
      const page = doc.getPage(idx);
      const { width, height } = page.getSize();
      const drawW = boxW * width;
      const drawH = drawW * qrAspectRatio;
      const drawX = Math.max(0, Math.min(width - drawW, boxX * width));
      const drawY = Math.max(0, Math.min(height - drawH, height - boxY * height - drawH));
      page.drawImage(qrImg, { x: drawX, y: drawY, width: drawW, height: drawH });
    }

    doc.setProducer('PorkFolio — Offline Static QR Embedder');
    const outBytes = await doc.save();
    const base = pdfName.replace(/\.pdf$/i, '') || 'document';
    lastOutBytes = outBytes;
    lastOutName = `${base}-qr.pdf`;

    downloadBlob(outBytes, lastOutName, 'application/pdf');
    progress.done(`Embedded static QR code on ${pagesToStamp.length} page${pagesToStamp.length === 1 ? '' : 's'}!`);
    resultMeta.textContent = `${lastOutName} · ${formatBytes(outBytes.byteLength)} · Embedded on ${pagesToStamp.length} page(s).`;
    resultBox.classList.remove('hidden');
    showToast(`Downloaded ${lastOutName}!`, 'success');
  } catch (err) {
    progress.hide();
    showToast(`Could not embed QR: ${err?.message || err}`, 'error', 6500);
  } finally {
    embedNowBtn.disabled = false;
  }
});

downloadAgainBtn?.addEventListener('click', () => {
  if (lastOutBytes) downloadBlob(lastOutBytes, lastOutName, 'application/pdf');
});

window.addEventListener('resize', positionQrBox);

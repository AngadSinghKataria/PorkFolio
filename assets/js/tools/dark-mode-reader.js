/**
 * PorkFolio — Nighttime Dark-Mode PDF Reader
 * Purely visual client-side PDF.js reader with presets, custom sliders, zoom, and shortcuts.
 */

import {
  initBarnPage,
  mountDropzone,
  showToast,
  renderSpeechTip,
} from '../barn-ui.js';

import {
  readFileAsBytes,
  openPdfJsDocument,
  renderPageToCanvas,
  createSamplePdf,
  friendlyPdfError,
} from '../pdf-core.js';

initBarnPage({ slug: 'dark-mode-reader' });

renderSpeechTip(
  '#reader-tip',
  '<strong>Barnaby’s Tip:</strong> Reading in bed? Press <code>4</code> for pure High-Contrast OLED black or <code>2</code> for Warm Amber candlelight, then press <code>F</code> for fullscreen Focus Mode!'
);

const workspaceEl = document.getElementById('reader-workspace');
const changeBtn = document.getElementById('reader-change-btn');
const docTitleEl = document.getElementById('reader-doc-title');
const shellEl = document.getElementById('reader-shell');
const viewportEl = document.getElementById('reader-viewport');
const canvasEl = document.getElementById('reader-canvas');
const prevBtn = document.getElementById('page-prev-btn');
const nextBtn = document.getElementById('page-next-btn');
const pageJumpInput = document.getElementById('page-jump-input');
const pageTotalLabel = document.getElementById('page-total-label');
const zoomOutBtn = document.getElementById('zoom-out-btn');
const zoomInBtn = document.getElementById('zoom-in-btn');
const zoomLabel = document.getElementById('zoom-label');
const focusBtn = document.getElementById('focus-mode-btn');

const sBrightness = document.getElementById('slider-brightness');
const sContrast = document.getElementById('slider-contrast');
const sWarmth = document.getElementById('slider-warmth');
const sInvert = document.getElementById('slider-invert');
const vBrightness = document.getElementById('val-brightness');
const vContrast = document.getElementById('val-contrast');
const vWarmth = document.getElementById('val-warmth');
const vInvert = document.getElementById('val-invert');

const THEME_PRESETS = {
  midnight: { bg: '#131823', brightness: 92, contrast: 98, warmth: 18, invert: 90, hue: 180 },
  amber: { bg: '#1B140C', brightness: 88, contrast: 102, warmth: 68, invert: 90, hue: 185 },
  sepia: { bg: '#3B2F23', brightness: 96, contrast: 95, warmth: 48, invert: 0, hue: 0 },
  oled: { bg: '#000000', brightness: 95, contrast: 125, warmth: 6, invert: 100, hue: 180 },
  daylight: { bg: '#E8DFD0', brightness: 100, contrast: 100, warmth: 0, invert: 0, hue: 0 },
};

let pdfDoc = null;
let currentPage = 1;
let totalPages = 0;
let zoomPct = 100;
let activeTheme = 'midnight';
let activeHue = 180;
let rendering = false;

const dropzone = mountDropzone('#reader-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'lantern',
  title: 'Drop a PDF to open in Nighttime Dark-Mode',
  subtitle: 'Purely visual eye-comfort themes — your original PDF file is never modified.',
  buttonText: 'Choose a PDF to Read',
  sampleLabel: 'Try with a Sample 4-Page Book',
  onFiles: (files) => loadPdf(files[0]),
  onSample: async () => {
    const sample = await createSamplePdf({
      title: 'Midnight Tales from the Offline Barn',
      pages: 4,
      accentRgb: [0.23, 0.49, 0.27],
      filename: 'midnight-barn-tales.pdf',
    });
    await loadPdf(sample.file);
    showToast('Opened 4-page sample book! Try switching themes or pressing ← / → keys.', 'success');
  },
});

changeBtn?.addEventListener('click', () => dropzone?.openPicker());

function applyThemePreset(themeKey) {
  const preset = THEME_PRESETS[themeKey];
  if (!preset) return;
  activeTheme = themeKey;
  activeHue = preset.hue;
  sBrightness.value = String(preset.brightness);
  sContrast.value = String(preset.contrast);
  sWarmth.value = String(preset.warmth);
  sInvert.value = String(preset.invert);
  viewportEl.style.backgroundColor = preset.bg;

  document.querySelectorAll('.theme-pill').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.theme === themeKey);
  });
  updateCanvasFilter();
}

function updateCanvasFilter() {
  const b = Number(sBrightness.value);
  const c = Number(sContrast.value);
  const w = Number(sWarmth.value);
  const inv = Number(sInvert.value);

  vBrightness.textContent = `${b}%`;
  vContrast.textContent = `${c}%`;
  vWarmth.textContent = `${w}%`;
  vInvert.textContent = `${inv}%`;

  const huePart = inv > 50 ? ` hue-rotate(${activeHue}deg)` : '';
  canvasEl.style.filter = `invert(${inv}%)${huePart} sepia(${w}%) brightness(${b}%) contrast(${c}%)`;
}

document.querySelectorAll('.theme-pill').forEach((btn) => {
  btn.addEventListener('click', () => applyThemePreset(btn.dataset.theme));
});

[sBrightness, sContrast, sWarmth, sInvert].forEach((slider) => {
  slider?.addEventListener('input', updateCanvasFilter);
});

async function loadPdf(file) {
  if (!file) return;
  try {
    const bytes = await readFileAsBytes(file);
    if (pdfDoc) {
      try { await pdfDoc.destroy(); } catch {}
    }
    pdfDoc = await openPdfJsDocument(bytes);
    totalPages = pdfDoc.numPages;
    currentPage = 1;
    zoomPct = 100;

    docTitleEl.textContent = file.name;
    pageTotalLabel.textContent = `/ ${totalPages}`;
    pageJumpInput.max = String(totalPages);
    pageJumpInput.value = '1';
    zoomLabel.textContent = '100%';

    workspaceEl.classList.remove('hidden');
    applyThemePreset(activeTheme);
    await renderCurrentPage();
  } catch (err) {
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

async function renderCurrentPage() {
  if (!pdfDoc || rendering) return;
  rendering = true;
  try {
    const scale = (zoomPct / 100) * 1.45;
    await renderPageToCanvas(pdfDoc, currentPage, { scale, canvas: canvasEl });
    pageJumpInput.value = String(currentPage);
    prevBtn.disabled = currentPage <= 1;
    nextBtn.disabled = currentPage >= totalPages;
    zoomLabel.textContent = `${zoomPct}%`;
    updateCanvasFilter();
  } catch (err) {
    showToast(`Render error: ${err?.message || err}`, 'error');
  } finally {
    rendering = false;
  }
}

function goToPage(num) {
  if (!pdfDoc) return;
  const clamped = Math.max(1, Math.min(totalPages, num));
  if (clamped !== currentPage) {
    currentPage = clamped;
    renderCurrentPage();
  }
}

function adjustZoom(delta) {
  if (!pdfDoc) return;
  const next = Math.max(50, Math.min(240, zoomPct + delta));
  if (next !== zoomPct) {
    zoomPct = next;
    renderCurrentPage();
  }
}

function toggleFocusMode(forceOff = false) {
  const isNowFocus = forceOff ? false : !shellEl.classList.contains('is-focus');
  shellEl.classList.toggle('is-focus', isNowFocus);
  focusBtn.textContent = isNowFocus ? '✕ Exit Focus' : '🖥️ Focus Mode';
}

prevBtn?.addEventListener('click', () => goToPage(currentPage - 1));
nextBtn?.addEventListener('click', () => goToPage(currentPage + 1));
pageJumpInput?.addEventListener('change', () => goToPage(Number(pageJumpInput.value) || 1));
zoomOutBtn?.addEventListener('click', () => adjustZoom(-15));
zoomInBtn?.addEventListener('click', () => adjustZoom(15));
focusBtn?.addEventListener('click', () => toggleFocusMode(false));

window.addEventListener('keydown', (e) => {
  if (!pdfDoc) return;
  const tag = (e.target?.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

  if (e.key === 'ArrowRight' || e.key === 'j' || e.key === 'J') {
    e.preventDefault();
    goToPage(currentPage + 1);
  } else if (e.key === 'ArrowLeft' || e.key === 'k' || e.key === 'K') {
    e.preventDefault();
    goToPage(currentPage - 1);
  } else if (e.key === '+' || e.key === '=') {
    e.preventDefault();
    adjustZoom(15);
  } else if (e.key === '-' || e.key === '_') {
    e.preventDefault();
    adjustZoom(-15);
  } else if (e.key === 'f' || e.key === 'F') {
    e.preventDefault();
    toggleFocusMode(false);
  } else if (e.key === 'Escape' && shellEl.classList.contains('is-focus')) {
    e.preventDefault();
    toggleFocusMode(true);
  } else if (['1', '2', '3', '4', '5'].includes(e.key)) {
    const keys = ['midnight', 'amber', 'sepia', 'oled', 'daylight'];
    applyThemePreset(keys[Number(e.key) - 1]);
  }
});

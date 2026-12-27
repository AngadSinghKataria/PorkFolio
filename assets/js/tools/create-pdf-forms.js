/**
 * PorkFolio — Create Fillable PDF Forms
 * Visual AcroForm builder over rendered PDF pages: place, drag, resize, and configure
 * real PDFTextField, PDFCheckBox, PDFRadioGroup, and PDFDropdown fields saved via pdf-lib.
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

initBarnPage({ slug: 'create-pdf-forms' });

renderSpeechTip(
  '#fb-tip',
  '<strong>Barnaby’s Tip:</strong> Give multiple Radio circles the exact same <strong>Group Name</strong> and different <strong>Option Values</strong> (like "Yes" and "No") so respondents can pick only one!'
);

const workspaceEl = document.getElementById('fb-workspace');
const previewCanvas = document.getElementById('fb-preview-canvas');
const overlayEl = document.getElementById('fb-overlay');
const stageHintEl = document.getElementById('fb-stage-hint');
const pageIndicator = document.getElementById('fb-page-indicator');
const prevPageBtn = document.getElementById('fb-prev-page');
const nextPageBtn = document.getElementById('fb-next-page');

const toolBtns = Array.from(document.querySelectorAll('.fb-tool-btn'));
const quickSampleFieldsBtn = document.getElementById('fb-quick-sample-fields');
const changeFileBtn = document.getElementById('fb-change-file');
const exportBtn = document.getElementById('fb-export-btn');

const noSelectionEl = document.getElementById('fb-no-selection');
const inspectorEl = document.getElementById('fb-inspector');
const propNameLabel = document.getElementById('fb-prop-name-label');
const propNameInput = document.getElementById('fb-prop-name');
const propRadioOptGroup = document.getElementById('fb-prop-radio-opt-group');
const propRadioOptInput = document.getElementById('fb-prop-radio-opt');
const propOptionsGroup = document.getElementById('fb-prop-options-group');
const propOptionsInput = document.getElementById('fb-prop-options');
const propDefaultGroup = document.getElementById('fb-prop-default-group');
const propDefaultInput = document.getElementById('fb-prop-default');
const propCheckedRow = document.getElementById('fb-prop-checked-row');
const propCheckedInput = document.getElementById('fb-prop-checked');
const propMultilineRow = document.getElementById('fb-prop-multiline-row');
const propMultilineInput = document.getElementById('fb-prop-multiline');
const propRequiredInput = document.getElementById('fb-prop-required');
const propWInput = document.getElementById('fb-prop-w');
const propHInput = document.getElementById('fb-prop-h');
const duplicateBtn = document.getElementById('fb-duplicate-field');
const deleteBtn = document.getElementById('fb-delete-field');

const fieldCountEl = document.getElementById('fb-field-count');
const fieldListEl = document.getElementById('fb-field-list');
const clearFieldsBtn = document.getElementById('fb-clear-fields');
const filenameInput = document.getElementById('fb-filename');

const resultBox = document.getElementById('fb-result');
const resultHeadline = document.getElementById('fb-result-headline');
const resultMeta = document.getElementById('fb-result-meta');
const downloadAgainBtn = document.getElementById('fb-download-again');

const progress = createProgressTrough('#fb-progress');

const TOOL_DEFAULTS = {
  text:     { w: 190, h: 24, label: 'Text Field' },
  checkbox: { w: 20,  h: 20, label: 'Checkbox' },
  radio:    { w: 18,  h: 18, label: 'Radio Button' },
  dropdown: { w: 190, h: 24, label: 'Dropdown Menu' },
};

const state = {
  pdfBytes: null,
  pdfName: '',
  pdfJsDoc: null,
  pageCount: 0,
  currentPage: 1,
  pageWidthPt: 595.28,
  pageHeightPt: 841.89,
  activeTool: 'text',
  selectedId: null,
  counter: 1,
  /** @type {Array<{ id: string, type: 'text'|'checkbox'|'radio'|'dropdown', page: number, xPt: number, yTopPt: number, wPt: number, hPt: number, name: string, radioOption: string, options: string, defaultValue: string, checked: boolean, multiline: boolean, required: boolean }>} */
  fields: [],
  lastOutBytes: null,
  lastOutName: 'porkfolio-fillable-form.pdf',
};

async function createSampleTemplatePdf() {
  const { PDFDocument, StandardFonts, rgb } = await ensurePdfLib();
  const doc = await PDFDocument.create();
  doc.setTitle('Barn Stall Registration Template');
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const reg = await doc.embedFont(StandardFonts.Helvetica);

  const page = doc.addPage([595.28, 841.89]);
  const { width, height } = page.getSize();

  page.drawRectangle({ x: 36, y: height - 108, width: width - 72, height: 72, color: rgb(0.23, 0.49, 0.27) });
  page.drawText('Barn Stall Registration Form (Flat Template)', { x: 54, y: height - 66, size: 19, font: bold, color: rgb(1, 1, 1) });
  page.drawText('Drop interactive text inputs, checkboxes, radios & dropdowns onto the lines below!', { x: 54, y: height - 90, size: 10.5, font: reg, color: rgb(0.95, 0.99, 0.95) });

  const ink = rgb(0.23, 0.16, 0.12);
  const lineCol = rgb(0.75, 0.68, 0.6);

  const drawLabel = (text, y) => {
    page.drawText(text, { x: 54, y, size: 12, font: bold, color: ink });
    page.drawLine({ start: { x: 205, y: y - 4 }, end: { x: 520, y: y - 4 }, thickness: 1, color: lineCol });
  };

  drawLabel('Applicant Name:', 672);
  drawLabel('Email Address:', 622);
  page.drawText('Agree to Barn Rules:', { x: 54, y: 568, size: 12, font: bold, color: ink });
  page.drawText('Barn Size:', { x: 54, y: 516, size: 12, font: bold, color: ink });
  page.drawText('Small', { x: 232, y: 516, size: 11, font: reg, color: ink });
  page.drawText('Large', { x: 332, y: 516, size: 11, font: reg, color: ink });
  page.drawText('Favorite Season:', { x: 54, y: 460, size: 12, font: bold, color: ink });

  page.drawText('PorkFolio Form Builder Template · Page 1', { x: 54, y: 40, size: 9.5, font: reg, color: rgb(0.55, 0.44, 0.38) });

  const bytes = await doc.save();
  return new File([bytes], 'barn-registration-template.pdf', { type: 'application/pdf' });
}

const dropzone = mountDropzone('#fb-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'quill',
  title: 'Drop any PDF to turn it into a fillable form',
  subtitle: 'Place draggable text inputs, checkboxes, radio groups, and dropdowns locally.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Sample PDF',
  onFiles: (files) => loadPdfFile(files[0], false),
  onSample: async () => {
    progress.start('Preparing a flat barn registration template PDF…');
    const file = await createSampleTemplatePdf();
    progress.hide();
    await loadPdfFile(file, true);
    showToast('Loaded sample template with starter form fields! Drag, resize, or add more.', 'success');
  },
});

changeFileBtn?.addEventListener('click', () => dropzone?.openPicker());

function addSampleFieldsToCurrentPage() {
  const p = state.currentPage;
  const presets = [
    { type: 'text', xPt: 208, yTopPt: 152, wPt: 240, hPt: 24, name: 'applicant_name', defaultValue: 'Barnaby Pig', required: true },
    { type: 'text', xPt: 208, yTopPt: 202, wPt: 240, hPt: 24, name: 'applicant_email', defaultValue: '', required: false },
    { type: 'checkbox', xPt: 208, yTopPt: 258, wPt: 20, hPt: 20, name: 'agree_barn_rules', checked: true, required: true },
    { type: 'radio', xPt: 208, yTopPt: 312, wPt: 18, hPt: 18, name: 'barn_size', radioOption: 'Small', checked: false, required: false },
    { type: 'radio', xPt: 308, yTopPt: 312, wPt: 18, hPt: 18, name: 'barn_size', radioOption: 'Large', checked: true, required: false },
    { type: 'dropdown', xPt: 208, yTopPt: 365, wPt: 210, hPt: 24, name: 'favorite_season', options: 'Spring, Summer, Harvest Autumn, Winter', defaultValue: 'Harvest Autumn', required: false },
  ];

  presets.forEach((cfg) => {
    state.fields.push({
      id: `f-${Date.now()}-${state.counter++}`,
      page: p,
      radioOption: '',
      options: '',
      defaultValue: '',
      checked: false,
      multiline: false,
      required: false,
      ...cfg,
    });
  });

  state.selectedId = state.fields[state.fields.length - 1]?.id || null;
  renderOverlayBoxes();
  renderInspector();
  renderFieldList();
}

quickSampleFieldsBtn?.addEventListener('click', () => {
  addSampleFieldsToCurrentPage();
  showToast('Placed 6 starter AcroForm fields (Text, Checkbox, Radio Group, Dropdown)!', 'success');
});

async function loadPdfFile(file, dropStarterFields = false) {
  if (!file) return;
  resultBox.classList.add('hidden');
  progress.start(`Opening "${file.name}"…`);
  try {
    const bytes = await readFileAsBytes(file);
    const pdfLibDoc = await loadPdfLibDocument(bytes);
    const pageCount = pdfLibDoc.getPageCount();
    if (state.pdfJsDoc) {
      await state.pdfJsDoc.destroy().catch(() => {});
    }
    state.pdfBytes = bytes;
    state.pdfName = file.name;
    state.pageCount = pageCount;
    state.currentPage = 1;
    state.fields = [];
    state.selectedId = null;
    state.pdfJsDoc = await openPdfJsDocument(bytes);

    const stem = file.name.replace(/\.pdf$/i, '');
    filenameInput.value = `${stem}-fillable.pdf`;

    workspaceEl.classList.remove('hidden');
    await renderCurrentPage();
    if (dropStarterFields) {
      addSampleFieldsToCurrentPage();
    } else {
      renderOverlayBoxes();
      renderInspector();
      renderFieldList();
    }
    progress.hide();
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

async function renderCurrentPage() {
  if (!state.pdfJsDoc) return;
  const page = await state.pdfJsDoc.getPage(state.currentPage);
  const vp1 = page.getViewport({ scale: 1 });
  state.pageWidthPt = vp1.width;
  state.pageHeightPt = vp1.height;

  await renderPageToCanvas(state.pdfJsDoc, state.currentPage, {
    maxWidth: 640,
    canvas: previewCanvas,
  });

  pageIndicator.textContent = `Page ${state.currentPage} / ${state.pageCount}`;
  prevPageBtn.disabled = state.currentPage <= 1;
  nextPageBtn.disabled = state.currentPage >= state.pageCount;

  renderOverlayBoxes();
}

function getSelectedField() {
  return state.fields.find((f) => f.id === state.selectedId) || null;
}

function renderOverlayBoxes() {
  const pageFields = state.fields.filter((f) => f.page === state.currentPage);
  overlayEl.innerHTML = pageFields
    .map((f) => {
      const leftPct = (f.xPt / state.pageWidthPt) * 100;
      const topPct = (f.yTopPt / state.pageHeightPt) * 100;
      const widthPct = (f.wPt / state.pageWidthPt) * 100;
      const heightPct = (f.hPt / state.pageHeightPt) * 100;
      const sel = f.id === state.selectedId ? 'is-selected' : '';
      let inner = escapeHtml(f.name);
      if (f.type === 'checkbox') inner = f.checked ? '✓' : '';
      else if (f.type === 'radio') inner = f.checked ? '●' : '';
      else if (f.type === 'dropdown') inner = `<span>${escapeHtml(f.name)}</span><span>▾</span>`;

      return `
        <div
          class="fb-field-box type-${f.type} ${sel}"
          data-fid="${f.id}"
          style="left:${leftPct}%; top:${topPct}%; width:${widthPct}%; height:${heightPct}%;"
          title="${escapeHtml(f.name)} (${f.type})"
        >
          ${inner}
          <div class="fb-resize-handle" data-resize="${f.id}"></div>
        </div>
      `;
    })
    .join('');
}

function renderInspector() {
  const f = getSelectedField();
  if (!f) {
    noSelectionEl.classList.remove('hidden');
    inspectorEl.classList.add('hidden');
    return;
  }
  noSelectionEl.classList.add('hidden');
  inspectorEl.classList.remove('hidden');

  propNameLabel.textContent = f.type === 'radio' ? 'Radio Group Name' : 'Field Name';
  propNameInput.value = f.name;
  propRequiredInput.checked = Boolean(f.required);
  propWInput.value = String(Math.round(f.wPt));
  propHInput.value = String(Math.round(f.hPt));

  propRadioOptGroup.classList.toggle('hidden', f.type !== 'radio');
  propOptionsGroup.classList.toggle('hidden', f.type !== 'dropdown');
  propDefaultGroup.classList.toggle('hidden', !(f.type === 'text' || f.type === 'dropdown'));
  propCheckedRow.classList.toggle('hidden', !(f.type === 'checkbox' || f.type === 'radio'));
  propMultilineRow.classList.toggle('hidden', f.type !== 'text');

  if (f.type === 'radio') propRadioOptInput.value = f.radioOption || '';
  if (f.type === 'dropdown') propOptionsInput.value = f.options || '';
  if (f.type === 'text' || f.type === 'dropdown') propDefaultInput.value = f.defaultValue || '';
  if (f.type === 'checkbox' || f.type === 'radio') propCheckedInput.checked = Boolean(f.checked);
  if (f.type === 'text') propMultilineInput.checked = Boolean(f.multiline);
}

function renderFieldList() {
  fieldCountEl.textContent = String(state.fields.length);
  if (!state.fields.length) {
    fieldListEl.innerHTML = `<span class="field-hint">No fields placed yet. Click on the PDF page to add one!</span>`;
    return;
  }
  const icons = { text: '🔤', checkbox: '☑️', radio: '🔘', dropdown: '🔽' };
  fieldListEl.innerHTML = state.fields
    .map(
      (f) => `
      <div class="fb-list-item ${f.id === state.selectedId ? 'is-selected' : ''}" data-select-id="${f.id}">
        <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
          ${icons[f.type] || '📝'} <strong>${escapeHtml(f.name)}</strong>${f.type === 'radio' ? ` (${escapeHtml(f.radioOption)})` : ''}
        </span>
        <span class="mono text-muted">p.${f.page}</span>
      </div>
    `
    )
    .join('');

  fieldListEl.querySelectorAll('[data-select-id]').forEach((row) => {
    row.addEventListener('click', async () => {
      const target = state.fields.find((f) => f.id === row.dataset.selectId);
      if (!target) return;
      state.selectedId = target.id;
      if (target.page !== state.currentPage) {
        state.currentPage = target.page;
        await renderCurrentPage();
      } else {
        renderOverlayBoxes();
      }
      renderInspector();
      renderFieldList();
    });
  });
}

// Tool buttons
toolBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    state.activeTool = btn.dataset.tool;
    toolBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
    const label = TOOL_DEFAULTS[state.activeTool]?.label || 'Field';
    stageHintEl.innerHTML = `Click anywhere on the PDF page to drop a <strong>${escapeHtml(label)}</strong>. Drag boxes to move or pull the yellow corner to resize.`;
  });
});

// Click overlay to place a new field, or drag/resize existing box
let dragOp = null;

overlayEl?.addEventListener('pointerdown', (e) => {
  const rect = overlayEl.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  const resizeEl = e.target.closest('[data-resize]');
  if (resizeEl) {
    e.preventDefault();
    e.stopPropagation();
    const f = state.fields.find((item) => item.id === resizeEl.dataset.resize);
    if (!f) return;
    state.selectedId = f.id;
    renderOverlayBoxes();
    renderInspector();
    renderFieldList();
    dragOp = {
      kind: 'resize',
      field: f,
      rect,
      startX: e.clientX,
      startY: e.clientY,
      origW: f.wPt,
      origH: f.hPt,
    };
    resizeEl.setPointerCapture?.(e.pointerId);
    return;
  }

  const boxEl = e.target.closest('[data-fid]');
  if (boxEl) {
    e.preventDefault();
    e.stopPropagation();
    const f = state.fields.find((item) => item.id === boxEl.dataset.fid);
    if (!f) return;
    state.selectedId = f.id;
    renderOverlayBoxes();
    renderInspector();
    renderFieldList();
    dragOp = {
      kind: 'move',
      field: f,
      rect,
      startX: e.clientX,
      startY: e.clientY,
      origX: f.xPt,
      origY: f.yTopPt,
    };
    boxEl.setPointerCapture?.(e.pointerId);
    return;
  }

  // Clicked empty page spot -> add new field of activeTool
  const clickXPt = ((e.clientX - rect.left) / rect.width) * state.pageWidthPt;
  const clickYPt = ((e.clientY - rect.top) / rect.height) * state.pageHeightPt;
  const def = TOOL_DEFAULTS[state.activeTool] || TOOL_DEFAULTS.text;
  const idx = state.counter++;

  const newField = {
    id: `f-${Date.now()}-${idx}`,
    type: state.activeTool,
    page: state.currentPage,
    xPt: Math.max(4, Math.min(state.pageWidthPt - def.w - 4, clickXPt - def.w / 2)),
    yTopPt: Math.max(4, Math.min(state.pageHeightPt - def.h - 4, clickYPt - def.h / 2)),
    wPt: def.w,
    hPt: def.h,
    name: state.activeTool === 'radio' ? 'radio_group_1' : `${state.activeTool}_${idx}`,
    radioOption: state.activeTool === 'radio' ? `Option_${idx}` : '',
    options: state.activeTool === 'dropdown' ? 'Option A, Option B, Option C' : '',
    defaultValue: '',
    checked: false,
    multiline: false,
    required: false,
  };

  state.fields.push(newField);
  state.selectedId = newField.id;
  renderOverlayBoxes();
  renderInspector();
  renderFieldList();
});

window.addEventListener('pointermove', (e) => {
  if (!dragOp) return;
  const dxPt = ((e.clientX - dragOp.startX) / dragOp.rect.width) * state.pageWidthPt;
  const dyPt = ((e.clientY - dragOp.startY) / dragOp.rect.height) * state.pageHeightPt;
  const f = dragOp.field;

  if (dragOp.kind === 'move') {
    f.xPt = Math.max(0, Math.min(state.pageWidthPt - f.wPt, dragOp.origX + dxPt));
    f.yTopPt = Math.max(0, Math.min(state.pageHeightPt - f.hPt, dragOp.origY + dyPt));
  } else if (dragOp.kind === 'resize') {
    f.wPt = Math.max(14, Math.min(state.pageWidthPt - f.xPt, dragOp.origW + dxPt));
    f.hPt = Math.max(14, Math.min(state.pageHeightPt - f.yTopPt, dragOp.origH + dyPt));
    propWInput.value = String(Math.round(f.wPt));
    propHInput.value = String(Math.round(f.hPt));
  }
  renderOverlayBoxes();
});

window.addEventListener('pointerup', () => {
  dragOp = null;
});

// Inspector property bindings
propNameInput?.addEventListener('input', () => {
  const f = getSelectedField();
  if (!f) return;
  f.name = propNameInput.value;
  renderOverlayBoxes();
  renderFieldList();
});
propRadioOptInput?.addEventListener('input', () => {
  const f = getSelectedField();
  if (!f) return;
  f.radioOption = propRadioOptInput.value;
  renderFieldList();
});
propOptionsInput?.addEventListener('input', () => {
  const f = getSelectedField();
  if (!f) return;
  f.options = propOptionsInput.value;
});
propDefaultInput?.addEventListener('input', () => {
  const f = getSelectedField();
  if (!f) return;
  f.defaultValue = propDefaultInput.value;
});
propCheckedInput?.addEventListener('change', () => {
  const f = getSelectedField();
  if (!f) return;
  if (f.type === 'radio' && propCheckedInput.checked) {
    state.fields.forEach((other) => {
      if (other.type === 'radio' && other.name === f.name) other.checked = false;
    });
  }
  f.checked = propCheckedInput.checked;
  renderOverlayBoxes();
});
propMultilineInput?.addEventListener('change', () => {
  const f = getSelectedField();
  if (!f) return;
  f.multiline = propMultilineInput.checked;
});
propRequiredInput?.addEventListener('change', () => {
  const f = getSelectedField();
  if (!f) return;
  f.required = propRequiredInput.checked;
});
propWInput?.addEventListener('input', () => {
  const f = getSelectedField();
  if (!f) return;
  f.wPt = Math.max(12, Math.min(state.pageWidthPt - f.xPt, Number(propWInput.value) || 20));
  renderOverlayBoxes();
});
propHInput?.addEventListener('input', () => {
  const f = getSelectedField();
  if (!f) return;
  f.hPt = Math.max(12, Math.min(state.pageHeightPt - f.yTopPt, Number(propHInput.value) || 20));
  renderOverlayBoxes();
});

duplicateBtn?.addEventListener('click', () => {
  const f = getSelectedField();
  if (!f) return;
  const idx = state.counter++;
  const copy = {
    ...f,
    id: `f-${Date.now()}-${idx}`,
    xPt: Math.min(state.pageWidthPt - f.wPt, f.xPt + 16),
    yTopPt: Math.min(state.pageHeightPt - f.hPt, f.yTopPt + 24),
    name: f.type === 'radio' ? f.name : `${f.name}_${idx}`,
    radioOption: f.type === 'radio' ? `${f.radioOption}_${idx}` : '',
    checked: f.type === 'radio' ? false : f.checked,
  };
  state.fields.push(copy);
  state.selectedId = copy.id;
  renderOverlayBoxes();
  renderInspector();
  renderFieldList();
});

deleteBtn?.addEventListener('click', () => {
  if (!state.selectedId) return;
  state.fields = state.fields.filter((f) => f.id !== state.selectedId);
  state.selectedId = state.fields[state.fields.length - 1]?.id || null;
  renderOverlayBoxes();
  renderInspector();
  renderFieldList();
});

clearFieldsBtn?.addEventListener('click', () => {
  state.fields = [];
  state.selectedId = null;
  renderOverlayBoxes();
  renderInspector();
  renderFieldList();
});

prevPageBtn?.addEventListener('click', () => {
  if (state.currentPage > 1) {
    state.currentPage -= 1;
    renderCurrentPage();
  }
});
nextPageBtn?.addEventListener('click', () => {
  if (state.currentPage < state.pageCount) {
    state.currentPage += 1;
    renderCurrentPage();
  }
});

downloadAgainBtn?.addEventListener('click', () => {
  if (state.lastOutBytes) {
    downloadBlob(state.lastOutBytes, state.lastOutName, 'application/pdf');
  }
});

exportBtn?.addEventListener('click', async () => {
  if (!state.pdfBytes) return;
  if (!state.fields.length) {
    showToast('Place at least one form field on the page first (or click Drop Sample Fields)!', 'info');
    return;
  }

  exportBtn.disabled = true;
  resultBox.classList.add('hidden');
  progress.start('Building genuine interactive AcroForm fields…');

  try {
    const { StandardFonts, rgb } = await ensurePdfLib();
    const doc = await loadPdfLibDocument(state.pdfBytes);
    const form = doc.getForm();
    const font = await doc.embedFont(StandardFonts.Helvetica);

    const usedNames = new Set(form.getFields().map((f) => f.getName()));
    const radioGroups = new Map(); // groupName -> { group, selectedOpt }

    const makeUniqueName = (raw, fallback) => {
      let base = String(raw || fallback).trim() || fallback;
      let candidate = base;
      let n = 2;
      while (usedNames.has(candidate)) {
        candidate = `${base}_${n++}`;
      }
      usedNames.add(candidate);
      return candidate;
    };

    const bgColor = rgb(0.98, 0.96, 0.92);
    const borderColor = rgb(0.38, 0.27, 0.2);

    let createdCount = 0;

    for (let i = 0; i < state.fields.length; i++) {
      const f = state.fields[i];
      progress.update(15 + Math.round(((i + 1) / state.fields.length) * 70), `Adding field "${f.name}"…`);
      const page = doc.getPage(Math.max(0, Math.min(doc.getPageCount() - 1, f.page - 1)));
      const box = page.getCropBox() || page.getMediaBox();

      const pdfX = box.x + f.xPt;
      const pdfY = box.y + box.height - f.yTopPt - f.hPt;
      const widgetOpts = {
        x: pdfX,
        y: pdfY,
        width: f.wPt,
        height: f.hPt,
        backgroundColor: bgColor,
        borderColor,
        borderWidth: 1.25,
      };

      if (f.type === 'text') {
        const safeName = makeUniqueName(f.name, `text_${i + 1}`);
        const tf = form.createTextField(safeName);
        if (f.multiline) tf.enableMultiline();
        if (f.required) tf.enableRequired();
        if (f.defaultValue) tf.setText(f.defaultValue);
        tf.addToPage(page, widgetOpts);
        createdCount += 1;
      } else if (f.type === 'checkbox') {
        const safeName = makeUniqueName(f.name, `checkbox_${i + 1}`);
        const cb = form.createCheckBox(safeName);
        if (f.required) cb.enableRequired();
        if (f.checked) cb.check();
        cb.addToPage(page, widgetOpts);
        createdCount += 1;
      } else if (f.type === 'radio') {
        const groupName = String(f.name || 'radio_group').trim() || 'radio_group';
        let entry = radioGroups.get(groupName);
        if (!entry) {
          const safeGroupName = makeUniqueName(groupName, `radio_group_${i + 1}`);
          const rg = form.createRadioGroup(safeGroupName);
          if (f.required) rg.enableRequired();
          entry = { group: rg, selectedOpt: null, usedOpts: new Set() };
          radioGroups.set(groupName, entry);
          createdCount += 1;
        }
        let optName = String(f.radioOption || `Option_${i + 1}`).trim() || `Option_${i + 1}`;
        let k = 2;
        while (entry.usedOpts.has(optName)) optName = `${optName}_${k++}`;
        entry.usedOpts.add(optName);
        entry.group.addOptionToPage(optName, page, widgetOpts);
        if (f.checked) entry.selectedOpt = optName;
      } else if (f.type === 'dropdown') {
        const safeName = makeUniqueName(f.name, `dropdown_${i + 1}`);
        const dd = form.createDropdown(safeName);
        const choices = String(f.options || 'Option A, Option B')
          .split(/[,\n]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        dd.addOptions(choices.length ? choices : ['Option A', 'Option B']);
        if (f.defaultValue && choices.includes(f.defaultValue.trim())) {
          dd.select(f.defaultValue.trim());
        }
        if (f.required) dd.enableRequired();
        dd.addToPage(page, widgetOpts);
        createdCount += 1;
      }
    }

    // Apply default radio group selections after all options are added
    for (const entry of radioGroups.values()) {
      if (entry.selectedOpt) {
        try {
          entry.group.select(entry.selectedOpt);
        } catch {
          // ignore
        }
      }
    }

    progress.update(90, 'Generating clean AcroForm field appearances…');
    form.updateFieldAppearances(font);

    const outBytes = await doc.save();
    let outName = (filenameInput.value || 'porkfolio-fillable-form.pdf').trim();
    if (!outName.toLowerCase().endsWith('.pdf')) outName += '.pdf';

    state.lastOutBytes = outBytes;
    state.lastOutName = outName;

    progress.done(`Exported fillable PDF with ${createdCount} AcroForm field${createdCount === 1 ? '' : 's'}!`);
    downloadBlob(outBytes, outName, 'application/pdf');

    resultHeadline.textContent = `🎉 Created fillable PDF with ${createdCount} interactive AcroForm field${createdCount === 1 ? '' : 's'}!`;
    resultMeta.textContent = `${outName} · ${formatBytes(outBytes.byteLength)} · Zero bytes uploaded.`;
    resultBox.classList.remove('hidden');
    showToast(`Downloaded ${outName}!`, 'success');
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  } finally {
    exportBtn.disabled = false;
  }
});

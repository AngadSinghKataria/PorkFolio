/**
 * PorkFolio — Fill Interactive PDF Forms
 * Full AcroForm inspector & editor (PDFTextField, PDFCheckBox, PDFRadioGroup, PDFDropdown, PDFOptionList)
 * with live PDF.js preview, optional flatten, and rich 1-click sample fillable PDF generator.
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

initBarnPage({ slug: 'fill-pdf-forms' });

renderSpeechTip(
  '#fill-tip',
  '<strong>Barnaby’s Tip:</strong> Need to send a completed form to a government portal or HR inbox? Check <strong>Flatten form fields</strong> before downloading so nobody can accidentally erase or alter your entries!'
);

const workspaceEl = document.getElementById('fill-workspace');
const fileBadge = document.getElementById('fill-file-badge');
const countBadge = document.getElementById('fill-count-badge');
const previewCanvas = document.getElementById('fill-preview-canvas');
const pageIndicator = document.getElementById('fill-page-indicator');
const prevPageBtn = document.getElementById('fill-prev-page');
const nextPageBtn = document.getElementById('fill-next-page');
const fieldsListEl = document.getElementById('fill-fields-list');
const flattenToggle = document.getElementById('fill-flatten-toggle');
const filenameInput = document.getElementById('fill-filename');

const changeFileBtn = document.getElementById('fill-change-file');
const clearFieldsBtn = document.getElementById('fill-clear-fields');
const refreshPreviewBtn = document.getElementById('fill-refresh-preview');
const saveBtn = document.getElementById('fill-save-btn');

const resultBox = document.getElementById('fill-result');
const resultHeadline = document.getElementById('fill-result-headline');
const resultMeta = document.getElementById('fill-result-meta');
const downloadAgainBtn = document.getElementById('fill-download-again');

const progress = createProgressTrough('#fill-progress');

const state = {
  pdfBytes: null,
  pdfName: '',
  pageCount: 0,
  currentPage: 1,
  /** @type {Array<{ name: string, type: string, value: any, options?: string[], multiline?: boolean }>} */
  fields: [],
  previewTimer: null,
  previewSeq: 0,
  lastOutBytes: null,
  lastOutName: 'porkfolio-filled-form.pdf',
};

/**
 * Create a rich 1-page sample fillable PDF containing ALL 5 AcroForm field types!
 */
async function createRichSampleFormPdf() {
  const { PDFDocument, StandardFonts, rgb } = await ensurePdfLib();
  const doc = await PDFDocument.create();
  doc.setTitle('PorkFolio Barn Membership Application');
  doc.setAuthor('Barnaby the Pig — PorkFolio');

  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontReg = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595.28, 841.89]);
  const { width, height } = page.getSize();

  // Header banner
  page.drawRectangle({ x: 36, y: height - 110, width: width - 72, height: 74, color: rgb(0.76, 0.23, 0.17) });
  page.drawText('PorkFolio Barn Membership Application', { x: 54, y: height - 68, size: 20, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText('Interactive Sample AcroForm — All 5 Standard Field Types', { x: 54, y: height - 92, size: 11, font: fontReg, color: rgb(0.99, 0.95, 0.85) });

  const form = doc.getForm();
  const ink = rgb(0.23, 0.16, 0.12);
  const fieldBg = rgb(0.99, 0.97, 0.93);
  const border = rgb(0.55, 0.37, 0.24);

  // 1. PDFTextField (single line)
  page.drawText('1. Farmer Full Name:', { x: 54, y: 678, size: 12, font: fontBold, color: ink });
  const nameField = form.createTextField('farmer_name');
  nameField.setText('Barnaby Pig');
  nameField.addToPage(page, { x: 220, y: 668, width: 310, height: 26, backgroundColor: fieldBg, borderColor: border, borderWidth: 1.5 });

  // 2. PDFTextField (email)
  page.drawText('2. Contact Email:', { x: 54, y: 632, size: 12, font: fontBold, color: ink });
  const emailField = form.createTextField('contact_email');
  emailField.setText('barnaby@porkfolio.local');
  emailField.addToPage(page, { x: 220, y: 622, width: 310, height: 26, backgroundColor: fieldBg, borderColor: border, borderWidth: 1.5 });

  // 3. PDFCheckBox
  page.drawText('3. Privacy Agreement:', { x: 54, y: 582, size: 12, font: fontBold, color: ink });
  const agreeBox = form.createCheckBox('keep_files_offline');
  agreeBox.check();
  agreeBox.addToPage(page, { x: 220, y: 576, width: 20, height: 20, backgroundColor: fieldBg, borderColor: border, borderWidth: 1.5 });
  page.drawText('Keep my PDFs 100% offline in the barn', { x: 250, y: 582, size: 11, font: fontReg, color: ink });

  // 4. PDFRadioGroup
  page.drawText('4. Preferred Barn Stall:', { x: 54, y: 528, size: 12, font: fontBold, color: ink });
  const stallRadio = form.createRadioGroup('preferred_stall');
  const radioOptions = [
    { opt: 'Sorting Pen', x: 220 },
    { opt: 'Drafting Loft', x: 330 },
    { opt: 'Hay Baler', x: 448 },
  ];
  radioOptions.forEach(({ opt, x }) => {
    stallRadio.addOptionToPage(opt, page, { x, y: 522, width: 18, height: 18, backgroundColor: fieldBg, borderColor: border, borderWidth: 1.5 });
    page.drawText(opt, { x: x + 24, y: 527, size: 10.5, font: fontReg, color: ink });
  });
  stallRadio.select('Drafting Loft');

  // 5. PDFDropdown
  page.drawText('5. Favorite Snack:', { x: 54, y: 468, size: 12, font: fontBold, color: ink });
  const snackDropdown = form.createDropdown('favorite_snack');
  snackDropdown.addOptions(['Crisp Apples', 'Sweet Corn', 'Fresh Hay', 'Pumpkin Pie']);
  snackDropdown.select('Crisp Apples');
  snackDropdown.addToPage(page, { x: 220, y: 458, width: 220, height: 26, backgroundColor: fieldBg, borderColor: border, borderWidth: 1.5 });

  // 6. PDFOptionList
  page.drawText('6. PDF Tools Used:', { x: 54, y: 400, size: 12, font: fontBold, color: ink });
  const toolsList = form.createOptionList('tools_used');
  toolsList.addOptions(['Merge PDFs', 'Watermark', 'Sign PDF', 'Crop & Resize', 'Redact PII']);
  toolsList.enableMultiselect();
  toolsList.select(['Merge PDFs', 'Sign PDF']);
  toolsList.addToPage(page, { x: 220, y: 325, width: 220, height: 92, backgroundColor: fieldBg, borderColor: border, borderWidth: 1.5 });

  // 7. Multiline PDFTextField
  page.drawText('7. Barn Notes:', { x: 54, y: 265, size: 12, font: fontBold, color: ink });
  const notesField = form.createTextField('barn_notes');
  notesField.enableMultiline();
  notesField.setText('Please keep extra twine near the merge stall!');
  notesField.addToPage(page, { x: 220, y: 195, width: 310, height: 84, backgroundColor: fieldBg, borderColor: border, borderWidth: 1.5 });

  page.drawText('Generated locally by PorkFolio — Zero bytes uploaded.', {
    x: 54,
    y: 42,
    size: 9.5,
    font: fontReg,
    color: rgb(0.55, 0.44, 0.38),
  });

  form.updateFieldAppearances(fontReg);
  const bytes = await doc.save();
  return new File([bytes], 'porkfolio-sample-fillable-form.pdf', { type: 'application/pdf' });
}

const dropzone = mountDropzone('#fill-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'quill',
  title: 'Drop a fillable PDF form through the barn doors',
  subtitle: 'Inspect & fill AcroForm text, checkboxes, radios, dropdowns, and lists locally.',
  buttonText: 'Choose a PDF Form',
  sampleLabel: 'Try with a Sample Fillable PDF',
  onFiles: (files) => loadPdfForm(files[0]),
  onSample: async () => {
    progress.start('Generating a sample fillable PDF with all 5 AcroForm field types…');
    const file = await createRichSampleFormPdf();
    progress.hide();
    await loadPdfForm(file);
    showToast('Loaded sample fillable PDF with Text, Checkbox, Radio, Dropdown & Option List!', 'success');
  },
});

changeFileBtn?.addEventListener('click', () => dropzone?.openPicker());

async function loadPdfForm(file) {
  if (!file) return;
  resultBox.classList.add('hidden');
  progress.start(`Inspecting AcroForm fields in "${file.name}"…`);

  try {
    const { PDFTextField, PDFCheckBox, PDFRadioGroup, PDFDropdown, PDFOptionList } = await ensurePdfLib();
    const bytes = await readFileAsBytes(file);
    const doc = await loadPdfLibDocument(bytes, { ignoreEncryption: true });

    state.pdfBytes = bytes;
    state.pdfName = file.name;
    state.pageCount = doc.getPageCount();
    state.currentPage = 1;
    state.fields = [];

    const form = doc.getForm();
    const rawFields = form.getFields();

    for (const field of rawFields) {
      const name = field.getName();
      if (field instanceof PDFTextField) {
        state.fields.push({
          name,
          type: 'text',
          value: field.getText() || '',
          multiline: field.isMultiline(),
        });
      } else if (field instanceof PDFCheckBox) {
        state.fields.push({
          name,
          type: 'checkbox',
          value: field.isChecked(),
        });
      } else if (field instanceof PDFRadioGroup) {
        state.fields.push({
          name,
          type: 'radio',
          options: field.getOptions(),
          value: field.getSelected() || '',
        });
      } else if (field instanceof PDFDropdown) {
        const selected = field.getSelected();
        state.fields.push({
          name,
          type: 'dropdown',
          options: field.getOptions(),
          value: Array.isArray(selected) ? (selected[0] || '') : (selected || ''),
        });
      } else if (field instanceof PDFOptionList) {
        const selected = field.getSelected();
        state.fields.push({
          name,
          type: 'optionlist',
          options: field.getOptions(),
          value: Array.isArray(selected) ? selected : [],
        });
      }
    }

    const stem = file.name.replace(/\.pdf$/i, '');
    filenameInput.value = `${stem}-filled.pdf`;
    fileBadge.textContent = `${file.name} · ${state.pageCount} page${state.pageCount === 1 ? '' : 's'} · ${formatBytes(bytes.byteLength)}`;
    countBadge.textContent = `${state.fields.length} AcroForm field${state.fields.length === 1 ? '' : 's'}`;

    renderFieldInspector();
    workspaceEl.classList.remove('hidden');
    await rebuildAndRenderPreview();
    progress.hide();
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

function renderFieldInspector() {
  if (!state.fields.length) {
    fieldsListEl.innerHTML = `
      <div class="fill-empty-notice">
        <strong>No interactive AcroForm fields found!</strong>
        <p class="mt-1 mb-0">
          This PDF appears to be flat or scanned. You can add fillable boxes in
          <a href="./create-pdf-forms.html">Create Fillable PDF Forms</a>, or type directly onto the page in
          <a href="./edit-pdf.html">Edit PDF Studio</a>.
        </p>
      </div>
    `;
    return;
  }

  fieldsListEl.innerHTML = state.fields
    .map((f, idx) => {
      const id = `acro-field-${idx}`;
      if (f.type === 'text') {
        return `
          <div class="fill-field-card">
            <div class="fill-field-head">
              <label class="fill-field-name" for="${id}">${escapeHtml(f.name)}</label>
              <span class="fill-type-pill">${f.multiline ? 'Multiline Text' : 'Text'}</span>
            </div>
            ${
              f.multiline
                ? `<textarea id="${id}" class="barn-textarea" rows="3" data-field-idx="${idx}">${escapeHtml(f.value)}</textarea>`
                : `<input id="${id}" class="barn-input" type="text" value="${escapeHtml(f.value)}" data-field-idx="${idx}">`
            }
          </div>
        `;
      }
      if (f.type === 'checkbox') {
        return `
          <div class="fill-field-card">
            <div class="fill-field-head">
              <span class="fill-field-name">${escapeHtml(f.name)}</span>
              <span class="fill-type-pill">Checkbox</span>
            </div>
            <label class="fill-check-opt">
              <input id="${id}" type="checkbox" ${f.value ? 'checked' : ''} data-field-idx="${idx}">
              <span>Checked</span>
            </label>
          </div>
        `;
      }
      if (f.type === 'radio') {
        const opts = f.options || [];
        return `
          <div class="fill-field-card">
            <div class="fill-field-head">
              <span class="fill-field-name">${escapeHtml(f.name)}</span>
              <span class="fill-type-pill">Radio Group</span>
            </div>
            <div class="fill-radio-list">
              ${opts
                .map(
                  (opt) => `
                  <label class="fill-radio-opt">
                    <input type="radio" name="${id}" value="${escapeHtml(opt)}" ${f.value === opt ? 'checked' : ''} data-field-idx="${idx}">
                    <span>${escapeHtml(opt)}</span>
                  </label>
                `
                )
                .join('')}
            </div>
          </div>
        `;
      }
      if (f.type === 'dropdown') {
        const opts = f.options || [];
        return `
          <div class="fill-field-card">
            <div class="fill-field-head">
              <label class="fill-field-name" for="${id}">${escapeHtml(f.name)}</label>
              <span class="fill-type-pill">Dropdown</span>
            </div>
            <select id="${id}" class="barn-select" data-field-idx="${idx}">
              <option value="">— Select an option —</option>
              ${opts
                .map((opt) => `<option value="${escapeHtml(opt)}" ${f.value === opt ? 'selected' : ''}>${escapeHtml(opt)}</option>`)
                .join('')}
            </select>
          </div>
        `;
      }
      if (f.type === 'optionlist') {
        const opts = f.options || [];
        const selectedSet = new Set(Array.isArray(f.value) ? f.value : []);
        return `
          <div class="fill-field-card">
            <div class="fill-field-head">
              <label class="fill-field-name" for="${id}">${escapeHtml(f.name)}</label>
              <span class="fill-type-pill">Option List</span>
            </div>
            <select id="${id}" class="barn-select" multiple size="${Math.min(5, Math.max(3, opts.length))}" data-field-idx="${idx}">
              ${opts
                .map((opt) => `<option value="${escapeHtml(opt)}" ${selectedSet.has(opt) ? 'selected' : ''}>${escapeHtml(opt)}</option>`)
                .join('')}
            </select>
            <span class="field-hint">Hold Ctrl / Cmd to pick multiple options.</span>
          </div>
        `;
      }
      return '';
    })
    .join('');

  fieldsListEl.querySelectorAll('[data-field-idx]').forEach((el) => {
    const idx = Number(el.dataset.fieldIdx);
    const field = state.fields[idx];
    if (!field) return;

    const handleChange = () => {
      if (field.type === 'text') {
        field.value = el.value;
      } else if (field.type === 'checkbox') {
        field.value = el.checked;
      } else if (field.type === 'radio') {
        if (el.checked) field.value = el.value;
      } else if (field.type === 'dropdown') {
        field.value = el.value;
      } else if (field.type === 'optionlist') {
        field.value = Array.from(el.selectedOptions).map((o) => o.value);
      }
      scheduleLivePreview();
    };

    el.addEventListener('input', handleChange);
    el.addEventListener('change', handleChange);
  });
}

function scheduleLivePreview() {
  window.clearTimeout(state.previewTimer);
  state.previewTimer = window.setTimeout(() => {
    rebuildAndRenderPreview();
  }, 260);
}

async function buildFilledPdfBytes({ flatten = false } = {}) {
  const { StandardFonts, PDFTextField, PDFCheckBox, PDFRadioGroup, PDFDropdown, PDFOptionList } = await ensurePdfLib();
  const doc = await loadPdfLibDocument(state.pdfBytes, { ignoreEncryption: true });
  const form = doc.getForm();
  const font = await doc.embedFont(StandardFonts.Helvetica);

  for (const item of state.fields) {
    let field;
    try {
      field = form.getField(item.name);
    } catch {
      continue;
    }

    if (field instanceof PDFTextField) {
      field.setText(String(item.value ?? ''));
    } else if (field instanceof PDFCheckBox) {
      if (item.value) field.check();
      else field.uncheck();
    } else if (field instanceof PDFRadioGroup) {
      if (item.value) {
        try { field.select(item.value); } catch { /* ignore invalid option */ }
      } else {
        try { field.clear(); } catch { /* ignore */ }
      }
    } else if (field instanceof PDFDropdown) {
      if (item.value) {
        try { field.select(item.value); } catch { /* ignore */ }
      } else {
        try { field.clear(); } catch { /* ignore */ }
      }
    } else if (field instanceof PDFOptionList) {
      const vals = Array.isArray(item.value) ? item.value : [];
      if (vals.length) {
        try { field.select(vals); } catch { /* ignore */ }
      } else {
        try { field.clear(); } catch { /* ignore */ }
      }
    }
  }

  try {
    form.updateFieldAppearances(font);
  } catch {
    // Some PDFs with exotic widgets keep default appearances
  }

  if (flatten) {
    form.flatten();
  }

  return doc.save();
}

async function rebuildAndRenderPreview() {
  if (!state.pdfBytes) return;
  const seq = ++state.previewSeq;
  try {
    const filledBytes = await buildFilledPdfBytes({ flatten: false });
    if (seq !== state.previewSeq) return;
    const pdfJsDoc = await openPdfJsDocument(filledBytes);
    await renderPageToCanvas(pdfJsDoc, state.currentPage, {
      maxWidth: 640,
      canvas: previewCanvas,
    });
    await pdfJsDoc.destroy().catch(() => {});

    pageIndicator.textContent = `Page ${state.currentPage} / ${state.pageCount}`;
    prevPageBtn.disabled = state.currentPage <= 1;
    nextPageBtn.disabled = state.currentPage >= state.pageCount;
  } catch {
    // Keep last good preview if rapid edit interrupted
  }
}

refreshPreviewBtn?.addEventListener('click', () => rebuildAndRenderPreview());

clearFieldsBtn?.addEventListener('click', () => {
  for (const f of state.fields) {
    if (f.type === 'text') f.value = '';
    else if (f.type === 'checkbox') f.value = false;
    else if (f.type === 'radio') f.value = '';
    else if (f.type === 'dropdown') f.value = '';
    else if (f.type === 'optionlist') f.value = [];
  }
  renderFieldInspector();
  rebuildAndRenderPreview();
  showToast('Cleared all form values.', 'info');
});

prevPageBtn?.addEventListener('click', () => {
  if (state.currentPage > 1) {
    state.currentPage -= 1;
    rebuildAndRenderPreview();
  }
});
nextPageBtn?.addEventListener('click', () => {
  if (state.currentPage < state.pageCount) {
    state.currentPage += 1;
    rebuildAndRenderPreview();
  }
});

downloadAgainBtn?.addEventListener('click', () => {
  if (state.lastOutBytes) {
    downloadBlob(state.lastOutBytes, state.lastOutName, 'application/pdf');
  }
});

saveBtn?.addEventListener('click', async () => {
  if (!state.pdfBytes) return;
  saveBtn.disabled = true;
  resultBox.classList.add('hidden');
  const shouldFlatten = flattenToggle.checked;
  progress.start(shouldFlatten ? 'Filling and flattening form fields…' : 'Writing AcroForm values into PDF…');

  try {
    progress.update(45, 'Updating field appearances…');
    const outBytes = await buildFilledPdfBytes({ flatten: shouldFlatten });
    let outName = (filenameInput.value || 'porkfolio-filled-form.pdf').trim();
    if (!outName.toLowerCase().endsWith('.pdf')) outName += '.pdf';

    state.lastOutBytes = outBytes;
    state.lastOutName = outName;

    progress.done(shouldFlatten ? 'Form filled and permanently flattened!' : 'Interactive PDF form saved!');
    downloadBlob(outBytes, outName, 'application/pdf');

    resultHeadline.textContent = shouldFlatten
      ? `🎉 Filled & flattened ${state.fields.length} field${state.fields.length === 1 ? '' : 's'}!`
      : `🎉 Saved ${state.fields.length} interactive AcroForm field${state.fields.length === 1 ? '' : 's'}!`;
    resultMeta.textContent = `${outName} · ${formatBytes(outBytes.byteLength)} · Zero bytes uploaded.`;
    resultBox.classList.remove('hidden');
    showToast(`Downloaded ${outName}!`, 'success');
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  } finally {
    saveBtn.disabled = false;
  }
});

/**
 * PorkFolio — Repair Corrupted PDF Tool (qpdf-wasm + pdf-lib fallback)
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
  runQpdf,
  openPdfJsDocument,
  renderPageToCanvas,
  downloadBlob,
} from '../pdf-core.js';

initBarnPage({ slug: 'repair-pdf' });

renderSpeechTip(
  '#repair-tip',
  '<strong>Barnaby’s Tip:</strong> Seeing a broken download or truncated email PDF? Even when a PDF is missing its entire <code>xref</code> table and <code>%%EOF</code> trailer, <code>qpdf-wasm</code> can usually reconstruct it by scanning every surviving object!'
);

const workspaceEl = document.getElementById('repair-workspace');
const fileNameEl = document.getElementById('repair-file-name');
const fileSizeEl = document.getElementById('repair-file-size');
const changeBtn = document.getElementById('repair-change-btn');
const repairBtn = document.getElementById('repair-now-btn');
const statsEl = document.getElementById('repair-stats');
const statEngine = document.getElementById('stat-engine');
const statPages = document.getElementById('stat-pages');
const statIssues = document.getElementById('stat-issues');
const statSize = document.getElementById('stat-size');
const outputPanel = document.getElementById('repair-output-panel');
const logEl = document.getElementById('repair-log');
const previewCanvas = document.getElementById('repair-preview-canvas');
const previewCaption = document.getElementById('repair-preview-caption');
const resultBox = document.getElementById('repair-result');
const resultHeadline = document.getElementById('repair-result-headline');
const resultMeta = document.getElementById('repair-result-meta');
const downloadBtn = document.getElementById('repair-download-btn');

const progress = createProgressTrough('#repair-progress');

let inputBytes = null;
let inputName = '';
let lastRepairedBytes = null;
let lastRepairedName = 'repaired.pdf';

/** Create a genuinely corrupted sample PDF (broken xref offsets + stray leading junk + clipped %%EOF) */
async function createSampleBrokenPdf() {
  const { PDFDocument, StandardFonts, rgb } = await ensurePdfLib();
  const doc = await PDFDocument.create();
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const reg = await doc.embedFont(StandardFonts.Helvetica);

  for (let i = 1; i <= 2; i++) {
    const page = doc.addPage([595.28, 841.89]);
    page.drawRectangle({ x: 36, y: 730, width: 523, height: 72, color: rgb(0.55, 0.37, 0.24) });
    page.drawText('Barn Storm Recovery Report', { x: 54, y: 760, size: 20, font: bold, color: rgb(1, 1, 1) });
    page.drawText(`Page ${i} of 2 — Reconstructed cleanly after xref corruption`, {
      x: 54,
      y: 685,
      size: 13,
      font: reg,
      color: rgb(0.23, 0.16, 0.12),
    });
  }

  // Save with classic uncompressed xref + trailer so objects and /Root remain recoverable
  const cleanBytes = await doc.save({ useObjectStreams: false });
  const raw = new TextDecoder('latin1').decode(cleanBytes);

  // Corrupt xref byte offsets by prepending leading junk bytes AND clip the trailing %%EOF
  const corrupted = `%CORRUPT_JUNK_PREFIX_0000000000\n` + raw.replace(/%%EOF\s*$/, '');
  const out = new Uint8Array(corrupted.length);
  for (let i = 0; i < corrupted.length; i++) {
    out[i] = corrupted.charCodeAt(i) & 0xff;
  }
  return new File([out], 'storm-damaged-report.pdf', { type: 'application/pdf' });
}

const dropzone = mountDropzone('#repair-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'lock',
  title: 'Drop a broken or stubborn PDF through the barn doors',
  subtitle: 'Rebuilds damaged xref tables, missing trailers, and bad stream lengths locally.',
  buttonText: 'Choose Corrupted PDF',
  sampleLabel: 'Try with a Sample Broken PDF',
  onFiles: (files) => handleFile(files[0]),
  onSample: async () => {
    progress.start('Baking a genuinely broken sample PDF (missing xref & %%EOF)…');
    const file = await createSampleBrokenPdf();
    progress.hide();
    await handleFile(file);
    showToast('Loaded sample PDF with broken xref & missing trailer! Click Repair PDF Now.', 'success');
  },
});

changeBtn?.addEventListener('click', () => dropzone?.openPicker());

async function handleFile(file) {
  if (!file) return;
  inputBytes = await readFileAsBytes(file);
  inputName = file.name;
  lastRepairedBytes = null;

  fileNameEl.textContent = inputName;
  fileSizeEl.textContent = formatBytes(inputBytes.byteLength);
  statsEl.classList.add('hidden');
  outputPanel.classList.add('hidden');
  resultBox.classList.add('hidden');
  workspaceEl.classList.remove('hidden');
}

function appendLog(entries) {
  logEl.innerHTML = entries
    .map(
      (e) =>
        `<div class="repair-log-entry repair-log-${e.level || 'info'}">${escapeHtml(e.text)}</div>`
    )
    .join('');
}

function inspectRawPdf(bytes) {
  const sampleHead = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(2048, bytes.length)));
  const sampleTail = new TextDecoder('latin1').decode(
    bytes.subarray(Math.max(0, bytes.length - 2048), bytes.length)
  );
  const findings = [];
  const headerIdx = sampleHead.indexOf('%PDF-');
  if (headerIdx === -1) {
    findings.push('No %PDF- header found in the first 2 KB.');
  } else if (headerIdx > 0) {
    findings.push(`Found ${headerIdx} stray leading bytes before %PDF- header.`);
  }
  if (!sampleTail.includes('%%EOF')) {
    findings.push('Missing trailing %%EOF marker (truncated file tail).');
  }
  if (!sampleTail.includes('startxref')) {
    findings.push('Missing startxref pointer near end of file.');
  }
  return findings;
}

repairBtn?.addEventListener('click', async () => {
  if (!inputBytes) return;

  repairBtn.disabled = true;
  resultBox.classList.add('hidden');
  statsEl.classList.add('hidden');
  outputPanel.classList.remove('hidden');

  const logEntries = [
    { level: 'info', text: `[1] Inspecting "${inputName}" (${formatBytes(inputBytes.byteLength)})…` },
  ];

  const preFindings = inspectRawPdf(inputBytes);
  if (preFindings.length) {
    preFindings.forEach((f) => logEntries.push({ level: 'warn', text: `    ⚠ Pre-scan: ${f}` }));
  } else {
    logEntries.push({ level: 'ok', text: '    ✓ Basic %PDF header and %%EOF markers detected.' });
  }
  appendLog(logEntries);

  progress.start('Lazy-loading qpdf-wasm structural repair engine…');

  let repairedBytes = null;
  let engineUsed = 'qpdf-wasm';
  let issuesFixedCount = preFindings.length;

  try {
    progress.update(35, 'Scanning objects & rebuilding xref table via qpdf-wasm…');
    logEntries.push({ level: 'info', text: '[2] Running qpdf-wasm object scan & xref reconstruction…' });
    appendLog(logEntries);

    const qRes = await runQpdf(inputBytes, ['/in.pdf', '/out.pdf']);

    const stderrLines = (qRes.stderr || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (stderrLines.length) {
      stderrLines.forEach((line) => {
        logEntries.push({ level: 'warn', text: `    qpdf: ${line}` });
      });
      issuesFixedCount = Math.max(issuesFixedCount, stderrLines.length);
    }

    if (qRes.bytes && qRes.bytes.byteLength > 0 && (qRes.exitCode === 0 || qRes.exitCode === 3)) {
      repairedBytes = qRes.bytes;
      logEntries.push({
        level: 'ok',
        text: `    ✓ qpdf-wasm wrote clean output (${formatBytes(repairedBytes.byteLength)}, exit=${qRes.exitCode}).`,
      });
    } else {
      logEntries.push({
        level: 'warn',
        text: `    ⚠ qpdf-wasm could not complete repair (exit=${qRes.exitCode}). Trying pdf-lib structural rebuild fallback…`,
      });
    }
    appendLog(logEntries);

    // Fallback to pdf-lib structural rebuild if qpdf failed
    if (!repairedBytes) {
      engineUsed = 'pdf-lib rebuild';
      progress.update(65, 'Attempting pdf-lib structural page-tree rebuild…');
      const { PDFDocument } = await ensurePdfLib();
      const srcDoc = await PDFDocument.load(inputBytes, {
        ignoreEncryption: true,
        updateMetadata: false,
        throwOnInvalidObject: false,
      });
      const cleanDoc = await PDFDocument.create();
      cleanDoc.setProducer('PorkFolio — Offline PDF Repair');
      const indices = srcDoc.getPageIndices();
      const copied = await cleanDoc.copyPages(srcDoc, indices);
      copied.forEach((p) => cleanDoc.addPage(p));
      repairedBytes = await cleanDoc.save();
      issuesFixedCount = Math.max(issuesFixedCount, 1);
      logEntries.push({
        level: 'ok',
        text: `    ✓ pdf-lib fallback rebuilt ${copied.length} page(s) cleanly (${formatBytes(repairedBytes.byteLength)}).`,
      });
      appendLog(logEntries);
    }

    // Verify repaired output with pdf.js and render page 1 preview
    progress.update(85, 'Verifying repaired PDF with PDF.js…');
    logEntries.push({ level: 'info', text: '[3] Verifying repaired PDF structure & rendering Page 1…' });
    appendLog(logEntries);

    const pdfJsDoc = await openPdfJsDocument(repairedBytes);
    const numPages = pdfJsDoc.numPages;
    await renderPageToCanvas(pdfJsDoc, 1, { maxWidth: 340, canvas: previewCanvas });
    await pdfJsDoc.destroy();

    logEntries.push({
      level: 'ok',
      text: `    ✓ Verified! Repaired PDF opens cleanly with ${numPages} page${numPages === 1 ? '' : 's'}.`,
    });
    appendLog(logEntries);

    const base = inputName.replace(/\.pdf$/i, '') || 'document';
    lastRepairedBytes = repairedBytes;
    lastRepairedName = `${base}-repaired.pdf`;

    statEngine.textContent = engineUsed;
    statPages.textContent = String(numPages);
    statIssues.textContent = issuesFixedCount > 0 ? `${issuesFixedCount} fixed` : 'Normalized';
    statSize.textContent = formatBytes(repairedBytes.byteLength);
    statsEl.classList.remove('hidden');

    previewCaption.textContent = `Page 1 of ${numPages} rendered cleanly`;
    resultHeadline.textContent = `🎉 PDF repaired (${numPages} page${numPages === 1 ? '' : 's'} recovered)!`;
    resultMeta.textContent = `${lastRepairedName} · ${formatBytes(repairedBytes.byteLength)} · Engine: ${engineUsed}`;
    resultBox.classList.remove('hidden');

    progress.done(`Repaired ${inputName} (${numPages} pages recovered)!`);
    downloadBlob(repairedBytes, lastRepairedName, 'application/pdf');
    showToast(`Repaired and downloaded ${lastRepairedName}!`, 'success');
  } catch (err) {
    progress.hide();
    logEntries.push({
      level: 'warn',
      text: `[!] Recovery failed: ${err?.message || err}`,
    });
    logEntries.push({
      level: 'info',
      text: '    If this file is password-encrypted, try "Remove PDF Password" first. Otherwise the PDF data may be permanently truncated.',
    });
    appendLog(logEntries);
    previewCaption.textContent = 'Could not render preview';
    showToast('Could not repair this PDF — see the diagnostic log for details.', 'error', 6500);
  } finally {
    repairBtn.disabled = false;
  }
});

downloadBtn?.addEventListener('click', () => {
  if (lastRepairedBytes) {
    downloadBlob(lastRepairedBytes, lastRepairedName, 'application/pdf');
  }
});

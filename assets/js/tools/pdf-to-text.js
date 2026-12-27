/**
 * PorkFolio — Convert PDF to Plain Text
 * Extracts text per page via vendored PDF.js with coordinate-aware line & paragraph
 * reconstruction, page separator toggle, live word/char counts, copy, and .txt download.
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
  readFileAsBytes,
  openPdfJsDocument,
  parsePageRanges,
  createSamplePdf,
  downloadBlob,
  friendlyPdfError,
} from '../pdf-core.js';

initBarnPage({ slug: 'pdf-to-text' });

renderSpeechTip(
  '#p2t-tip',
  '<strong>Barnaby’s Tip:</strong> Need spreadsheet rows instead of plain paragraphs? Try our <a href="./extract-tables-csv.html">Extract Tables to CSV / JSON</a> stall right next door!'
);

const workspaceEl = document.getElementById('p2t-workspace');
const loadedTitleEl = document.getElementById('loaded-title');
const pagesBadgeEl = document.getElementById('pages-badge');
const scannedWarningEl = document.getElementById('scanned-warning');
const statPagesEl = document.getElementById('stat-pages');
const statWordsEl = document.getElementById('stat-words');
const statCharsEl = document.getElementById('stat-chars');
const statLinesEl = document.getElementById('stat-lines');
const pageSepChk = document.getElementById('page-sep-chk');
const preserveParasChk = document.getElementById('preserve-paras-chk');
const pageRangeInput = document.getElementById('page-range-input');
const applyRangeBtn = document.getElementById('apply-range-btn');
const extractedTextArea = document.getElementById('extracted-text');
const outputFilenameInput = document.getElementById('output-filename');
const copyTextBtn = document.getElementById('copy-text-btn');
const downloadTxtBtn = document.getElementById('download-txt-btn');
const swapPdfBtn = document.getElementById('swap-pdf-btn');

const progress = createProgressTrough('#p2t-progress');

/** @type {Array<{ pageNum: number, compactText: string, paragraphText: string }>} */
let extractedPages = [];
let activePageNums = [];

/**
 * Reconstruct natural reading lines & paragraphs from PDF.js textContent items.
 */
function reconstructPageText(textContent) {
  const rawItems = (textContent?.items || [])
    .filter((it) => typeof it.str === 'string' && it.str.length > 0)
    .map((it) => {
      const tr = it.transform || [1, 0, 0, 1, 0, 0];
      const fontSize = Math.max(6, Math.hypot(tr[0], tr[1]) || Math.abs(tr[3]) || it.height || 11);
      return {
        str: it.str,
        x: tr[4],
        y: tr[5],
        width: it.width || 0,
        fontSize,
        hasEOL: Boolean(it.hasEOL),
      };
    });

  if (!rawItems.length) {
    return { compactText: '', paragraphText: '' };
  }

  // Group into visual lines by Y proximity
  rawItems.sort((a, b) => b.y - a.y || a.x - b.x);

  const lines = [];
  for (const item of rawItems) {
    const tol = Math.max(2.5, item.fontSize * 0.42);
    let targetLine = null;
    for (let i = lines.length - 1; i >= Math.max(0, lines.length - 4); i--) {
      if (Math.abs(lines[i].y - item.y) <= tol) {
        targetLine = lines[i];
        break;
      }
    }
    if (!targetLine) {
      targetLine = { y: item.y, fontSize: item.fontSize, items: [item] };
      lines.push(targetLine);
    } else {
      targetLine.items.push(item);
      targetLine.fontSize = Math.max(targetLine.fontSize, item.fontSize);
    }
  }

  lines.sort((a, b) => b.y - a.y);

  // Build clean line strings with horizontal gap awareness
  const builtLines = lines
    .map((line) => {
      line.items.sort((a, b) => a.x - b.x);
      let text = '';
      let prevEnd = null;
      for (const it of line.items) {
        if (prevEnd !== null) {
          const gap = it.x - prevEnd;
          const spaceThreshold = Math.max(1.8, it.fontSize * 0.22);
          if (gap > spaceThreshold && !text.endsWith(' ') && !it.str.startsWith(' ')) {
            text += gap > it.fontSize * 2.4 ? '   ' : ' ';
          }
        }
        text += it.str;
        prevEnd = it.x + (it.width || it.str.length * it.fontSize * 0.45);
      }
      return { y: line.y, fontSize: line.fontSize, text: text.trimEnd() };
    })
    .filter((l) => l.text.trim().length > 0);

  if (!builtLines.length) {
    return { compactText: '', paragraphText: '' };
  }

  // Estimate median line spacing to detect real paragraph gaps
  const gaps = [];
  for (let i = 1; i < builtLines.length; i++) {
    const dy = builtLines[i - 1].y - builtLines[i].y;
    if (dy > 0 && dy < builtLines[i].fontSize * 4) gaps.push(dy);
  }
  gaps.sort((a, b) => a - b);
  const medianGap = gaps.length ? gaps[Math.floor(gaps.length / 2)] : builtLines[0].fontSize * 1.35;

  const compactOut = builtLines.map((l) => l.text).join('\n');
  const paraParts = [builtLines[0].text];
  for (let i = 1; i < builtLines.length; i++) {
    const dy = builtLines[i - 1].y - builtLines[i].y;
    const isParaBreak = dy > medianGap * 1.48 || dy > builtLines[i].fontSize * 2.1;
    paraParts.push(isParaBreak ? `\n\n${builtLines[i].text}` : `\n${builtLines[i].text}`);
  }

  return {
    compactText: compactOut,
    paragraphText: paraParts.join(''),
  };
}

function updateStats(text) {
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const chars = text.length;
  const lines = trimmed ? text.split(/\r?\n/).length : 0;
  statPagesEl.textContent = String(activePageNums.length);
  statWordsEl.textContent = words.toLocaleString();
  statCharsEl.textContent = chars.toLocaleString();
  statLinesEl.textContent = lines.toLocaleString();
}

function renderOutputText() {
  const includeSep = Boolean(pageSepChk.checked);
  const useParas = Boolean(preserveParasChk.checked);
  const chosen = extractedPages.filter((p) => activePageNums.includes(p.pageNum));

  const chunks = chosen.map((p) => {
    const body = useParas ? p.paragraphText : p.compactText;
    if (includeSep) {
      return `--- Page ${p.pageNum} ---\n${body || '(No selectable text on this page)'}`;
    }
    return body;
  });

  const combined = chunks.join('\n\n').trim();
  extractedTextArea.value = combined;
  updateStats(combined);
}

const dropzone = mountDropzone('#p2t-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'baler',
  title: 'Drop a PDF to extract clean plain text',
  subtitle: 'Reconstructs readable lines & paragraphs locally via PDF.js — zero uploads.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Sample PDF',
  onFiles: (files) => loadPdf(files[0]),
  onSample: async () => {
    progress.start('Baking a 3-page sample handbook…');
    try {
      const sample = await createSamplePdf({
        title: 'PorkFolio Field Notes Handbook',
        pages: 3,
        accentRgb: [0.23, 0.49, 0.27],
        filename: 'porkfolio-field-notes.pdf',
      });
      progress.hide();
      await loadPdf(sample.file);
      showToast('Extracted text from 3 sample pages! Copy or download as .TXT.', 'success');
    } catch (err) {
      progress.hide();
      showToast(friendlyPdfError(err), 'error');
    }
  },
});

swapPdfBtn?.addEventListener('click', () => dropzone?.openPicker());

async function loadPdf(file) {
  if (!file) return;
  scannedWarningEl.classList.add('hidden');
  progress.start(`Reading text from "${file.name}"…`);

  try {
    const bytes = await readFileAsBytes(file);
    const pdfJsDoc = await openPdfJsDocument(bytes);
    const total = pdfJsDoc.numPages;

    extractedPages = [];
    try {
      for (let p = 1; p <= total; p++) {
        progress.update(
          Math.round((p / total) * 95),
          `Extracting text from page ${p} of ${total}…`
        );
        const page = await pdfJsDoc.getPage(p);
        const textContent = await page.getTextContent();
        const { compactText, paragraphText } = reconstructPageText(textContent);
        extractedPages.push({ pageNum: p, compactText, paragraphText });
      }
    } finally {
      await pdfJsDoc.destroy();
    }

    activePageNums = extractedPages.map((p) => p.pageNum);
    loadedTitleEl.textContent = `${file.name} (${formatBytes(bytes.byteLength)})`;
    pagesBadgeEl.textContent = `${total} page${total === 1 ? '' : 's'}`;
    pageRangeInput.value = '';

    const base = file.name.replace(/\.pdf$/i, '') || 'porkfolio-text';
    outputFilenameInput.value = `${base}.txt`;

    renderOutputText();

    const totalChars = extractedPages.reduce((sum, p) => sum + p.compactText.trim().length, 0);
    scannedWarningEl.classList.toggle('hidden', totalChars >= 12);

    workspaceEl.classList.remove('hidden');
    progress.done(`Extracted text from ${total} page${total === 1 ? '' : 's'}!`);
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

pageSepChk?.addEventListener('change', renderOutputText);
preserveParasChk?.addEventListener('change', renderOutputText);
extractedTextArea?.addEventListener('input', () => updateStats(extractedTextArea.value));

applyRangeBtn?.addEventListener('click', () => {
  if (!extractedPages.length) return;
  const raw = pageRangeInput.value.trim();
  if (!raw) {
    activePageNums = extractedPages.map((p) => p.pageNum);
    renderOutputText();
    showToast('Showing all pages.', 'info');
    return;
  }
  try {
    activePageNums = parsePageRanges(raw, extractedPages.length);
    renderOutputText();
    showToast(`Filtered to ${activePageNums.length} page${activePageNums.length === 1 ? '' : 's'}.`, 'info');
  } catch (err) {
    showToast(err.message, 'error');
  }
});

copyTextBtn?.addEventListener('click', async () => {
  const text = extractedTextArea.value;
  if (!text.trim()) {
    showToast('There is no text to copy yet.', 'info');
    return;
  }
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      extractedTextArea.select();
      document.execCommand('copy');
    }
    showToast('Copied all extracted text to your clipboard!', 'success');
  } catch {
    extractedTextArea.select();
    document.execCommand('copy');
    showToast('Copied text to clipboard!', 'success');
  }
});

downloadTxtBtn?.addEventListener('click', () => {
  const text = extractedTextArea.value;
  if (!text) {
    showToast('No text to download yet.', 'info');
    return;
  }
  let filename = (outputFilenameInput.value || 'porkfolio-extracted.txt').trim();
  if (!filename.toLowerCase().endsWith('.txt')) filename += '.txt';
  downloadBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), filename, 'text/plain;charset=utf-8');
  showToast(`Downloaded ${filename}!`, 'success');
});

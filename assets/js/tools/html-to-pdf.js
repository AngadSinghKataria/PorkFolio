/**
 * PorkFolio — Convert HTML / Markdown to PDF (Scoped Local Tool)
 * Safely sanitizes local HTML or converts Markdown to HTML, renders a live preview,
 * and compiles a genuine multi-page vector .pdf via pdf-lib (with automatic pagination,
 * headings, lists, blockquotes, code blocks, tables, inline data-URI images, and footers).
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
  ensurePdfLib,
  openPdfJsDocument,
  renderPageToCanvas,
  downloadBlob,
  friendlyPdfError,
} from '../pdf-core.js';

initBarnPage({ slug: 'html-to-pdf' });

renderSpeechTip(
  '#h2p-tip',
  '<strong>Barnaby’s Tip:</strong> Switch to <strong>Markdown Mode</strong> to draft clean meeting notes, invoices, or project specs with tables and bullet lists, then compile them straight into a crisp multi-page PDF!'
);

const modeHtmlBtn = document.getElementById('mode-html-btn');
const modeMdBtn = document.getElementById('mode-md-btn');
const markupLabel = document.getElementById('markup-label');
const markupInput = document.getElementById('markup-input');
const livePreviewEl = document.getElementById('live-preview');
const loadSampleInlineBtn = document.getElementById('load-sample-inline-btn');
const clearEditorBtn = document.getElementById('clear-editor-btn');
const pageSizeSelect = document.getElementById('page-size');
const pageOrientSelect = document.getElementById('page-orient');
const pageMarginSelect = document.getElementById('page-margin');
const fontFamilySelect = document.getElementById('font-family');
const baseFontSizeSelect = document.getElementById('base-font-size');
const pageNumbersChk = document.getElementById('page-numbers-chk');
const outputFilenameInput = document.getElementById('output-filename');
const convertPdfBtn = document.getElementById('convert-pdf-btn');
const resultBox = document.getElementById('h2p-result');
const resultHeadline = document.getElementById('result-headline');
const resultMeta = document.getElementById('result-meta');
const downloadAgainBtn = document.getElementById('download-again-btn');
const thumbStripEl = document.getElementById('pdf-thumb-strip');

const progress = createProgressTrough('#h2p-progress');

let inputMode = 'html'; // 'html' | 'markdown'
let lastPdfBytes = null;
let lastPdfName = 'porkfolio-document.pdf';

const SAMPLE_HTML = `<h1>PorkFolio Seasonal Barn Report — 2026</h1>
<p>Welcome to the <strong>Offline PDF Barn</strong>! This sample HTML document demonstrates real multi-page vector PDF compilation right inside your browser with <em>zero server uploads</em>.</p>

<h2>1. Harvest Summary Highlights</h2>
<ul>
  <li><strong>100% Client-Side:</strong> All markup parsing, sanitization, and pagination run locally in JavaScript.</li>
  <li><strong>Crisp Vector Text:</strong> Headings, paragraphs, lists, and tables stay razor-sharp at any zoom level.</li>
  <li><strong>Automatic Pagination:</strong> Long notes and data tables flow cleanly across multiple pages with optional page footers.</li>
</ul>

<blockquote>
  "Keep your documents tidy, keep your data in your own barn, and never upload a private paper when your browser can handle it locally." — Barnaby the Pig
</blockquote>

<h2>2. Barn Supply Ledger Table</h2>
<table>
  <thead>
    <tr>
      <th>Item Code</th>
      <th>Supply Description</th>
      <th>Quantity</th>
      <th>Unit Cost</th>
      <th>Total</th>
    </tr>
  </thead>
  <tbody>
    <tr><td>HAY-01</td><td>Golden Meadow Hay Bales</td><td>45</td><td>$12.00</td><td>$540.00</td></tr>
    <tr><td>APL-02</td><td>Orchard Crisp Apples (Crate)</td><td>18</td><td>$24.50</td><td>$441.00</td></tr>
    <tr><td>TWN-03</td><td>Heavy Barn Twine Spools</td><td>12</td><td>$8.75</td><td>$105.00</td></tr>
    <tr><td>PNT-04</td><td>Classic Barn Red Weather Paint</td><td>6</td><td>$38.00</td><td>$228.00</td></tr>
    <tr><td>LNT-05</td><td>Solar Pasture Lanterns</td><td>10</td><td>$19.50</td><td>$195.00</td></tr>
  </tbody>
</table>

<h2>3. Quick Offline Workflow Notes</h2>
<ol>
  <li>Drop a local <code>.html</code> or <code>.md</code> file into the barn doors, or paste markup directly into the editor.</li>
  <li>Verify the sanitized live preview on the right.</li>
  <li>Pick <strong>A4</strong>, <strong>US Letter</strong>, or <strong>Legal</strong> paper, choose margins and typography, and click <strong>Convert to PDF Now</strong>.</li>
</ol>

<pre>// Example: Local-only PorkFolio build note
const offline = true;
const serverUploads = 0;
console.log("Compiled cleanly to PDF in-browser!");</pre>

<hr>

<h2>4. Second-Page Overflow Verification</h2>
<p>This closing section ensures longer reports spill smoothly onto a second page when using standard A4 or US Letter spacing. Every paragraph wraps neatly inside the selected page margins, headings stay readable, and page footers automatically count the total number of pages.</p>
<p>Try switching paper sizes, trying Landscape mode, or switching to <strong>Markdown Mode</strong> to draft your own notes and export them as a genuine multi-page PDF.</p>`;

const SAMPLE_MARKDOWN = `# Barnaby's Offline Meeting Notes

Prepared locally on **December 27, 2026** with *zero cloud servers*.

## Action Items
- Review Q4 hay bale storage inventory
- Organize pasture fence repair supplies
- Export invoice ledger to CSV using PorkFolio

> Keep every private report inside your own browser barn.

## Budget Overview

| Department | Owner | Status | Budget |
| --- | --- | --- | --- |
| Sorting Pens | Barnaby | Approved | $1,250 |
| Hay Baler | Clover | In Progress | $890 |
| Barn Padlock | Pip | Complete | $420 |

## Closing Notes
1. Double-check page margins before printing.
2. Share the compiled PDF directly — text stays 100% selectable.`;

/**
 * Lightweight, safe Markdown-to-HTML converter (handles headings, lists, blockquotes,
 * fenced code blocks, tables, hr, bold/italic/inline code, and paragraphs).
 */
function markdownToHtml(md) {
  const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let i = 0;

  const esc = (s) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const inline = (s) => {
    let r = esc(s);
    r = r.replace(/`([^`]+)`/g, '<code>$1</code>');
    r = r.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    r = r.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    r = r.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>');
    return r;
  };

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const codeLines = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(esc(lines[i]));
        i++;
      }
      i++;
      out.push(`<pre>${codeLines.join('\n')}</pre>`);
      continue;
    }

    // Heading
    const hMatch = trimmed.match(/^(#{1,6})\s+(.*)$/);
    if (hMatch) {
      const lvl = hMatch[1].length;
      out.push(`<h${lvl}>${inline(hMatch[2])}</h${lvl}>`);
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      out.push('<hr>');
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const qLines = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        qLines.push(inline(lines[i].trim().replace(/^>\s?/, '')));
        i++;
      }
      out.push(`<blockquote>${qLines.join(' ')}</blockquote>`);
      continue;
    }

    // Markdown table
    if (trimmed.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
      const parseRow = (rowStr) =>
        rowStr
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => inline(c.trim()));

      const headers = parseRow(trimmed);
      i += 2;
      const bodyRows = [];
      while (i < lines.length && lines[i].trim().includes('|')) {
        bodyRows.push(parseRow(lines[i]));
        i++;
      }
      out.push(
        `<table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${bodyRows
          .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`)
          .join('')}</tbody></table>`
      );
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(`<li>${inline(lines[i].trim().replace(/^[-*+]\s+/, ''))}</li>`);
        i++;
      }
      out.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(`<li>${inline(lines[i].trim().replace(/^\d+\.\s+/, ''))}</li>`);
        i++;
      }
      out.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    // Paragraph
    const para = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,6}\s|[-*+]\s|\d+\.\s|>|```|---)/.test(lines[i].trim())
    ) {
      para.push(inline(lines[i].trim()));
      i++;
    }
    out.push(`<p>${para.join(' ')}</p>`);
  }

  return out.join('\n');
}

/**
 * Safely sanitize raw HTML into a clean DOM DocumentFragment (no scripts, iframes, or handlers).
 */
function sanitizeHtmlToFragment(rawHtml) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(String(rawHtml || ''), 'text/html');
  const blockedTags = new Set([
    'SCRIPT',
    'STYLE',
    'IFRAME',
    'OBJECT',
    'EMBED',
    'LINK',
    'META',
    'BASE',
    'FORM',
    'INPUT',
    'BUTTON',
    'NOSCRIPT',
  ]);

  const cleanNode = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      return document.createTextNode(node.textContent || '');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    if (blockedTags.has(node.tagName)) return null;

    const el = document.createElement(node.tagName.toLowerCase());
    if (node.tagName === 'A') {
      const href = node.getAttribute('href') || '';
      if (/^https?:\/\//i.test(href) || href.startsWith('mailto:')) {
        el.setAttribute('href', href);
        el.setAttribute('rel', 'noopener noreferrer');
        el.setAttribute('target', '_blank');
      }
    } else if (node.tagName === 'IMG') {
      const src = (node.getAttribute('src') || '').trim();
      if (/^data:image\/(png|jpeg|jpg);base64,/i.test(src)) {
        el.setAttribute('src', src);
        el.setAttribute('alt', node.getAttribute('alt') || 'Embedded image');
        el.style.maxWidth = '100%';
      } else {
        return null;
      }
    }

    for (const child of Array.from(node.childNodes)) {
      const cleaned = cleanNode(child);
      if (cleaned) el.appendChild(cleaned);
    }
    return el;
  };

  const frag = document.createDocumentFragment();
  for (const child of Array.from(doc.body.childNodes)) {
    const cleaned = cleanNode(child);
    if (cleaned) frag.appendChild(cleaned);
  }
  return frag;
}

function getCurrentHtml() {
  const raw = markupInput.value || '';
  return inputMode === 'markdown' ? markdownToHtml(raw) : raw;
}

function updateLivePreview() {
  const html = getCurrentHtml();
  livePreviewEl.innerHTML = '';
  if (!html.trim()) {
    livePreviewEl.innerHTML =
      '<p class="text-muted">Your formatted preview appears here as you type, paste, or load a sample…</p>';
    return;
  }
  livePreviewEl.appendChild(sanitizeHtmlToFragment(html));
}

function setMode(mode) {
  inputMode = mode;
  const isHtml = mode === 'html';
  modeHtmlBtn.classList.toggle('btn-barn', isHtml);
  modeHtmlBtn.classList.toggle('btn-paper', !isHtml);
  modeHtmlBtn.setAttribute('aria-selected', String(isHtml));

  modeMdBtn.classList.toggle('btn-barn', !isHtml);
  modeMdBtn.classList.toggle('btn-paper', isHtml);
  modeMdBtn.setAttribute('aria-selected', String(!isHtml));

  markupLabel.textContent = isHtml ? 'HTML Markup Input' : 'Markdown Input';
  markupInput.placeholder = isHtml
    ? 'Paste HTML markup (e.g. <h1>Title</h1><p>Hello barn!</p>) or drop a local .html file above...'
    : 'Type or paste Markdown (e.g. # Heading, **bold**, - bullet, | table |)...';
  updateLivePreview();
}

modeHtmlBtn?.addEventListener('click', () => setMode('html'));
modeMdBtn?.addEventListener('click', () => setMode('markdown'));
markupInput?.addEventListener('input', updateLivePreview);

function loadSampleContent() {
  if (inputMode === 'markdown') {
    markupInput.value = SAMPLE_MARKDOWN;
    outputFilenameInput.value = 'porkfolio-markdown-notes.pdf';
  } else {
    markupInput.value = SAMPLE_HTML;
    outputFilenameInput.value = 'porkfolio-barn-report.pdf';
  }
  updateLivePreview();
  resultBox.classList.add('hidden');
}

loadSampleInlineBtn?.addEventListener('click', () => {
  loadSampleContent();
  showToast('Loaded sample document! Click Convert to PDF Now to compile a multi-page PDF.', 'success');
});

clearEditorBtn?.addEventListener('click', () => {
  markupInput.value = '';
  resultBox.classList.add('hidden');
  updateLivePreview();
});

mountDropzone('#h2p-dropzone', {
  accept: '.html,.htm,.md,.txt,text/html,text/markdown,text/plain',
  multiple: false,
  mascot: 'baler',
  title: 'Drop a local .HTML or .MD file (or type below)',
  subtitle: 'Compiles directly into a genuine multi-page .PDF offline inside your browser.',
  buttonText: 'Choose .HTML or .MD File',
  sampleLabel: 'Try with a Sample HTML Document',
  onFiles: async (files) => {
    const file = files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const lower = file.name.toLowerCase();
      setMode(lower.endsWith('.md') || lower.endsWith('.markdown') ? 'markdown' : 'html');
      markupInput.value = text;
      const base = file.name.replace(/\.(html?|md|markdown|txt)$/i, '') || 'porkfolio-document';
      outputFilenameInput.value = `${base}.pdf`;
      updateLivePreview();
      resultBox.classList.add('hidden');
      showToast(`Loaded "${file.name}" (${formatBytes(file.size)})!`, 'success');
    } catch {
      showToast('Could not read that local text file.', 'error');
    }
  },
  onSample: async () => {
    setMode('html');
    loadSampleContent();
    showToast('Loaded sample HTML report! Review the preview and click Convert to PDF Now.', 'success');
  },
});

/**
 * Normalize text safely for pdf-lib StandardFonts (WinAnsi encoding).
 */
function sanitizeForWinAnsi(text) {
  return String(text || '')
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201C|\u201D/g, '"')
    .replace(/\u2014/g, '--')
    .replace(/\u2013/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '*')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u2713|\u2714/g, '[x]')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '');
}

function dataUrlToBytes(dataUrl) {
  const base64 = dataUrl.split(',')[1];
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Word-wrap a string to fit within maxWidth in a given pdf-lib font + size.
 */
function wrapTextLines(text, font, fontSize, maxWidth) {
  const clean = sanitizeForWinAnsi(text).replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const words = clean.split(' ');
  const lines = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      // Break super-long words if wider than maxWidth
      if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
        let chunk = '';
        for (const ch of word) {
          if (font.widthOfTextAtSize(chunk + ch, fontSize) <= maxWidth) {
            chunk += ch;
          } else {
            if (chunk) lines.push(chunk);
            chunk = ch;
          }
        }
        current = chunk;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

const PAPER_DIMS = {
  a4: [595.28, 841.89],
  letter: [612, 792],
  legal: [612, 1008],
};

/**
 * Compile sanitized HTML DOM into a genuine multi-page vector PDF via pdf-lib.
 */
async function compileHtmlToPdf(htmlString, opts) {
  const { PDFDocument, StandardFonts, rgb } = await ensurePdfLib();
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setProducer('PorkFolio — The Offline PDF Barn');

  const fontSets = {
    sans: [StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique],
    serif: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic],
    mono: [StandardFonts.Courier, StandardFonts.CourierBold, StandardFonts.CourierOblique],
  };
  const [regKey, boldKey, italKey] = fontSets[opts.fontFamily] || fontSets.sans;
  const fontReg = await pdfDoc.embedFont(regKey);
  const fontBold = await pdfDoc.embedFont(boldKey);
  const fontItal = await pdfDoc.embedFont(italKey);
  const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);

  const [rawW, rawH] = PAPER_DIMS[opts.pageSize] || PAPER_DIMS.a4;
  const pageW = opts.orientation === 'landscape' ? rawH : rawW;
  const pageH = opts.orientation === 'landscape' ? rawW : rawH;
  const margin = opts.margin;
  const contentW = pageW - margin * 2;
  const baseSize = opts.baseFontSize;
  const bottomLimit = margin + (opts.pageNumbers ? 18 : 0);

  let page = pdfDoc.addPage([pageW, pageH]);
  let cursorY = pageH - margin;

  const ensureSpace = (neededH) => {
    if (cursorY - neededH < bottomLimit) {
      page = pdfDoc.addPage([pageW, pageH]);
      cursorY = pageH - margin;
    }
  };

  const drawParagraph = (text, { font = fontReg, size = baseSize, color = rgb(0.18, 0.13, 0.1), indent = 0, spaceAfter = 8, lineGap = 1.42 } = {}) => {
    const lines = wrapTextLines(text, font, size, Math.max(40, contentW - indent));
    const lh = size * lineGap;
    for (const line of lines) {
      ensureSpace(lh);
      page.drawText(line, { x: margin + indent, y: cursorY - size, size, font, color });
      cursorY -= lh;
    }
    if (lines.length) cursorY -= spaceAfter;
  };

  const drawTable = (tableEl) => {
    const rowEls = Array.from(tableEl.querySelectorAll('tr'));
    if (!rowEls.length) return;

    const matrix = rowEls.map((tr) => {
      const cells = Array.from(tr.querySelectorAll('th, td'));
      const isHeader = cells.length > 0 && cells.every((c) => c.tagName === 'TH');
      return {
        isHeader,
        cells: cells.map((c) => sanitizeForWinAnsi(c.textContent || '').replace(/\s+/g, ' ').trim()),
      };
    });

    const colCount = Math.max(1, ...matrix.map((r) => r.cells.length));
    const colW = contentW / colCount;
    const cellPadX = 6;
    const cellPadY = 5;
    const cellFontSize = Math.max(8.5, baseSize - 1.2);
    const cellLH = cellFontSize * 1.32;

    cursorY -= 4;
    for (const row of matrix) {
      const f = row.isHeader ? fontBold : fontReg;
      const wrappedCols = Array.from({ length: colCount }, (_, cIdx) =>
        wrapTextLines(row.cells[cIdx] || '', f, cellFontSize, Math.max(20, colW - cellPadX * 2))
      );
      const maxLines = Math.max(1, ...wrappedCols.map((arr) => arr.length));
      const rowH = maxLines * cellLH + cellPadY * 2;

      ensureSpace(rowH);

      for (let c = 0; c < colCount; c++) {
        const cx = margin + c * colW;
        page.drawRectangle({
          x: cx,
          y: cursorY - rowH,
          width: colW,
          height: rowH,
          color: row.isHeader ? rgb(0.95, 0.9, 0.82) : rgb(1, 1, 1),
          borderColor: rgb(0.68, 0.58, 0.48),
          borderWidth: 0.75,
        });
        const cellLines = wrappedCols[c];
        cellLines.forEach((ln, lIdx) => {
          page.drawText(ln, {
            x: cx + cellPadX,
            y: cursorY - cellPadY - cellFontSize - lIdx * cellLH + 1,
            size: cellFontSize,
            font: f,
            color: rgb(0.18, 0.13, 0.1),
          });
        });
      }
      cursorY -= rowH;
    }
    cursorY -= 12;
  };

  const drawCodeBlock = (rawCode) => {
    const codeSize = Math.max(8.5, baseSize - 1.5);
    const lh = codeSize * 1.38;
    const rawLines = sanitizeForWinAnsi(rawCode).replace(/\r\n/g, '\n').split('\n');
    const wrapped = [];
    for (const rl of rawLines) {
      if (!rl.trim()) {
        wrapped.push('');
      } else {
        const maxChars = Math.max(20, Math.floor((contentW - 20) / (codeSize * 0.6)));
        for (let pos = 0; pos < rl.length; pos += maxChars) {
          wrapped.push(rl.slice(pos, pos + maxChars));
        }
      }
    }

    const blockPad = 8;
    let idx = 0;
    while (idx < wrapped.length) {
      const availLines = Math.max(1, Math.floor((cursorY - bottomLimit - blockPad * 2) / lh));
      if (availLines < 2 && cursorY < pageH - margin) {
        page = pdfDoc.addPage([pageW, pageH]);
        cursorY = pageH - margin;
        continue;
      }
      const chunk = wrapped.slice(idx, idx + availLines);
      const boxH = chunk.length * lh + blockPad * 2;
      ensureSpace(boxH);
      page.drawRectangle({
        x: margin,
        y: cursorY - boxH,
        width: contentW,
        height: boxH,
        color: rgb(0.96, 0.94, 0.9),
        borderColor: rgb(0.8, 0.72, 0.62),
        borderWidth: 0.8,
      });
      chunk.forEach((ln, lIdx) => {
        if (ln) {
          page.drawText(ln, {
            x: margin + 10,
            y: cursorY - blockPad - codeSize - lIdx * lh,
            size: codeSize,
            font: fontMono,
            color: rgb(0.22, 0.16, 0.12),
          });
        }
      });
      cursorY -= boxH + 8;
      idx += chunk.length;
    }
  };

  const drawBlockquote = (text) => {
    const qSize = baseSize;
    const lh = qSize * 1.42;
    const lines = wrapTextLines(text, fontItal, qSize, contentW - 24);
    if (!lines.length) return;
    const boxH = lines.length * lh + 14;
    ensureSpace(boxH);
    page.drawRectangle({
      x: margin,
      y: cursorY - boxH,
      width: contentW,
      height: boxH,
      color: rgb(0.98, 0.96, 0.92),
    });
    page.drawRectangle({
      x: margin,
      y: cursorY - boxH,
      width: 4,
      height: boxH,
      color: rgb(0.76, 0.23, 0.17),
    });
    lines.forEach((ln, idx) => {
      page.drawText(ln, {
        x: margin + 14,
        y: cursorY - 7 - qSize - idx * lh,
        size: qSize,
        font: fontItal,
        color: rgb(0.32, 0.23, 0.18),
      });
    });
    cursorY -= boxH + 10;
  };

  const drawDataImage = async (src) => {
    try {
      const bytes = dataUrlToBytes(src);
      const isPng = /^data:image\/png/i.test(src);
      const embedded = isPng ? await pdfDoc.embedPng(bytes) : await pdfDoc.embedJpg(bytes);
      const dims = embedded.scale(1);
      const maxH = (pageH - margin * 2) * 0.6;
      const scale = Math.min(1, contentW / dims.width, maxH / dims.height);
      const drawW = dims.width * scale;
      const drawH = dims.height * scale;
      ensureSpace(drawH + 10);
      page.drawImage(embedded, { x: margin, y: cursorY - drawH, width: drawW, height: drawH });
      cursorY -= drawH + 12;
    } catch {
      // Ignore malformed data URIs cleanly
    }
  };

  const frag = sanitizeHtmlToFragment(htmlString);

  const walk = async (node, listContext = null) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = (node.textContent || '').trim();
      if (txt) drawParagraph(txt);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const tag = node.tagName;
    if (/^H[1-6]$/.test(tag)) {
      const lvl = Number(tag[1]);
      const scales = { 1: 1.85, 2: 1.42, 3: 1.2, 4: 1.08, 5: 1.0, 6: 0.95 };
      const size = Math.round(baseSize * (scales[lvl] || 1) * 10) / 10;
      if (cursorY < pageH - margin) cursorY -= lvl === 1 ? 8 : 6;
      const lines = wrapTextLines(node.textContent || '', fontBold, size, contentW);
      const lh = size * 1.28;
      ensureSpace(lh * Math.max(1, lines.length) + 8);
      for (const ln of lines) {
        page.drawText(ln, {
          x: margin,
          y: cursorY - size,
          size,
          font: fontBold,
          color: lvl === 1 ? rgb(0.58, 0.16, 0.11) : rgb(0.2, 0.14, 0.1),
        });
        cursorY -= lh;
      }
      if (lvl === 1) {
        page.drawLine({
          start: { x: margin, y: cursorY + 2 },
          end: { x: margin + contentW, y: cursorY + 2 },
          thickness: 1.4,
          color: rgb(0.82, 0.72, 0.6),
        });
        cursorY -= 6;
      }
      cursorY -= 4;
      return;
    }

    if (tag === 'P') {
      const hasOnlyBold =
        node.children.length === 1 &&
        (node.children[0].tagName === 'STRONG' || node.children[0].tagName === 'B') &&
        node.textContent.trim() === node.children[0].textContent.trim();
      drawParagraph(node.textContent || '', { font: hasOnlyBold ? fontBold : fontReg });
      return;
    }

    if (tag === 'BLOCKQUOTE') {
      drawBlockquote(node.textContent || '');
      return;
    }

    if (tag === 'PRE') {
      drawCodeBlock(node.textContent || '');
      return;
    }

    if (tag === 'HR') {
      ensureSpace(16);
      cursorY -= 6;
      page.drawLine({
        start: { x: margin, y: cursorY },
        end: { x: margin + contentW, y: cursorY },
        thickness: 1,
        color: rgb(0.76, 0.68, 0.58),
      });
      cursorY -= 12;
      return;
    }

    if (tag === 'TABLE') {
      drawTable(node);
      return;
    }

    if (tag === 'IMG') {
      const src = node.getAttribute('src');
      if (src) await drawDataImage(src);
      return;
    }

    if (tag === 'UL' || tag === 'OL') {
      const items = Array.from(node.children).filter((c) => c.tagName === 'LI');
      let num = 1;
      const depth = listContext ? listContext.depth + 1 : 0;
      const indent = 14 + depth * 14;
      for (const li of items) {
        const prefix = tag === 'OL' ? `${num}. ` : '* ';
        const text = (li.textContent || '').trim();
        if (text) {
          const lines = wrapTextLines(text, fontReg, baseSize, Math.max(40, contentW - indent - 14));
          const lh = baseSize * 1.4;
          lines.forEach((ln, lIdx) => {
            ensureSpace(lh);
            if (lIdx === 0) {
              page.drawText(prefix, {
                x: margin + indent - 12,
                y: cursorY - baseSize,
                size: baseSize,
                font: fontBold,
                color: rgb(0.76, 0.23, 0.17),
              });
            }
            page.drawText(ln, {
              x: margin + indent + 4,
              y: cursorY - baseSize,
              size: baseSize,
              font: fontReg,
              color: rgb(0.18, 0.13, 0.1),
            });
            cursorY -= lh;
          });
          cursorY -= 3;
        }
        num++;
      }
      cursorY -= 6;
      return;
    }

    // Container elements (div, section, article, main, header, etc.)
    const hasBlockChild = Array.from(node.children).some((ch) =>
      /^(DIV|SECTION|ARTICLE|HEADER|FOOTER|MAIN|P|H[1-6]|UL|OL|TABLE|PRE|BLOCKQUOTE|HR|IMG)$/.test(ch.tagName)
    );
    if (!hasBlockChild) {
      const txt = (node.textContent || '').trim();
      if (txt) drawParagraph(txt);
      return;
    }

    for (const child of Array.from(node.childNodes)) {
      await walk(child, listContext);
    }
  };

  for (const child of Array.from(frag.childNodes)) {
    await walk(child);
  }

  // Add page numbers if enabled
  const pages = pdfDoc.getPages();
  if (opts.pageNumbers) {
    pages.forEach((p, idx) => {
      const label = `Page ${idx + 1} of ${pages.length}`;
      const lw = fontReg.widthOfTextAtSize(label, 9);
      p.drawText(label, {
        x: (pageW - lw) / 2,
        y: Math.max(16, margin * 0.45),
        size: 9,
        font: fontReg,
        color: rgb(0.5, 0.42, 0.36),
      });
    });
  }

  const bytes = await pdfDoc.save({ useObjectStreams: true });
  return { bytes, pageCount: pages.length };
}

convertPdfBtn?.addEventListener('click', async () => {
  const html = getCurrentHtml();
  if (!html.trim()) {
    showToast('Paste some HTML or Markdown (or click Load Sample Document) first!', 'info');
    return;
  }

  convertPdfBtn.disabled = true;
  resultBox.classList.add('hidden');
  thumbStripEl.innerHTML = '';
  progress.start('Sanitizing markup and compiling multi-page PDF…');

  try {
    progress.update(35, 'Laying out headings, paragraphs, lists & tables in pdf-lib…');
    const { bytes, pageCount } = await compileHtmlToPdf(html, {
      pageSize: pageSizeSelect.value,
      orientation: pageOrientSelect.value,
      margin: Number(pageMarginSelect.value) || 54,
      fontFamily: fontFamilySelect.value,
      baseFontSize: Number(baseFontSizeSelect.value) || 11,
      pageNumbers: Boolean(pageNumbersChk.checked),
    });

    let filename = (outputFilenameInput.value || 'porkfolio-document.pdf').trim();
    if (!filename.toLowerCase().endsWith('.pdf')) filename += '.pdf';

    lastPdfBytes = bytes;
    lastPdfName = filename;

    progress.update(78, 'Rendering live page previews…');
    try {
      const pdfJsDoc = await openPdfJsDocument(bytes);
      const maxThumbs = Math.min(pdfJsDoc.numPages, 6);
      for (let p = 1; p <= maxThumbs; p++) {
        const { canvas } = await renderPageToCanvas(pdfJsDoc, p, { maxWidth: 110 });
        const wrap = document.createElement('div');
        wrap.className = 'pdf-thumb-mini';
        wrap.appendChild(canvas);
        const cap = document.createElement('span');
        cap.textContent = `Page ${p}`;
        wrap.appendChild(cap);
        thumbStripEl.appendChild(wrap);
      }
      await pdfJsDoc.destroy();
    } catch {
      // Preview optional; PDF download still succeeds
    }

    progress.done(`Compiled ${pageCount} page${pageCount === 1 ? '' : 's'} into ${filename}!`);
    downloadBlob(bytes, filename, 'application/pdf');

    resultHeadline.textContent = `🎉 Compiled ${pageCount} page${pageCount === 1 ? '' : 's'} into ${filename}!`;
    resultMeta.textContent = `${formatBytes(bytes.byteLength)} · ${pageSizeSelect.value.toUpperCase()} ${pageOrientSelect.value} · Selectable vector text · Zero uploads.`;
    resultBox.classList.remove('hidden');
    showToast(`Downloaded ${filename} (${pageCount} page${pageCount === 1 ? '' : 's'})!`, 'success');
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  } finally {
    convertPdfBtn.disabled = false;
  }
});

downloadAgainBtn?.addEventListener('click', () => {
  if (lastPdfBytes) downloadBlob(lastPdfBytes, lastPdfName, 'application/pdf');
});

/**
 * PorkFolio — Shared PDF Engine, Vendored Library Loaders & Lazy WASM Loaders
 *
 * Uses `new URL('../vendor/...', import.meta.url)` so every script and worker
 * resolves cleanly from root (`index.html`), `tools/*.html`, `/PorkFolio/`,
 * or any custom domain with zero hardcoded root paths.
 */

const scriptPromises = new Map();

function loadClassicScript(url) {
  if (scriptPromises.has(url)) return scriptPromises.get(url);
  const promise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptPromises.delete(url);
      reject(new Error(`Could not load helper script: ${url}`));
    };
    document.head.appendChild(script);
  });
  scriptPromises.set(url, promise);
  return promise;
}

export const VENDOR_URLS = {
  pdfLib: new URL('../vendor/pdf-lib.min.js', import.meta.url).href,
  pdfJs: new URL('../vendor/pdf.min.js', import.meta.url).href,
  pdfWorker: new URL('../vendor/pdf.worker.min.js', import.meta.url).href,
  jsZip: new URL('../vendor/jszip.min.js', import.meta.url).href,
  qrCode: new URL('../vendor/qrcode.min.js', import.meta.url).href,
  diff: new URL('../vendor/diff.min.js', import.meta.url).href,
  // Lazy-loaded heavy WASM (only fetched on the 4 Category B2 pages)
  tesseractJs: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',
  qpdfJs: 'https://cdn.jsdelivr.net/npm/@neslinesli93/qpdf-wasm@0.3.1/dist/qpdf.js',
  qpdfWasm: 'https://cdn.jsdelivr.net/npm/@neslinesli93/qpdf-wasm@0.3.1/dist/qpdf.wasm',
};

let pdfJsPromise = null;

/** Load locally vendored pdf-lib (v1.17.1) and return window.PDFLib */
export async function ensurePdfLib() {
  if (window.PDFLib) return window.PDFLib;
  await loadClassicScript(VENDOR_URLS.pdfLib);
  if (!window.PDFLib) throw new Error('pdf-lib failed to initialize.');
  return window.PDFLib;
}

/** Load locally vendored pdf.js (v4.10.38) with auto-configured relative workerSrc */
export async function ensurePdfJs() {
  if (!pdfJsPromise) {
    pdfJsPromise = import(VENDOR_URLS.pdfJs).then((pdfjsLib) => {
      pdfjsLib.GlobalWorkerOptions.workerSrc = VENDOR_URLS.pdfWorker;
      return pdfjsLib;
    });
  }
  return pdfJsPromise;
}

/** Load locally vendored JSZip (v3.10.2) and return window.JSZip */
export async function ensureJsZip() {
  if (window.JSZip) return window.JSZip;
  await loadClassicScript(VENDOR_URLS.jsZip);
  if (!window.JSZip) throw new Error('JSZip failed to initialize.');
  return window.JSZip;
}

/** Load locally vendored qrcode-generator (v2.0.4) and return window.qrcode */
export async function ensureQrCode() {
  if (window.qrcode) return window.qrcode;
  await loadClassicScript(VENDOR_URLS.qrCode);
  if (!window.qrcode) throw new Error('QR generator failed to initialize.');
  return window.qrcode;
}

/** Load locally vendored diff (v10.0.1) and return window.Diff */
export async function ensureDiff() {
  if (window.Diff) return window.Diff;
  await loadClassicScript(VENDOR_URLS.diff);
  if (!window.Diff) throw new Error('Text diff library failed to initialize.');
  return window.Diff;
}

/** Lazy-load Tesseract.js v5.1.1 from pinned jsDelivr CDN (OCR page only) */
export async function ensureTesseract() {
  if (window.Tesseract) return window.Tesseract;
  await loadClassicScript(VENDOR_URLS.tesseractJs);
  if (!window.Tesseract) throw new Error('Tesseract.js OCR engine failed to load.');
  return window.Tesseract;
}

let qpdfFactoryPromise = null;

/**
 * Lazy-load qpdf-wasm v0.3.1 (Protect, Unlock, Repair pages only).
 * Returns a fresh initialized qpdf Module instance per call so virtual FS
 * state stays clean across repeated operations.
 */
export async function createQpdfInstance() {
  if (!qpdfFactoryPromise) {
    qpdfFactoryPromise = loadClassicScript(VENDOR_URLS.qpdfJs).then(() => {
      if (typeof window.Module !== 'function') {
        throw new Error('qpdf-wasm Module factory was not found.');
      }
      return window.Module;
    });
  }
  const createModule = await qpdfFactoryPromise;
  const stderrLines = [];
  const stdoutLines = [];
  const instance = await createModule({
    noInitialRun: true,
    locateFile: (file) => (file.endsWith('.wasm') ? VENDOR_URLS.qpdfWasm : file),
    print: (line) => stdoutLines.push(line),
    printErr: (line) => stderrLines.push(line),
  });
  instance._porkStdout = stdoutLines;
  instance._porkStderr = stderrLines;
  return instance;
}

/**
 * Run qpdf-wasm on input PDF bytes with CLI arguments (e.g. ['--decrypt', ...]).
 * Returns { bytes: Uint8Array, exitCode: number, stdout: string, stderr: string }.
 */
export async function runQpdf(inputBytes, args, { inputPath = '/in.pdf', outputPath = '/out.pdf' } = {}) {
  const qpdf = await createQpdfInstance();
  qpdf.FS.writeFile(inputPath, inputBytes instanceof Uint8Array ? inputBytes : new Uint8Array(inputBytes));
  let exitCode = 0;
  try {
    exitCode = qpdf.callMain(args) ?? 0;
  } catch (err) {
    // Emscripten ExitStatus throws on non-zero exit codes
    if (typeof err?.status === 'number') {
      exitCode = err.status;
    } else {
      throw err;
    }
  }

  let outputBytes = null;
  try {
    outputBytes = qpdf.FS.readFile(outputPath);
  } catch {
    outputBytes = null;
  }

  return {
    bytes: outputBytes,
    exitCode,
    stdout: qpdf._porkStdout.join('\n'),
    stderr: qpdf._porkStderr.join('\n'),
  };
}

/** Read a File or Blob into a Uint8Array */
export async function readFileAsBytes(file) {
  const buf = await file.arrayBuffer();
  return new Uint8Array(buf);
}

/**
 * Translate raw PDF errors into warm, helpful non-technical guidance.
 */
export function friendlyPdfError(err) {
  const msg = String(err?.message || err || '');
  const lower = msg.toLowerCase();
  if (lower.includes('encrypted') || lower.includes('password')) {
    return 'This PDF is locked with a password. Unlock it first in our "Remove PDF Password" stall, then bring the unlocked copy back here!';
  }
  if (lower.includes('invalid pdf') || lower.includes('no pdf header') || lower.includes('xref') || lower.includes('failed to parse')) {
    return 'Barnaby could not read this file — it looks damaged or not a valid PDF. Try our "Repair Corrupted PDF" stall first.';
  }
  if (lower.includes('out of memory') || lower.includes('allocation')) {
    return 'This file is huge for browser memory. Try splitting it into smaller chunks or lowering the sharpness (DPI) setting.';
  }
  return msg || 'Something went bumpy while handling that PDF. Please check the file and try again.';
}

/**
 * Safely load a PDF with pdf-lib and give friendly errors if locked or broken.
 */
export async function loadPdfLibDocument(bytes, options = {}) {
  const { PDFDocument } = await ensurePdfLib();
  try {
    return await PDFDocument.load(bytes, options);
  } catch (err) {
    throw new Error(friendlyPdfError(err));
  }
}

/**
 * Safely open a PDF in pdf.js using a cloned Uint8Array so worker transfers
 * never detach the caller's buffer.
 */
export async function openPdfJsDocument(bytes, extraParams = {}) {
  const pdfjsLib = await ensurePdfJs();
  const safeCopy = bytes instanceof Uint8Array ? bytes.slice() : new Uint8Array(bytes).slice();
  try {
    return await pdfjsLib.getDocument({ data: safeCopy, ...extraParams }).promise;
  } catch (err) {
    throw new Error(friendlyPdfError(err));
  }
}

/**
 * Render a single pdf.js page onto an HTMLCanvasElement.
 * @param {any} pdfJsDoc
 * @param {number} pageNumber 1-based page index
 * @param {{ scale?: number, maxWidth?: number, canvas?: HTMLCanvasElement }} opts
 */
export async function renderPageToCanvas(pdfJsDoc, pageNumber, { scale = null, maxWidth = 320, canvas = null } = {}) {
  const page = await pdfJsDoc.getPage(pageNumber);
  const baseViewport = page.getViewport({ scale: 1 });
  const computedScale = scale ?? Math.min(2, maxWidth / Math.max(1, baseViewport.width));
  const viewport = page.getViewport({ scale: computedScale });

  const target = canvas || document.createElement('canvas');
  target.width = Math.max(1, Math.round(viewport.width));
  target.height = Math.max(1, Math.round(viewport.height));

  const ctx = target.getContext('2d', { alpha: false });
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, target.width, target.height);

  await page.render({ canvasContext: ctx, viewport }).promise;
  return { canvas: target, viewport, page };
}

/**
 * Parse human page ranges like "1-3, 5, 7-9" into sorted 1-based unique page numbers.
 * Throws a plain-English error if invalid.
 */
export function parsePageRanges(rangeStr, totalPages) {
  const clean = String(rangeStr || '').trim();
  if (!clean) {
    throw new Error(`Please enter at least one page number between 1 and ${totalPages}.`);
  }
  const pages = [];
  const seen = new Set();
  for (const part of clean.split(',')) {
    const token = part.trim();
    if (!token) continue;
    const match = token.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) {
      throw new Error(`"${token}" doesn't look like a page range. Try something like "1-3, 5".`);
    }
    const start = Number(match[1]);
    const end = match[2] ? Number(match[2]) : start;
    if (start < 1 || end < 1 || start > totalPages || end > totalPages) {
      throw new Error(`Page numbers must stay between 1 and ${totalPages} (got "${token}").`);
    }
    const step = start <= end ? 1 : -1;
    for (let p = start; step > 0 ? p <= end : p >= end; p += step) {
      if (!seen.has(p)) {
        seen.add(p);
        pages.push(p);
      }
    }
  }
  if (!pages.length) {
    throw new Error(`Please enter at least one page number between 1 and ${totalPages}.`);
  }
  return pages;
}

/**
 * Generate a charming, real multi-page PorkFolio sample PDF right in the browser.
 * Used by every tool's "Try with a Sample PDF" button!
 */
export async function createSamplePdf({
  title = 'PorkFolio Barn Handbook',
  pages = 3,
  accentRgb = [0.76, 0.23, 0.17],
  includeForm = false,
  includePii = false,
  filename = 'porkfolio-sample.pdf',
} = {}) {
  const { PDFDocument, StandardFonts, rgb } = await ensurePdfLib();
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setAuthor('Barnaby the Pig — PorkFolio');
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontReg = await doc.embedFont(StandardFonts.Helvetica);

  const [r, g, b] = accentRgb;

  for (let i = 1; i <= pages; i++) {
    const page = doc.addPage([595.28, 841.89]); // A4
    const { width, height } = page.getSize();

    // Warm parchment card header bar
    page.drawRectangle({ x: 36, y: height - 110, width: width - 72, height: 74, color: rgb(r, g, b) });
    page.drawText(title, { x: 54, y: height - 68, size: 22, font: fontBold, color: rgb(1, 1, 1) });
    page.drawText(`Page ${i} of ${pages}  |  100% Local Sample Document`, {
      x: 54,
      y: height - 92,
      size: 11,
      font: fontReg,
      color: rgb(0.99, 0.95, 0.85),
    });

    // Body content
    page.drawText(`Chapter ${i}: Notes from the Offline PDF Barn`, {
      x: 54,
      y: height - 160,
      size: 16,
      font: fontBold,
      color: rgb(0.23, 0.16, 0.12),
    });

    const lines = [
      `This is page ${i} of "${title}", generated right inside your browser.`,
      'PorkFolio never uploads your files to any server — every edit stays in your barn.',
      `Sample Invoice #INV-2026-00${i}  |  Date: 2026-12-27  |  Total: $14${i}.50`,
      'Use this document to test merging, splitting, redacting, signing, or compressing.',
    ];
    lines.forEach((line, idx) => {
      page.drawText(line, {
        x: 54,
        y: height - 196 - idx * 24,
        size: 11.5,
        font: fontReg,
        color: rgb(0.28, 0.2, 0.16),
      });
    });

    // Decorative colored pasture box (great for grayscale/compare/crop tests)
    page.drawRectangle({
      x: 54,
      y: height - 375,
      width: width - 108,
      height: 70,
      color: rgb(0.91, 0.96, 0.91),
      borderColor: rgb(0.23, 0.49, 0.27),
      borderWidth: 2,
    });
    page.drawText(`Barn Stall Box #${i} — Safe, Offline, Non-Destructive PDF Playground`, {
      x: 72,
      y: height - 344,
      size: 12,
      font: fontBold,
      color: rgb(0.16, 0.36, 0.19),
    });

    if (includePii && i === 1) {
      const piiLines = [
        'Synthetic PII Test Details (Fake Data Only):',
        'PAN: ABCDE1234F   |   SSN: 123-45-6789',
        'Email: barnaby.pig@example.com   |   Phone: +91 98765 43210',
        'IFSC: SBIN0001234',
      ];
      piiLines.forEach((line, idx) => {
        page.drawText(line, {
          x: 54,
          y: height - 430 - idx * 22,
          size: 11,
          font: idx === 0 ? fontBold : fontReg,
          color: rgb(0.6, 0.15, 0.11),
        });
      });
    }

    if (includeForm && i === 1) {
      const form = doc.getForm();
      page.drawText('Farmer Name:', { x: 54, y: 260, size: 12, font: fontBold, color: rgb(0.23, 0.16, 0.12) });
      const nameField = form.createTextField('farmer_name');
      nameField.setText('Barnaby Pig');
      nameField.addToPage(page, { x: 155, y: 250, width: 220, height: 24 });

      page.drawText('Keep files offline:', { x: 54, y: 215, size: 12, font: fontBold, color: rgb(0.23, 0.16, 0.12) });
      const checkField = form.createCheckBox('keep_offline');
      checkField.check();
      checkField.addToPage(page, { x: 185, y: 210, width: 20, height: 20 });
    }

    // Footer
    page.drawText(`PorkFolio Sample · Page ${i}`, {
      x: 54,
      y: 36,
      size: 9.5,
      font: fontReg,
      color: rgb(0.55, 0.44, 0.38),
    });
  }

  const bytes = await doc.save();
  const file = new File([bytes], filename, { type: 'application/pdf' });
  return { bytes, file };
}

/**
 * Trigger a reliable browser download from Uint8Array or Blob.
 */
export function downloadBlob(blobOrBytes, filename, mimeType = 'application/pdf') {
  const blob =
    blobOrBytes instanceof Blob ? blobOrBytes : new Blob([blobOrBytes], { type: mimeType });
  if (typeof window !== 'undefined' && typeof window.__porkfolioStudioCapture === 'function') {
    window.__porkfolioStudioCapture(blob, filename, mimeType);
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 15000);
  return blob;
}

/**
 * Bundle multiple output files into a ZIP archive and download it.
 * @param {Array<{ name: string, data: Uint8Array|Blob|string }>} entries
 * @param {string} zipFilename
 */
export async function downloadZip(entries, zipFilename = 'porkfolio-bundle.zip') {
  const JSZip = await ensureJsZip();
  const zip = new JSZip();
  for (const entry of entries) {
    zip.file(entry.name, entry.data);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  return downloadBlob(blob, zipFilename, 'application/zip');
}

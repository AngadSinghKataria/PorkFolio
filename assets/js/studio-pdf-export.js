/**
 * PorkFolio Studio — Pro PDF Canvas Export, Outlines, Structural Edits,
 * Permanent Pixel-Burn Redactions, Preflight Health Audit & Full-Text Search Engine
 *
 * 100% client-side using vendored pdf-lib and pdf.js.
 */

import {
  ensurePdfLib,
  loadPdfLibDocument,
  openPdfJsDocument,
} from './pdf-core.js';

/** Convert CSS hex (#RRGGBB) to pdf-lib rgb(r,g,b) */
function hexToPdfRgb(hex, rgbFn) {
  const clean = String(hex || '#1D1510').replace('#', '').trim();
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  return rgbFn(isNaN(r) ? 0.1 : r, isNaN(g) ? 0.08 : g, isNaN(b) ? 0.06 : b);
}

/** Decode data URL (PNG or JPEG) into Uint8Array + mime */
function decodeDataUrl(dataUrl) {
  const [header, b64] = String(dataUrl || '').split(',');
  const mime = (header.match(/data:([^;]+)/i)?.[1] || 'image/png').toLowerCase();
  const bin = atob(b64 || '');
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return { bytes: out, mime };
}

/** Read document metadata, existing bookmarks (outlines), attachments, and AcroForm fields */
export async function inspectPdfDocument(bytes) {
  const safe = bytes.slice();
  const meta = {
    title: '',
    author: '',
    subject: '',
    keywords: '',
    creator: '',
    producer: '',
    pageCount: 0,
    pageSizes: [],
    formFields: [],
    bookmarks: [],
    attachments: [],
    isEncrypted: false,
  };

  // 1. Inspect via pdf-lib for metadata & AcroForm fields
  try {
    const doc = await loadPdfLibDocument(safe.slice(), { ignoreEncryption: true });
    meta.isEncrypted = Boolean(doc.isEncrypted);
    meta.title = doc.getTitle() || '';
    meta.author = doc.getAuthor() || '';
    meta.subject = doc.getSubject() || '';
    const kw = doc.getKeywords();
    meta.keywords = Array.isArray(kw) ? kw.join(', ') : String(kw || '');
    meta.creator = doc.getCreator() || '';
    meta.producer = doc.getProducer() || '';
    const pages = doc.getPages();
    meta.pageCount = pages.length;
    meta.pageSizes = pages.map((p, idx) => {
      const { width, height } = p.getSize();
      return { page: idx + 1, width: Math.round(width), height: Math.round(height), rotation: p.getRotation().angle || 0 };
    });
    try {
      const form = doc.getForm();
      meta.formFields = form.getFields().map((f) => {
        const name = f.getName();
        const ctor = f.constructor?.name || 'PDFField';
        let type = 'text';
        let value = '';
        let options = [];
        if (ctor.includes('CheckBox')) {
          type = 'checkbox';
          try { value = f.isChecked(); } catch { value = false; }
        } else if (ctor.includes('Dropdown') || ctor.includes('OptionList')) {
          type = 'dropdown';
          try { options = f.getOptions() || []; value = (f.getSelected() || [])[0] || ''; } catch {}
        } else if (ctor.includes('Radio')) {
          type = 'radio';
          try { options = f.getOptions() || []; value = f.getSelected() || ''; } catch {}
        } else {
          type = 'text';
          try { value = f.getText() || ''; } catch { value = ''; }
        }
        return { name, type, value, options };
      });
    } catch {
      // No AcroForm
    }
  } catch {
    // Fallback to pdf.js below
  }

  // 2. Inspect via pdf.js for outlines (bookmarks) and embedded attachments
  let pdfJs = null;
  try {
    pdfJs = await openPdfJsDocument(safe.slice());
    if (!meta.pageCount) meta.pageCount = pdfJs.numPages;

    const rawOutline = await pdfJs.getOutline();
    if (Array.isArray(rawOutline) && rawOutline.length) {
      const flattenOutline = async (items, level = 0) => {
        const result = [];
        for (const item of items) {
          let pageNum = 1;
          try {
            let dest = item.dest;
            if (typeof dest === 'string') dest = await pdfJs.getDestination(dest);
            if (Array.isArray(dest) && dest[0]) {
              const idx = await pdfJs.getPageIndex(dest[0]);
              pageNum = idx + 1;
            }
          } catch {
            pageNum = 1;
          }
          result.push({
            id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            title: item.title || `Page ${pageNum}`,
            page: Math.max(1, Math.min(pdfJs.numPages, pageNum)),
            level,
          });
          if (item.items?.length) {
            result.push(...(await flattenOutline(item.items, level + 1)));
          }
        }
        return result;
      };
      meta.bookmarks = await flattenOutline(rawOutline);
    }

    const rawAtt = await pdfJs.getAttachments();
    if (rawAtt && typeof rawAtt === 'object') {
      meta.attachments = Object.entries(rawAtt).map(([name, info]) => ({
        id: `att-${Math.random().toString(36).slice(2, 7)}`,
        name: info?.filename || name,
        bytes: info?.content ? new Uint8Array(info.content) : new Uint8Array(0),
        mimeType: 'application/octet-stream',
        existing: true,
      }));
    }
  } catch {
    // Ignore outline/attachment read failures
  } finally {
    if (pdfJs) {
      try { await pdfJs.destroy(); } catch {}
    }
  }

  return meta;
}

/**
 * Client-side Acrobat-style Preflight Document Health Audit
 */
export function runDocumentPreflight(docState) {
  const checks = [];
  const bytes = docState.bytes;
  const sizeMb = bytes.byteLength / (1024 * 1024);

  // 1. File size
  if (sizeMb > 10) {
    checks.push({ status: 'warn', title: 'Large File Size', detail: `${sizeMb.toFixed(2)} MB — consider running Compress PDF in Pipeline for web/email sharing.` });
  } else {
    checks.push({ status: 'pass', title: 'File Size Healthy', detail: `${(bytes.byteLength / 1024).toFixed(1)} KB across ${docState.pageCount} page(s).` });
  }

  // 2. Page-size consistency
  const sizes = docState.pageSizes || [];
  const uniqueSizes = new Set(sizes.map((s) => `${Math.round(s.width / 4) * 4}x${Math.round(s.height / 4) * 4}`));
  if (uniqueSizes.size > 1) {
    checks.push({ status: 'warn', title: 'Mixed Page Dimensions', detail: `${uniqueSizes.size} different page sizes detected. Use Resize PDF in Pipeline to standardize.` });
  } else if (sizes.length) {
    checks.push({ status: 'pass', title: 'Consistent Page Dimensions', detail: `All ${sizes.length} page(s) match (${sizes[0].width} × ${sizes[0].height} pt).` });
  }

  // 3. Metadata PII / Author exposure
  const meta = docState.metadata || {};
  const exposed = [meta.author && 'Author', meta.creator && 'Creator', meta.producer && 'Producer'].filter(Boolean);
  if (exposed.length) {
    checks.push({ status: 'warn', title: 'Metadata Fields Present', detail: `Contains ${exposed.join(', ')} — scrub metadata if sharing anonymously.`, action: 'scrub-meta' });
  } else {
    checks.push({ status: 'pass', title: 'Clean Metadata', detail: 'No identifying Author/Creator metadata found.' });
  }

  // 4. Unapplied redaction marks
  const pendingRedacts = (docState.annotations || []).filter((a) => a.type === 'redact');
  if (pendingRedacts.length > 0) {
    checks.push({
      status: 'error',
      title: `${pendingRedacts.length} Unapplied Redaction Mark(s)`,
      detail: 'Redaction boxes are marked on canvas but not yet pixel-burned. Apply Redactions before sharing!',
      action: 'apply-redactions',
    });
  } else {
    checks.push({ status: 'pass', title: 'No Unapplied Redactions', detail: 'Zero pending redaction boxes.' });
  }

  // 5. Encryption status
  if (docState.isEncrypted) {
    checks.push({ status: 'warn', title: 'Encrypted PDF', detail: 'Document carries encryption flags.' });
  } else {
    checks.push({ status: 'pass', title: 'Unencrypted / Ready to Edit', detail: 'Lock with AES-256 Protect when finalizing.' });
  }

  // 6. Bookmarks & Forms summary
  const bmCount = (docState.bookmarks || []).length;
  const formCount = (docState.formFields || []).length + (docState.annotations || []).filter((a) => a.type === 'form-field').length;
  checks.push({
    status: 'pass',
    title: 'Structure & Interactivity',
    detail: `${bmCount} bookmark(s) · ${formCount} form field(s) · ${(docState.attachments || []).length} attachment(s).`,
  });

  return checks;
}

/**
 * Extract full-text search items with normalized page coordinates (0..1 top-left)
 */
export async function buildSearchIndex(pdfJsDoc) {
  const pages = [];
  for (let p = 1; p <= pdfJsDoc.numPages; p++) {
    const page = await pdfJsDoc.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const items = [];
    for (const item of tc.items) {
      const str = item.str || '';
      if (!str) continue;
      const tx = item.transform;
      const x = tx[4];
      const h = Math.max(9, Math.hypot(tx[2], tx[3]) || item.height || 11);
      const yTop = vp.height - tx[5] - h * 0.85;
      const w = Math.max(8, item.width || str.length * (h * 0.52));
      items.push({
        str,
        xNorm: Math.max(0, x / vp.width),
        yNorm: Math.max(0, yTop / vp.height),
        wNorm: Math.min(1, w / vp.width),
        hNorm: Math.min(1, (h * 1.18) / vp.height),
      });
    }
    pages.push({ page: p, items });
  }
  return pages;
}

/**
 * Search indexed pages and return exact match rectangles in normalized coords
 */
export function findTextMatches(searchIndex, query, { caseSensitive = false } = {}) {
  const q = String(query || '').trim();
  if (!q || !searchIndex?.length) return [];
  const needle = caseSensitive ? q : q.toLowerCase();
  const matches = [];

  for (const pObj of searchIndex) {
    for (const item of pObj.items) {
      const hay = caseSensitive ? item.str : item.str.toLowerCase();
      let idx = hay.indexOf(needle);
      while (idx !== -1) {
        const len = Math.max(1, item.str.length);
        const startRatio = idx / len;
        const widthRatio = q.length / len;
        matches.push({
          page: pObj.page,
          text: item.str.slice(idx, idx + q.length),
          xNorm: item.xNorm + item.wNorm * startRatio,
          yNorm: item.yNorm,
          wNorm: Math.max(0.012, item.wNorm * widthRatio),
          hNorm: item.hNorm,
        });
        idx = hay.indexOf(needle, idx + needle.length);
      }
    }
  }
  return matches;
}

/**
 * Write real PDF `/Outlines` (Bookmarks) dictionary into a pdf-lib PDFDocument
 */
function writePdfOutlines(pdfDoc, bookmarks, { PDFName, PDFHexString, PDFNumber }) {
  const valid = (bookmarks || []).filter((b) => b.title && b.page >= 1 && b.page <= pdfDoc.getPageCount());
  if (!valid.length) {
    try { pdfDoc.catalog.delete(PDFName.of('Outlines')); } catch {}
    return;
  }

  const ctx = pdfDoc.context;
  const pages = pdfDoc.getPages();
  const outlinesRef = ctx.nextRef();
  const itemRefs = valid.map(() => ctx.nextRef());

  valid.forEach((bm, i) => {
    const pageRef = pages[bm.page - 1].ref;
    const destArray = ctx.obj([pageRef, PDFName.of('Fit')]);
    const dictMap = {
      Title: PDFHexString.fromText(String(bm.title)),
      Parent: outlinesRef,
      Dest: destArray,
    };
    if (i > 0) dictMap.Prev = itemRefs[i - 1];
    if (i < valid.length - 1) dictMap.Next = itemRefs[i + 1];
    ctx.assign(itemRefs[i], ctx.obj(dictMap));
  });

  const outlinesDict = ctx.obj({
    Type: PDFName.of('Outlines'),
    First: itemRefs[0],
    Last: itemRefs[itemRefs.length - 1],
    Count: PDFNumber.of(valid.length),
  });
  ctx.assign(outlinesRef, outlinesDict);
  pdfDoc.catalog.set(PDFName.of('Outlines'), outlinesRef);
}

/**
 * Permanently pixel-burn all marked `redact` boxes on affected pages at high DPI
 * so underlying text/vectors are genuinely destroyed, preserving vector pages elsewhere.
 */
export async function applyPermanentRedactionsToBytes(bytes, redactionAnns, dpi = 180) {
  if (!redactionAnns?.length) return bytes.slice();
  const { PDFDocument } = await ensurePdfLib();
  const byPage = new Map();
  for (const r of redactionAnns) {
    const arr = byPage.get(r.page) || [];
    arr.push(r);
    byPage.set(r.page, arr);
  }

  const srcDoc = await loadPdfLibDocument(bytes.slice());
  const pdfJsDoc = await openPdfJsDocument(bytes.slice());
  const outDoc = await PDFDocument.create();
  const scale = Math.max(1.25, Math.min(3.2, dpi / 72));

  try {
    for (let pNum = 1; pNum <= pdfJsDoc.numPages; pNum++) {
      const boxes = byPage.get(pNum);
      if (!boxes?.length) {
        const [copied] = await outDoc.copyPages(srcDoc, [pNum - 1]);
        outDoc.addPage(copied);
        continue;
      }

      const page = await pdfJsDoc.getPage(pNum);
      const baseVp = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(vp.width));
      canvas.height = Math.max(1, Math.round(vp.height));
      const ctx = canvas.getContext('2d', { alpha: false });
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;

      // Burn opaque redaction bars directly into pixels
      for (const box of boxes) {
        const bx = box.x * canvas.width;
        const by = box.y * canvas.height;
        const bw = box.w * canvas.width;
        const bh = box.h * canvas.height;
        ctx.fillStyle = box.color || '#000000';
        ctx.fillRect(bx, by, bw, bh);
        if (box.overlayText) {
          ctx.fillStyle = '#FFFFFF';
          ctx.font = `bold ${Math.max(11, Math.min(20, Math.round(bh * 0.45)))}px Courier, monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(box.overlayText, bx + bw / 2, by + bh / 2);
        }
      }

      const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
      const { bytes: jpgBytes } = decodeDataUrl(dataUrl);
      const embedded = await outDoc.embedJpg(jpgBytes);
      const outPage = outDoc.addPage([baseVp.width, baseVp.height]);
      outPage.drawImage(embedded, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
    }
  } finally {
    await pdfJsDoc.destroy();
  }

  return outDoc.save({ useObjectStreams: true });
}

/**
 * Commit all Studio canvas edits, AcroForm values, new form fields, links,
 * metadata, bookmarks (/Outlines), and attachments into clean PDF bytes.
 */
export async function exportStudioDocument(docState, { flattenForms = false } = {}) {
  const lib = await ensurePdfLib();
  const { PDFDocument, StandardFonts, rgb, degrees, PDFName, PDFString, PDFHexString, PDFNumber } = lib;

  const doc = await loadPdfLibDocument(docState.bytes.slice());
  const fonts = {
    Helvetica: await doc.embedFont(StandardFonts.Helvetica),
    HelveticaBold: await doc.embedFont(StandardFonts.HelveticaBold),
    Times: await doc.embedFont(StandardFonts.TimesRoman),
    TimesBold: await doc.embedFont(StandardFonts.TimesRomanBold),
    Courier: await doc.embedFont(StandardFonts.Courier),
    CourierBold: await doc.embedFont(StandardFonts.CourierBold),
  };

  const pickFont = (family = 'Helvetica', bold = false) => {
    const key = `${family === 'Times' ? 'Times' : family === 'Courier' ? 'Courier' : 'Helvetica'}${bold ? 'Bold' : ''}`;
    return fonts[key] || fonts.Helvetica;
  };

  // 1. Metadata
  if (docState.metadata) {
    doc.setTitle(docState.metadata.title || '');
    doc.setAuthor(docState.metadata.author || '');
    doc.setSubject(docState.metadata.subject || '');
    const kws = String(docState.metadata.keywords || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    doc.setKeywords(kws);
    if (docState.metadata.creator !== undefined) doc.setCreator(docState.metadata.creator || '');
  }

  // 2. Existing AcroForm values edited inline
  if (docState.formValues && Object.keys(docState.formValues).length) {
    try {
      const form = doc.getForm();
      for (const [name, val] of Object.entries(docState.formValues)) {
        try {
          const field = form.getField(name);
          const ctor = field.constructor?.name || '';
          if (ctor.includes('CheckBox')) {
            if (val) field.check(); else field.uncheck();
          } else if (ctor.includes('Dropdown') || ctor.includes('OptionList') || ctor.includes('Radio')) {
            if (val) field.select(String(val));
          } else {
            field.setText(String(val ?? ''));
          }
        } catch {
          // Field mismatch — skip safely
        }
      }
    } catch {
      // No existing form
    }
  }

  const pages = doc.getPages();
  const form = doc.getForm();

  // 3. Draw every canvas annotation onto its target page
  for (const ann of docState.annotations || []) {
    const pageIdx = (ann.page || 1) - 1;
    if (pageIdx < 0 || pageIdx >= pages.length) continue;
    const page = pages[pageIdx];
    const { width: pw, height: ph } = page.getSize();
    const x = (ann.x || 0) * pw;
    const w = (ann.w || 0.1) * pw;
    const h = (ann.h || 0.04) * ph;
    const yPdf = ph - (ann.y || 0) * ph - h;
    const color = hexToPdfRgb(ann.color || '#1D1510', rgb);
    const fillColor = ann.fillColor ? hexToPdfRgb(ann.fillColor, rgb) : null;
    const opacity = ann.opacity !== undefined ? Math.max(0.05, Math.min(1, Number(ann.opacity))) : 1;

    switch (ann.type) {
      case 'text': {
        const font = pickFont(ann.fontFamily, ann.bold);
        const fontSize = Math.max(7, Math.min(72, Number(ann.fontSize || 14)));
        if (ann.fillColor && ann.fillColor !== 'transparent') {
          page.drawRectangle({ x: x - 2, y: yPdf - 2, width: w + 4, height: h + 4, color: fillColor, opacity: 0.92 });
        }
        const lines = String(ann.text || '').split('\n');
        lines.forEach((line, idx) => {
          const ly = ph - (ann.y || 0) * ph - fontSize * (idx * 1.25 + 1);
          if (ly > 4) {
            page.drawText(line, { x: x + 2, y: ly, size: fontSize, font, color, opacity });
          }
        });
        break;
      }

      case 'highlight': {
        page.drawRectangle({ x, y: yPdf, width: w, height: h, color, opacity: Math.min(0.48, opacity) });
        break;
      }

      case 'underline': {
        page.drawLine({
          start: { x, y: yPdf + 2 },
          end: { x: x + w, y: yPdf + 2 },
          thickness: Math.max(1.5, Number(ann.strokeWidth || 2)),
          color,
          opacity,
        });
        break;
      }

      case 'strike': {
        page.drawLine({
          start: { x, y: yPdf + h / 2 },
          end: { x: x + w, y: yPdf + h / 2 },
          thickness: Math.max(1.5, Number(ann.strokeWidth || 2)),
          color,
          opacity,
        });
        break;
      }

      case 'note': {
        const noteBg = hexToPdfRgb('#F2D479', rgb);
        const ink = hexToPdfRgb('#1D1510', rgb);
        const sz = 18;
        const ny = ph - (ann.y || 0) * ph - sz;
        page.drawRectangle({ x, y: ny, width: sz, height: sz, color: noteBg, borderColor: ink, borderWidth: 1.4 });
        page.drawText('N', { x: x + 5, y: ny + 4, size: 10, font: fonts.HelveticaBold, color: ink });
        // Also attach standard PDF /Text annotation popup so Acrobat/Preview show the comment text!
        try {
          const annotDict = doc.context.obj({
            Type: PDFName.of('Annot'),
            Subtype: PDFName.of('Text'),
            Rect: [x, ny, x + sz, ny + sz],
            Contents: PDFHexString.fromText(`${ann.author || 'Reviewer'}: ${ann.text || ''}`),
            T: PDFHexString.fromText(ann.author || 'PorkFolio Studio'),
            C: [0.95, 0.83, 0.47],
            Name: PDFName.of('Comment'),
          });
          const annotRef = doc.context.register(annotDict);
          const existingAnnots = page.node.Annots();
          if (existingAnnots) existingAnnots.push(annotRef);
          else page.node.set(PDFName.of('Annots'), doc.context.obj([annotRef]));
        } catch {}
        break;
      }

      case 'ink':
      case 'marker': {
        const pts = ann.points || [];
        const thickness = Number(ann.strokeWidth || (ann.type === 'marker' ? 10 : 2.5));
        const op = ann.type === 'marker' ? Math.min(0.4, opacity) : opacity;
        for (let i = 1; i < pts.length; i++) {
          page.drawLine({
            start: { x: pts[i - 1].x * pw, y: ph - pts[i - 1].y * ph },
            end: { x: pts[i].x * pw, y: ph - pts[i].y * ph },
            thickness,
            color,
            opacity: op,
          });
        }
        break;
      }

      case 'rect': {
        page.drawRectangle({
          x,
          y: yPdf,
          width: w,
          height: h,
          borderColor: color,
          borderWidth: Number(ann.strokeWidth || 2),
          color: fillColor || undefined,
          opacity: fillColor ? opacity * 0.25 : undefined,
          borderOpacity: opacity,
        });
        break;
      }

      case 'ellipse': {
        page.drawEllipse({
          x: x + w / 2,
          y: yPdf + h / 2,
          xScale: Math.max(2, w / 2),
          yScale: Math.max(2, h / 2),
          borderColor: color,
          borderWidth: Number(ann.strokeWidth || 2),
          color: fillColor || undefined,
          opacity: fillColor ? opacity * 0.25 : undefined,
          borderOpacity: opacity,
        });
        break;
      }

      case 'line':
      case 'arrow': {
        const sx = (ann.x1 ?? ann.x) * pw;
        const sy = ph - (ann.y1 ?? ann.y) * ph;
        const ex = (ann.x2 ?? (ann.x + ann.w)) * pw;
        const ey = ph - (ann.y2 ?? (ann.y + ann.h)) * ph;
        const sw = Number(ann.strokeWidth || 2.2);
        page.drawLine({ start: { x: sx, y: sy }, end: { x: ex, y: ey }, thickness: sw, color, opacity });
        if (ann.type === 'arrow') {
          const ang = Math.atan2(ey - sy, ex - sx);
          const head = Math.max(8, sw * 4);
          page.drawLine({
            start: { x: ex, y: ey },
            end: { x: ex - head * Math.cos(ang - 0.5), y: ey - head * Math.sin(ang - 0.5) },
            thickness: sw,
            color,
            opacity,
          });
          page.drawLine({
            start: { x: ex, y: ey },
            end: { x: ex - head * Math.cos(ang + 0.5), y: ey - head * Math.sin(ang + 0.5) },
            thickness: sw,
            color,
            opacity,
          });
        }
        break;
      }

      case 'callout': {
        const bg = hexToPdfRgb('#FBF6EA', rgb);
        page.drawRectangle({ x, y: yPdf, width: w, height: h, color: bg, borderColor: color, borderWidth: 1.8 });
        page.drawLine({ start: { x: x + 10, y: yPdf }, end: { x: x - 12, y: yPdf - 14 }, thickness: 1.8, color });
        const font = fonts.HelveticaBold;
        const sz = Math.max(9, Math.min(18, Number(ann.fontSize || 11)));
        page.drawText(String(ann.text || 'Callout note'), { x: x + 6, y: yPdf + h - sz - 6, size: sz, font, color });
        break;
      }

      case 'stamp': {
        const sColor = hexToPdfRgb(ann.color || '#9E2B1C', rgb);
        const label = String(ann.text || 'APPROVED').toUpperCase();
        const sub = ann.subtext || '';
        const rot = Number(ann.rotation || -8);
        page.drawRectangle({
          x,
          y: yPdf,
          width: w,
          height: h,
          borderColor: sColor,
          borderWidth: 2.6,
          color: hexToPdfRgb('#FBF6EA', rgb),
          opacity: 0.78,
          borderOpacity: Math.min(1, opacity),
          rotate: degrees(rot),
        });
        const sz = Math.max(10, Math.min(26, h * 0.44));
        page.drawText(label, {
          x: x + 10,
          y: yPdf + (sub ? h * 0.42 : h * 0.3),
          size: sz,
          font: fonts.CourierBold,
          color: sColor,
          opacity,
          rotate: degrees(rot),
        });
        if (sub) {
          page.drawText(sub, {
            x: x + 10,
            y: yPdf + h * 0.14,
            size: Math.max(7, sz * 0.45),
            font: fonts.Courier,
            color: sColor,
            opacity,
            rotate: degrees(rot),
          });
        }
        break;
      }

      case 'image':
      case 'signature': {
        if (!ann.dataUrl) break;
        const { bytes: imgBytes, mime } = decodeDataUrl(ann.dataUrl);
        const embedded = mime.includes('jpeg') || mime.includes('jpg')
          ? await doc.embedJpg(imgBytes)
          : await doc.embedPng(imgBytes);
        page.drawImage(embedded, { x, y: yPdf, width: w, height: h, opacity });
        break;
      }

      case 'redact': {
        // Fallback if user exports without running Apply Redactions first: draw black box
        page.drawRectangle({ x, y: yPdf, width: w, height: h, color: hexToPdfRgb(ann.color || '#000000', rgb) });
        break;
      }

      case 'form-field': {
        const fieldName = (ann.fieldName || `field_${ann.id}`).replace(/[^\w.-]/g, '_');
        try {
          if (ann.fieldType === 'checkbox') {
            const cb = form.createCheckBox(fieldName);
            cb.addToPage(page, { x, y: yPdf, width: Math.min(w, h, 24), height: Math.min(w, h, 24) });
            if (ann.checked) cb.check();
          } else if (ann.fieldType === 'dropdown') {
            const dd = form.createDropdown(fieldName);
            const opts = String(ann.options || 'Option A, Option B, Option C').split(',').map((s) => s.trim()).filter(Boolean);
            dd.addOptions(opts.length ? opts : ['Option A']);
            dd.addToPage(page, { x, y: yPdf, width: w, height: h });
          } else {
            const tf = form.createTextField(fieldName);
            tf.setText(String(ann.defaultValue || (ann.fieldType === 'signature' ? 'Sign here' : '')));
            tf.addToPage(page, { x, y: yPdf, width: w, height: h });
          }
        } catch {
          // Duplicate field name fallback
          page.drawRectangle({ x, y: yPdf, width: w, height: h, borderColor: rgb(0.24, 0.36, 0.23), borderWidth: 1.2 });
        }
        break;
      }

      case 'link': {
        try {
          const isInternal = ann.linkMode === 'page';
          const actionOrDest = isInternal
            ? {
                Dest: doc.context.obj([
                  pages[Math.max(0, Math.min(pages.length - 1, Number(ann.targetPage || 1) - 1))].ref,
                  PDFName.of('Fit'),
                ]),
              }
            : {
                A: doc.context.obj({
                  Type: PDFName.of('Action'),
                  S: PDFName.of('URI'),
                  URI: PDFString.of(String(ann.url || 'https://angadsinghkataria.github.io/PorkFolio/')),
                }),
              };

          const linkAnnot = doc.context.obj({
            Type: PDFName.of('Annot'),
            Subtype: PDFName.of('Link'),
            Rect: [x, yPdf, x + w, yPdf + h],
            Border: [0, 0, 1],
            C: [0.16, 0.36, 0.62],
            ...actionOrDest,
          });
          const linkRef = doc.context.register(linkAnnot);
          const existingAnnots = page.node.Annots();
          if (existingAnnots) existingAnnots.push(linkRef);
          else page.node.set(PDFName.of('Annots'), doc.context.obj([linkRef]));
        } catch {}
        break;
      }

      default:
        break;
    }
  }

  // 4. Optional Form Flatten
  if (flattenForms) {
    try { form.flatten(); } catch {}
  }

  // 5. Real PDF Bookmarks (/Outlines)
  writePdfOutlines(doc, docState.bookmarks || [], { PDFName, PDFHexString, PDFNumber });

  // 6. Newly added File Attachments
  for (const att of docState.attachments || []) {
    if (att.existing || !att.bytes?.byteLength) continue;
    try {
      await doc.attach(att.bytes, att.name, {
        mimeType: att.mimeType || 'application/octet-stream',
        description: 'Attached in PorkFolio Studio',
      });
    } catch {}
  }

  return doc.save({ useObjectStreams: true });
}

// ---- Structural Page Operations (Thumbnails Rail) ----

export async function reorderPdfPages(bytes, newOrderOneBased) {
  const { PDFDocument } = await ensurePdfLib();
  const src = await loadPdfLibDocument(bytes.slice());
  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, newOrderOneBased.map((p) => p - 1));
  copied.forEach((p) => out.addPage(p));
  return out.save();
}

export async function rotatePdfPages(bytes, pageNumbers, deltaDeg) {
  const { degrees } = await ensurePdfLib();
  const doc = await loadPdfLibDocument(bytes.slice());
  for (const pNum of pageNumbers) {
    const page = doc.getPage(pNum - 1);
    const cur = page.getRotation().angle || 0;
    page.setRotation(degrees((cur + deltaDeg + 360) % 360));
  }
  return doc.save();
}

export async function duplicatePdfPages(bytes, pageNumbers) {
  const { PDFDocument } = await ensurePdfLib();
  const src = await loadPdfLibDocument(bytes.slice());
  const out = await PDFDocument.create();
  const set = new Set(pageNumbers);
  const indices = [];
  for (let i = 0; i < src.getPageCount(); i++) {
    indices.push(i);
    if (set.has(i + 1)) indices.push(i);
  }
  const copied = await out.copyPages(src, indices);
  copied.forEach((p) => out.addPage(p));
  return out.save();
}

export async function deletePdfPages(bytes, pageNumbers) {
  const { PDFDocument } = await ensurePdfLib();
  const src = await loadPdfLibDocument(bytes.slice());
  const total = src.getPageCount();
  const delSet = new Set(pageNumbers);
  const keep = [];
  for (let i = 0; i < total; i++) {
    if (!delSet.has(i + 1)) keep.push(i);
  }
  if (!keep.length) throw new Error('Cannot delete every page in a PDF — at least 1 page must remain.');
  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, keep);
  copied.forEach((p) => out.addPage(p));
  return out.save();
}

export async function insertBlankPageAt(bytes, afterPageOneBased) {
  const doc = await loadPdfLibDocument(bytes.slice());
  const refPage = doc.getPage(Math.max(0, Math.min(doc.getPageCount() - 1, afterPageOneBased - 1)));
  const { width, height } = refPage.getSize();
  doc.insertPage(Math.min(doc.getPageCount(), afterPageOneBased), [width, height]);
  return doc.save();
}

export async function extractPdfPagesBytes(bytes, pageNumbers) {
  const { PDFDocument } = await ensurePdfLib();
  const src = await loadPdfLibDocument(bytes.slice());
  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, pageNumbers.map((p) => p - 1));
  copied.forEach((p) => out.addPage(p));
  return out.save();
}

export async function insertPagesFromPdf(baseBytes, insertBytes, afterPageOneBased) {
  const { PDFDocument } = await ensurePdfLib();
  const baseDoc = await loadPdfLibDocument(baseBytes.slice());
  const addDoc = await loadPdfLibDocument(insertBytes.slice());
  const out = await PDFDocument.create();
  const splitIdx = Math.max(0, Math.min(baseDoc.getPageCount(), afterPageOneBased));

  if (splitIdx > 0) {
    const before = await out.copyPages(baseDoc, Array.from({ length: splitIdx }, (_, i) => i));
    before.forEach((p) => out.addPage(p));
  }
  const inserted = await out.copyPages(addDoc, addDoc.getPageIndices());
  inserted.forEach((p) => out.addPage(p));
  if (splitIdx < baseDoc.getPageCount()) {
    const after = await out.copyPages(baseDoc, Array.from({ length: baseDoc.getPageCount() - splitIdx }, (_, i) => splitIdx + i));
    after.forEach((p) => out.addPage(p));
  }
  return out.save();
}

export async function cropPdfPagesByNormBox(bytes, boxNorm, targetPageNumbers) {
  const doc = await loadPdfLibDocument(bytes.slice());
  for (const pNum of targetPageNumbers) {
    const page = doc.getPage(pNum - 1);
    const { width: pw, height: ph } = page.getSize();
    const x = Math.max(0, Math.min(pw - 36, boxNorm.x * pw));
    const w = Math.max(36, Math.min(pw - x, boxNorm.w * pw));
    const h = Math.max(36, Math.min(ph, boxNorm.h * ph));
    const y = Math.max(0, ph - (boxNorm.y + boxNorm.h) * ph);
    page.setCropBox(x, y, w, h);
    page.setMediaBox(x, y, w, h);
  }
  return doc.save();
}

export async function createBlankPdfBytes(title = 'Untitled Document') {
  const { PDFDocument } = await ensurePdfLib();
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.addPage([595.28, 841.89]); // A4
  return doc.save();
}

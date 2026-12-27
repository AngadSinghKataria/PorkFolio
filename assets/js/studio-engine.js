/**
 * PorkFolio Studio — Safe Multi-Tool Pipeline Engine & Preflight Validator
 *
 * Executes batch-capable PDF operations purely client-side on cloned immutable
 * Uint8Array buffers with strict safety ordering checks and automatic recovery.
 */

import {
  ensurePdfLib,
  ensureJsZip,
  ensureQrCode,
  loadPdfLibDocument,
  openPdfJsDocument,
  renderPageToCanvas,
  parsePageRanges,
  runQpdf,
} from './pdf-core.js';

/**
 * Pipeline catalog: defines which of the 42 tools support direct automated
 * sequential execution inside the Studio Pipeline, their safe stage rank,
 * and configurable inline parameters. All 42 tools ALSO work in live Multi-Pane mode!
 */
export const PIPELINE_STEPS = {
  'repair-pdf': {
    rank: 10,
    category: 'prep',
    supportsSeparateOutput: true,
    outputSuffix: 'repaired',
    label: 'Repair Corrupted PDF (WASM)',
    defaults: { createSeparatePdf: false },
    fields: [],
  },
  'unlock-pdf': {
    rank: 15,
    category: 'prep',
    supportsSeparateOutput: true,
    outputSuffix: 'unlocked',
    label: 'Unlock Password PDF (WASM)',
    defaults: { password: '', createSeparatePdf: false },
    fields: [{ key: 'password', label: 'Current Password', type: 'password', placeholder: 'Known PDF password' }],
  },
  'merge-pdf': {
    rank: 20,
    category: 'structure',
    requiresMulti: true,
    supportsSeparateOutput: true,
    outputSuffix: 'merged',
    label: 'Merge All Vault PDFs',
    defaults: { createSeparatePdf: false },
    fields: [],
  },
  'extract-pages': {
    rank: 24,
    category: 'structure',
    supportsSeparateOutput: true,
    outputSuffix: 'extracted',
    label: 'Extract Page Range',
    defaults: { range: '1-2', createSeparatePdf: false },
    fields: [{ key: 'range', label: 'Pages to keep', type: 'text', placeholder: 'e.g. 1-2, 4' }],
  },
  'split-pdf': {
    rank: 25,
    category: 'structure',
    supportsSeparateOutput: true,
    outputSuffix: 'split',
    label: 'Split First Range + ZIP All',
    defaults: { range: '1-2', createSeparatePdf: false },
    fields: [{ key: 'range', label: 'Primary range', type: 'text', placeholder: 'e.g. 1-2' }],
  },
  'rotate-pdf': {
    rank: 28,
    category: 'structure',
    supportsSeparateOutput: true,
    outputSuffix: 'rotated',
    label: 'Rotate Pages',
    defaults: { angle: '90', range: '', createSeparatePdf: false },
    fields: [
      {
        key: 'angle',
        label: 'Rotation',
        type: 'select',
        options: [
          { value: '90', label: '90° Clockwise' },
          { value: '180', label: '180° Upside-Down' },
          { value: '270', label: '270° Counter-Clockwise' },
        ],
      },
      { key: 'range', label: 'Pages (blank = all)', type: 'text', placeholder: 'All pages' },
    ],
  },
  'pii-auto-redact': {
    rank: 32,
    category: 'text-edit',
    needsTextLayer: true,
    destructiveRaster: true,
    supportsSeparateOutput: true,
    outputSuffix: 'redacted',
    label: 'PII Auto-Redact (Aadhaar/PAN/SSN/Email)',
    defaults: { dpi: '180', createSeparatePdf: false },
    fields: [
      {
        key: 'dpi',
        label: 'Burn-in Sharpness',
        type: 'select',
        options: [
          { value: '150', label: '150 DPI (Fast)' },
          { value: '180', label: '180 DPI (Crisp)' },
          { value: '220', label: '220 DPI (Print)' },
        ],
      },
    ],
  },
  'find-replace-pdf': {
    rank: 34,
    category: 'text-edit',
    needsTextLayer: true,
    label: 'Find & Replace Text (Cover-Overlay)',
    defaults: { find: 'Sample', replace: 'Approved' },
    fields: [
      { key: 'find', label: 'Find text', type: 'text', placeholder: 'Exact text to cover' },
      { key: 'replace', label: 'Replace with', type: 'text', placeholder: 'Replacement text' },
    ],
  },
  'crop-pdf': {
    rank: 40,
    category: 'geometry',
    supportsSeparateOutput: true,
    outputSuffix: 'cropped',
    label: 'Crop Page Margins',
    defaults: { marginPt: '24', createSeparatePdf: false },
    fields: [{ key: 'marginPt', label: 'Trim all margins (pt)', type: 'number', min: 0, max: 180 }],
  },
  'resize-pdf': {
    rank: 42,
    category: 'geometry',
    supportsSeparateOutput: true,
    outputSuffix: 'resized',
    label: 'Resize Paper Dimensions',
    defaults: { paper: 'A4', createSeparatePdf: false },
    fields: [
      {
        key: 'paper',
        label: 'Target Paper',
        type: 'select',
        options: [
          { value: 'A4', label: 'A4 (210 × 297 mm)' },
          { value: 'LETTER', label: 'US Letter (8.5 × 11 in)' },
          { value: 'LEGAL', label: 'US Legal (8.5 × 14 in)' },
          { value: 'A5', label: 'A5 (148 × 210 mm)' },
        ],
      },
    ],
  },
  'watermark-pdf': {
    rank: 44,
    category: 'stamp',
    label: 'Add Diagonal Watermark',
    defaults: { text: 'CONFIDENTIAL', opacity: '0.22' },
    fields: [
      { key: 'text', label: 'Watermark text', type: 'text', placeholder: 'CONFIDENTIAL' },
      {
        key: 'opacity',
        label: 'Opacity',
        type: 'select',
        options: [
          { value: '0.15', label: 'Light (15%)' },
          { value: '0.22', label: 'Medium (22%)' },
          { value: '0.38', label: 'Bold (38%)' },
        ],
      },
    ],
  },
  'headers-footers-pdf': {
    rank: 45,
    category: 'stamp',
    label: 'Add Header & Footer',
    defaults: { header: 'PorkFolio Studio', footer: 'Page {page} of {total}' },
    fields: [
      { key: 'header', label: 'Top header', type: 'text', placeholder: 'Document Header' },
      { key: 'footer', label: 'Bottom footer', type: 'text', placeholder: 'Page {page} of {total}' },
    ],
  },
  'page-numbers-pdf': {
    rank: 46,
    category: 'stamp',
    label: 'Add Page Numbers',
    defaults: { position: 'bottom-right', format: 'Page {page} of {total}' },
    fields: [
      {
        key: 'position',
        label: 'Corner',
        type: 'select',
        options: [
          { value: 'bottom-right', label: 'Bottom Right' },
          { value: 'bottom-center', label: 'Bottom Center' },
          { value: 'top-right', label: 'Top Right' },
        ],
      },
      { key: 'format', label: 'Template', type: 'text', placeholder: 'Page {page} of {total}' },
    ],
  },
  'bates-numbering-pdf': {
    rank: 47,
    category: 'stamp',
    label: 'Add Bates Numbering',
    defaults: { prefix: 'BARN-', start: '1', digits: '5' },
    fields: [
      { key: 'prefix', label: 'Prefix', type: 'text', placeholder: 'BARN-' },
      { key: 'start', label: 'Start #', type: 'number', min: 1, max: 999999 },
    ],
  },
  'qr-embed-pdf': {
    rank: 48,
    category: 'stamp',
    label: 'Embed Static QR Code',
    defaults: { data: 'https://angadsinghkataria.github.io/PorkFolio/', size: '72' },
    fields: [
      { key: 'data', label: 'QR URL / Text', type: 'text', placeholder: 'https://...' },
      { key: 'size', label: 'QR size (pt)', type: 'number', min: 40, max: 160 },
    ],
  },
  'flatten-pdf': {
    rank: 50,
    category: 'finalize',
    destructiveRaster: true,
    supportsSeparateOutput: true,
    outputSuffix: 'flattened',
    label: 'Flatten Forms & Layers',
    defaults: { mode: 'acroform', createSeparatePdf: false },
    fields: [
      {
        key: 'mode',
        label: 'Mode',
        type: 'select',
        options: [
          { value: 'acroform', label: 'Lock AcroForm Fields (Vector)' },
          { value: 'visual', label: 'Full Visual Raster Flatten (150 DPI)' },
        ],
      },
    ],
  },
  'grayscale-pdf': {
    rank: 52,
    category: 'finalize',
    destructiveRaster: true,
    supportsSeparateOutput: true,
    outputSuffix: 'grayscale',
    label: 'Convert to Grayscale',
    defaults: { dpi: '150', createSeparatePdf: false },
    fields: [
      {
        key: 'dpi',
        label: 'Sharpness',
        type: 'select',
        options: [
          { value: '120', label: '120 DPI (Compact)' },
          { value: '150', label: '150 DPI (Balanced)' },
          { value: '200', label: '200 DPI (Crisp)' },
        ],
      },
    ],
  },
  'scan-glare-remover': {
    rank: 53,
    category: 'finalize',
    destructiveRaster: true,
    supportsSeparateOutput: true,
    outputSuffix: 'cleaned',
    label: 'Clean Scan Shadows & Contrast',
    defaults: { strength: 'medium', createSeparatePdf: false },
    fields: [
      {
        key: 'strength',
        label: 'Cleanup level',
        type: 'select',
        options: [
          { value: 'light', label: 'Light Contrast Boost' },
          { value: 'medium', label: 'Balanced Document Clean' },
          { value: 'strong', label: 'High-Contrast Whiteboard' },
        ],
      },
    ],
  },
  'compress-pdf': {
    rank: 55,
    category: 'compress',
    destructiveRaster: true,
    supportsSeparateOutput: true,
    outputSuffix: 'compressed',
    label: 'Compress File Size',
    defaults: { mode: 'lossless', quality: '0.72', createSeparatePdf: false },
    fields: [
      {
        key: 'mode',
        label: 'Compression Mode',
        type: 'select',
        options: [
          { value: 'lossless', label: 'Lossless Structural Optimize' },
          { value: 'raster', label: 'Raster JPEG Downsample (130 DPI)' },
        ],
      },
    ],
  },
  'whatsapp-telegram-compress': {
    rank: 56,
    category: 'compress',
    destructiveRaster: true,
    supportsSeparateOutput: true,
    outputSuffix: 'capped',
    label: 'Target-Cap Compressor (WhatsApp/Portal)',
    defaults: { targetKb: '500', createSeparatePdf: false },
    fields: [
      {
        key: 'targetKb',
        label: 'Max Target Cap',
        type: 'select',
        options: [
          { value: '200', label: 'Under 200 KB (Gov Portal)' },
          { value: '500', label: 'Under 500 KB (Quick Share)' },
          { value: '1024', label: 'Under 1 MB (Email)' },
          { value: '2048', label: 'Under 2 MB (WhatsApp)' },
        ],
      },
    ],
  },
  'sha256-verify-badge': {
    rank: 60,
    category: 'verify',
    label: 'Stamp Local SHA-256 Hash Badge',
    defaults: {},
    fields: [],
  },
  'pdf-to-text': {
    rank: 49,
    category: 'export',
    needsTextLayer: true,
    label: 'Export Plain Text (.txt artifact)',
    defaults: {},
    fields: [],
  },
  'pdf-to-images': {
    rank: 64,
    category: 'export',
    label: 'Export Page PNGs (.zip artifact)',
    defaults: { dpi: '140' },
    fields: [
      {
        key: 'dpi',
        label: 'Image DPI',
        type: 'select',
        options: [
          { value: '100', label: '100 DPI (Web)' },
          { value: '140', label: '140 DPI (Balanced)' },
          { value: '200', label: '200 DPI (High)' },
        ],
      },
    ],
  },
  'protect-pdf': {
    rank: 70,
    category: 'lock',
    isTerminalLock: true,
    supportsSeparateOutput: true,
    outputSuffix: 'protected',
    label: 'AES-256 Password Protect (WASM)',
    defaults: { userPassword: 'barn2026', restrictPrint: 'yes', createSeparatePdf: false },
    fields: [
      { key: 'userPassword', label: 'Open Password', type: 'password', placeholder: 'Required password' },
      {
        key: 'restrictPrint',
        label: 'Permissions',
        type: 'select',
        options: [
          { value: 'yes', label: 'Restrict Print & Copy' },
          { value: 'no', label: 'Password Only' },
        ],
      },
    ],
  },
};

export function isPipelineSupported(slug) {
  return Object.prototype.hasOwnProperty.call(PIPELINE_STEPS, slug);
}

export function stepSupportsSeparateOutput(slug) {
  return Boolean(PIPELINE_STEPS[slug]?.supportsSeparateOutput);
}

export function deriveSeparatePdfFilename(baseFilename, slug, existingNames = []) {
  const stem = String(baseFilename || 'studio-document.pdf').replace(/\.pdf$/i, '');
  const suffix = PIPELINE_STEPS[slug]?.outputSuffix || slug.replace(/-pdf$/i, '');
  const taken = new Set(existingNames.map((n) => String(n || '').toLowerCase()));
  let candidate = `${stem}-${suffix}.pdf`;
  let counter = 2;
  while (taken.has(candidate.toLowerCase())) {
    candidate = `${stem}-${suffix}-${counter}.pdf`;
    counter += 1;
  }
  return candidate;
}

/**
 * 4 Curated One-Click Safe Preset Recipes
 */
export const STUDIO_RECIPES = [
  {
    id: 'clean-share',
    name: 'Clean & Share Pack',
    desc: 'Merge vault files, add page numbers, and shrink under 500 KB for instant sharing.',
    steps: [
      { slug: 'merge-pdf', config: {} },
      { slug: 'page-numbers-pdf', config: { position: 'bottom-right', format: 'Page {page} of {total}' } },
      { slug: 'whatsapp-telegram-compress', config: { targetKb: '500' } },
    ],
  },
  {
    id: 'privacy-shield',
    name: 'Privacy Shield Pack',
    desc: 'Auto-redact Aadhaar/PAN/SSN/Email pixels, flatten layers, and stamp a SHA-256 integrity badge.',
    steps: [
      { slug: 'pii-auto-redact', config: { dpi: '180' } },
      { slug: 'flatten-pdf', config: { mode: 'acroform' } },
      { slug: 'sha256-verify-badge', config: {} },
    ],
  },
  {
    id: 'legal-filing',
    name: 'Legal Filing Pack',
    desc: 'Merge exhibits, add a Confidential watermark, stamp continuous Bates codes, and optimize losslessly.',
    steps: [
      { slug: 'merge-pdf', config: {} },
      { slug: 'watermark-pdf', config: { text: 'CONFIDENTIAL EXHIBIT', opacity: '0.18' } },
      { slug: 'bates-numbering-pdf', config: { prefix: 'EXH-', start: '1', digits: '5' } },
      { slug: 'compress-pdf', config: { mode: 'lossless', quality: '0.75' } },
    ],
  },
  {
    id: 'print-archive',
    name: 'Print & Archive Pack',
    desc: 'Standardize to A4, add headers & footers, convert to crisp ink-saving grayscale, and export .txt backup.',
    steps: [
      { slug: 'resize-pdf', config: { paper: 'A4' } },
      { slug: 'headers-footers-pdf', config: { header: 'PorkFolio Archive Copy', footer: 'Page {page} of {total}' } },
      { slug: 'pdf-to-text', config: {} },
      { slug: 'grayscale-pdf', config: { dpi: '150' } },
    ],
  },
];

/**
 * Preflight Safety Validator: inspects an ordered pipeline step list + vault count
 * and flags blocking errors, ordering warnings, and auto-order recommendations.
 */
export function validatePipeline(steps, { vaultFileCount = 0 } = {}) {
  const active = steps.filter((s) => s.enabled !== false);
  const issues = [];

  if (vaultFileCount === 0) {
    issues.push({
      severity: 'error',
      code: 'no-files',
      message: 'Load at least 1 PDF (or click Load Sample Pack) into the Document Vault before running.',
      autoFixable: false,
    });
  }

  if (active.length === 0) {
    issues.push({
      severity: 'error',
      code: 'no-steps',
      message: 'Add at least 1 enabled tool to the pipeline queue.',
      autoFixable: false,
    });
    return { ok: false, issues, canAutoOrder: false };
  }

  let seenLock = false;
  let seenRaster = false;
  let seenStamp = false;
  let seenCompressCount = 0;

  for (let i = 0; i < active.length; i++) {
    const step = active[i];
    const meta = PIPELINE_STEPS[step.slug];
    if (!meta) continue;

    if (seenLock && step.slug !== 'unlock-pdf') {
      issues.push({
        severity: 'error',
        code: 'after-lock',
        message: `"${meta.label}" runs after Password Protect — encrypted PDFs cannot be edited by later steps.`,
        autoFixable: true,
      });
    }

    if (meta.isTerminalLock) {
      seenLock = true;
      if (!String(step.config?.userPassword || '').trim()) {
        issues.push({
          severity: 'error',
          code: 'empty-password',
          message: 'Password Protect requires a non-empty Open Password.',
          autoFixable: false,
        });
      }
    }

    if (seenRaster && meta.needsTextLayer) {
      issues.push({
        severity: 'warning',
        code: 'text-after-raster',
        message: `"${meta.label}" needs selectable text, but an earlier step rasterizes pages into flat images.`,
        autoFixable: true,
      });
    }

    if (meta.destructiveRaster) {
      const isVectorFlatten = step.slug === 'flatten-pdf' && step.config?.mode === 'acroform';
      const isLosslessCompress = step.slug === 'compress-pdf' && step.config?.mode === 'lossless';
      if (!isVectorFlatten && !isLosslessCompress) {
        seenRaster = true;
      }
    }

    if (meta.category === 'stamp') {
      seenStamp = true;
    }

    if (seenStamp && (meta.category === 'structure' || meta.category === 'geometry')) {
      issues.push({
        severity: 'warning',
        code: 'structure-after-stamp',
        message: `"${meta.label}" changes page order or margins after stamps/numbering were already applied.`,
        autoFixable: true,
      });
    }

    if (meta.requiresMulti && vaultFileCount < 2) {
      issues.push({
        severity: 'warning',
        code: 'merge-single',
        message: 'Merge All Vault PDFs works best with 2+ PDFs in the Vault (1 file will pass through unchanged).',
        autoFixable: false,
      });
    }

    if (meta.category === 'compress') {
      seenCompressCount += 1;
    }
  }

  if (seenCompressCount > 1) {
    issues.push({
      severity: 'warning',
      code: 'double-compress',
      message: 'Multiple compression steps are queued; consider disabling one to avoid double quality loss.',
      autoFixable: false,
    });
  }

  // Check if current order differs from recommended safe stageRank order
  const isOutOfRank = active.some((step, idx) => {
    if (idx === 0) return false;
    const prevRank = PIPELINE_STEPS[active[idx - 1].slug]?.rank ?? 50;
    const curRank = PIPELINE_STEPS[step.slug]?.rank ?? 50;
    return curRank < prevRank;
  });

  if (isOutOfRank && !issues.some((i) => i.autoFixable)) {
    issues.push({
      severity: 'warning',
      code: 'suboptimal-order',
      message: 'Steps can be reordered into a safer sequence (Structure → Text/Redaction → Stamps → Optimize → Lock).',
      autoFixable: true,
    });
  }

  const hasBlocker = issues.some((i) => i.severity === 'error');
  const canAutoOrder = issues.some((i) => i.autoFixable) || isOutOfRank;
  const separateOutputSteps = active
    .filter((s) => stepSupportsSeparateOutput(s.slug) && Boolean(s.config?.createSeparatePdf))
    .map((s) => PIPELINE_STEPS[s.slug]?.label || s.slug);

  return {
    ok: !hasBlocker,
    issues,
    canAutoOrder,
    separateOutputSteps,
  };
}

/**
 * Stably sort pipeline steps into their guaranteed-safe execution order.
 */
export function autoOrderPipelineSteps(steps) {
  return [...steps]
    .map((s, idx) => ({ s, idx, rank: PIPELINE_STEPS[s.slug]?.rank ?? 50 }))
    .sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : a.idx - b.idx))
    .map((x) => x.s);
}

// ---- Individual Real Client-Side Step Runners ----

const PAPER_SIZES = {
  A4: [595.28, 841.89],
  LETTER: [612, 792],
  LEGAL: [612, 1008],
  A5: [419.53, 595.28],
};

const PII_PATTERNS = [
  { name: 'Aadhaar', re: /\b[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}\b/g },
  { name: 'PAN', re: /\b[A-Z]{5}\d{4}[A-Z]\b/g },
  { name: 'SSN', re: /\b\d{3}-\d{2}-\d{4}\b/g },
  { name: 'Email', re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
  { name: 'Phone', re: /(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/g },
  { name: 'IFSC', re: /\b[A-Z]{4}0[A-Z0-9]{6}\b/g },
];

async function rasterRebuildPdf(bytes, { dpi = 150, jpegQuality = 0.82, grayscale = false, glareClean = null, redactMatches = null } = {}) {
  const { PDFDocument } = await ensurePdfLib();
  const pdfJsDoc = await openPdfJsDocument(bytes);
  const outDoc = await PDFDocument.create();
  const scale = Math.max(0.75, Math.min(3.5, dpi / 72));

  try {
    for (let pNum = 1; pNum <= pdfJsDoc.numPages; pNum++) {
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

      if (grayscale || glareClean) {
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const d = imgData.data;
        const boost = glareClean === 'strong' ? 1.45 : glareClean === 'medium' ? 1.25 : 1.12;
        for (let i = 0; i < d.length; i += 4) {
          if (grayscale) {
            const lum = Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]);
            d[i] = d[i + 1] = d[i + 2] = lum;
          } else if (glareClean) {
            for (let c = 0; c < 3; c++) {
              const v = (d[i + c] - 128) * boost + 136;
              d[i + c] = v < 0 ? 0 : v > 255 ? 255 : v;
            }
          }
        }
        ctx.putImageData(imgData, 0, 0);
      }

      if (redactMatches && redactMatches.has(pNum)) {
        ctx.fillStyle = '#000000';
        for (const box of redactMatches.get(pNum)) {
          ctx.fillRect(box.x * scale - 2, box.y * scale - 2, box.w * scale + 4, box.h * scale + 4);
        }
      }

      const dataUrl = canvas.toDataURL('image/jpeg', jpegQuality);
      const jpgBytes = Uint8Array.from(atob(dataUrl.split(',')[1]), (c) => c.charCodeAt(0));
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
 * Execute ONE isolated pipeline step on a cloned Uint8Array buffer.
 * Returns { bytes: Uint8Array, note: string, extraArtifacts?: Array<{ name, data, mimeType }> }.
 */
export async function executePipelineStep(step, currentBytes, { vaultFiles = [], baseFilename = 'studio.pdf' } = {}) {
  const safeInput = currentBytes.slice();
  const cfg = step.config || {};
  const { PDFDocument, StandardFonts, rgb, degrees } = await ensurePdfLib();

  switch (step.slug) {
    case 'merge-pdf': {
      if (vaultFiles.length < 2) {
        return { bytes: safeInput, note: 'Single file in Vault passed through cleanly.' };
      }
      const merged = await PDFDocument.create();
      let totalPages = 0;
      for (const vf of vaultFiles) {
        const src = await loadPdfLibDocument(vf.bytes.slice());
        const copied = await merged.copyPages(src, src.getPageIndices());
        copied.forEach((p) => merged.addPage(p));
        totalPages += copied.length;
      }
      return { bytes: await merged.save(), note: `Merged ${vaultFiles.length} Vault PDFs (${totalPages} pages).` };
    }

    case 'extract-pages': {
      const src = await loadPdfLibDocument(safeInput);
      const pages = parsePageRanges(cfg.range || '1', src.getPageCount());
      const out = await PDFDocument.create();
      const copied = await out.copyPages(src, pages.map((p) => p - 1));
      copied.forEach((p) => out.addPage(p));
      return { bytes: await out.save(), note: `Extracted ${pages.length} page(s) [${pages.join(', ')}].` };
    }

    case 'split-pdf': {
      const src = await loadPdfLibDocument(safeInput);
      const total = src.getPageCount();
      const primaryPages = parsePageRanges(cfg.range || `1-${Math.min(2, total)}`, total);
      const outPrimary = await PDFDocument.create();
      const copiedPrimary = await outPrimary.copyPages(src, primaryPages.map((p) => p - 1));
      copiedPrimary.forEach((p) => outPrimary.addPage(p));
      const primaryBytes = await outPrimary.save();

      const JSZip = await ensureJsZip();
      const zip = new JSZip();
      zip.file('split-part-1.pdf', primaryBytes);
      const remaining = Array.from({ length: total }, (_, i) => i + 1).filter((p) => !primaryPages.includes(p));
      if (remaining.length) {
        const outRest = await PDFDocument.create();
        const copiedRest = await outRest.copyPages(src, remaining.map((p) => p - 1));
        copiedRest.forEach((p) => outRest.addPage(p));
        zip.file('split-part-2.pdf', await outRest.save());
      }
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      return {
        bytes: primaryBytes,
        note: `Split pages [${primaryPages.join(', ')}] active + full split ZIP artifact saved.`,
        extraArtifacts: [{ name: baseFilename.replace(/\.pdf$/i, '') + '-split.zip', data: zipBlob, mimeType: 'application/zip' }],
      };
    }

    case 'rotate-pdf': {
      const doc = await loadPdfLibDocument(safeInput);
      const deg = Number(cfg.angle || 90);
      const targetPages = String(cfg.range || '').trim()
        ? parsePageRanges(cfg.range, doc.getPageCount())
        : Array.from({ length: doc.getPageCount() }, (_, i) => i + 1);
      for (const pNum of targetPages) {
        const page = doc.getPage(pNum - 1);
        const cur = page.getRotation().angle || 0;
        page.setRotation(degrees((cur + deg) % 360));
      }
      return { bytes: await doc.save(), note: `Rotated ${targetPages.length} page(s) by ${deg}°.` };
    }

    case 'pii-auto-redact': {
      const pdfJsDoc = await openPdfJsDocument(safeInput);
      const matchesByPage = new Map();
      let totalHits = 0;
      try {
        for (let pNum = 1; pNum <= pdfJsDoc.numPages; pNum++) {
          const page = await pdfJsDoc.getPage(pNum);
          const vp = page.getViewport({ scale: 1 });
          const tc = await page.getTextContent();
          const pageBoxes = [];
          for (const item of tc.items) {
            const str = item.str || '';
            if (!str.trim()) continue;
            for (const pat of PII_PATTERNS) {
              pat.re.lastIndex = 0;
              if (pat.re.test(str)) {
                const tx = item.transform;
                const x = tx[4];
                const h = Math.max(10, Math.hypot(tx[2], tx[3]) || item.height || 12);
                const y = vp.height - tx[5] - h * 0.85;
                const w = Math.max(24, item.width || str.length * 6);
                pageBoxes.push({ x, y, w, h: h * 1.2 });
                totalHits += 1;
                break;
              }
            }
          }
          if (pageBoxes.length) matchesByPage.set(pNum, pageBoxes);
        }
      } finally {
        await pdfJsDoc.destroy();
      }
      if (totalHits === 0) {
        return { bytes: safeInput, note: 'Scanned all pages — 0 PII patterns found (PDF left vector).' };
      }
      const dpi = Number(cfg.dpi || 180);
      const outBytes = await rasterRebuildPdf(safeInput, { dpi, jpegQuality: 0.88, redactMatches: matchesByPage });
      return {
        bytes: outBytes,
        note: `Destructively pixel-burned ${totalHits} PII match(es) across ${matchesByPage.size} page(s) at ${dpi} DPI.`,
      };
    }

    case 'find-replace-pdf': {
      const findStr = String(cfg.find || '').trim();
      const replStr = String(cfg.replace ?? '');
      if (!findStr) return { bytes: safeInput, note: 'Skipped Find & Replace (no search text entered).' };
      const pdfJsDoc = await openPdfJsDocument(safeInput);
      const hits = [];
      try {
        for (let pNum = 1; pNum <= pdfJsDoc.numPages; pNum++) {
          const page = await pdfJsDoc.getPage(pNum);
          const tc = await page.getTextContent();
          for (const item of tc.items) {
            if ((item.str || '').includes(findStr)) {
              const tx = item.transform;
              const h = Math.max(9, Math.hypot(tx[2], tx[3]) || item.height || 11);
              hits.push({
                pageIndex: pNum - 1,
                x: tx[4],
                y: tx[5],
                w: Math.max(20, item.width || item.str.length * 6),
                h,
                newText: item.str.split(findStr).join(replStr),
              });
            }
          }
        }
      } finally {
        await pdfJsDoc.destroy();
      }
      if (!hits.length) return { bytes: safeInput, note: `0 matches found for "${findStr}".` };
      const doc = await loadPdfLibDocument(safeInput);
      const font = await doc.embedFont(StandardFonts.Helvetica);
      for (const hit of hits) {
        const page = doc.getPage(hit.pageIndex);
        page.drawRectangle({ x: hit.x - 1, y: hit.y - 2, width: hit.w + 4, height: hit.h + 4, color: rgb(1, 1, 1) });
        page.drawText(hit.newText, { x: hit.x, y: hit.y, size: Math.min(18, Math.max(8, hit.h * 0.92)), font, color: rgb(0.11, 0.08, 0.06) });
      }
      return { bytes: await doc.save(), note: `Replaced "${findStr}" in ${hits.length} text run(s).` };
    }

    case 'crop-pdf': {
      const m = Math.max(0, Number(cfg.marginPt || 24));
      const doc = await loadPdfLibDocument(safeInput);
      for (const page of doc.getPages()) {
        const { width, height } = page.getSize();
        const nw = Math.max(72, width - m * 2);
        const nh = Math.max(72, height - m * 2);
        page.setCropBox(m, m, nw, nh);
        page.setMediaBox(m, m, nw, nh);
      }
      return { bytes: await doc.save(), note: `Cropped ${m} pt off every margin.` };
    }

    case 'resize-pdf': {
      const [tw, th] = PAPER_SIZES[cfg.paper] || PAPER_SIZES.A4;
      const src = await loadPdfLibDocument(safeInput);
      const out = await PDFDocument.create();
      const embeddedPages = await out.embedPages(src.getPages());
      for (const ep of embeddedPages) {
        const page = out.addPage([tw, th]);
        const scale = Math.min(tw / ep.width, th / ep.height);
        const dw = ep.width * scale;
        const dh = ep.height * scale;
        page.drawPage(ep, { x: (tw - dw) / 2, y: (th - dh) / 2, width: dw, height: dh });
      }
      return { bytes: await out.save(), note: `Resized ${embeddedPages.length} page(s) to ${cfg.paper || 'A4'}.` };
    }

    case 'watermark-pdf': {
      const doc = await loadPdfLibDocument(safeInput);
      const font = await doc.embedFont(StandardFonts.HelveticaBold);
      const text = String(cfg.text || 'CONFIDENTIAL');
      const opacity = Math.min(0.9, Math.max(0.05, Number(cfg.opacity || 0.22)));
      for (const page of doc.getPages()) {
        const { width, height } = page.getSize();
        const size = Math.min(54, Math.max(24, width / Math.max(8, text.length * 0.72)));
        const tw = font.widthOfTextAtSize(text, size);
        page.drawText(text, {
          x: (width - tw * 0.7) / 2,
          y: height / 2 - size / 2,
          size,
          font,
          color: rgb(0.62, 0.17, 0.11),
          opacity,
          rotate: degrees(38),
        });
      }
      return { bytes: await doc.save(), note: `Stamped "${text}" watermark across ${doc.getPageCount()} page(s).` };
    }

    case 'headers-footers-pdf': {
      const doc = await loadPdfLibDocument(safeInput);
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const total = doc.getPageCount();
      const pages = doc.getPages();
      pages.forEach((page, i) => {
        const { width, height } = page.getSize();
        const rep = (s) => String(s || '').replace(/\{page\}/gi, String(i + 1)).replace(/\{total\}/gi, String(total));
        const hText = rep(cfg.header);
        const fText = rep(cfg.footer);
        if (hText) {
          page.drawText(hText, { x: 36, y: height - 24, size: 9.5, font, color: rgb(0.29, 0.22, 0.16) });
        }
        if (fText) {
          const fw = font.widthOfTextAtSize(fText, 9.5);
          page.drawText(fText, { x: (width - fw) / 2, y: 18, size: 9.5, font, color: rgb(0.29, 0.22, 0.16) });
        }
      });
      return { bytes: await doc.save(), note: `Added header & footer to ${total} page(s).` };
    }

    case 'page-numbers-pdf': {
      const doc = await loadPdfLibDocument(safeInput);
      const font = await doc.embedFont(StandardFonts.HelveticaBold);
      const total = doc.getPageCount();
      const fmt = String(cfg.format || 'Page {page} of {total}');
      const pos = cfg.position || 'bottom-right';
      doc.getPages().forEach((page, i) => {
        const { width, height } = page.getSize();
        const label = fmt.replace(/\{page\}/gi, String(i + 1)).replace(/\{total\}/gi, String(total));
        const lw = font.widthOfTextAtSize(label, 10);
        let x = width - lw - 34;
        let y = 20;
        if (pos === 'bottom-center') x = (width - lw) / 2;
        if (pos === 'top-right') y = height - 26;
        page.drawText(label, { x, y, size: 10, font, color: rgb(0.11, 0.08, 0.06) });
      });
      return { bytes: await doc.save(), note: `Numbered ${total} page(s) (${pos}).` };
    }

    case 'bates-numbering-pdf': {
      const doc = await loadPdfLibDocument(safeInput);
      const font = await doc.embedFont(StandardFonts.CourierBold);
      const prefix = String(cfg.prefix ?? 'BARN-');
      const start = Math.max(1, Number(cfg.start || 1));
      const digits = Math.max(3, Math.min(8, Number(cfg.digits || 5)));
      const total = doc.getPageCount();
      doc.getPages().forEach((page, i) => {
        const { width } = page.getSize();
        const code = `${prefix}${String(start + i).padStart(digits, '0')}`;
        const cw = font.widthOfTextAtSize(code, 10);
        page.drawRectangle({ x: width - cw - 36, y: 15, width: cw + 14, height: 17, color: rgb(0.97, 0.93, 0.86), borderColor: rgb(0.11, 0.08, 0.06), borderWidth: 1 });
        page.drawText(code, { x: width - cw - 29, y: 20, size: 10, font, color: rgb(0.62, 0.17, 0.11) });
      });
      const first = `${prefix}${String(start).padStart(digits, '0')}`;
      const last = `${prefix}${String(start + total - 1).padStart(digits, '0')}`;
      return { bytes: await doc.save(), note: `Stamped Bates codes ${first} → ${last}.` };
    }

    case 'qr-embed-pdf': {
      const qrcode = await ensureQrCode();
      const data = String(cfg.data || 'https://angadsinghkataria.github.io/PorkFolio/');
      const sizePt = Math.max(40, Math.min(180, Number(cfg.size || 72)));
      const qr = qrcode(0, 'M');
      qr.addData(data);
      qr.make();
      const mods = qr.getModuleCount();
      const cell = 6;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = (mods + 4) * cell;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#1D1510';
      for (let r = 0; r < mods; r++) {
        for (let c = 0; c < mods; c++) {
          if (qr.isDark(r, c)) ctx.fillRect((c + 2) * cell, (r + 2) * cell, cell, cell);
        }
      }
      const pngBytes = Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]), (c) => c.charCodeAt(0));
      const doc = await loadPdfLibDocument(safeInput);
      const img = await doc.embedPng(pngBytes);
      const p1 = doc.getPage(0);
      const { width } = p1.getSize();
      p1.drawImage(img, { x: width - sizePt - 28, y: 28, width: sizePt, height: sizePt });
      return { bytes: await doc.save(), note: `Embedded static QR code (${sizePt} pt) on page 1.` };
    }

    case 'flatten-pdf': {
      if (cfg.mode === 'visual') {
        const outBytes = await rasterRebuildPdf(safeInput, { dpi: 150, jpegQuality: 0.86 });
        return { bytes: outBytes, note: 'Visually flattened all layers & annotations at 150 DPI.' };
      }
      const doc = await loadPdfLibDocument(safeInput);
      try {
        doc.getForm().flatten();
      } catch {
        // Document had no AcroForm fields — safe no-op
      }
      return { bytes: await doc.save(), note: 'Flattened AcroForm fields into page content.' };
    }

    case 'grayscale-pdf': {
      const dpi = Number(cfg.dpi || 150);
      const outBytes = await rasterRebuildPdf(safeInput, { dpi, jpegQuality: 0.84, grayscale: true });
      return { bytes: outBytes, note: `Converted to Rec.709 grayscale at ${dpi} DPI.` };
    }

    case 'scan-glare-remover': {
      const outBytes = await rasterRebuildPdf(safeInput, { dpi: 160, jpegQuality: 0.86, glareClean: cfg.strength || 'medium' });
      return { bytes: outBytes, note: `Enhanced scan contrast & reduced shadows (${cfg.strength || 'medium'}).` };
    }

    case 'compress-pdf': {
      if (cfg.mode === 'raster') {
        const outBytes = await rasterRebuildPdf(safeInput, { dpi: 130, jpegQuality: Number(cfg.quality || 0.72) });
        return { bytes: outBytes, note: 'Compressed pages via 130 DPI JPEG re-encoding.' };
      }
      const doc = await loadPdfLibDocument(safeInput);
      doc.setTitle('');
      doc.setSubject('');
      doc.setKeywords([]);
      const outBytes = await doc.save({ useObjectStreams: true });
      return { bytes: outBytes, note: 'Applied lossless object-stream optimization & metadata cleanup.' };
    }

    case 'whatsapp-telegram-compress': {
      const targetBytes = Math.max(50, Number(cfg.targetKb || 500)) * 1024;
      if (safeInput.byteLength <= targetBytes) {
        return { bytes: safeInput, note: `Already under ${cfg.targetKb} KB cap (${(safeInput.byteLength / 1024).toFixed(1)} KB).` };
      }
      const ladders = [
        { dpi: 135, q: 0.76 },
        { dpi: 115, q: 0.65 },
        { dpi: 96, q: 0.56 },
        { dpi: 80, q: 0.45 },
        { dpi: 72, q: 0.36 },
      ];
      let best = safeInput;
      for (const stepCfg of ladders) {
        const candidate = await rasterRebuildPdf(safeInput, { dpi: stepCfg.dpi, jpegQuality: stepCfg.q });
        if (candidate.byteLength < best.byteLength) best = candidate;
        if (candidate.byteLength <= targetBytes) {
          return {
            bytes: candidate,
            note: `Hit strict <${cfg.targetKb} KB cap (${(candidate.byteLength / 1024).toFixed(1)} KB at ${stepCfg.dpi} DPI).`,
          };
        }
      }
      return { bytes: best, note: `Shrunk as small as legible (${(best.byteLength / 1024).toFixed(1)} KB).` };
    }

    case 'sha256-verify-badge': {
      const digestBuf = await crypto.subtle.digest('SHA-256', safeInput);
      const hex = Array.from(new Uint8Array(digestBuf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      const doc = await loadPdfLibDocument(safeInput);
      const font = await doc.embedFont(StandardFonts.CourierBold);
      const p1 = doc.getPage(0);
      const stampText = `SHA-256: ${hex.slice(0, 32)}... (PorkFolio Local)`;
      p1.drawRectangle({ x: 32, y: 12, width: 350, height: 18, color: rgb(0.95, 0.93, 0.86), borderColor: rgb(0.24, 0.36, 0.23), borderWidth: 1 });
      p1.drawText(stampText, { x: 38, y: 17, size: 8, font, color: rgb(0.16, 0.25, 0.15) });
      return {
        bytes: await doc.save(),
        note: `Stamped local SHA-256 integrity badge (${hex.slice(0, 16)}…).`,
      };
    }

    case 'pdf-to-text': {
      const pdfJsDoc = await openPdfJsDocument(safeInput);
      const chunks = [];
      try {
        for (let pNum = 1; pNum <= pdfJsDoc.numPages; pNum++) {
          const pg = await pdfJsDoc.getPage(pNum);
          const tc = await pg.getTextContent();
          chunks.push(`--- Page ${pNum} ---\n` + tc.items.map((i) => i.str).join(' '));
        }
      } finally {
        await pdfJsDoc.destroy();
      }
      const txtData = new Blob([chunks.join('\n\n')], { type: 'text/plain; charset=utf-8' });
      return {
        bytes: safeInput,
        note: `Exported plain text from ${chunks.length} page(s) as .txt side-artifact.`,
        extraArtifacts: [{ name: baseFilename.replace(/\.pdf$/i, '') + '.txt', data: txtData, mimeType: 'text/plain' }],
      };
    }

    case 'pdf-to-images': {
      const pdfJsDoc = await openPdfJsDocument(safeInput);
      const JSZip = await ensureJsZip();
      const zip = new JSZip();
      const dpi = Number(cfg.dpi || 140);
      try {
        for (let pNum = 1; pNum <= pdfJsDoc.numPages; pNum++) {
          const { canvas } = await renderPageToCanvas(pdfJsDoc, pNum, { scale: dpi / 72 });
          const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
          zip.file(`page-${String(pNum).padStart(3, '0')}.png`, blob);
        }
      } finally {
        await pdfJsDoc.destroy();
      }
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      return {
        bytes: safeInput,
        note: `Exported ${pdfJsDoc.numPages} PNG page(s) at ${dpi} DPI as .zip artifact.`,
        extraArtifacts: [{ name: baseFilename.replace(/\.pdf$/i, '') + '-pages.zip', data: zipBlob, mimeType: 'application/zip' }],
      };
    }

    case 'protect-pdf': {
      const pw = String(cfg.userPassword || '').trim();
      if (!pw) throw new Error('Password Protect requires a non-empty password.');
      const args = ['--encrypt', pw, `${pw}-owner`, '256'];
      if (cfg.restrictPrint === 'yes') {
        args.push('--print=none', '--extract=n', '--modify=none');
      }
      args.push('--', '/in.pdf', '/out.pdf');
      const res = await runQpdf(safeInput, args);
      if (res.exitCode !== 0 || !res.bytes) {
        throw new Error(res.stderr || 'qpdf-wasm encryption failed.');
      }
      return { bytes: res.bytes, note: 'Locked PDF with real AES-256 encryption via qpdf-wasm.' };
    }

    case 'unlock-pdf': {
      const pw = String(cfg.password || '');
      const args = pw ? [`--password=${pw}`, '--decrypt', '/in.pdf', '/out.pdf'] : ['--decrypt', '/in.pdf', '/out.pdf'];
      const res = await runQpdf(safeInput, args);
      if (res.exitCode !== 0 || !res.bytes) {
        throw new Error(res.stderr || 'Could not decrypt PDF — check password.');
      }
      return { bytes: res.bytes, note: 'Removed PDF password protection via qpdf-wasm.' };
    }

    case 'repair-pdf': {
      const res = await runQpdf(safeInput, ['/in.pdf', '/out.pdf']);
      if (!res.bytes || res.bytes.byteLength < 100) {
        throw new Error(res.stderr || 'qpdf-wasm could not rebuild PDF structure.');
      }
      return { bytes: res.bytes, note: 'Rebuilt PDF cross-reference table and trailers via qpdf-wasm.' };
    }

    default:
      throw new Error(`"${step.slug}" is an interactive visual tool — open it in the Multi-Pane Workbench instead!`);
  }
}

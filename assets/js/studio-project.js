/**
 * PorkFolio Studio — Local .porkfolio Project Save & Load Engine
 *
 * Packages the complete client-side Studio workspace (all open document tabs,
 * immutable original PDFs, versioned checkpoints, live editable on-canvas
 * annotations/objects, bookmarks, comments & statuses, metadata, attachments,
 * pipeline steps & parameters, split-pane tools, and UI preferences) into a
 * self-contained local `.porkfolio` ZIP archive using vendored JSZip.
 *
 * 100% browser-local; strict validation prevents corrupt files from harming active work.
 */

import { ensureJsZip } from './pdf-core.js';

export const PROJECT_FORMAT = 'porkfolio-studio-project';
export const PROJECT_VERSION = 1;

function isValidPdfBytes(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 8) return false;
  // Standard PDF files begin with "%PDF-" (allowing small leading whitespace)
  const head = String.fromCharCode(...bytes.slice(0, 16));
  return head.includes('%PDF-');
}

function safeFileSlug(name) {
  return String(name || 'porkfolio-project')
    .replace(/\.pdf$/i, '')
    .replace(/[^a-z0-9-_]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'porkfolio-project';
}

/**
 * Serialize complete PorkFolio Studio workspace into a `.porkfolio` Blob.
 */
export async function buildStudioProjectArchive({
  projectName = 'porkfolio-workspace',
  docs = [],
  activeDocId = null,
  pipelineSteps = [],
  openPanes = [],
  paneLayout = 'split',
  zoom = 1,
  viewMode = 'continuous',
  deskTheme = 'dark',
  stageMode = 'canvas',
  activeLeftRail = 'thumbnails',
  activeRightDock = 'inspector',
  toolDefaults = {},
} = {}) {
  const JSZip = await ensureJsZip();
  const zip = new JSZip();

  const serializedDocs = [];

  for (let dIdx = 0; dIdx < docs.length; dIdx++) {
    const d = docs[dIdx];
    const dir = `files/doc-${dIdx}`;
    const origPath = `${dir}/original.pdf`;
    const curPath = `${dir}/current.pdf`;

    zip.file(origPath, d.originalBytes.slice());
    zip.file(curPath, d.bytes.slice());

    const serializedCheckpoints = [];
    for (let cIdx = 0; cIdx < (d.checkpoints || []).length; cIdx++) {
      const ck = d.checkpoints[cIdx];
      const ckPath = `${dir}/ck-${ck.version}.pdf`;
      zip.file(ckPath, ck.bytes.slice());
      serializedCheckpoints.push({
        id: ck.id,
        version: ck.version,
        label: ck.label,
        pageCount: ck.pageCount,
        deltaBytes: ck.deltaBytes,
        createdAt: ck.createdAt,
        file: ckPath,
      });
    }

    const serializedAttachments = [];
    for (let aIdx = 0; aIdx < (d.attachments || []).length; aIdx++) {
      const att = d.attachments[aIdx];
      const attPath = `${dir}/att-${aIdx}.bin`;
      zip.file(attPath, att.bytes ? att.bytes.slice() : new Uint8Array(0));
      serializedAttachments.push({
        id: att.id,
        name: att.name,
        mimeType: att.mimeType || 'application/octet-stream',
        existing: Boolean(att.existing),
        file: attPath,
      });
    }

    serializedDocs.push({
      id: d.id,
      name: d.name,
      pageCount: d.pageCount,
      pageSizes: d.pageSizes || [],
      isEncrypted: Boolean(d.isEncrypted),
      metadata: { ...(d.metadata || {}) },
      bookmarks: JSON.parse(JSON.stringify(d.bookmarks || [])),
      formFields: JSON.parse(JSON.stringify(d.formFields || [])),
      formValues: JSON.parse(JSON.stringify(d.formValues || {})),
      annotations: JSON.parse(JSON.stringify(d.annotations || [])),
      cropBox: d.cropBox ? { ...d.cropBox } : null,
      currentPage: d.currentPage || 1,
      selectedPages: Array.from(d.selectedPages || [d.currentPage || 1]),
      activeCheckpointId: d.activeCheckpointId || null,
      dirty: Boolean(d.dirty),
      originalFile: origPath,
      currentFile: curPath,
      checkpoints: serializedCheckpoints,
      attachments: serializedAttachments,
    });
  }

  const manifest = {
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    name: projectName,
    savedAt: new Date().toISOString(),
    ui: {
      activeDocId,
      zoom,
      viewMode,
      deskTheme,
      stageMode,
      activeLeftRail,
      activeRightDock,
      paneLayout,
      openPanes: (openPanes || []).map((p) => ({ slug: p.slug })),
      toolDefaults: { ...toolDefaults },
    },
    pipelineSteps: JSON.parse(JSON.stringify(pipelineSteps || [])),
    docs: serializedDocs,
  };

  zip.file('project.json', JSON.stringify(manifest, null, 2));
  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const filename = `${safeFileSlug(projectName)}.porkfolio`;
  return { blob, filename, manifest };
}

/**
 * Strictly validate and parse a `.porkfolio` archive into hydrated Studio state.
 * Throws a clear error without touching caller state if the file is corrupt or invalid.
 */
export async function parseStudioProjectArchive(fileOrBytes) {
  const JSZip = await ensureJsZip();
  let zip;
  try {
    zip = await JSZip.loadAsync(fileOrBytes);
  } catch {
    throw new Error('Not a valid .porkfolio project file — the archive is unreadable or corrupted.');
  }

  const manifestEntry = zip.file('project.json');
  if (!manifestEntry) {
    throw new Error('Invalid .porkfolio file: missing project.json manifest.');
  }

  let manifest;
  try {
    manifest = JSON.parse(await manifestEntry.async('string'));
  } catch {
    throw new Error('Invalid .porkfolio file: project.json is malformed JSON.');
  }

  if (!manifest || manifest.format !== PROJECT_FORMAT) {
    throw new Error('Unsupported file format — please choose a file saved by PorkFolio Studio (.porkfolio).');
  }
  if (typeof manifest.version !== 'number' || manifest.version > PROJECT_VERSION) {
    throw new Error(`Unsupported .porkfolio project version (v${manifest.version}).`);
  }
  if (!Array.isArray(manifest.docs)) {
    throw new Error('Invalid .porkfolio file: document list is missing.');
  }

  const restoredDocs = [];

  for (const d of manifest.docs) {
    if (!d || typeof d.name !== 'string' || !d.currentFile || !d.originalFile) {
      throw new Error('Invalid .porkfolio file: incomplete document entry.');
    }
    const origEntry = zip.file(d.originalFile);
    const curEntry = zip.file(d.currentFile);
    if (!origEntry || !curEntry) {
      throw new Error(`Invalid .porkfolio file: missing PDF bytes for "${d.name}".`);
    }

    const originalBytes = new Uint8Array(await origEntry.async('uint8array'));
    const bytes = new Uint8Array(await curEntry.async('uint8array'));
    if (!isValidPdfBytes(originalBytes) || !isValidPdfBytes(bytes)) {
      throw new Error(`Invalid .porkfolio file: PDF payload for "${d.name}" is corrupted.`);
    }

    const checkpoints = [];
    for (const ck of Array.isArray(d.checkpoints) ? d.checkpoints : []) {
      const ckEntry = ck?.file ? zip.file(ck.file) : null;
      if (!ckEntry) {
        throw new Error(`Invalid .porkfolio file: missing checkpoint v${ck?.version ?? '?'} for "${d.name}".`);
      }
      const ckBytes = new Uint8Array(await ckEntry.async('uint8array'));
      if (!isValidPdfBytes(ckBytes)) {
        throw new Error(`Invalid .porkfolio file: checkpoint v${ck.version} for "${d.name}" is corrupted.`);
      }
      checkpoints.push({
        id: String(ck.id || `ck-${ck.version}`),
        version: Number(ck.version) || 0,
        label: String(ck.label || 'Checkpoint'),
        bytes: ckBytes,
        pageCount: Number(ck.pageCount) || d.pageCount || 1,
        deltaBytes: Number(ck.deltaBytes) || 0,
        createdAt: String(ck.createdAt || ''),
      });
    }

    if (!checkpoints.length) {
      checkpoints.push({
        id: d.activeCheckpointId || `ck-0-${Date.now()}`,
        version: 0,
        label: 'Original immutable PDF',
        bytes: originalBytes.slice(),
        pageCount: Number(d.pageCount) || 1,
        deltaBytes: 0,
        createdAt: '',
      });
    }

    const attachments = [];
    for (const att of Array.isArray(d.attachments) ? d.attachments : []) {
      const attEntry = att?.file ? zip.file(att.file) : null;
      const attBytes = attEntry ? new Uint8Array(await attEntry.async('uint8array')) : new Uint8Array(0);
      attachments.push({
        id: String(att.id || `att-${attachments.length}`),
        name: String(att.name || 'attachment.bin'),
        mimeType: String(att.mimeType || 'application/octet-stream'),
        existing: Boolean(att.existing),
        bytes: attBytes,
      });
    }

    const pageCount = Math.max(1, Number(d.pageCount) || 1);
    const currentPage = Math.max(1, Math.min(pageCount, Number(d.currentPage) || 1));
    const selectedArr = Array.isArray(d.selectedPages) && d.selectedPages.length ? d.selectedPages : [currentPage];

    restoredDocs.push({
      id: String(d.id || `doc-${restoredDocs.length}`),
      name: d.name,
      bytes,
      originalBytes,
      pageCount,
      pageSizes: Array.isArray(d.pageSizes) ? d.pageSizes : [],
      isEncrypted: Boolean(d.isEncrypted),
      metadata: {
        title: d.metadata?.title || '',
        author: d.metadata?.author || '',
        subject: d.metadata?.subject || '',
        keywords: d.metadata?.keywords || '',
        creator: d.metadata?.creator || '',
        producer: d.metadata?.producer || '',
      },
      bookmarks: Array.isArray(d.bookmarks) ? d.bookmarks : [],
      formFields: Array.isArray(d.formFields) ? d.formFields : [],
      formValues: d.formValues && typeof d.formValues === 'object' ? d.formValues : {},
      attachments,
      annotations: Array.isArray(d.annotations) ? d.annotations : [],
      undoStack: [],
      redoStack: [],
      checkpoints,
      activeCheckpointId: d.activeCheckpointId || checkpoints[checkpoints.length - 1].id,
      currentPage,
      selectedPages: new Set(selectedArr.map((p) => Math.max(1, Math.min(pageCount, Number(p) || 1)))),
      cropBox: d.cropBox || null,
      searchIndex: [],
      searchMatches: [],
      searchActiveIdx: -1,
      dirty: Boolean(d.dirty),
    });
  }

  const normalizedPipelineSteps = Array.isArray(manifest.pipelineSteps)
    ? manifest.pipelineSteps.map((s) => ({
        id: String(s.id || `step-${Math.random().toString(36).slice(2, 7)}`),
        slug: String(s.slug || ''),
        enabled: s.enabled !== false,
        config: {
          ...(s.config && typeof s.config === 'object' ? s.config : {}),
          ...(s.config && Object.prototype.hasOwnProperty.call(s.config, 'createSeparatePdf')
            ? { createSeparatePdf: Boolean(s.config.createSeparatePdf) }
            : {}),
        },
      }))
    : [];

  return {
    name: String(manifest.name || 'porkfolio-workspace'),
    savedAt: manifest.savedAt || null,
    ui: manifest.ui || {},
    pipelineSteps: normalizedPipelineSteps,
    docs: restoredDocs,
  };
}

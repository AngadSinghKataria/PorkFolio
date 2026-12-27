/**
 * PorkFolio Studio — Pro Web PDF Editor, Safe Multi-Tool Pipeline & Simultaneous Multi-Pane Controller
 * 100% browser-local; integrates smoothly inside the PorkFolio website.
 */

import {
  initBarnPage,
  createProgressTrough,
  showToast,
  formatBytes,
  escapeHtml,
  TOOLS,
  CATEGORIES,
} from './barn-ui.js';

import { getPigMascot, getWoodcutIcon } from './mascots.js';
import { getStudioIcon } from './studio-icons.js';

import {
  readFileAsBytes,
  loadPdfLibDocument,
  openPdfJsDocument,
  renderPageToCanvas,
  createSamplePdf,
  downloadBlob,
  friendlyPdfError,
  runQpdf,
} from './pdf-core.js';

import {
  PIPELINE_STEPS,
  STUDIO_RECIPES,
  isPipelineSupported,
  stepSupportsSeparateOutput,
  deriveSeparatePdfFilename,
  validatePipeline,
  autoOrderPipelineSteps,
  executePipelineStep,
} from './studio-engine.js';

import {
  inspectPdfDocument,
  runDocumentPreflight,
  buildSearchIndex,
  findTextMatches,
  applyPermanentRedactionsToBytes,
  exportStudioDocument,
  reorderPdfPages,
  rotatePdfPages,
  duplicatePdfPages,
  deletePdfPages,
  insertBlankPageAt,
  extractPdfPagesBytes,
  insertPagesFromPdf,
  cropPdfPagesByNormBox,
  createBlankPdfBytes,
} from './studio-pdf-export.js';

import {
  buildStudioProjectArchive,
  parseStudioProjectArchive,
} from './studio-project.js';

// Keep standard PorkFolio site header & footer intact
initBarnPage({ slug: 'studio', basePath: './' });

// Hydrate all static woodcut studio icons
document.querySelectorAll('[data-ico]').forEach((el) => {
  const name = el.getAttribute('data-ico');
  const size = Number(el.getAttribute('data-ico-size')) || 16;
  el.innerHTML = getStudioIcon(name, size);
});

const emptyMascotEl = document.getElementById('ps-empty-mascot');
if (emptyMascotEl) emptyMascotEl.innerHTML = getPigMascot('stamp', { size: 70, label: 'Barnaby at PorkFolio Studio' });

const faqHeading = document.getElementById('studio-faq-heading');
if (faqHeading) faqHeading.innerHTML = `${getWoodcutIcon('question', 22)} PorkFolio Studio — Common Questions`;

// ---- Constants ----
const STAMP_PRESETS = [
  { text: 'APPROVED', color: '#294026', dated: true },
  { text: 'CONFIDENTIAL', color: '#9E2B1C', dated: false },
  { text: 'DRAFT', color: '#8F623C', dated: true },
  { text: 'VOID', color: '#721C11', dated: false },
  { text: 'FINAL', color: '#1B365D', dated: true },
  { text: 'REVIEWED', color: '#3E5C3A', dated: true },
  { text: 'SIGN HERE', color: '#9E2B1C', dated: false },
];

const COLOR_SWATCHES = ['#1D1510', '#9E2B1C', '#1B365D', '#294026', '#C48829', '#F2D479', '#6B3FA0', '#FFFFFF'];

const UNIT_FACTORS = {
  pt: { label: 'pt', perPt: 1, decimals: 1 },
  in: { label: 'in', perPt: 1 / 72, decimals: 2 },
  mm: { label: 'mm', perPt: 25.4 / 72, decimals: 1 },
  cm: { label: 'cm', perPt: 2.54 / 72, decimals: 2 },
};

const SIG_STORAGE_KEY = 'porkfolio_studio_saved_sigs_v1';

// ---- Global Studio State ----
/** @type {Array<any>} */
let docs = [];
let activeDocId = null;

let activeTool = 'select';
let activeShapeType = 'rect'; // rect | ellipse | line | arrow | callout
let activeFormFieldType = 'text'; // text | checkbox | dropdown | signature
let activeLinkMode = 'url'; // url | page
let activeStampPreset = { text: 'APPROVED', color: '#294026', dated: true };
let activePendingSignature = null; // dataUrl ready to place on click
let activePendingImage = null; // dataUrl ready to place on click
let toolDefaults = {
  color: '#9E2B1C',
  highlightColor: '#F2D479',
  fillColor: '',
  strokeWidth: 2.5,
  opacity: 0.9,
  fontSize: 14,
  fontFamily: 'Helvetica',
  bold: false,
  author: 'Barnaby Reviewer',
  unit: 'mm',
};

let selectedAnnId = null;
let zoom = 1;
let viewMode = 'continuous'; // single | continuous | facing
let deskTheme = 'dark'; // dark | light
let stageMode = 'canvas'; // canvas | panes
let activeLeftRail = 'thumbnails';
let activeRightDock = 'inspector';
let commentFilter = 'all';
let commentSearch = '';
let toolsCatFilter = 'all';
let toolsSearch = '';

/** Pipeline State */
let pipelineSteps = [];
let isRunningPipeline = false;
let cancelPipelineFlag = false;
let extraArtifacts = [];

/** Simultaneous Multi-Pane Workbench State */
let openPanes = [];
let activePaneId = null;
let paneLayout = 'split'; // split | tabs

/** Cached pdf.js DocumentProxy per docId */
const pdfJsCache = new Map();
let renderEpoch = 0;
let thumbRenderEpoch = 0;

/** Saved reusable signatures */
let savedSignatures = [];
try {
  const raw = localStorage.getItem(SIG_STORAGE_KEY);
  if (raw) savedSignatures = JSON.parse(raw);
} catch {
  savedSignatures = [];
}

// ---- DOM References ----
const $ = (id) => document.getElementById(id);

const openPdfInput = $('ps-open-pdf-input');
const insertPdfInput = $('ps-insert-pdf-input');
const imageInput = $('ps-image-input');
const attachInput = $('ps-attach-input');
const sigUploadInput = $('ps-sig-upload-input');
const loadProjectInput = $('ps-load-project-input');

const studioAppEl = $('studio-app');
const workspaceEl = $('ps-workspace');
const docTabsEl = $('ps-doctabs');
const viewCanvasBtn = $('ps-view-canvas-btn');
const viewPanesBtn = $('ps-view-panes-btn');
const paneCountEl = $('ps-pane-count');
const saveProjectBtn = $('ps-save-project-btn');
const loadProjectBtn = $('ps-load-project-btn');
const mergeTabsBtn = $('ps-merge-tabs-btn');
const compareTabsBtn = $('ps-compare-tabs-btn');
const ckptBtn = $('ps-ckpt-btn');
const ckptBadge = $('ps-ckpt-badge');
const expandBtn = $('ps-expand-btn');
const expandLbl = $('ps-expand-lbl');

const undoBtn = $('ps-undo-btn');
const redoBtn = $('ps-redo-btn');
const findBtn = $('ps-find-btn');
const cmdBtn = $('ps-cmd-btn');
const deskToggleBtn = $('ps-desk-toggle-btn');
const deskIcoEl = $('ps-desk-ico');
const printBtn = $('ps-print-btn');
const protectBtn = $('ps-protect-btn');
const exportBtn = $('ps-export-btn');
const toggleLeftBtn = $('ps-toggle-left-btn');
const toggleRightBtn = $('ps-toggle-right-btn');

const thumbSelCountEl = $('ps-thumb-sel-count');
const thumbListEl = $('ps-thumb-list');
const bmListEl = $('ps-bm-list');
const addBmBtn = $('ps-add-bm-btn');
const reviewCountEl = $('ps-review-count');
const commentsBadgeEl = $('ps-comments-badge');
const reviewSearchInput = $('ps-review-search');
const commentsListEl = $('ps-comments-list');

const metaTitleInput = $('ps-meta-title');
const metaAuthorInput = $('ps-meta-author');
const metaSubjectInput = $('ps-meta-subject');
const metaKeywordsInput = $('ps-meta-keywords');
const metaCreatorInput = $('ps-meta-creator');
const scrubMetaBtn = $('ps-scrub-meta-btn');
const docPreflightListEl = $('ps-doc-preflight-list');
const addAttachBtn = $('ps-add-attach-btn');
const attachListEl = $('ps-attach-list');

const findBarEl = $('ps-findbar');
const findInput = $('ps-find-input');
const findCountEl = $('ps-find-count');
const findCaseInput = $('ps-find-case');
const redactBannerEl = $('ps-redact-banner');
const redactBannerTextEl = $('ps-redact-banner-text');

const canvasStageEl = $('ps-canvas-stage');
const emptyCanvasEl = $('ps-empty-canvas');
const pagesViewportEl = $('ps-pages-viewport');

const panesStageWrap = $('ps-panes-stage-wrap');
const paneTabStrip = $('ps-pane-tab-strip');
const paneLayoutBtn = $('ps-pane-layout-btn');
const pushAllPanesBtn = $('ps-push-all-panes-btn');
const panesEmptyEl = $('ps-panes-empty');
const panesGridEl = $('ps-panes-grid');

const inspectorContentEl = $('ps-inspector-content');
const inspCkptLabel = $('ps-insp-ckpt-label');
const bakeCkptBtn = $('ps-bake-ckpt-btn');
const openCkptModalBtn = $('ps-open-ckpt-modal-btn');

const pipeCountEl = $('ps-pipe-count');
const recipeGridEl = $('ps-recipe-grid');
const pipePreflightEl = $('ps-pipe-preflight');
const pipeQueueEl = $('ps-pipe-queue');
const runPipeBtn = $('ps-run-pipe-btn');
const cancelPipeBtn = $('ps-cancel-pipe-btn');
const clearPipeBtn = $('ps-clear-pipe-btn');
const pipeStatusEl = $('ps-pipe-status');
const pipeLogEl = $('ps-pipe-log');
const pipeProgress = createProgressTrough('#ps-pipe-progress');
const artifactsBoxEl = $('ps-artifacts-box');
const artifactsListEl = $('ps-artifacts-list');

const toolsSearchInput = $('ps-tools-search');
const toolsCatsEl = $('ps-tools-cats');
const toolsCountEl = $('ps-tools-count');
const toolsListEl = $('ps-tools-list');

const prevPgBtn = $('ps-prev-pg-btn');
const nextPgBtn = $('ps-next-pg-btn');
const pageInput = $('ps-page-input');
const pageTotalEl = $('ps-page-total');
const statusToolHintEl = $('ps-status-tool-hint');
const statusCoordsEl = $('ps-status-coords');
const statusDocInfoEl = $('ps-status-docinfo');
const zoomOutBtn = $('ps-zoom-out-btn');
const zoomInBtn = $('ps-zoom-in-btn');
const zoomSelect = $('ps-zoom-select');
const fitWidthBtn = $('ps-fit-width-btn');
const fitPageBtn = $('ps-fit-page-btn');

// ---- Core Helpers ----
function uid(prefix = 'id') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function getActiveDoc() {
  return docs.find((d) => d.id === activeDocId) || null;
}

function getActiveCheckpoint(doc) {
  if (!doc) return null;
  return doc.checkpoints.find((c) => c.id === doc.activeCheckpointId) || doc.checkpoints[doc.checkpoints.length - 1] || null;
}

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function nowTimeLabel() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function todayDateLabel() {
  return new Date().toISOString().slice(0, 10);
}

function formatMeasure(ptVal, unit = toolDefaults.unit) {
  const u = UNIT_FACTORS[unit] || UNIT_FACTORS.mm;
  return `${(ptVal * u.perPt).toFixed(u.decimals)} ${u.label}`;
}

function formatArea(sqPtVal, unit = toolDefaults.unit) {
  const u = UNIT_FACTORS[unit] || UNIT_FACTORS.mm;
  return `${(sqPtVal * u.perPt * u.perPt).toFixed(u.decimals)} ${u.label}²`;
}

function persistSignatures() {
  try {
    localStorage.setItem(SIG_STORAGE_KEY, JSON.stringify(savedSignatures.slice(0, 10)));
  } catch {}
}

// ---- Undo / Redo Snapshot Helpers ----
function captureDocEditSnapshot(doc) {
  return {
    annotations: deepClone(doc.annotations),
    bookmarks: deepClone(doc.bookmarks),
    metadata: deepClone(doc.metadata),
    formValues: deepClone(doc.formValues),
  };
}

function pushUndo(doc) {
  if (!doc) return;
  doc.undoStack.push(captureDocEditSnapshot(doc));
  if (doc.undoStack.length > 60) doc.undoStack.shift();
  doc.redoStack = [];
  doc.dirty = true;
  updateUndoRedoButtons();
}

function performUndo() {
  const doc = getActiveDoc();
  if (!doc || !doc.undoStack.length) return;
  doc.redoStack.push(captureDocEditSnapshot(doc));
  const prev = doc.undoStack.pop();
  doc.annotations = prev.annotations;
  doc.bookmarks = prev.bookmarks;
  doc.metadata = prev.metadata;
  doc.formValues = prev.formValues;
  selectedAnnId = null;
  refreshAfterAnnotationChange();
  showToast('Undid last Studio edit.', 'info', 1800);
}

function performRedo() {
  const doc = getActiveDoc();
  if (!doc || !doc.redoStack.length) return;
  doc.undoStack.push(captureDocEditSnapshot(doc));
  const next = doc.redoStack.pop();
  doc.annotations = next.annotations;
  doc.bookmarks = next.bookmarks;
  doc.metadata = next.metadata;
  doc.formValues = next.formValues;
  selectedAnnId = null;
  refreshAfterAnnotationChange();
  showToast('Redid Studio edit.', 'info', 1800);
}

function updateUndoRedoButtons() {
  const doc = getActiveDoc();
  undoBtn.disabled = !doc || doc.undoStack.length === 0;
  redoBtn.disabled = !doc || doc.redoStack.length === 0;
}

// ---- Document Lifecycle & Checkpoints ----
async function refreshPdfJsForDoc(doc) {
  const prev = pdfJsCache.get(doc.id);
  if (prev) {
    try { await prev.destroy(); } catch {}
  }
  const pdfJsDoc = await openPdfJsDocument(doc.bytes);
  pdfJsCache.set(doc.id, pdfJsDoc);
  doc.pageCount = pdfJsDoc.numPages;
  doc.searchIndex = await buildSearchIndex(pdfJsDoc);
  if (findInput.value.trim()) {
    doc.searchMatches = findTextMatches(doc.searchIndex, findInput.value, { caseSensitive: findCaseInput.checked });
    doc.searchActiveIdx = doc.searchMatches.length ? 0 : -1;
  } else {
    doc.searchMatches = [];
    doc.searchActiveIdx = -1;
  }
  return pdfJsDoc;
}

async function openPdfAsTab(name, rawBytes, { activate = true, initialLabel = 'Original immutable PDF' } = {}) {
  const safeName = String(name || 'studio-document.pdf');
  const cleanBytes = rawBytes instanceof Uint8Array ? rawBytes.slice() : new Uint8Array(rawBytes).slice();
  const meta = await inspectPdfDocument(cleanBytes);
  const ckpt0 = {
    id: uid('ck'),
    version: 0,
    label: initialLabel,
    bytes: cleanBytes.slice(),
    pageCount: meta.pageCount || 1,
    deltaBytes: 0,
    createdAt: nowTimeLabel(),
  };

  const formValues = {};
  for (const f of meta.formFields || []) formValues[f.name] = f.value;

  const docState = {
    id: uid('doc'),
    name: safeName.endsWith('.pdf') ? safeName : `${safeName}.pdf`,
    bytes: cleanBytes.slice(),
    originalBytes: cleanBytes.slice(),
    pageCount: meta.pageCount || 1,
    pageSizes: meta.pageSizes || [],
    isEncrypted: meta.isEncrypted,
    metadata: {
      title: meta.title,
      author: meta.author,
      subject: meta.subject,
      keywords: meta.keywords,
      creator: meta.creator,
      producer: meta.producer,
    },
    bookmarks: meta.bookmarks || [],
    formFields: meta.formFields || [],
    formValues,
    attachments: meta.attachments || [],
    annotations: [],
    undoStack: [],
    redoStack: [],
    checkpoints: [ckpt0],
    activeCheckpointId: ckpt0.id,
    currentPage: 1,
    selectedPages: new Set([1]),
    cropBox: null,
    searchIndex: [],
    searchMatches: [],
    searchActiveIdx: -1,
    dirty: false,
  };

  docs.push(docState);
  await refreshPdfJsForDoc(docState);

  if (activate) {
    activeDocId = docState.id;
    selectedAnnId = null;
    if (window.innerWidth < 768) {
      const p0 = docState.pageSizes[0] || { width: 595.28 };
      const avail = Math.max(240, canvasStageEl.clientWidth - 28);
      zoom = Math.max(0.45, Math.min(1, Math.round((avail / p0.width) * 100) / 100));
    }
    await renderEntireWorkspace();
  } else {
    renderDocTabs();
    updateGlobalControlsState();
    renderPipelinePreflight();
  }
  return docState;
}

async function commitBytesAsCheckpoint(doc, newBytes, label, { clearAnnotations = false } = {}) {
  const safe = newBytes instanceof Uint8Array ? newBytes.slice() : new Uint8Array(newBytes).slice();
  const prevBytes = doc.bytes;
  const meta = await inspectPdfDocument(safe);
  const version = doc.checkpoints.length;
  const ckpt = {
    id: uid('ck'),
    version,
    label,
    bytes: safe.slice(),
    pageCount: meta.pageCount || 1,
    deltaBytes: safe.byteLength - prevBytes.byteLength,
    createdAt: nowTimeLabel(),
  };

  doc.bytes = safe.slice();
  doc.pageCount = meta.pageCount || 1;
  doc.pageSizes = meta.pageSizes || [];
  doc.isEncrypted = meta.isEncrypted;
  doc.checkpoints.push(ckpt);
  doc.activeCheckpointId = ckpt.id;
  if (clearAnnotations) {
    doc.annotations = [];
    selectedAnnId = null;
  }
  doc.currentPage = Math.max(1, Math.min(doc.pageCount, doc.currentPage));
  doc.selectedPages = new Set([doc.currentPage]);
  doc.cropBox = null;
  doc.dirty = false;

  await refreshPdfJsForDoc(doc);
  if (doc.id === activeDocId) {
    await renderEntireWorkspace();
  } else {
    renderDocTabs();
  }
  return ckpt;
}

async function revertDocToCheckpoint(doc, ckptId) {
  const ckpt = doc.checkpoints.find((c) => c.id === ckptId);
  if (!ckpt) return;
  doc.bytes = ckpt.bytes.slice();
  doc.activeCheckpointId = ckpt.id;
  doc.annotations = [];
  doc.undoStack = [];
  doc.redoStack = [];
  doc.cropBox = null;
  doc.dirty = false;
  selectedAnnId = null;
  const meta = await inspectPdfDocument(doc.bytes);
  doc.pageCount = meta.pageCount || ckpt.pageCount;
  doc.pageSizes = meta.pageSizes || [];
  doc.currentPage = Math.min(doc.currentPage, doc.pageCount);
  doc.selectedPages = new Set([doc.currentPage]);
  await refreshPdfJsForDoc(doc);
  await renderEntireWorkspace();
  renderCheckpointModalList();
  showToast(`Reverted "${doc.name}" to Checkpoint v${ckpt.version} (${ckpt.label}).`, 'info');
}

async function bakeActiveEditsToCheckpoint(label = 'Saved canvas edits') {
  const doc = getActiveDoc();
  if (!doc) return null;
  const outBytes = await exportStudioDocument(doc);
  const ckpt = await commitBytesAsCheckpoint(doc, outBytes, label, { clearAnnotations: true });
  showToast(`Saved Checkpoint v${ckpt.version} (${formatBytes(ckpt.bytes.byteLength)}).`, 'success');
  return ckpt;
}

async function loadSamplePack() {
  try {
    const s1 = await createSamplePdf({
      title: 'Barnaby Farmstead Contract',
      pages: 3,
      accentRgb: [0.62, 0.17, 0.11],
      includeForm: true,
      includePii: true,
      filename: 'barnaby-contract.pdf',
    });
    const s2 = await createSamplePdf({
      title: 'Harvest Exhibit Ledger',
      pages: 2,
      accentRgb: [0.24, 0.36, 0.23],
      includeForm: false,
      includePii: false,
      filename: 'harvest-ledger.pdf',
    });
    const d1 = await openPdfAsTab(s1.file.name, s1.bytes, { activate: true });
    // Pre-populate 3 helpful bookmarks on sample doc 1 so Outlines panel shines immediately
    d1.bookmarks = [
      { id: uid('bm'), title: '1. Contract Overview', page: 1, level: 0 },
      { id: uid('bm'), title: '2. Terms & Sign-Off', page: 2, level: 0 },
      { id: uid('bm'), title: '3. Appendix & Form', page: 3, level: 0 },
    ];
    await openPdfAsTab(s2.file.name, s2.bytes, { activate: false });
    renderBookmarksPanel();
    renderPropertiesPanel();
    renderPipelinePreflight();
    showToast('Loaded 2 sample PDFs into Multi-Document Tabs (with AcroForm + PII test data)!', 'success');
  } catch (err) {
    showToast(friendlyPdfError(err), 'error');
  }
}

// ---- Workspace Rendering ----
async function renderEntireWorkspace() {
  renderDocTabs();
  updateGlobalControlsState();
  updateUndoRedoButtons();
  updateStatusBar();
  await renderCanvasPages();
  await renderThumbnailsPanel();
  renderBookmarksPanel();
  renderCommentsPanel();
  renderPropertiesPanel();
  renderInspector();
  renderPipelinePreflight();
  renderRedactBanner();
}

function refreshAfterAnnotationChange() {
  updateUndoRedoButtons();
  renderAllPageOverlays();
  renderCommentsPanel();
  renderPropertiesPanel();
  renderInspector();
  renderRedactBanner();
  renderDocTabs();
}

function renderDocTabs() {
  docTabsEl.innerHTML = docs
    .map((d) => {
      const isActive = d.id === activeDocId;
      const dirtyMark = d.dirty || d.annotations.length ? '*' : '';
      return `
        <div class="ps-doctab${isActive ? ' is-active' : ''}" role="tab" aria-selected="${isActive}" data-doc-id="${d.id}" tabindex="0">
          <span class="ps-doctab-name" title="${escapeHtml(d.name)}">${escapeHtml(d.name)}${dirtyMark}</span>
          <span class="ps-doctab-pg">${d.pageCount}p</span>
          <button type="button" class="ps-doctab-close" data-close-doc="${d.id}" aria-label="Close ${escapeHtml(d.name)}">&times;</button>
        </div>
      `;
    })
    .join('');

  docTabsEl.querySelectorAll('.ps-doctab').forEach((tab) => {
    tab.addEventListener('click', async (e) => {
      if (e.target.closest('[data-close-doc]')) return;
      const id = tab.getAttribute('data-doc-id');
      if (id && id !== activeDocId) {
        activeDocId = id;
        selectedAnnId = null;
        await renderEntireWorkspace();
      }
    });
  });

  docTabsEl.querySelectorAll('[data-close-doc]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = btn.getAttribute('data-close-doc');
      const cached = pdfJsCache.get(id);
      if (cached) {
        try { await cached.destroy(); } catch {}
        pdfJsCache.delete(id);
      }
      docs = docs.filter((d) => d.id !== id);
      if (activeDocId === id) {
        activeDocId = docs[0]?.id || null;
        selectedAnnId = null;
      }
      await renderEntireWorkspace();
    });
  });
}

function updateGlobalControlsState() {
  const doc = getActiveDoc();
  const hasDoc = Boolean(doc);
  const ckpt = getActiveCheckpoint(doc);

  exportBtn.disabled = !hasDoc;
  printBtn.disabled = !hasDoc;
  protectBtn.disabled = !hasDoc;
  ckptBtn.disabled = !hasDoc;
  bakeCkptBtn.disabled = !hasDoc;
  openCkptModalBtn.disabled = !hasDoc;
  addBmBtn.disabled = !hasDoc;
  scrubMetaBtn.disabled = !hasDoc;
  addAttachBtn.disabled = !hasDoc;
  pushAllPanesBtn.disabled = !hasDoc || openPanes.length === 0;
  saveProjectBtn.disabled = !hasDoc && pipelineSteps.length === 0;
  mergeTabsBtn.disabled = docs.length < 2;
  compareTabsBtn.disabled = docs.length < 2;

  prevPgBtn.disabled = !hasDoc || doc.currentPage <= 1;
  nextPgBtn.disabled = !hasDoc || doc.currentPage >= doc.pageCount;
  pageInput.disabled = !hasDoc;
  zoomOutBtn.disabled = !hasDoc;
  zoomInBtn.disabled = !hasDoc;
  zoomSelect.disabled = !hasDoc;
  fitWidthBtn.disabled = !hasDoc;
  fitPageBtn.disabled = !hasDoc;

  ['ps-pg-rot-ccw', 'ps-pg-rot-cw', 'ps-pg-dup', 'ps-pg-blank', 'ps-pg-insert-pdf', 'ps-pg-extract', 'ps-pg-del'].forEach((id) => {
    const el = $(id);
    if (el) el.disabled = !hasDoc;
  });

  if (ckpt) {
    ckptBadge.textContent = `v${ckpt.version}`;
    inspCkptLabel.textContent = `v${ckpt.version} (${doc.checkpoints.length} total)`;
  } else {
    ckptBadge.textContent = 'v0';
    inspCkptLabel.textContent = 'No doc';
  }
}

function updateStatusBar() {
  const doc = getActiveDoc();
  if (!doc) {
    pageInput.value = '1';
    pageTotalEl.textContent = '0';
    statusDocInfoEl.textContent = 'No document';
    statusToolHintEl.textContent = 'Ready · Open a PDF or load Sample Pack';
    return;
  }

  pageInput.max = String(doc.pageCount);
  pageInput.value = String(doc.currentPage);
  pageTotalEl.textContent = String(doc.pageCount);
  prevPgBtn.disabled = doc.currentPage <= 1;
  nextPgBtn.disabled = doc.currentPage >= doc.pageCount;

  const pSize = doc.pageSizes[doc.currentPage - 1];
  const dimTxt = pSize ? `${pSize.width}×${pSize.height} pt` : 'A4';
  statusDocInfoEl.textContent = `${dimTxt} · ${formatBytes(doc.bytes.byteLength)}`;

  const hints = {
    select: 'Select: click object to edit, drag to move, drag corner handle to resize',
    hand: 'Hand Pan: click & drag anywhere on desk to scroll',
    text: 'Text Box: click or drag on page to place styled text',
    highlight: 'Highlight: drag across any text area',
    underline: 'Underline: drag beneath text line',
    strike: 'Strikethrough: drag across text line',
    note: 'Sticky Note: click page to drop a review comment pin',
    ink: 'Ink Pen: drag smoothly to draw freehand strokes',
    marker: 'Highlighter Pen: drag semi-transparent marker stroke',
    shape: `Shape (${activeShapeType}): click & drag on page to draw`,
    image: activePendingImage ? 'Image ready: click on page to place image' : 'Pick an image to insert onto page',
    stamp: `Stamp (${activeStampPreset.text}): click on page to stamp`,
    signature: activePendingSignature ? 'Signature ready: click on page to sign' : 'Open E-Signature Drawer to draw/type/pick signature',
    redact: 'Redact: drag over sensitive details, then click Apply Permanent Redactions',
    form: `Form Builder (${activeFormFieldType}): drag on page to create fillable field`,
    link: 'Hyperlink: drag region to add clickable URL or internal page link',
    crop: 'Crop: drag box on page to set crop region, then click Apply Crop in Inspector',
    measure: `Measure (${toolDefaults.unit}): drag between 2 points for distance & area`,
  };
  statusToolHintEl.textContent = hints[activeTool] || 'Ready';
}

function renderRedactBanner() {
  const doc = getActiveDoc();
  const marks = doc ? doc.annotations.filter((a) => a.type === 'redact') : [];
  if (!marks.length) {
    redactBannerEl.classList.add('hidden');
    return;
  }
  redactBannerEl.classList.remove('hidden');
  redactBannerTextEl.textContent = `${marks.length} redaction box(es) marked — click Apply Permanent Redactions to pixel-burn & destroy underlying text.`;
}

// ---- High-DPI Canvas Rendering & Interactive SVG Overlay ----
async function renderCanvasPages() {
  const epoch = ++renderEpoch;
  const doc = getActiveDoc();

  if (!doc) {
    emptyCanvasEl.classList.remove('hidden');
    pagesViewportEl.classList.add('hidden');
    pagesViewportEl.innerHTML = '';
    return;
  }

  emptyCanvasEl.classList.add('hidden');
  pagesViewportEl.classList.remove('hidden');
  canvasStageEl.dataset.viewMode = viewMode;
  canvasStageEl.classList.toggle('is-hand-mode', activeTool === 'hand');

  const pdfJsDoc = pdfJsCache.get(doc.id) || (await refreshPdfJsForDoc(doc));
  if (epoch !== renderEpoch) return;

  let pageNumbers = [];
  if (viewMode === 'single') {
    pageNumbers = [doc.currentPage];
  } else {
    pageNumbers = Array.from({ length: doc.pageCount }, (_, i) => i + 1);
  }

  pagesViewportEl.innerHTML = '';
  const dpr = Math.min(2, window.devicePixelRatio || 1);

  for (const pNum of pageNumbers) {
    if (epoch !== renderEpoch) return;
    const page = await pdfJsDoc.getPage(pNum);
    const cssVp = page.getViewport({ scale: zoom });
    const renderVp = page.getViewport({ scale: zoom * dpr });

    const shell = document.createElement('div');
    shell.className = 'ps-page-shell';
    shell.dataset.page = String(pNum);

    const badge = document.createElement('div');
    badge.className = 'ps-page-badge';
    badge.textContent = `Page ${pNum} of ${doc.pageCount}`;

    const wrap = document.createElement('div');
    wrap.className = 'ps-page-wrap';
    wrap.dataset.page = String(pNum);
    wrap.style.width = `${Math.round(cssVp.width)}px`;
    wrap.style.height = `${Math.round(cssVp.height)}px`;

    const canvas = document.createElement('canvas');
    canvas.className = 'ps-pdf-canvas';
    canvas.width = Math.max(1, Math.round(renderVp.width));
    canvas.height = Math.max(1, Math.round(renderVp.height));
    canvas.style.width = `${Math.round(cssVp.width)}px`;
    canvas.style.height = `${Math.round(cssVp.height)}px`;

    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: renderVp }).promise;
    if (epoch !== renderEpoch) return;

    const searchLayer = document.createElement('div');
    searchLayer.className = 'ps-search-layer';
    searchLayer.dataset.searchPage = String(pNum);

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', `ps-overlay-svg ${activeTool === 'select' ? 'is-select' : 'is-drawing'}`);
    svg.setAttribute('viewBox', `0 0 ${Math.round(cssVp.width)} ${Math.round(cssVp.height)}`);
    svg.dataset.page = String(pNum);
    svg.dataset.baseW = String(page.getViewport({ scale: 1 }).width);
    svg.dataset.baseH = String(page.getViewport({ scale: 1 }).height);

    bindSvgPageInteractions(svg, wrap, pNum);

    wrap.append(canvas, searchLayer, svg);
    shell.append(badge, wrap);
    pagesViewportEl.appendChild(shell);
  }

  renderAllPageOverlays();
  renderSearchHighlights();
}

function renderSearchHighlights() {
  const doc = getActiveDoc();
  pagesViewportEl.querySelectorAll('.ps-search-layer').forEach((layer) => {
    layer.innerHTML = '';
    if (!doc || !doc.searchMatches.length) return;
    const pNum = Number(layer.dataset.searchPage);
    doc.searchMatches.forEach((m, idx) => {
      if (m.page !== pNum) return;
      const hit = document.createElement('div');
      hit.className = `ps-search-hit${idx === doc.searchActiveIdx ? ' is-current' : ''}`;
      hit.style.left = `${m.xNorm * 100}%`;
      hit.style.top = `${m.yNorm * 100}%`;
      hit.style.width = `${m.wNorm * 100}%`;
      hit.style.height = `${m.hNorm * 100}%`;
      layer.appendChild(hit);
    });
  });

  if (doc && doc.searchMatches.length) {
    findCountEl.textContent = `${doc.searchActiveIdx + 1} / ${doc.searchMatches.length}`;
  } else {
    findCountEl.textContent = '0 / 0';
  }
}

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function renderAllPageOverlays() {
  const doc = getActiveDoc();
  if (!doc) return;

  pagesViewportEl.querySelectorAll('.ps-overlay-svg').forEach((svg) => {
    const pNum = Number(svg.dataset.page);
    const vb = svg.viewBox.baseVal;
    const W = vb.width || svg.clientWidth || 600;
    const H = vb.height || svg.clientHeight || 840;
    const baseW = Number(svg.dataset.baseW) || 595.28;
    const baseH = Number(svg.dataset.baseH) || 841.89;

    svg.setAttribute('class', `ps-overlay-svg ${activeTool === 'select' || activeTool === 'hand' ? 'is-select' : 'is-drawing'}`);
    svg.innerHTML = '';

    // 1. Render annotations belonging to this page
    const pageAnns = doc.annotations.filter((a) => a.page === pNum);
    for (const ann of pageAnns) {
      const g = svgEl('g', { class: 'ps-ann-group', 'data-ann-id': ann.id });
      const x = (ann.x || 0) * W;
      const y = (ann.y || 0) * H;
      const w = (ann.w || 0.12) * W;
      const h = (ann.h || 0.04) * H;
      const op = ann.opacity !== undefined ? ann.opacity : 1;

      switch (ann.type) {
        case 'text': {
          if (ann.fillColor && ann.fillColor !== 'transparent') {
            g.appendChild(svgEl('rect', { x, y, width: w, height: h, fill: ann.fillColor, 'fill-opacity': 0.9, rx: 2 }));
          }
          const lines = String(ann.text || 'Text').split('\n');
          const fSize = Math.max(8, (ann.fontSize || 14) * zoom);
          lines.forEach((line, i) => {
            const t = svgEl('text', {
              x: x + 3,
              y: y + fSize * (i * 1.25 + 1),
              fill: ann.color || '#1D1510',
              'fill-opacity': op,
              'font-size': fSize,
              'font-weight': ann.bold ? '700' : '400',
              'font-family': ann.fontFamily === 'Times' ? 'Georgia, serif' : ann.fontFamily === 'Courier' ? 'Courier New, monospace' : 'Helvetica, Arial, sans-serif',
            });
            t.textContent = line;
            g.appendChild(t);
          });
          break;
        }
        case 'highlight': {
          g.appendChild(svgEl('rect', { x, y, width: w, height: h, fill: ann.color || '#F2D479', 'fill-opacity': Math.min(0.46, op), rx: 1 }));
          break;
        }
        case 'underline': {
          g.appendChild(svgEl('line', { x1: x, y1: y + h, x2: x + w, y2: y + h, stroke: ann.color || '#9E2B1C', 'stroke-width': Math.max(2, (ann.strokeWidth || 2) * zoom), 'stroke-opacity': op }));
          break;
        }
        case 'strike': {
          g.appendChild(svgEl('line', { x1: x, y1: y + h / 2, x2: x + w, y2: y + h / 2, stroke: ann.color || '#9E2B1C', 'stroke-width': Math.max(2, (ann.strokeWidth || 2) * zoom), 'stroke-opacity': op }));
          break;
        }
        case 'note': {
          const sz = Math.max(22, 22 * zoom);
          g.appendChild(svgEl('rect', { x, y, width: sz, height: sz, rx: 3, fill: ann.resolved ? '#DCE3CE' : '#F2D479', stroke: '#1D1510', 'stroke-width': 2 }));
          const t = svgEl('text', { x: x + sz / 2, y: y + sz * 0.68, 'text-anchor': 'middle', fill: '#1D1510', 'font-size': sz * 0.56, 'font-weight': '800', 'font-family': 'Courier Prime, monospace' });
          t.textContent = ann.resolved ? '✓' : 'N';
          g.appendChild(t);
          break;
        }
        case 'ink':
        case 'marker': {
          const pts = (ann.points || []).map((p) => `${(p.x * W).toFixed(1)},${(p.y * H).toFixed(1)}`).join(' ');
          g.appendChild(svgEl('polyline', {
            points: pts,
            fill: 'none',
            stroke: ann.color || '#1D1510',
            'stroke-width': Math.max(1.5, (ann.strokeWidth || (ann.type === 'marker' ? 10 : 2.5)) * zoom),
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
            'stroke-opacity': ann.type === 'marker' ? Math.min(0.4, op) : op,
          }));
          break;
        }
        case 'rect': {
          g.appendChild(svgEl('rect', {
            x, y, width: w, height: h,
            fill: ann.fillColor || 'none',
            'fill-opacity': ann.fillColor ? 0.22 : 0,
            stroke: ann.color || '#9E2B1C',
            'stroke-width': Math.max(1.5, (ann.strokeWidth || 2) * zoom),
            'stroke-opacity': op,
          }));
          break;
        }
        case 'ellipse': {
          g.appendChild(svgEl('ellipse', {
            cx: x + w / 2, cy: y + h / 2, rx: Math.max(2, w / 2), ry: Math.max(2, h / 2),
            fill: ann.fillColor || 'none',
            'fill-opacity': ann.fillColor ? 0.22 : 0,
            stroke: ann.color || '#9E2B1C',
            'stroke-width': Math.max(1.5, (ann.strokeWidth || 2) * zoom),
            'stroke-opacity': op,
          }));
          break;
        }
        case 'line':
        case 'arrow': {
          const sx = (ann.x1 ?? ann.x) * W;
          const sy = (ann.y1 ?? ann.y) * H;
          const ex = (ann.x2 ?? (ann.x + ann.w)) * W;
          const ey = (ann.y2 ?? (ann.y + ann.h)) * H;
          const sw = Math.max(1.5, (ann.strokeWidth || 2.2) * zoom);
          g.appendChild(svgEl('line', { x1: sx, y1: sy, x2: ex, y2: ey, stroke: ann.color || '#9E2B1C', 'stroke-width': sw, 'stroke-opacity': op }));
          if (ann.type === 'arrow') {
            const ang = Math.atan2(ey - sy, ex - sx);
            const head = Math.max(9, sw * 4);
            const p1 = `${(ex - head * Math.cos(ang - 0.5)).toFixed(1)},${(ey - head * Math.sin(ang - 0.5)).toFixed(1)}`;
            const p2 = `${(ex - head * Math.cos(ang + 0.5)).toFixed(1)},${(ey - head * Math.sin(ang + 0.5)).toFixed(1)}`;
            g.appendChild(svgEl('polyline', { points: `${p1} ${ex.toFixed(1)},${ey.toFixed(1)} ${p2}`, fill: 'none', stroke: ann.color || '#9E2B1C', 'stroke-width': sw }));
          }
          break;
        }
        case 'callout': {
          g.appendChild(svgEl('rect', { x, y, width: w, height: h, rx: 3, fill: '#FBF6EA', 'fill-opacity': 0.94, stroke: ann.color || '#9E2B1C', 'stroke-width': 2 }));
          g.appendChild(svgEl('line', { x1: x + 12, y1: y + h, x2: x - 12, y2: y + h + 14, stroke: ann.color || '#9E2B1C', 'stroke-width': 2 }));
          const t = svgEl('text', { x: x + 7, y: y + Math.max(15, 16 * zoom), fill: ann.color || '#1D1510', 'font-size': Math.max(10, (ann.fontSize || 11) * zoom), 'font-weight': '700', 'font-family': 'Bitter, serif' });
          t.textContent = ann.text || 'Callout note';
          g.appendChild(t);
          break;
        }
        case 'stamp': {
          const rot = ann.rotation ?? -8;
          const sg = svgEl('g', { transform: `rotate(${rot} ${x + w / 2} ${y + h / 2})` });
          sg.appendChild(svgEl('rect', {
            x, y, width: w, height: h, rx: 3,
            fill: '#FBF6EA', 'fill-opacity': 0.8,
            stroke: ann.color || '#9E2B1C', 'stroke-width': 3,
          }));
          const mainSz = Math.max(11, Math.min(26, h * 0.42, (w * 0.86) / Math.max(4, String(ann.text || 'APPROVED').length * 0.65)));
          const lbl = svgEl('text', {
            x: x + w / 2, y: y + (ann.subtext ? h * 0.50 : h * 0.64),
            'text-anchor': 'middle', fill: ann.color || '#9E2B1C',
            'font-size': mainSz, 'font-weight': '800', 'font-family': 'Courier Prime, monospace',
            'letter-spacing': '1',
          });
          lbl.textContent = String(ann.text || 'APPROVED').toUpperCase();
          sg.appendChild(lbl);
          if (ann.subtext) {
            const subSz = Math.max(7, Math.min(mainSz * 0.42, (w * 0.88) / Math.max(8, String(ann.subtext).length * 0.62)));
            const sub = svgEl('text', {
              x: x + w / 2, y: y + h * 0.80,
              'text-anchor': 'middle', fill: ann.color || '#9E2B1C',
              'font-size': subSz, 'font-weight': '700', 'font-family': 'Courier Prime, monospace',
            });
            sub.textContent = ann.subtext;
            sg.appendChild(sub);
          }
          g.appendChild(sg);
          break;
        }
        case 'image':
        case 'signature': {
          if (ann.dataUrl) {
            const img = svgEl('image', { x, y, width: w, height: h, href: ann.dataUrl, preserveAspectRatio: 'xMidYMid meet', opacity: op });
            g.appendChild(img);
          }
          break;
        }
        case 'redact': {
          g.appendChild(svgEl('rect', {
            x, y, width: w, height: h,
            fill: ann.color || '#000000', 'fill-opacity': 0.82,
            stroke: '#9E2B1C', 'stroke-width': 2, 'stroke-dasharray': '5 3',
          }));
          const lbl = svgEl('text', {
            x: x + w / 2, y: y + h / 2 + 4, 'text-anchor': 'middle',
            fill: '#FBF6EA', 'font-size': Math.max(9, Math.min(13, h * 0.45)), 'font-weight': '700', 'font-family': 'Courier Prime, monospace',
          });
          lbl.textContent = ann.overlayText || 'REDACT (PENDING)';
          g.appendChild(lbl);
          break;
        }
        case 'form-field': {
          g.appendChild(svgEl('rect', {
            x, y, width: w, height: h, rx: 2,
            fill: 'rgba(62, 92, 58, 0.14)', stroke: '#294026', 'stroke-width': 1.8, 'stroke-dasharray': '4 2',
          }));
          const lbl = svgEl('text', {
            x: x + 5, y: y + Math.min(h - 4, 14),
            fill: '#294026', 'font-size': 10, 'font-weight': '700', 'font-family': 'Courier Prime, monospace',
          });
          lbl.textContent = `[${ann.fieldType || 'text'}] ${ann.fieldName || 'field'}`;
          g.appendChild(lbl);
          break;
        }
        case 'link': {
          g.appendChild(svgEl('rect', {
            x, y, width: w, height: h, rx: 2,
            fill: 'rgba(27, 54, 93, 0.13)', stroke: '#1B365D', 'stroke-width': 1.8, 'stroke-dasharray': '4 2',
          }));
          const lbl = svgEl('text', {
            x: x + 5, y: y + Math.min(h - 4, 13),
            fill: '#1B365D', 'font-size': 10, 'font-weight': '700', 'font-family': 'Courier Prime, monospace',
          });
          lbl.textContent = ann.linkMode === 'page' ? `→ Page ${ann.targetPage || 1}` : `URL: ${String(ann.url || '').slice(0, 26)}`;
          g.appendChild(lbl);
          break;
        }
        case 'measure': {
          const sx = (ann.x1 ?? ann.x) * W;
          const sy = (ann.y1 ?? ann.y) * H;
          const ex = (ann.x2 ?? (ann.x + ann.w)) * W;
          const ey = (ann.y2 ?? (ann.y + ann.h)) * H;
          const dxPt = Math.abs((ann.x2 - ann.x1) * baseW);
          const dyPt = Math.abs((ann.y2 - ann.y1) * baseH);
          const distPt = Math.hypot(dxPt, dyPt);
          const areaPt2 = dxPt * dyPt;
          const u = ann.unit || toolDefaults.unit;
          g.appendChild(svgEl('rect', {
            x: Math.min(sx, ex), y: Math.min(sy, ey), width: Math.abs(ex - sx), height: Math.abs(ey - sy),
            fill: 'rgba(196, 136, 41, 0.12)', stroke: '#C48829', 'stroke-width': 1, 'stroke-dasharray': '3 3',
          }));
          g.appendChild(svgEl('line', { x1: sx, y1: sy, x2: ex, y2: ey, stroke: '#9E2B1C', 'stroke-width': 2.2 }));
          g.appendChild(svgEl('circle', { cx: sx, cy: sy, r: 4, fill: '#9E2B1C' }));
          g.appendChild(svgEl('circle', { cx: ex, cy: ey, r: 4, fill: '#9E2B1C' }));
          const mx = (sx + ex) / 2;
          const my = (sy + ey) / 2 - 8;
          const textStr = `L: ${formatMeasure(distPt, u)} · A: ${formatArea(areaPt2, u)}`;
          const bgW = Math.max(115, textStr.length * 6.5);
          g.appendChild(svgEl('rect', { x: mx - bgW / 2, y: my - 13, width: bgW, height: 18, rx: 2, fill: '#1D1510' }));
          const t = svgEl('text', { x: mx, y: my, 'text-anchor': 'middle', fill: '#FBF6EA', 'font-size': 10, 'font-weight': '700', 'font-family': 'Courier Prime, monospace' });
          t.textContent = textStr;
          g.appendChild(t);
          break;
        }
        default:
          break;
      }

      // Selection bounding box & SE resize handle
      if (ann.id === selectedAnnId) {
        let bx = x, by = y, bw = w, bh = h;
        if (ann.type === 'ink' || ann.type === 'marker') {
          const xs = (ann.points || []).map((p) => p.x * W);
          const ys = (ann.points || []).map((p) => p.y * H);
          if (xs.length) {
            bx = Math.min(...xs) - 4;
            by = Math.min(...ys) - 4;
            bw = Math.max(16, Math.max(...xs) - bx + 4);
            bh = Math.max(16, Math.max(...ys) - by + 4);
          }
        } else if (ann.type === 'line' || ann.type === 'arrow' || ann.type === 'measure') {
          bx = Math.min(ann.x1, ann.x2) * W - 4;
          by = Math.min(ann.y1, ann.y2) * H - 4;
          bw = Math.max(16, Math.abs(ann.x2 - ann.x1) * W + 8);
          bh = Math.max(16, Math.abs(ann.y2 - ann.y1) * H + 8);
        } else if (ann.type === 'note') {
          bw = bh = Math.max(22, 22 * zoom);
        }

        g.appendChild(svgEl('rect', {
          x: bx - 3, y: by - 3, width: bw + 6, height: bh + 6,
          fill: 'none', stroke: '#9E2B1C', 'stroke-width': 1.6, 'stroke-dasharray': '4 3',
        }));

        if (!['note', 'ink', 'marker', 'line', 'arrow', 'measure'].includes(ann.type)) {
          g.appendChild(svgEl('rect', {
            class: 'ps-handle',
            'data-resize-ann': ann.id,
            x: bx + bw - 2,
            y: by + bh - 2,
            width: 10,
            height: 10,
            rx: 1,
          }));
        }
      }

      svg.appendChild(g);
    }

    // 2. Render interactive Crop Box overlay if Crop tool is active on this page
    if (activeTool === 'crop' && doc.cropBox && doc.cropBox.page === pNum) {
      const cb = doc.cropBox;
      const cx = cb.x * W, cy = cb.y * H, cw = cb.w * W, ch = cb.h * H;
      svg.appendChild(svgEl('rect', { class: 'ps-crop-dim', x: 0, y: 0, width: W, height: cy }));
      svg.appendChild(svgEl('rect', { class: 'ps-crop-dim', x: 0, y: cy + ch, width: W, height: Math.max(0, H - cy - ch) }));
      svg.appendChild(svgEl('rect', { class: 'ps-crop-dim', x: 0, y: cy, width: cx, height: ch }));
      svg.appendChild(svgEl('rect', { class: 'ps-crop-dim', x: cx + cw, y: cy, width: Math.max(0, W - cx - cw), height: ch }));
      svg.appendChild(svgEl('rect', { x: cx, y: cy, width: cw, height: ch, fill: 'none', stroke: '#D9A03C', 'stroke-width': 2.5, 'stroke-dasharray': '6 3' }));
      svg.appendChild(svgEl('rect', { class: 'ps-handle', 'data-crop-handle': 'se', x: cx + cw - 5, y: cy + ch - 5, width: 11, height: 11 }));
    }
  });
}

function bindSvgPageInteractions(svg, wrap, pageNum) {
  let dragState = null;

  const getNormPos = (e) => {
    const rect = svg.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    return { x, y };
  };

  svg.addEventListener('pointermove', (e) => {
    const doc = getActiveDoc();
    if (!doc) return;
    const pos = getNormPos(e);
    const baseW = Number(svg.dataset.baseW) || 595.28;
    const baseH = Number(svg.dataset.baseH) || 841.89;
    statusCoordsEl.textContent = `X: ${formatMeasure(pos.x * baseW)} · Y: ${formatMeasure(pos.y * baseH)}`;

    if (!dragState) return;
    e.preventDefault();

    if (dragState.kind === 'move') {
      const ann = doc.annotations.find((a) => a.id === dragState.annId);
      if (!ann) return;
      const dx = pos.x - dragState.startX;
      const dy = pos.y - dragState.startY;
      if (ann.type === 'ink' || ann.type === 'marker') {
        ann.points = dragState.origPoints.map((p) => ({ x: Math.max(0, Math.min(1, p.x + dx)), y: Math.max(0, Math.min(1, p.y + dy)) }));
      } else if (ann.type === 'line' || ann.type === 'arrow' || ann.type === 'measure') {
        ann.x1 = dragState.orig.x1 + dx;
        ann.y1 = dragState.orig.y1 + dy;
        ann.x2 = dragState.orig.x2 + dx;
        ann.y2 = dragState.orig.y2 + dy;
      } else {
        ann.x = Math.max(0, Math.min(1 - (ann.w || 0.04), dragState.orig.x + dx));
        ann.y = Math.max(0, Math.min(1 - (ann.h || 0.04), dragState.orig.y + dy));
      }
      renderAllPageOverlays();
      return;
    }

    if (dragState.kind === 'resize') {
      const ann = doc.annotations.find((a) => a.id === dragState.annId);
      if (!ann) return;
      ann.w = Math.max(0.03, Math.min(1 - ann.x, pos.x - ann.x));
      ann.h = Math.max(0.02, Math.min(1 - ann.y, pos.y - ann.y));
      renderAllPageOverlays();
      return;
    }

    if (dragState.kind === 'crop-resize') {
      if (!doc.cropBox) return;
      doc.cropBox.w = Math.max(0.1, Math.min(1 - doc.cropBox.x, pos.x - doc.cropBox.x));
      doc.cropBox.h = Math.max(0.1, Math.min(1 - doc.cropBox.y, pos.y - doc.cropBox.y));
      renderAllPageOverlays();
      renderInspector();
      return;
    }

    if (dragState.kind === 'create-crop') {
      doc.cropBox = {
        page: pageNum,
        x: Math.min(dragState.startX, pos.x),
        y: Math.min(dragState.startY, pos.y),
        w: Math.max(0.08, Math.abs(pos.x - dragState.startX)),
        h: Math.max(0.08, Math.abs(pos.y - dragState.startY)),
      };
      renderAllPageOverlays();
      return;
    }

    if (dragState.kind === 'create-freehand') {
      dragState.ann.points.push({ x: pos.x, y: pos.y });
      renderAllPageOverlays();
      return;
    }

    if (dragState.kind === 'create-line') {
      dragState.ann.x2 = pos.x;
      dragState.ann.y2 = pos.y;
      renderAllPageOverlays();
      return;
    }

    if (dragState.kind === 'create-box') {
      dragState.ann.x = Math.min(dragState.startX, pos.x);
      dragState.ann.y = Math.min(dragState.startY, pos.y);
      dragState.ann.w = Math.max(0.025, Math.abs(pos.x - dragState.startX));
      dragState.ann.h = Math.max(0.018, Math.abs(pos.y - dragState.startY));
      renderAllPageOverlays();
    }
  });

  svg.addEventListener('pointerdown', (e) => {
    const doc = getActiveDoc();
    if (!doc || activeTool === 'hand') return;
    if (e.button !== 0) return;

    doc.currentPage = pageNum;
    pageInput.value = String(pageNum);
    const pos = getNormPos(e);

    // Check Crop handle drag
    if (e.target.closest('[data-crop-handle]')) {
      svg.setPointerCapture(e.pointerId);
      dragState = { kind: 'crop-resize' };
      return;
    }

    // Check Resize handle
    const resizeTarget = e.target.closest('[data-resize-ann]');
    if (resizeTarget) {
      const annId = resizeTarget.getAttribute('data-resize-ann');
      pushUndo(doc);
      svg.setPointerCapture(e.pointerId);
      dragState = { kind: 'resize', annId };
      return;
    }

    // Select or drag existing annotation in Select mode
    const hitGroup = e.target.closest('.ps-ann-group');
    if (activeTool === 'select') {
      if (hitGroup) {
        const annId = hitGroup.getAttribute('data-ann-id');
        selectedAnnId = annId;
        const ann = doc.annotations.find((a) => a.id === annId);
        if (ann) {
          pushUndo(doc);
          svg.setPointerCapture(e.pointerId);
          dragState = {
            kind: 'move',
            annId,
            startX: pos.x,
            startY: pos.y,
            orig: { x: ann.x, y: ann.y, x1: ann.x1, y1: ann.y1, x2: ann.x2, y2: ann.y2 },
            origPoints: ann.points ? deepClone(ann.points) : null,
          };
        }
        renderAllPageOverlays();
        renderInspector();
        renderCommentsPanel();
      } else {
        selectedAnnId = null;
        renderAllPageOverlays();
        renderInspector();
      }
      return;
    }

    // ---- Creation Tools ----
    if (activeTool === 'crop') {
      doc.cropBox = { page: pageNum, x: pos.x, y: pos.y, w: 0.1, h: 0.1 };
      svg.setPointerCapture(e.pointerId);
      dragState = { kind: 'create-crop', startX: pos.x, startY: pos.y };
      renderAllPageOverlays();
      return;
    }

    if (activeTool === 'stamp') {
      pushUndo(doc);
      const ann = {
        id: uid('ann'),
        type: 'stamp',
        page: pageNum,
        x: Math.max(0.02, Math.min(0.68, pos.x - 0.14)),
        y: Math.max(0.02, Math.min(0.9, pos.y - 0.04)),
        w: 0.28,
        h: 0.085,
        text: activeStampPreset.text,
        subtext: activeStampPreset.dated ? `${toolDefaults.author} · ${todayDateLabel()}` : '',
        color: activeStampPreset.color,
        rotation: -8,
        opacity: 0.92,
        author: toolDefaults.author,
        createdAt: nowTimeLabel(),
        resolved: false,
      };
      doc.annotations.push(ann);
      selectedAnnId = ann.id;
      refreshAfterAnnotationChange();
      setActiveTool('select');
      return;
    }

    if (activeTool === 'signature') {
      if (!activePendingSignature) {
        openModal('ps-sig-modal');
        return;
      }
      pushUndo(doc);
      const ann = {
        id: uid('ann'),
        type: 'signature',
        page: pageNum,
        x: Math.max(0.02, Math.min(0.7, pos.x - 0.14)),
        y: Math.max(0.02, Math.min(0.9, pos.y - 0.04)),
        w: 0.28,
        h: 0.085,
        dataUrl: activePendingSignature,
        opacity: 1,
        author: toolDefaults.author,
        createdAt: nowTimeLabel(),
      };
      doc.annotations.push(ann);
      selectedAnnId = ann.id;
      refreshAfterAnnotationChange();
      setActiveTool('select');
      return;
    }

    if (activeTool === 'image') {
      if (!activePendingImage) {
        imageInput.click();
        return;
      }
      pushUndo(doc);
      const ann = {
        id: uid('ann'),
        type: 'image',
        page: pageNum,
        x: Math.max(0.02, Math.min(0.68, pos.x - 0.15)),
        y: Math.max(0.02, Math.min(0.8, pos.y - 0.1)),
        w: 0.3,
        h: 0.2,
        dataUrl: activePendingImage,
        opacity: 1,
        author: toolDefaults.author,
        createdAt: nowTimeLabel(),
      };
      doc.annotations.push(ann);
      selectedAnnId = ann.id;
      activePendingImage = null;
      refreshAfterAnnotationChange();
      setActiveTool('select');
      return;
    }

    if (activeTool === 'note') {
      pushUndo(doc);
      const ann = {
        id: uid('ann'),
        type: 'note',
        page: pageNum,
        x: pos.x,
        y: pos.y,
        w: 0.04,
        h: 0.03,
        text: 'Review note — edit comment in Inspector',
        author: toolDefaults.author,
        createdAt: nowTimeLabel(),
        resolved: false,
      };
      doc.annotations.push(ann);
      selectedAnnId = ann.id;
      refreshAfterAnnotationChange();
      setActiveTool('select');
      return;
    }

    if (activeTool === 'ink' || activeTool === 'marker') {
      pushUndo(doc);
      const ann = {
        id: uid('ann'),
        type: activeTool,
        page: pageNum,
        points: [{ x: pos.x, y: pos.y }],
        color: activeTool === 'marker' ? toolDefaults.highlightColor : toolDefaults.color,
        strokeWidth: activeTool === 'marker' ? 12 : toolDefaults.strokeWidth,
        opacity: activeTool === 'marker' ? 0.38 : toolDefaults.opacity,
        author: toolDefaults.author,
        createdAt: nowTimeLabel(),
      };
      doc.annotations.push(ann);
      selectedAnnId = ann.id;
      svg.setPointerCapture(e.pointerId);
      dragState = { kind: 'create-freehand', ann };
      renderAllPageOverlays();
      return;
    }

    if (
      activeTool === 'measure' ||
      (activeTool === 'shape' && (activeShapeType === 'line' || activeShapeType === 'arrow'))
    ) {
      pushUndo(doc);
      const type = activeTool === 'measure' ? 'measure' : activeShapeType;
      const ann = {
        id: uid('ann'),
        type,
        page: pageNum,
        x1: pos.x,
        y1: pos.y,
        x2: pos.x + 0.005,
        y2: pos.y + 0.005,
        color: toolDefaults.color,
        strokeWidth: toolDefaults.strokeWidth,
        opacity: toolDefaults.opacity,
        unit: toolDefaults.unit,
        author: toolDefaults.author,
        createdAt: nowTimeLabel(),
      };
      doc.annotations.push(ann);
      selectedAnnId = ann.id;
      svg.setPointerCapture(e.pointerId);
      dragState = { kind: 'create-line', ann };
      renderAllPageOverlays();
      return;
    }

    // Box-based tools: text, highlight, underline, strike, rect, ellipse, callout, redact, form, link
    pushUndo(doc);
    let type = activeTool;
    if (activeTool === 'shape') type = activeShapeType;
    if (activeTool === 'form') type = 'form-field';

    const ann = {
      id: uid('ann'),
      type,
      page: pageNum,
      x: pos.x,
      y: pos.y,
      w: type === 'text' ? 0.28 : 0.06,
      h: type === 'text' ? 0.05 : 0.025,
      color: type === 'highlight' ? toolDefaults.highlightColor : type === 'redact' ? '#000000' : toolDefaults.color,
      fillColor: type === 'text' ? '' : toolDefaults.fillColor,
      strokeWidth: toolDefaults.strokeWidth,
      opacity: type === 'highlight' ? 0.42 : toolDefaults.opacity,
      fontSize: toolDefaults.fontSize,
      fontFamily: toolDefaults.fontFamily,
      bold: toolDefaults.bold,
      text: type === 'text' ? 'New Studio Text' : type === 'callout' ? 'Callout review note' : '',
      overlayText: type === 'redact' ? 'REDACTED' : '',
      fieldName: type === 'form-field' ? `field_${doc.annotations.length + 1}` : undefined,
      fieldType: type === 'form-field' ? activeFormFieldType : undefined,
      options: type === 'form-field' ? 'Approved, Needs Review, Rejected' : undefined,
      linkMode: type === 'link' ? activeLinkMode : undefined,
      url: type === 'link' ? 'https://angadsinghkataria.github.io/PorkFolio/' : undefined,
      targetPage: type === 'link' ? 1 : undefined,
      author: toolDefaults.author,
      createdAt: nowTimeLabel(),
      resolved: false,
    };

    doc.annotations.push(ann);
    selectedAnnId = ann.id;
    svg.setPointerCapture(e.pointerId);
    dragState = { kind: 'create-box', ann, startX: pos.x, startY: pos.y };
    renderAllPageOverlays();
  });

  const finishDrag = () => {
    if (!dragState) return;
    const finished = dragState;
    dragState = null;

    if (finished.kind === 'create-box' && finished.ann.type === 'text') {
      if (finished.ann.w < 0.08) finished.ann.w = 0.28;
      if (finished.ann.h < 0.03) finished.ann.h = 0.048;
      openInlineTextEditor(wrap, finished.ann);
    }
    if (finished.kind === 'create-crop') {
      renderInspector();
      return;
    }
    refreshAfterAnnotationChange();
  };

  svg.addEventListener('pointerup', finishDrag);
  svg.addEventListener('pointercancel', finishDrag);

  svg.addEventListener('dblclick', (e) => {
    const doc = getActiveDoc();
    if (!doc) return;
    const hitGroup = e.target.closest('.ps-ann-group');
    if (!hitGroup) return;
    const ann = doc.annotations.find((a) => a.id === hitGroup.getAttribute('data-ann-id'));
    if (ann && (ann.type === 'text' || ann.type === 'callout' || ann.type === 'note')) {
      selectedAnnId = ann.id;
      openInlineTextEditor(wrap, ann);
    }
  });
}

function openInlineTextEditor(wrap, ann) {
  wrap.querySelectorAll('.ps-inline-editor').forEach((el) => el.remove());
  const ta = document.createElement('textarea');
  ta.className = 'ps-inline-editor';
  ta.value = ann.text || '';
  ta.style.left = `${ann.x * 100}%`;
  ta.style.top = `${ann.y * 100}%`;
  ta.style.minWidth = `${Math.max(140, (ann.w || 0.25) * wrap.clientWidth)}px`;
  ta.style.minHeight = `${Math.max(36, (ann.h || 0.05) * wrap.clientHeight)}px`;
  ta.style.fontSize = `${Math.max(11, (ann.fontSize || 14) * zoom)}px`;
  wrap.appendChild(ta);
  ta.focus();
  ta.select();

  const commit = () => {
    ann.text = ta.value;
    ta.remove();
    refreshAfterAnnotationChange();
  };

  ta.addEventListener('blur', commit);
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
      e.preventDefault();
      ta.blur();
    }
  });
}

// Hand Pan Dragging on Canvas Stage
let handPan = null;
canvasStageEl.addEventListener('pointerdown', (e) => {
  if (activeTool !== 'hand' || e.button !== 0) return;
  handPan = { x: e.clientX, y: e.clientY, sl: canvasStageEl.scrollLeft, st: canvasStageEl.scrollTop };
  canvasStageEl.classList.add('is-panning');
});
window.addEventListener('pointermove', (e) => {
  if (!handPan) return;
  canvasStageEl.scrollLeft = handPan.sl - (e.clientX - handPan.x);
  canvasStageEl.scrollTop = handPan.st - (e.clientY - handPan.y);
});
window.addEventListener('pointerup', () => {
  if (!handPan) return;
  handPan = null;
  canvasStageEl.classList.remove('is-panning');
});

// ---- LEFT RAIL PANEL 1: Thumbnails ----
async function renderThumbnailsPanel() {
  const epoch = ++thumbRenderEpoch;
  const doc = getActiveDoc();
  if (!doc) {
    thumbSelCountEl.textContent = '0 pages';
    thumbListEl.innerHTML = '<p class="ps-empty-note">Open a PDF to view, drag-reorder, rotate, duplicate, extract, or insert pages.</p>';
    return;
  }

  thumbSelCountEl.textContent = `${doc.selectedPages.size} sel / ${doc.pageCount}p`;
  const pdfJsDoc = pdfJsCache.get(doc.id);
  if (!pdfJsDoc) return;

  thumbListEl.innerHTML = '';
  for (let p = 1; p <= doc.pageCount; p++) {
    if (epoch !== thumbRenderEpoch) return;
    const card = document.createElement('div');
    card.className = `ps-thumb-card${p === doc.currentPage ? ' is-current' : ''}${doc.selectedPages.has(p) ? ' is-selected' : ''}`;
    card.draggable = true;
    card.dataset.thumbPage = String(p);

    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.className = 'ps-thumb-check';
    chk.checked = doc.selectedPages.has(p);
    chk.setAttribute('aria-label', `Select page ${p}`);
    chk.addEventListener('click', (e) => {
      e.stopPropagation();
      if (chk.checked) doc.selectedPages.add(p);
      else if (doc.selectedPages.size > 1) doc.selectedPages.delete(p);
      else chk.checked = true;
      card.classList.toggle('is-selected', chk.checked);
      thumbSelCountEl.textContent = `${doc.selectedPages.size} sel / ${doc.pageCount}p`;
    });

    const img = document.createElement('img');
    img.className = 'ps-thumb-img';
    img.alt = `Thumbnail page ${p}`;
    try {
      const { canvas } = await renderPageToCanvas(pdfJsDoc, p, { maxWidth: 112 });
      if (epoch !== thumbRenderEpoch) return;
      img.src = canvas.toDataURL('image/jpeg', 0.72);
    } catch {}
    if (epoch !== thumbRenderEpoch) return;

    const num = document.createElement('span');
    num.className = 'ps-thumb-num';
    num.textContent = `Page ${p}`;

    card.append(chk, img, num);

    card.addEventListener('click', () => {
      doc.currentPage = p;
      doc.selectedPages = new Set([p]);
      jumpToPage(p);
      renderThumbnailsPanel();
    });

    // HTML5 Drag & Drop Reorder
    card.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/plain', String(p));
    });
    card.addEventListener('dragover', (e) => {
      e.preventDefault();
      card.classList.add('is-drag-over');
    });
    card.addEventListener('dragleave', () => card.classList.remove('is-drag-over'));
    card.addEventListener('drop', async (e) => {
      e.preventDefault();
      card.classList.remove('is-drag-over');
      const fromPage = Number(e.dataTransfer.getData('text/plain'));
      const toPage = p;
      if (!fromPage || fromPage === toPage) return;
      const order = Array.from({ length: doc.pageCount }, (_, i) => i + 1);
      const [moved] = order.splice(fromPage - 1, 1);
      order.splice(toPage - 1, 0, moved);
      try {
        const reordered = await reorderPdfPages(doc.bytes, order);
        await commitBytesAsCheckpoint(doc, reordered, `Reordered page ${fromPage} → ${toPage}`);
        showToast(`Moved page ${fromPage} to position ${toPage}.`, 'success');
      } catch (err) {
        showToast(friendlyPdfError(err), 'error');
      }
    });

    thumbListEl.appendChild(card);
  }
}

function getSelectedPagesSorted(doc) {
  const arr = Array.from(doc.selectedPages || [doc.currentPage]).sort((a, b) => a - b);
  return arr.length ? arr : [doc.currentPage];
}

$('ps-pg-rot-ccw').addEventListener('click', async () => {
  const doc = getActiveDoc();
  if (!doc) return;
  const pages = getSelectedPagesSorted(doc);
  const out = await rotatePdfPages(doc.bytes, pages, -90);
  await commitBytesAsCheckpoint(doc, out, `Rotated page(s) ${pages.join(', ')} 90° CCW`);
  showToast(`Rotated ${pages.length} page(s) 90° CCW.`, 'success');
});

$('ps-pg-rot-cw').addEventListener('click', async () => {
  const doc = getActiveDoc();
  if (!doc) return;
  const pages = getSelectedPagesSorted(doc);
  const out = await rotatePdfPages(doc.bytes, pages, 90);
  await commitBytesAsCheckpoint(doc, out, `Rotated page(s) ${pages.join(', ')} 90° CW`);
  showToast(`Rotated ${pages.length} page(s) 90° CW.`, 'success');
});

$('ps-pg-dup').addEventListener('click', async () => {
  const doc = getActiveDoc();
  if (!doc) return;
  const pages = getSelectedPagesSorted(doc);
  const out = await duplicatePdfPages(doc.bytes, pages);
  await commitBytesAsCheckpoint(doc, out, `Duplicated page(s) ${pages.join(', ')}`);
  showToast(`Duplicated ${pages.length} page(s).`, 'success');
});

$('ps-pg-blank').addEventListener('click', async () => {
  const doc = getActiveDoc();
  if (!doc) return;
  const out = await insertBlankPageAt(doc.bytes, doc.currentPage);
  await commitBytesAsCheckpoint(doc, out, `Inserted blank page after page ${doc.currentPage}`);
  showToast(`Inserted blank page after page ${doc.currentPage}.`, 'success');
});

$('ps-pg-insert-pdf').addEventListener('click', () => {
  if (!getActiveDoc()) return;
  insertPdfInput.click();
});

insertPdfInput.addEventListener('change', async () => {
  const doc = getActiveDoc();
  const file = insertPdfInput.files?.[0];
  insertPdfInput.value = '';
  if (!doc || !file) return;
  try {
    const addBytes = await readFileAsBytes(file);
    const out = await insertPagesFromPdf(doc.bytes, addBytes, doc.currentPage);
    await commitBytesAsCheckpoint(doc, out, `Inserted pages from ${file.name}`);
    showToast(`Inserted pages from "${file.name}" after page ${doc.currentPage}.`, 'success');
  } catch (err) {
    showToast(friendlyPdfError(err), 'error');
  }
});

$('ps-pg-extract').addEventListener('click', async () => {
  const doc = getActiveDoc();
  if (!doc) return;
  const pages = getSelectedPagesSorted(doc);
  const out = await extractPdfPagesBytes(doc.bytes, pages);
  const newName = doc.name.replace(/\.pdf$/i, '') + `-pages-${pages.join('-')}.pdf`;
  await openPdfAsTab(newName, out, { activate: true });
  showToast(`Extracted ${pages.length} page(s) into new tab "${newName}".`, 'success');
});

$('ps-pg-del').addEventListener('click', async () => {
  const doc = getActiveDoc();
  if (!doc) return;
  const pages = getSelectedPagesSorted(doc);
  try {
    const out = await deletePdfPages(doc.bytes, pages);
    await commitBytesAsCheckpoint(doc, out, `Deleted page(s) ${pages.join(', ')}`);
    showToast(`Deleted ${pages.length} page(s).`, 'info');
  } catch (err) {
    showToast(err.message, 'error');
  }
});

// ---- LEFT RAIL PANEL 2: Bookmarks / Outlines ----
function renderBookmarksPanel() {
  const doc = getActiveDoc();
  if (!doc || !doc.bookmarks.length) {
    bmListEl.innerHTML = '<p class="ps-empty-note">No bookmarks yet. Click <strong>Add</strong> to bookmark the current page.</p>';
    return;
  }

  bmListEl.innerHTML = doc.bookmarks
    .map(
      (bm) => `
      <div class="ps-bm-item" data-bm-id="${bm.id}" style="margin-left:${(bm.level || 0) * 10}px;">
        <button type="button" class="ps-bm-jump" data-bm-jump="${bm.page}" title="Jump to page ${bm.page}">${escapeHtml(bm.title)}</button>
        <span class="ps-bm-pg">p.${bm.page}</span>
        <button type="button" class="ps-mini-btn" data-bm-rename="${bm.id}" title="Rename bookmark">✎</button>
        <button type="button" class="ps-mini-btn is-danger" data-bm-del="${bm.id}" title="Delete bookmark">&times;</button>
      </div>
    `
    )
    .join('');

  bmListEl.querySelectorAll('[data-bm-jump]').forEach((btn) => {
    btn.addEventListener('click', () => jumpToPage(Number(btn.getAttribute('data-bm-jump'))));
  });

  bmListEl.querySelectorAll('[data-bm-rename]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-bm-rename');
      const bm = doc.bookmarks.find((b) => b.id === id);
      if (!bm) return;
      const row = bmListEl.querySelector(`[data-bm-id="${id}"]`);
      if (!row) return;
      row.innerHTML = `
        <input type="text" class="ps-input-sm" value="${escapeHtml(bm.title)}" id="ps-bm-edit-inp">
        <button type="button" class="ps-mini-btn is-accent" id="ps-bm-save-inp">OK</button>
      `;
      const inp = row.querySelector('#ps-bm-edit-inp');
      inp.focus();
      const save = () => {
        const val = inp.value.trim();
        if (val) {
          pushUndo(doc);
          bm.title = val;
        }
        renderBookmarksPanel();
      };
      row.querySelector('#ps-bm-save-inp').addEventListener('click', save);
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') save();
        if (e.key === 'Escape') renderBookmarksPanel();
      });
    });
  });

  bmListEl.querySelectorAll('[data-bm-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-bm-del');
      pushUndo(doc);
      doc.bookmarks = doc.bookmarks.filter((b) => b.id !== id);
      renderBookmarksPanel();
      renderPropertiesPanel();
    });
  });
}

addBmBtn.addEventListener('click', () => {
  const doc = getActiveDoc();
  if (!doc) return;
  pushUndo(doc);
  doc.bookmarks.push({
    id: uid('bm'),
    title: `Section — Page ${doc.currentPage}`,
    page: doc.currentPage,
    level: 0,
  });
  renderBookmarksPanel();
  renderPropertiesPanel();
  showToast(`Added PDF bookmark for Page ${doc.currentPage}.`, 'success');
});

// ---- LEFT RAIL PANEL 3: Comments & Annotations Review ----
function renderCommentsPanel() {
  const doc = getActiveDoc();
  const all = doc ? doc.annotations : [];

  commentsBadgeEl.textContent = String(all.length);
  commentsBadgeEl.classList.toggle('hidden', all.length === 0);

  if (!doc || !all.length) {
    reviewCountEl.textContent = '0 items';
    commentsListEl.innerHTML = '<p class="ps-empty-note">Add sticky notes, highlights, stamps, or redactions on the canvas to review them here.</p>';
    return;
  }

  const q = commentSearch.trim().toLowerCase();
  const filtered = all.filter((a) => {
    if (commentFilter === 'open' && a.resolved) return false;
    if (commentFilter === 'resolved' && !a.resolved) return false;
    if (commentFilter === 'redact' && a.type !== 'redact') return false;
    if (q) {
      const hay = `${a.type} ${a.text || ''} ${a.author || ''} page ${a.page}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  reviewCountEl.textContent = `${filtered.length} / ${all.length}`;

  if (!filtered.length) {
    commentsListEl.innerHTML = '<p class="ps-empty-note">No annotations match your filter.</p>';
    return;
  }

  commentsListEl.innerHTML = filtered
    .map((a) => {
      const preview = a.text || (a.type === 'redact' ? `Redaction (${a.overlayText || 'Pending'})` : `${a.type.toUpperCase()} markup`);
      return `
        <div class="ps-comment-card${a.resolved ? ' is-resolved' : ''}${a.type === 'redact' ? ' is-redact' : ''}${a.id === selectedAnnId ? ' is-selected' : ''}" data-rev-ann="${a.id}">
          <div class="ps-comment-top">
            <span><strong>${escapeHtml(a.type.toUpperCase())}</strong> &middot; p.${a.page}</span>
            <span>${escapeHtml(a.createdAt || '')}</span>
          </div>
          <p class="ps-comment-text">${escapeHtml(preview)}</p>
          <div class="ps-comment-foot">
            <span class="mono" style="font-size:0.65rem; color:var(--ink-muted);">${escapeHtml(a.author || 'Reviewer')}</span>
            <div class="ps-btn-row">
              <button type="button" class="ps-mini-btn" data-rev-toggle="${a.id}">${a.resolved ? 'Reopen' : 'Resolve'}</button>
              <button type="button" class="ps-mini-btn is-danger" data-rev-del="${a.id}">&times;</button>
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  commentsListEl.querySelectorAll('.ps-comment-card').forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      const id = card.getAttribute('data-rev-ann');
      const ann = doc.annotations.find((a) => a.id === id);
      if (!ann) return;
      selectedAnnId = ann.id;
      jumpToPage(ann.page);
      renderAllPageOverlays();
      renderInspector();
      renderCommentsPanel();
    });
  });

  commentsListEl.querySelectorAll('[data-rev-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ann = doc.annotations.find((a) => a.id === btn.getAttribute('data-rev-toggle'));
      if (!ann) return;
      pushUndo(doc);
      ann.resolved = !ann.resolved;
      refreshAfterAnnotationChange();
    });
  });

  commentsListEl.querySelectorAll('[data-rev-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-rev-del');
      pushUndo(doc);
      doc.annotations = doc.annotations.filter((a) => a.id !== id);
      if (selectedAnnId === id) selectedAnnId = null;
      refreshAfterAnnotationChange();
    });
  });
}

reviewSearchInput.addEventListener('input', () => {
  commentSearch = reviewSearchInput.value;
  renderCommentsPanel();
});

document.querySelectorAll('[data-cfilter]').forEach((btn) => {
  btn.addEventListener('click', () => {
    commentFilter = btn.getAttribute('data-cfilter');
    document.querySelectorAll('[data-cfilter]').forEach((b) => b.classList.toggle('is-active', b === btn));
    renderCommentsPanel();
  });
});

// ---- LEFT RAIL PANEL 4: Properties, Preflight & Attachments ----
function renderPropertiesPanel() {
  const doc = getActiveDoc();
  if (!doc) {
    metaTitleInput.value = '';
    metaAuthorInput.value = '';
    metaSubjectInput.value = '';
    metaKeywordsInput.value = '';
    metaCreatorInput.value = '';
    docPreflightListEl.innerHTML = '<p class="ps-empty-note">Open a PDF to run local preflight diagnostics.</p>';
    attachListEl.innerHTML = '<p class="ps-empty-note">No embedded file attachments.</p>';
    return;
  }

  metaTitleInput.value = doc.metadata.title || '';
  metaAuthorInput.value = doc.metadata.author || '';
  metaSubjectInput.value = doc.metadata.subject || '';
  metaKeywordsInput.value = doc.metadata.keywords || '';
  metaCreatorInput.value = doc.metadata.creator || '';

  const checks = runDocumentPreflight(doc);
  docPreflightListEl.innerHTML = checks
    .map(
      (c) => `
      <div class="ps-pf-item is-${c.status}">
        <strong>${escapeHtml(c.title)}</strong>
        <div>${escapeHtml(c.detail)}</div>
        ${c.action === 'scrub-meta' ? '<button type="button" class="ps-mini-btn mt-1" data-pf-action="scrub-meta">Scrub Metadata Now</button>' : ''}
        ${c.action === 'apply-redactions' ? '<button type="button" class="ps-mini-btn is-danger mt-1" data-pf-action="apply-redactions">Apply Permanent Redactions</button>' : ''}
      </div>
    `
    )
    .join('');

  docPreflightListEl.querySelectorAll('[data-pf-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const act = btn.getAttribute('data-pf-action');
      if (act === 'scrub-meta') scrubActiveMetadata();
      if (act === 'apply-redactions') applyActiveRedactions();
    });
  });

  if (!doc.attachments.length) {
    attachListEl.innerHTML = '<p class="ps-empty-note">No embedded file attachments. Click <strong>Attach</strong> to embed any local file.</p>';
  } else {
    attachListEl.innerHTML = doc.attachments
      .map(
        (att) => `
        <div class="ps-bm-item">
          <span class="ps-bm-jump" title="${escapeHtml(att.name)}">${escapeHtml(att.name)}</span>
          <span class="ps-bm-pg">${formatBytes(att.bytes?.byteLength || 0)}</span>
          <button type="button" class="ps-mini-btn" data-att-dl="${att.id}" title="Download">↓</button>
          <button type="button" class="ps-mini-btn is-danger" data-att-del="${att.id}" title="Remove">&times;</button>
        </div>
      `
      )
      .join('');

    attachListEl.querySelectorAll('[data-att-dl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const att = doc.attachments.find((a) => a.id === btn.getAttribute('data-att-dl'));
        if (att?.bytes) downloadBlob(att.bytes, att.name, att.mimeType || 'application/octet-stream');
      });
    });

    attachListEl.querySelectorAll('[data-att-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        doc.attachments = doc.attachments.filter((a) => a.id !== btn.getAttribute('data-att-del'));
        doc.dirty = true;
        renderPropertiesPanel();
      });
    });
  }
}

[
  [metaTitleInput, 'title'],
  [metaAuthorInput, 'author'],
  [metaSubjectInput, 'subject'],
  [metaKeywordsInput, 'keywords'],
  [metaCreatorInput, 'creator'],
].forEach(([inp, key]) => {
  inp.addEventListener('change', () => {
    const doc = getActiveDoc();
    if (!doc) return;
    pushUndo(doc);
    doc.metadata[key] = inp.value;
    renderPropertiesPanel();
    renderDocTabs();
  });
});

function scrubActiveMetadata() {
  const doc = getActiveDoc();
  if (!doc) return;
  pushUndo(doc);
  doc.metadata = { title: '', author: '', subject: '', keywords: '', creator: '', producer: '' };
  renderPropertiesPanel();
  showToast('Scrubbed all identifying PDF metadata fields.', 'success');
}

scrubMetaBtn.addEventListener('click', scrubActiveMetadata);
addAttachBtn.addEventListener('click', () => attachInput.click());

attachInput.addEventListener('change', async () => {
  const doc = getActiveDoc();
  const file = attachInput.files?.[0];
  attachInput.value = '';
  if (!doc || !file) return;
  const bytes = await readFileAsBytes(file);
  doc.attachments.push({ id: uid('att'), name: file.name, bytes, mimeType: file.type || 'application/octet-stream', existing: false });
  doc.dirty = true;
  renderPropertiesPanel();
  showToast(`Attached "${file.name}" — it will embed inside the exported PDF.`, 'success');
});

// ---- RIGHT DOCK TAB 1: Live Contextual Inspector ----
function renderSwatchesHtml(currentColor) {
  return `
    <div class="ps-swatch-row">
      ${COLOR_SWATCHES.map(
        (c) => `<button type="button" class="ps-swatch${c.toLowerCase() === String(currentColor || '').toLowerCase() ? ' is-active' : ''}" data-pick-color="${c}" style="background:${c};" title="${c}"></button>`
      ).join('')}
      <input type="color" id="ps-insp-color" value="${escapeHtml(currentColor || '#9E2B1C')}" title="Custom color" style="width:26px;height:22px;padding:0;border:1.5px solid var(--ink);">
    </div>
  `;
}

function renderInspector() {
  const doc = getActiveDoc();
  if (!doc) {
    inspectorContentEl.innerHTML = `
      <div class="ps-insp-card">
        <h3 class="ps-insp-title">Contextual Inspector</h3>
        <p class="ps-rail-hint">Open a PDF to inspect live object styles, AcroForm fields, crop handles, stamps, and measurements.</p>
      </div>
    `;
    return;
  }

  const sel = doc.annotations.find((a) => a.id === selectedAnnId) || null;

  // 1. Selected Object Inspector
  if (sel) {
    let extraFields = '';
    if (sel.type === 'text' || sel.type === 'callout' || sel.type === 'note' || sel.type === 'stamp') {
      extraFields += `
        <label class="ps-field mt-1"><span>Text / Comment</span>
          <textarea id="ps-insp-text" class="ps-input-sm" rows="3">${escapeHtml(sel.text || '')}</textarea>
        </label>
      `;
    }
    if (sel.type === 'text') {
      extraFields += `
        <div class="ps-btn-row mt-1">
          <label class="ps-field" style="flex:1;"><span>Font</span>
            <select id="ps-insp-font" class="ps-input-sm">
              <option value="Helvetica"${sel.fontFamily === 'Helvetica' ? ' selected' : ''}>Helvetica</option>
              <option value="Times"${sel.fontFamily === 'Times' ? ' selected' : ''}>Times</option>
              <option value="Courier"${sel.fontFamily === 'Courier' ? ' selected' : ''}>Courier</option>
            </select>
          </label>
          <label class="ps-field" style="width:74px;"><span>Size</span>
            <input type="number" id="ps-insp-fsize" class="ps-input-sm" min="7" max="72" value="${sel.fontSize || 14}">
          </label>
        </div>
        <label class="ps-inline-lbl mt-1"><input type="checkbox" id="ps-insp-bold"${sel.bold ? ' checked' : ''}> Bold</label>
      `;
    }
    if (sel.type === 'redact') {
      extraFields += `
        <label class="ps-field mt-1"><span>Burn-in Overlay Label</span>
          <input type="text" id="ps-insp-redact-lbl" class="ps-input-sm" value="${escapeHtml(sel.overlayText || '')}" placeholder="REDACTED">
        </label>
        <button type="button" class="ps-btn-sm is-danger mt-1" id="ps-insp-apply-redact">Apply Permanent Redactions</button>
      `;
    }
    if (sel.type === 'form-field') {
      extraFields += `
        <label class="ps-field mt-1"><span>Field Name</span>
          <input type="text" id="ps-insp-fname" class="ps-input-sm" value="${escapeHtml(sel.fieldName || '')}">
        </label>
        <label class="ps-field mt-1"><span>Field Type</span>
          <select id="ps-insp-ftype" class="ps-input-sm">
            <option value="text"${sel.fieldType === 'text' ? ' selected' : ''}>Text Input</option>
            <option value="checkbox"${sel.fieldType === 'checkbox' ? ' selected' : ''}>Checkbox</option>
            <option value="dropdown"${sel.fieldType === 'dropdown' ? ' selected' : ''}>Dropdown Menu</option>
            <option value="signature"${sel.fieldType === 'signature' ? ' selected' : ''}>Signature Box</option>
          </select>
        </label>
        ${sel.fieldType === 'dropdown' ? `<label class="ps-field mt-1"><span>Options (comma separated)</span><input type="text" id="ps-insp-fopts" class="ps-input-sm" value="${escapeHtml(sel.options || '')}"></label>` : ''}
      `;
    }
    if (sel.type === 'link') {
      extraFields += `
        <label class="ps-field mt-1"><span>Link Target</span>
          <select id="ps-insp-lmode" class="ps-input-sm">
            <option value="url"${sel.linkMode !== 'page' ? ' selected' : ''}>Web URL</option>
            <option value="page"${sel.linkMode === 'page' ? ' selected' : ''}>Jump to PDF Page</option>
          </select>
        </label>
        ${
          sel.linkMode === 'page'
            ? `<label class="ps-field mt-1"><span>Target Page (1–${doc.pageCount})</span><input type="number" id="ps-insp-lpage" class="ps-input-sm" min="1" max="${doc.pageCount}" value="${sel.targetPage || 1}"></label>`
            : `<label class="ps-field mt-1"><span>URL</span><input type="url" id="ps-insp-lurl" class="ps-input-sm" value="${escapeHtml(sel.url || '')}"></label>`
        }
      `;
    }
    if (sel.type === 'measure') {
      extraFields += `
        <label class="ps-field mt-1"><span>Measurement Units</span>
          <select id="ps-insp-unit" class="ps-input-sm">
            ${Object.keys(UNIT_FACTORS).map((u) => `<option value="${u}"${(sel.unit || toolDefaults.unit) === u ? ' selected' : ''}>${u.toUpperCase()}</option>`).join('')}
          </select>
        </label>
      `;
    }

    let modeBarHtml = '';
    if (activeTool === 'form') {
      modeBarHtml = `
        <div class="ps-insp-card" style="padding:0.45rem 0.55rem;">
          <div class="ps-subhead" style="margin:0 0 0.25rem;"><strong>Draw Next Form Field</strong></div>
          <div class="ps-chip-row" style="margin-top:0;">
            ${['text', 'checkbox', 'dropdown', 'signature']
              .map((ft) => `<button type="button" class="ps-chip${activeFormFieldType === ft ? ' is-active' : ''}" data-pick-ftype="${ft}">${ft.toUpperCase()}</button>`)
              .join('')}
          </div>
        </div>
      `;
    } else if (activeTool === 'shape') {
      modeBarHtml = `
        <div class="ps-insp-card" style="padding:0.45rem 0.55rem;">
          <div class="ps-subhead" style="margin:0 0 0.25rem;"><strong>Draw Next Shape</strong></div>
          <div class="ps-chip-row" style="margin-top:0;">
            ${['rect', 'ellipse', 'line', 'arrow', 'callout']
              .map((sh) => `<button type="button" class="ps-chip${activeShapeType === sh ? ' is-active' : ''}" data-pick-shape="${sh}">${sh.toUpperCase()}</button>`)
              .join('')}
          </div>
        </div>
      `;
    }

    inspectorContentEl.innerHTML = `
      ${modeBarHtml}
      <div class="ps-insp-card">
        <h3 class="ps-insp-title">
          <span>Selected: ${escapeHtml(sel.type.toUpperCase())}</span>
          <span class="mono" style="font-size:0.7rem;">p.${sel.page}</span>
        </h3>
        ${extraFields}
        <label class="ps-field mt-1"><span>Color</span>${renderSwatchesHtml(sel.color || '#9E2B1C')}</label>
        <div class="ps-btn-row mt-1">
          <label class="ps-field" style="flex:1;"><span>Opacity (${Math.round((sel.opacity ?? 1) * 100)}%)</span>
            <input type="range" id="ps-insp-opacity" min="0.1" max="1" step="0.05" value="${sel.opacity ?? 1}">
          </label>
          <label class="ps-field" style="width:74px;"><span>Stroke</span>
            <input type="number" id="ps-insp-stroke" class="ps-input-sm" min="1" max="24" step="0.5" value="${sel.strokeWidth || 2.5}">
          </label>
        </div>
        <div class="ps-btn-row mt-2">
          <button type="button" class="ps-btn-sm" id="ps-insp-dup">Duplicate</button>
          <button type="button" class="ps-btn-sm is-danger" id="ps-insp-del">Delete</button>
        </div>
      </div>
    `;

    bindSelectedInspectorHandlers(doc, sel);
    inspectorContentEl.querySelectorAll('[data-pick-ftype]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeFormFieldType = btn.getAttribute('data-pick-ftype');
        renderInspector();
        updateStatusBar();
      });
    });
    inspectorContentEl.querySelectorAll('[data-pick-shape]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeShapeType = btn.getAttribute('data-pick-shape');
        renderInspector();
        updateStatusBar();
      });
    });
    return;
  }

  // 2. Active Tool Contextual Inspector
  let toolHtml = '';

  if (activeTool === 'shape') {
    toolHtml = `
      <div class="ps-insp-card">
        <h3 class="ps-insp-title">Shape &amp; Callout Tool</h3>
        <div class="ps-chip-row">
          ${['rect', 'ellipse', 'line', 'arrow', 'callout']
            .map((sh) => `<button type="button" class="ps-chip${activeShapeType === sh ? ' is-active' : ''}" data-pick-shape="${sh}">${sh.toUpperCase()}</button>`)
            .join('')}
        </div>
        <label class="ps-field mt-1"><span>Stroke Color</span>${renderSwatchesHtml(toolDefaults.color)}</label>
      </div>
    `;
  } else if (activeTool === 'crop') {
    const cb = doc.cropBox;
    toolHtml = `
      <div class="ps-insp-card">
        <h3 class="ps-insp-title">Interactive Crop Handles</h3>
        <p class="ps-rail-hint">Drag across the active page to draw crop bounds, or drag the corner handle to fine-tune.</p>
        ${
          cb
            ? `<div class="mono" style="font-size:0.72rem;margin-bottom:0.45rem;">Box: X ${Math.round(cb.x * 100)}% · Y ${Math.round(cb.y * 100)}% · ${Math.round(cb.w * 100)}% × ${Math.round(cb.h * 100)}%</div>
               <div class="ps-btn-row">
                 <button type="button" class="ps-btn-sm is-primary" id="ps-crop-apply-one">Crop Page ${cb.page}</button>
                 <button type="button" class="ps-btn-sm is-hay" id="ps-crop-apply-all">Crop All Pages</button>
                 <button type="button" class="ps-btn-sm" id="ps-crop-reset">Reset</button>
               </div>`
            : `<button type="button" class="ps-btn-sm is-hay" id="ps-crop-init-btn">Show Crop Frame on Page ${doc.currentPage}</button>`
        }
      </div>
    `;
  } else if (activeTool === 'form') {
    toolHtml = `
      <div class="ps-insp-card">
        <h3 class="ps-insp-title">Form Fill &amp; Field Creator</h3>
        <p class="ps-rail-hint">Drag on any page to create a new fillable PDF AcroForm field:</p>
        <div class="ps-chip-row mb-2">
          ${['text', 'checkbox', 'dropdown', 'signature']
            .map((ft) => `<button type="button" class="ps-chip${activeFormFieldType === ft ? ' is-active' : ''}" data-pick-ftype="${ft}">${ft.toUpperCase()}</button>`)
            .join('')}
        </div>
        ${
          doc.formFields.length
            ? `<div class="ps-subhead"><strong>Existing AcroForm Fields (${doc.formFields.length})</strong></div>
               <div class="ps-meta-form">
                 ${doc.formFields
                   .map((f) =>
                     f.type === 'checkbox'
                       ? `<label class="ps-inline-lbl"><input type="checkbox" data-fill-field="${escapeHtml(f.name)}"${doc.formValues[f.name] ? ' checked' : ''}> ${escapeHtml(f.name)}</label>`
                       : `<label class="ps-field"><span>${escapeHtml(f.name)}</span><input type="text" class="ps-input-sm" data-fill-field="${escapeHtml(f.name)}" value="${escapeHtml(doc.formValues[f.name] ?? '')}"></label>`
                   )
                   .join('')}
               </div>`
            : '<p class="ps-empty-note">No pre-existing AcroForm fields in this PDF — drag on canvas to add your own!</p>'
        }
      </div>
    `;
  } else if (activeTool === 'measure') {
    toolHtml = `
      <div class="ps-insp-card">
        <h3 class="ps-insp-title">Measurement &amp; Area Ruler</h3>
        <p class="ps-rail-hint">Drag between any two points on the PDF page to measure exact distance and rectangular area.</p>
        <label class="ps-field"><span>Display Units</span>
          <select id="ps-def-unit" class="ps-input-sm">
            ${Object.keys(UNIT_FACTORS).map((u) => `<option value="${u}"${toolDefaults.unit === u ? ' selected' : ''}>${u.toUpperCase()}</option>`).join('')}
          </select>
        </label>
      </div>
    `;
  } else if (activeTool === 'stamp') {
    toolHtml = `
      <div class="ps-insp-card">
        <h3 class="ps-insp-title">Active Stamp</h3>
        <p class="ps-rail-hint">Click anywhere on the PDF to stamp <strong>${escapeHtml(activeStampPreset.text)}</strong>.</p>
        <button type="button" class="ps-btn-sm is-hay" id="ps-open-stamp-picker-btn">Choose / Customize Stamp</button>
      </div>
    `;
  } else if (activeTool === 'signature') {
    toolHtml = `
      <div class="ps-insp-card">
        <h3 class="ps-insp-title">E-Signature Placement</h3>
        <p class="ps-rail-hint">${activePendingSignature ? 'Signature loaded — click on any page to place it!' : 'Draw, type, or upload a signature first.'}</p>
        <button type="button" class="ps-btn-sm is-hay" id="ps-open-sig-drawer-btn">Open E-Signature Drawer</button>
      </div>
    `;
  } else {
    toolHtml = `
      <div class="ps-insp-card">
        <h3 class="ps-insp-title">Tool Style (${escapeHtml(activeTool.toUpperCase())})</h3>
        <label class="ps-field"><span>Reviewer Name</span>
          <input type="text" id="ps-def-author" class="ps-input-sm" value="${escapeHtml(toolDefaults.author)}">
        </label>
        <label class="ps-field mt-1"><span>Default Ink / Markup Color</span>${renderSwatchesHtml(toolDefaults.color)}</label>
        <div class="ps-btn-row mt-1">
          <label class="ps-field" style="flex:1;"><span>Font Size</span>
            <input type="number" id="ps-def-fsize" class="ps-input-sm" min="8" max="64" value="${toolDefaults.fontSize}">
          </label>
          <label class="ps-field" style="flex:1;"><span>Stroke</span>
            <input type="number" id="ps-def-stroke" class="ps-input-sm" min="1" max="20" step="0.5" value="${toolDefaults.strokeWidth}">
          </label>
        </div>
        <div class="ps-btn-row mt-2">
          <button type="button" class="ps-btn-sm" id="ps-quick-stamp-btn">Stamps</button>
          <button type="button" class="ps-btn-sm" id="ps-quick-sig-btn">Signatures</button>
        </div>
      </div>
    `;
  }

  inspectorContentEl.innerHTML = toolHtml;
  bindDefaultInspectorHandlers(doc);
}

function bindSelectedInspectorHandlers(doc, sel) {
  $('ps-insp-text')?.addEventListener('input', (e) => {
    sel.text = e.target.value;
    doc.dirty = true;
    renderAllPageOverlays();
    renderCommentsPanel();
  });
  $('ps-insp-font')?.addEventListener('change', (e) => {
    pushUndo(doc);
    sel.fontFamily = e.target.value;
    renderAllPageOverlays();
  });
  $('ps-insp-fsize')?.addEventListener('change', (e) => {
    pushUndo(doc);
    sel.fontSize = Number(e.target.value) || 14;
    renderAllPageOverlays();
  });
  $('ps-insp-bold')?.addEventListener('change', (e) => {
    pushUndo(doc);
    sel.bold = e.target.checked;
    renderAllPageOverlays();
  });
  $('ps-insp-redact-lbl')?.addEventListener('input', (e) => {
    sel.overlayText = e.target.value;
    renderAllPageOverlays();
  });
  $('ps-insp-apply-redact')?.addEventListener('click', applyActiveRedactions);
  $('ps-insp-fname')?.addEventListener('input', (e) => {
    sel.fieldName = e.target.value;
    renderAllPageOverlays();
  });
  $('ps-insp-ftype')?.addEventListener('change', (e) => {
    pushUndo(doc);
    sel.fieldType = e.target.value;
    renderAllPageOverlays();
    renderInspector();
  });
  $('ps-insp-fopts')?.addEventListener('input', (e) => {
    sel.options = e.target.value;
  });
  $('ps-insp-lmode')?.addEventListener('change', (e) => {
    pushUndo(doc);
    sel.linkMode = e.target.value;
    renderAllPageOverlays();
    renderInspector();
  });
  $('ps-insp-lurl')?.addEventListener('input', (e) => {
    sel.url = e.target.value;
    renderAllPageOverlays();
  });
  $('ps-insp-lpage')?.addEventListener('change', (e) => {
    sel.targetPage = Number(e.target.value) || 1;
    renderAllPageOverlays();
  });
  $('ps-insp-unit')?.addEventListener('change', (e) => {
    sel.unit = e.target.value;
    toolDefaults.unit = e.target.value;
    renderAllPageOverlays();
  });
  $('ps-insp-color')?.addEventListener('input', (e) => {
    sel.color = e.target.value;
    renderAllPageOverlays();
  });
  inspectorContentEl.querySelectorAll('[data-pick-color]').forEach((btn) => {
    btn.addEventListener('click', () => {
      pushUndo(doc);
      sel.color = btn.getAttribute('data-pick-color');
      renderAllPageOverlays();
      renderInspector();
    });
  });
  $('ps-insp-opacity')?.addEventListener('input', (e) => {
    sel.opacity = Number(e.target.value);
    renderAllPageOverlays();
  });
  $('ps-insp-stroke')?.addEventListener('change', (e) => {
    sel.strokeWidth = Number(e.target.value) || 2;
    renderAllPageOverlays();
  });
  $('ps-insp-dup')?.addEventListener('click', () => {
    pushUndo(doc);
    const copy = deepClone(sel);
    copy.id = uid('ann');
    copy.x = Math.min(0.85, (copy.x || 0) + 0.03);
    copy.y = Math.min(0.9, (copy.y || 0) + 0.03);
    doc.annotations.push(copy);
    selectedAnnId = copy.id;
    refreshAfterAnnotationChange();
  });
  $('ps-insp-del')?.addEventListener('click', () => {
    pushUndo(doc);
    doc.annotations = doc.annotations.filter((a) => a.id !== sel.id);
    selectedAnnId = null;
    refreshAfterAnnotationChange();
  });
}

function bindDefaultInspectorHandlers(doc) {
  inspectorContentEl.querySelectorAll('[data-pick-shape]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeShapeType = btn.getAttribute('data-pick-shape');
      renderInspector();
      updateStatusBar();
    });
  });
  inspectorContentEl.querySelectorAll('[data-pick-ftype]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeFormFieldType = btn.getAttribute('data-pick-ftype');
      renderInspector();
      updateStatusBar();
    });
  });
  inspectorContentEl.querySelectorAll('[data-fill-field]').forEach((inp) => {
    const ev = inp.type === 'checkbox' ? 'change' : 'input';
    inp.addEventListener(ev, () => {
      const name = inp.getAttribute('data-fill-field');
      doc.formValues[name] = inp.type === 'checkbox' ? inp.checked : inp.value;
      doc.dirty = true;
      renderDocTabs();
    });
  });
  inspectorContentEl.querySelectorAll('[data-pick-color]').forEach((btn) => {
    btn.addEventListener('click', () => {
      toolDefaults.color = btn.getAttribute('data-pick-color');
      renderInspector();
    });
  });
  $('ps-insp-color')?.addEventListener('input', (e) => {
    toolDefaults.color = e.target.value;
  });
  $('ps-def-author')?.addEventListener('input', (e) => {
    toolDefaults.author = e.target.value || 'Reviewer';
  });
  $('ps-def-fsize')?.addEventListener('change', (e) => {
    toolDefaults.fontSize = Number(e.target.value) || 14;
  });
  $('ps-def-stroke')?.addEventListener('change', (e) => {
    toolDefaults.strokeWidth = Number(e.target.value) || 2.5;
  });
  $('ps-def-unit')?.addEventListener('change', (e) => {
    toolDefaults.unit = e.target.value;
    renderAllPageOverlays();
    updateStatusBar();
  });
  $('ps-open-stamp-picker-btn')?.addEventListener('click', () => openModal('ps-stamp-modal'));
  $('ps-open-sig-drawer-btn')?.addEventListener('click', () => openModal('ps-sig-modal'));
  $('ps-quick-stamp-btn')?.addEventListener('click', () => {
    setActiveTool('stamp');
    openModal('ps-stamp-modal');
  });
  $('ps-quick-sig-btn')?.addEventListener('click', () => {
    setActiveTool('signature');
    openModal('ps-sig-modal');
  });
  $('ps-crop-init-btn')?.addEventListener('click', () => {
    doc.cropBox = { page: doc.currentPage, x: 0.08, y: 0.08, w: 0.84, h: 0.84 };
    renderAllPageOverlays();
    renderInspector();
  });
  $('ps-crop-reset')?.addEventListener('click', () => {
    doc.cropBox = null;
    renderAllPageOverlays();
    renderInspector();
  });
  $('ps-crop-apply-one')?.addEventListener('click', async () => {
    if (!doc.cropBox) return;
    const out = await cropPdfPagesByNormBox(doc.bytes, doc.cropBox, [doc.cropBox.page]);
    await commitBytesAsCheckpoint(doc, out, `Cropped page ${doc.cropBox.page}`);
    setActiveTool('select');
    showToast('Cropped page and saved new checkpoint.', 'success');
  });
  $('ps-crop-apply-all')?.addEventListener('click', async () => {
    if (!doc.cropBox) return;
    const allPages = Array.from({ length: doc.pageCount }, (_, i) => i + 1);
    const out = await cropPdfPagesByNormBox(doc.bytes, doc.cropBox, allPages);
    await commitBytesAsCheckpoint(doc, out, `Cropped all ${doc.pageCount} pages`);
    setActiveTool('select');
    showToast(`Cropped all ${doc.pageCount} pages and saved new checkpoint.`, 'success');
  });
}

// ---- Permanent Pixel-Burn Redactions ----
async function applyActiveRedactions() {
  const doc = getActiveDoc();
  if (!doc) return;
  const redacts = doc.annotations.filter((a) => a.type === 'redact');
  if (!redacts.length) return;
  try {
    const burnedBytes = await applyPermanentRedactionsToBytes(doc.bytes, redacts, 180);
    // Keep non-redaction annotations intact
    doc.annotations = doc.annotations.filter((a) => a.type !== 'redact');
    selectedAnnId = null;
    await commitBytesAsCheckpoint(doc, burnedBytes, `Permanently pixel-burned ${redacts.length} redaction(s)`, { clearAnnotations: false });
    showToast(`Permanently burned ${redacts.length} redaction(s) into pixels — underlying text destroyed!`, 'success');
  } catch (err) {
    showToast(friendlyPdfError(err), 'error');
  }
}

$('ps-apply-redacts-btn').addEventListener('click', applyActiveRedactions);
$('ps-clear-redacts-btn').addEventListener('click', () => {
  const doc = getActiveDoc();
  if (!doc) return;
  pushUndo(doc);
  doc.annotations = doc.annotations.filter((a) => a.type !== 'redact');
  refreshAfterAnnotationChange();
});

// ---- RIGHT DOCK TAB 2: Safe Multi-Tool Pipeline Builder ----
function renderRecipes() {
  recipeGridEl.innerHTML = STUDIO_RECIPES.map(
    (r) => `
      <button type="button" class="ps-recipe-btn" data-recipe="${r.id}">
        <strong>${escapeHtml(r.name)}</strong>
        <span>${escapeHtml(r.desc)}</span>
      </button>
    `
  ).join('');

  recipeGridEl.querySelectorAll('[data-recipe]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const rec = STUDIO_RECIPES.find((r) => r.id === btn.getAttribute('data-recipe'));
      if (!rec) return;
      pipelineSteps = rec.steps.map((s) => ({
        id: uid('step'),
        slug: s.slug,
        enabled: true,
        config: { ...(PIPELINE_STEPS[s.slug]?.defaults || {}), ...(s.config || {}) },
      }));
      renderPipelineQueue();
      showToast(`Loaded "${rec.name}" (${pipelineSteps.length} steps).`, 'info');
    });
  });
}

function addPipelineStep(slug) {
  const meta = PIPELINE_STEPS[slug];
  if (!meta) return;
  pipelineSteps.push({
    id: uid('step'),
    slug,
    enabled: true,
    config: { ...meta.defaults },
  });
  setRightDockTab('pipeline');
  renderPipelineQueue();
  showToast(`Added "${meta.label}" to Safe Pipeline.`, 'info', 2000);
}

function renderPipelinePreflight() {
  const res = validatePipeline(pipelineSteps, { vaultFileCount: docs.length });
  const cls = !res.ok ? 'is-blocked' : res.issues.length ? 'is-warn' : 'is-safe';
  pipePreflightEl.className = `ps-preflight-box ${cls}`;

  const title = !res.ok
    ? 'Preflight Safety Check: Action Needed'
    : res.issues.length
    ? 'Preflight Safety Check: Warnings'
    : 'Preflight Passed — Safe Sequence Ready';

  const sepNoteHtml = res.separateOutputSteps?.length
    ? `<div class="ps-preflight-sep-note"><strong>Separate PDF Tab:</strong> ${escapeHtml(res.separateOutputSteps.join(', '))} will open as a new tab (source PDF stays untouched).</div>`
    : '';

  pipePreflightEl.innerHTML = `
    <div class="ps-preflight-head">
      <strong>${title}</strong>
      ${res.canAutoOrder ? '<button type="button" class="ps-mini-btn is-accent" id="ps-auto-order-btn">Auto-Order Safely</button>' : ''}
    </div>
    ${
      res.issues.length
        ? `<ul class="ps-preflight-issues">${res.issues.map((i) => `<li>${escapeHtml(i.message)}</li>`).join('')}</ul>`
        : '<div style="font-size:0.72rem;">Cloned-buffer execution &amp; per-step checkpoints armed.</div>'
    }
    ${sepNoteHtml}
  `;

  $('ps-auto-order-btn')?.addEventListener('click', () => {
    pipelineSteps = autoOrderPipelineSteps(pipelineSteps);
    renderPipelineQueue();
    showToast('Reordered pipeline steps into guaranteed-safe sequence!', 'success');
  });

  runPipeBtn.disabled = !res.ok || isRunningPipeline;
}

function renderPipelineQueue() {
  pipeCountEl.textContent = String(pipelineSteps.length);
  renderPipelinePreflight();
  updateGlobalControlsState();

  if (!pipelineSteps.length) {
    pipeQueueEl.innerHTML = '<p class="ps-empty-note">Pick a preset recipe above or click <strong>+ Pipe</strong> on any batch-ready tool in the <strong>42 Tools</strong> tab.</p>';
    return;
  }

  pipeQueueEl.innerHTML = pipelineSteps
    .map((step, idx) => {
      const meta = PIPELINE_STEPS[step.slug];
      if (!meta) return '';
      const fieldsHtml = (meta.fields || [])
        .map((f) => {
          const val = step.config?.[f.key] ?? '';
          if (f.type === 'select') {
            return `
              <label class="ps-field"><span>${escapeHtml(f.label)}</span>
                <select class="ps-input-sm" data-step-cfg="${step.id}:${f.key}">
                  ${f.options.map((o) => `<option value="${escapeHtml(o.value)}"${String(val) === String(o.value) ? ' selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}
                </select>
              </label>
            `;
          }
          return `
            <label class="ps-field"><span>${escapeHtml(f.label)}</span>
              <input class="ps-input-sm" type="${f.type || 'text'}" value="${escapeHtml(val)}" placeholder="${escapeHtml(f.placeholder || '')}" data-step-cfg="${step.id}:${f.key}">
            </label>
          `;
        })
        .join('');

      const canSeparate = stepSupportsSeparateOutput(step.slug);
      const isSeparate = canSeparate && Boolean(step.config?.createSeparatePdf);
      const separateHtml = canSeparate
        ? `
          <label class="ps-pipe-separate-opt${isSeparate ? ' is-separate' : ''}">
            <input type="checkbox" data-step-separate="${step.id}"${isSeparate ? ' checked' : ''}>
            <span class="ps-pipe-separate-copy">
              <strong>Create &amp; open as separate PDF tab</strong>
              <span>${isSeparate ? 'Source PDF stays untouched · opens new tab' : 'Unchecked: updates current PDF in place'}</span>
            </span>
          </label>
        `
        : '';

      return `
        <div class="ps-pipe-step${step.enabled ? '' : ' is-disabled'}" data-pipe-id="${step.id}">
          <div class="ps-pipe-step-head">
            <label class="ps-pipe-step-title">
              <input type="checkbox" data-step-toggle="${step.id}"${step.enabled ? ' checked' : ''}>
              <span class="ps-step-num">${idx + 1}</span>
              <span>${escapeHtml(meta.label)}</span>
            </label>
            <div class="ps-btn-row">
              <button type="button" class="ps-mini-btn" data-step-up="${step.id}" ${idx === 0 ? 'disabled' : ''}>↑</button>
              <button type="button" class="ps-mini-btn" data-step-down="${step.id}" ${idx === pipelineSteps.length - 1 ? 'disabled' : ''}>↓</button>
              <button type="button" class="ps-mini-btn is-danger" data-step-del="${step.id}">&times;</button>
            </div>
          </div>
          ${fieldsHtml ? `<div class="ps-pipe-fields">${fieldsHtml}</div>` : ''}
          ${separateHtml}
        </div>
      `;
    })
    .join('');

  pipeQueueEl.querySelectorAll('[data-step-separate]').forEach((chk) => {
    chk.addEventListener('change', () => {
      const s = pipelineSteps.find((x) => x.id === chk.getAttribute('data-step-separate'));
      if (s) {
        if (!s.config) s.config = {};
        s.config.createSeparatePdf = chk.checked;
        renderPipelineQueue();
      }
    });
  });

  pipeQueueEl.querySelectorAll('[data-step-toggle]').forEach((chk) => {
    chk.addEventListener('change', () => {
      const s = pipelineSteps.find((x) => x.id === chk.getAttribute('data-step-toggle'));
      if (s) s.enabled = chk.checked;
      renderPipelineQueue();
    });
  });

  pipeQueueEl.querySelectorAll('[data-step-cfg]').forEach((inp) => {
    const ev = inp.tagName === 'SELECT' ? 'change' : 'input';
    inp.addEventListener(ev, () => {
      const [id, key] = inp.getAttribute('data-step-cfg').split(':');
      const s = pipelineSteps.find((x) => x.id === id);
      if (s) {
        s.config[key] = inp.value;
        renderPipelinePreflight();
      }
    });
  });

  pipeQueueEl.querySelectorAll('[data-step-up]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = pipelineSteps.findIndex((x) => x.id === btn.getAttribute('data-step-up'));
      if (idx > 0) {
        [pipelineSteps[idx - 1], pipelineSteps[idx]] = [pipelineSteps[idx], pipelineSteps[idx - 1]];
        renderPipelineQueue();
      }
    });
  });

  pipeQueueEl.querySelectorAll('[data-step-down]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = pipelineSteps.findIndex((x) => x.id === btn.getAttribute('data-step-down'));
      if (idx >= 0 && idx < pipelineSteps.length - 1) {
        [pipelineSteps[idx], pipelineSteps[idx + 1]] = [pipelineSteps[idx + 1], pipelineSteps[idx]];
        renderPipelineQueue();
      }
    });
  });

  pipeQueueEl.querySelectorAll('[data-step-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-step-del');
      pipelineSteps = pipelineSteps.filter((x) => x.id !== id);
      renderPipelineQueue();
    });
  });
}

function renderExtraArtifacts() {
  if (!extraArtifacts.length) {
    artifactsBoxEl.classList.add('hidden');
    return;
  }
  artifactsBoxEl.classList.remove('hidden');
  artifactsListEl.innerHTML = extraArtifacts
    .map((a, idx) => `<button type="button" class="ps-mini-btn" data-dl-art="${idx}">↓ ${escapeHtml(a.name)}</button>`)
    .join('');
  artifactsListEl.querySelectorAll('[data-dl-art]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const art = extraArtifacts[Number(btn.getAttribute('data-dl-art'))];
      if (art) downloadBlob(art.data, art.name, art.mimeType);
    });
  });
}

runPipeBtn.addEventListener('click', async () => {
  const doc = getActiveDoc();
  if (!doc || isRunningPipeline) return;
  const activeSteps = pipelineSteps.filter((s) => s.enabled !== false);
  const check = validatePipeline(pipelineSteps, { vaultFileCount: docs.length });
  if (!check.ok) {
    showToast('Resolve Preflight Safety errors (or click Auto-Order Safely) first.', 'error');
    return;
  }

  let targetDoc = doc;
  const firstSpawnsSeparate =
    activeSteps.length > 0 &&
    stepSupportsSeparateOutput(activeSteps[0].slug) &&
    Boolean(activeSteps[0].config?.createSeparatePdf);

  // If running in-place on the active tab, auto-bake live canvas edits first.
  // If the first step spawns a separate PDF tab, export into an isolated buffer so the source tab stays 100% untouched!
  let curBytes;
  if (targetDoc.annotations.length || targetDoc.dirty) {
    const baked = await exportStudioDocument(targetDoc);
    if (firstSpawnsSeparate) {
      curBytes = baked.slice();
    } else {
      await commitBytesAsCheckpoint(targetDoc, baked, 'Pre-pipeline canvas snapshot', { clearAnnotations: true });
      curBytes = targetDoc.bytes.slice();
    }
  } else {
    curBytes = targetDoc.bytes.slice();
  }

  isRunningPipeline = true;
  cancelPipelineFlag = false;
  runPipeBtn.disabled = true;
  cancelPipeBtn.classList.remove('hidden');
  pipeLogEl.classList.remove('hidden');
  pipeLogEl.innerHTML = '';

  const log = (line) => {
    const div = document.createElement('div');
    div.textContent = line;
    pipeLogEl.appendChild(div);
    pipeLogEl.scrollTop = pipeLogEl.scrollHeight;
  };

  const vaultFiles = docs.map((d) => ({ name: d.name, bytes: d.bytes.slice() }));
  const spawnedTabNames = [];

  try {
    for (let i = 0; i < activeSteps.length; i++) {
      if (cancelPipelineFlag) {
        log(`[CANCELLED] Stopped cleanly after step ${i}. Prior checkpoints remain intact.`);
        pipeStatusEl.textContent = 'Cancelled safely';
        break;
      }
      const step = activeSteps[i];
      const meta = PIPELINE_STEPS[step.slug];
      const pct = Math.round(((i + 0.25) / activeSteps.length) * 100);
      pipeProgress.update(pct, `Step ${i + 1}/${activeSteps.length}: ${meta.label}…`);
      pipeStatusEl.textContent = `Running ${i + 1}/${activeSteps.length}: ${meta.label}`;
      const t0 = performance.now();

      try {
        const res = await executePipelineStep(step, curBytes.slice(), { vaultFiles, baseFilename: targetDoc.name });
        const dt = Math.round(performance.now() - t0);
        const delta = res.bytes.byteLength - curBytes.byteLength;
        const sign = delta >= 0 ? '+' : '';
        curBytes = res.bytes.slice();

        const spawnSeparate = stepSupportsSeparateOutput(step.slug) && Boolean(step.config?.createSeparatePdf);
        if (spawnSeparate) {
          const derivedName = deriveSeparatePdfFilename(
            targetDoc.name,
            step.slug,
            docs.map((d) => d.name)
          );
          const sourceName = targetDoc.name;
          const newDoc = await openPdfAsTab(derivedName, curBytes.slice(), {
            activate: true,
            initialLabel: `Created from ${sourceName} via ${meta.label}`,
          });
          targetDoc = newDoc;
          spawnedTabNames.push(newDoc.name);
          log(`[NEW TAB "${newDoc.name}"] ${meta.label} (${dt} ms, ${sign}${formatBytes(delta)}) — ${res.note}`);
        } else {
          const ckpt = await commitBytesAsCheckpoint(targetDoc, curBytes, `Pipeline: ${meta.label}`);
          log(`[OK v${ckpt.version}] ${meta.label} (${dt} ms, ${sign}${formatBytes(delta)}) — ${res.note}`);
        }

        if (res.extraArtifacts?.length) {
          extraArtifacts.push(...res.extraArtifacts);
          renderExtraArtifacts();
        }
      } catch (err) {
        log(`[ERROR] ${meta.label} failed: ${err?.message || err}`);
        log('[SAFE] Prior tabs & checkpoints untouched — roll back anytime in Checkpoint Ledger.');
        showToast(`Step "${meta.label}" failed safely. Prior tabs & checkpoints intact.`, 'error');
        break;
      }
    }
    pipeProgress.done('Pipeline complete — results saved!');
    pipeStatusEl.textContent = spawnedTabNames.length
      ? `Completed ${activeSteps.length} step(s) · Opened ${spawnedTabNames.length} separate tab(s)`
      : `Completed ${activeSteps.length} step(s)`;
    showToast(
      spawnedTabNames.length
        ? `Pipeline complete — opened separate tab: ${spawnedTabNames[spawnedTabNames.length - 1]}!`
        : 'Safe Multi-Tool Pipeline complete! Checkpoints updated.',
      'success'
    );
  } finally {
    isRunningPipeline = false;
    cancelPipeBtn.classList.add('hidden');
    renderPipelinePreflight();
    setTimeout(() => pipeProgress.hide(), 2400);
  }
});

cancelPipeBtn.addEventListener('click', () => {
  cancelPipelineFlag = true;
  pipeStatusEl.textContent = 'Cancelling after current step…';
});

clearPipeBtn.addEventListener('click', () => {
  pipelineSteps = [];
  pipeLogEl.classList.add('hidden');
  renderPipelineQueue();
});

// ---- RIGHT DOCK TAB 3: All 42 Tools Browser ----
function renderToolsCatChips() {
  toolsCatsEl.innerHTML = CATEGORIES.map(
    (c) => `<button type="button" class="ps-chip${toolsCatFilter === c.id ? ' is-active' : ''}" data-tcat="${c.id}">${escapeHtml(c.shortLabel)}</button>`
  ).join('');

  toolsCatsEl.querySelectorAll('[data-tcat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      toolsCatFilter = btn.getAttribute('data-tcat');
      renderToolsCatChips();
      renderAll42ToolsList();
    });
  });
}

function renderAll42ToolsList() {
  const q = toolsSearch.trim().toLowerCase();
  const matched = TOOLS.filter((t) => {
    if (toolsCatFilter !== 'all' && t.category !== toolsCatFilter) return false;
    if (!q) return true;
    const hay = `${t.title} ${t.shortDesc} ${(t.keywords || []).join(' ')} ${t.slug}`.toLowerCase();
    return hay.includes(q);
  });

  toolsCountEl.textContent = `Showing ${matched.length} of ${TOOLS.length} tools`;

  toolsListEl.innerHTML = matched
    .map((t) => {
      const canPipe = isPipelineSupported(t.slug);
      return `
        <div class="ps-tool-item" data-tool-slug="${t.slug}">
          <div class="ps-tool-item-top">
            <span class="ps-tool-item-name">${escapeHtml(t.title)}</span>
            <span class="ps-tool-mode-tag ${canPipe ? 'is-pipe' : 'is-pane'}">${canPipe ? 'Pipeline + Pane' : 'Interactive Pane'}</span>
          </div>
          <p class="ps-tool-item-desc">${escapeHtml(t.shortDesc)}</p>
          <div class="ps-tool-item-btns">
            ${canPipe ? `<button type="button" class="ps-mini-btn is-accent" data-add-pipe="${t.slug}">+ Pipe</button>` : ''}
            <button type="button" class="ps-mini-btn" data-open-pane="${t.slug}">Open Pane</button>
          </div>
        </div>
      `;
    })
    .join('');

  toolsListEl.querySelectorAll('[data-add-pipe]').forEach((btn) => {
    btn.addEventListener('click', () => addPipelineStep(btn.getAttribute('data-add-pipe')));
  });
  toolsListEl.querySelectorAll('[data-open-pane]').forEach((btn) => {
    btn.addEventListener('click', () => openToolInPane(btn.getAttribute('data-open-pane')));
  });
}

toolsSearchInput.addEventListener('input', () => {
  toolsSearch = toolsSearchInput.value;
  renderAll42ToolsList();
});

// ---- SIMULTANEOUS MULTI-PANE WORKBENCH (studio-bridge.js) ----
function setStageMode(mode) {
  stageMode = mode;
  viewCanvasBtn.classList.toggle('is-active', mode === 'canvas');
  viewCanvasBtn.setAttribute('aria-selected', String(mode === 'canvas'));
  viewPanesBtn.classList.toggle('is-active', mode === 'panes');
  viewPanesBtn.setAttribute('aria-selected', String(mode === 'panes'));
  canvasStageEl.classList.toggle('hidden', mode !== 'canvas');
  panesStageWrap.classList.toggle('hidden', mode !== 'panes');
  if (mode !== 'canvas') findBarEl.classList.add('hidden');
}

function openToolInPane(slug) {
  const tool = TOOLS.find((t) => t.slug === slug);
  if (!tool) return;
  const existing = openPanes.find((p) => p.slug === slug);
  if (existing) {
    activePaneId = existing.id;
    setStageMode('panes');
    renderPanes();
    return;
  }
  const pane = { id: uid('pane'), slug: tool.slug, title: tool.title, file: tool.file, ready: false };
  openPanes.push(pane);
  activePaneId = pane.id;
  setStageMode('panes');
  renderPanes();
}

async function pushActiveDocToPane(paneId) {
  const doc = getActiveDoc();
  if (!doc) {
    showToast('Open a PDF first to send it into a tool pane.', 'info');
    return;
  }
  const iframe = panesGridEl.querySelector(`iframe[data-pane-id="${paneId}"]`);
  if (!iframe?.contentWindow) return;
  const bytes = doc.annotations.length ? await exportStudioDocument(doc) : doc.bytes.slice();
  const copy = bytes.slice();
  iframe.contentWindow.postMessage(
    { type: 'porkfolio:load-pdf', bytes: copy.buffer, filename: doc.name },
    window.location.origin,
    [copy.buffer]
  );
  showToast(`Sent "${doc.name}" into pane!`, 'success', 2000);
}

function renderPanes() {
  paneCountEl.textContent = String(openPanes.length);
  pushAllPanesBtn.disabled = !getActiveDoc() || openPanes.length === 0;
  paneLayoutBtn.textContent = paneLayout === 'split' ? 'Layout: Split Side-by-Side' : 'Layout: Single Tabbed';

  if (!openPanes.length) {
    panesEmptyEl.classList.remove('hidden');
    panesGridEl.classList.add('hidden');
    paneTabStrip.innerHTML = '';
    panesGridEl.innerHTML = '';
    return;
  }

  panesEmptyEl.classList.add('hidden');
  panesGridEl.classList.remove('hidden');
  panesGridEl.classList.toggle('is-split', paneLayout === 'split');
  panesGridEl.classList.toggle('is-tabs', paneLayout === 'tabs');

  paneTabStrip.innerHTML = openPanes
    .map(
      (p) => `
      <div class="ps-pane-tab${p.id === activePaneId ? ' is-active' : ''}" data-select-pane="${p.id}">
        <span>${escapeHtml(p.title)}</span>
        <button type="button" class="ps-doctab-close" data-close-pane="${p.id}" aria-label="Close ${escapeHtml(p.title)}">&times;</button>
      </div>
    `
    )
    .join('');

  paneTabStrip.querySelectorAll('[data-select-pane]').forEach((tab) => {
    tab.addEventListener('click', (e) => {
      if (e.target.closest('[data-close-pane]')) return;
      activePaneId = tab.getAttribute('data-select-pane');
      renderPanes();
    });
  });

  paneTabStrip.querySelectorAll('[data-close-pane]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.getAttribute('data-close-pane');
      openPanes = openPanes.filter((p) => p.id !== id);
      panesGridEl.querySelector(`.ps-pane-card[data-pane-card="${id}"]`)?.remove();
      if (activePaneId === id) activePaneId = openPanes[0]?.id || null;
      renderPanes();
    });
  });

  // Preserve existing iframes so user state inside open panes is never lost!
  for (const p of openPanes) {
    let card = panesGridEl.querySelector(`.ps-pane-card[data-pane-card="${p.id}"]`);
    if (!card) {
      card = document.createElement('div');
      card.className = 'ps-pane-card';
      card.dataset.paneCard = p.id;
      card.innerHTML = `
        <div class="ps-pane-head">
          <span>${escapeHtml(p.title)}</span>
          <div class="ps-btn-row">
            <button type="button" class="ps-mini-btn is-accent" data-push-pane="${p.id}">Send PDF</button>
            <button type="button" class="ps-mini-btn is-danger" data-close-card="${p.id}">&times;</button>
          </div>
        </div>
        <iframe class="ps-pane-iframe" data-pane-id="${p.id}" data-pane-slug="${p.slug}" src="./${p.file}?studio=1" title="${escapeHtml(p.title)}"></iframe>
      `;
      card.querySelector('[data-push-pane]').addEventListener('click', () => pushActiveDocToPane(p.id));
      card.querySelector('[data-close-card]').addEventListener('click', () => {
        openPanes = openPanes.filter((x) => x.id !== p.id);
        card.remove();
        if (activePaneId === p.id) activePaneId = openPanes[0]?.id || null;
        renderPanes();
      });
      panesGridEl.appendChild(card);
    }
    card.classList.toggle('is-hidden-tab', paneLayout === 'tabs' && p.id !== activePaneId);
  }
}

// Listen for same-origin studio-bridge.js messages
window.addEventListener('message', async (event) => {
  if (event.origin !== window.location.origin) return;
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'porkfolio:pane-ready') {
    const pane = openPanes.find((p) => p.slug === msg.slug);
    if (pane) pane.ready = true;
    return;
  }

  if (msg.type === 'porkfolio:request-active-pdf') {
    const pane = openPanes.find((p) => p.slug === msg.slug);
    if (pane) pushActiveDocToPane(pane.id);
    return;
  }

  if (msg.type === 'porkfolio:export-artifact' && msg.bytes) {
    const bytes = new Uint8Array(msg.bytes);
    if (msg.isPdf) {
      const doc = getActiveDoc();
      if (doc) {
        const ckpt = await commitBytesAsCheckpoint(doc, bytes, `Pane Export: ${msg.slug} (${msg.filename})`, { clearAnnotations: true });
        showToast(`Captured "${msg.filename}" back to Vault as Checkpoint v${ckpt.version}!`, 'success');
      } else {
        await openPdfAsTab(msg.filename || `${msg.slug}.pdf`, bytes, { activate: true });
      }
    } else {
      extraArtifacts.push({
        name: msg.filename || `${msg.slug}-artifact`,
        data: new Blob([bytes], { type: msg.mimeType || 'application/octet-stream' }),
        mimeType: msg.mimeType || 'application/octet-stream',
      });
      renderExtraArtifacts();
      showToast(`Captured side-artifact "${msg.filename}" from ${msg.slug}!`, 'success');
    }
  }
});

// ---- MODALS: Signature Drawer, Stamp Picker, Command Palette, Checkpoints, Shortcuts ----
function openModal(id) {
  $(id)?.classList.remove('hidden');
  if (id === 'ps-sig-modal') renderSavedSignatures();
  if (id === 'ps-stamp-modal') renderStampPresets();
  if (id === 'ps-ckpt-modal') renderCheckpointModalList();
  if (id === 'ps-cmd-modal') {
    const inp = $('ps-cmd-input');
    inp.value = '';
    renderCommandPalette('');
    setTimeout(() => inp.focus(), 20);
  }
}

function closeModal(id) {
  $(id)?.classList.add('hidden');
}

document.querySelectorAll('[data-close-modal]').forEach((btn) => {
  btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close-modal')));
});
document.querySelectorAll('.ps-modal-backdrop').forEach((bd) => {
  bd.addEventListener('click', (e) => {
    if (e.target === bd) bd.classList.add('hidden');
  });
});

// Signature Pad Drawing
const sigPad = $('ps-sig-pad');
const sigCtx = sigPad.getContext('2d');
let sigDrawing = false;
let sigTabMode = 'draw';
let uploadedSigDataUrl = null;

function clearSigPad() {
  sigCtx.clearRect(0, 0, sigPad.width, sigPad.height);
}

sigPad.addEventListener('pointerdown', (e) => {
  sigDrawing = true;
  sigPad.setPointerCapture(e.pointerId);
  const r = sigPad.getBoundingClientRect();
  sigCtx.strokeStyle = $('ps-sig-color').value || '#1B2A4A';
  sigCtx.lineWidth = Number($('ps-sig-weight').value || 2.8);
  sigCtx.lineCap = 'round';
  sigCtx.lineJoin = 'round';
  sigCtx.beginPath();
  sigCtx.moveTo(((e.clientX - r.left) / r.width) * sigPad.width, ((e.clientY - r.top) / r.height) * sigPad.height);
});
sigPad.addEventListener('pointermove', (e) => {
  if (!sigDrawing) return;
  const r = sigPad.getBoundingClientRect();
  sigCtx.lineTo(((e.clientX - r.left) / r.width) * sigPad.width, ((e.clientY - r.top) / r.height) * sigPad.height);
  sigCtx.stroke();
});
sigPad.addEventListener('pointerup', () => { sigDrawing = false; });
$('ps-sig-clear-btn').addEventListener('click', clearSigPad);

document.querySelectorAll('[data-sigtab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    sigTabMode = btn.getAttribute('data-sigtab');
    document.querySelectorAll('[data-sigtab]').forEach((b) => b.classList.toggle('is-active', b === btn));
    $('ps-sig-panel-draw').classList.toggle('hidden', sigTabMode !== 'draw');
    $('ps-sig-panel-type').classList.toggle('hidden', sigTabMode !== 'type');
    $('ps-sig-panel-upload').classList.toggle('hidden', sigTabMode !== 'upload');
  });
});

$('ps-sig-type-input').addEventListener('input', (e) => {
  $('ps-sig-type-preview').textContent = e.target.value || 'Signature';
});

$('ps-sig-pick-file-btn').addEventListener('click', () => sigUploadInput.click());
sigUploadInput.addEventListener('change', () => {
  const f = sigUploadInput.files?.[0];
  sigUploadInput.value = '';
  if (!f) return;
  const reader = new FileReader();
  reader.onload = () => {
    uploadedSigDataUrl = reader.result;
    $('ps-sig-upload-status').textContent = `Ready: ${f.name}`;
  };
  reader.readAsDataURL(f);
});

function buildCurrentSignatureDataUrl() {
  if (sigTabMode === 'upload') return uploadedSigDataUrl;
  if (sigTabMode === 'type') {
    const txt = ($('ps-sig-type-input').value || 'Signature').trim();
    const c = document.createElement('canvas');
    c.width = 460;
    c.height = 130;
    const ctx = c.getContext('2d');
    ctx.font = '700 62px Caveat, Georgia, serif';
    ctx.fillStyle = '#1B2A4A';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, c.width / 2, c.height / 2 + 4);
    return c.toDataURL('image/png');
  }
  return sigPad.toDataURL('image/png');
}

function renderSavedSignatures() {
  const el = $('ps-saved-sigs');
  if (!savedSignatures.length) {
    el.innerHTML = '<p class="ps-empty-note" style="grid-column:1/-1;">No saved signatures yet — draw or type above and click Save.</p>';
    return;
  }
  el.innerHTML = savedSignatures
    .map(
      (s, i) => `
      <div class="ps-saved-sig-card">
        <img src="${s.dataUrl}" alt="Saved signature ${i + 1}">
        <div class="ps-btn-row">
          <button type="button" class="ps-mini-btn is-accent" data-use-sig="${i}">Place</button>
          <button type="button" class="ps-mini-btn is-danger" data-del-sig="${i}">&times;</button>
        </div>
      </div>
    `
    )
    .join('');

  el.querySelectorAll('[data-use-sig]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sig = savedSignatures[Number(btn.getAttribute('data-use-sig'))];
      if (!sig) return;
      activePendingSignature = sig.dataUrl;
      closeModal('ps-sig-modal');
      setActiveTool('signature');
      showToast('Click anywhere on the PDF page to place your signature!', 'info');
    });
  });
  el.querySelectorAll('[data-del-sig]').forEach((btn) => {
    btn.addEventListener('click', () => {
      savedSignatures.splice(Number(btn.getAttribute('data-del-sig')), 1);
      persistSignatures();
      renderSavedSignatures();
    });
  });
}

$('ps-sig-save-place-btn').addEventListener('click', () => {
  const url = buildCurrentSignatureDataUrl();
  if (!url) {
    showToast('Draw, type, or upload a signature first.', 'info');
    return;
  }
  savedSignatures.unshift({ id: uid('sig'), dataUrl: url });
  persistSignatures();
  activePendingSignature = url;
  closeModal('ps-sig-modal');
  setActiveTool('signature');
  showToast('Signature ready — click anywhere on the PDF page to sign!', 'success');
});

$('ps-sig-save-only-btn').addEventListener('click', () => {
  const url = buildCurrentSignatureDataUrl();
  if (!url) return;
  savedSignatures.unshift({ id: uid('sig'), dataUrl: url });
  persistSignatures();
  renderSavedSignatures();
  showToast('Saved signature to your reusable drawer.', 'success');
});

// Stamp Picker Modal
function renderStampPresets() {
  const el = $('ps-stamp-presets');
  el.innerHTML = STAMP_PRESETS.map(
    (s, i) => `<button type="button" class="ps-stamp-preset-btn" data-pick-stamp="${i}" style="color:${s.color};">${escapeHtml(s.text)}</button>`
  ).join('');
  el.querySelectorAll('[data-pick-stamp]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeStampPreset = { ...STAMP_PRESETS[Number(btn.getAttribute('data-pick-stamp'))] };
      closeModal('ps-stamp-modal');
      setActiveTool('stamp');
      showToast(`Stamp "${activeStampPreset.text}" ready — click any page to stamp!`, 'info');
    });
  });
}

$('ps-custom-stamp-use-btn').addEventListener('click', () => {
  const txt = ($('ps-custom-stamp-text').value || 'VERIFIED').trim().toUpperCase();
  activeStampPreset = {
    text: txt,
    color: $('ps-custom-stamp-color').value || '#9E2B1C',
    dated: $('ps-custom-stamp-date').checked,
  };
  closeModal('ps-stamp-modal');
  setActiveTool('stamp');
  showToast(`Custom stamp "${txt}" ready — click any page to stamp!`, 'success');
});

// Checkpoint History Modal
function renderCheckpointModalList() {
  const doc = getActiveDoc();
  const el = $('ps-ckpt-list');
  if (!doc) {
    el.innerHTML = '<p class="ps-empty-note">No active document.</p>';
    return;
  }
  el.innerHTML = [...doc.checkpoints]
    .reverse()
    .map((ck) => {
      const isActive = ck.id === doc.activeCheckpointId;
      const deltaStr = ck.version === 0 ? 'Original' : `${ck.deltaBytes >= 0 ? '+' : ''}${formatBytes(ck.deltaBytes)}`;
      return `
        <div class="ps-ckpt-row${isActive ? ' is-active' : ''}">
          <div>
            <strong>v${ck.version} — ${escapeHtml(ck.label)}</strong>
            <div class="mono" style="font-size:0.72rem;color:var(--ink-muted);">
              ${ck.pageCount} page(s) &middot; ${formatBytes(ck.bytes.byteLength)} (${deltaStr}) &middot; ${ck.createdAt}
            </div>
          </div>
          <div class="ps-btn-row">
            ${isActive ? '<span class="badge badge-offline">Active</span>' : `<button type="button" class="ps-btn-sm is-hay" data-rev-ck="${ck.id}">Rollback</button>`}
            <button type="button" class="ps-btn-sm" data-dl-ck="${ck.id}">Download</button>
          </div>
        </div>
      `;
    })
    .join('');

  el.querySelectorAll('[data-rev-ck]').forEach((btn) => {
    btn.addEventListener('click', () => revertDocToCheckpoint(doc, btn.getAttribute('data-rev-ck')));
  });
  el.querySelectorAll('[data-dl-ck]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ck = doc.checkpoints.find((c) => c.id === btn.getAttribute('data-dl-ck'));
      if (ck) downloadBlob(ck.bytes, doc.name.replace(/\.pdf$/i, '') + `-v${ck.version}.pdf`);
    });
  });
}

// Command Palette (Ctrl/Cmd+K)
function getCommandCatalog() {
  const cmds = [
    { label: 'Save Studio Project (.porkfolio) (Ctrl+S)', cat: 'Project', run: () => saveStudioProject() },
    { label: 'Load Studio Project (.porkfolio)', cat: 'Project', run: () => loadProjectInput.click() },
    { label: 'Export / Save Active PDF', cat: 'Action', run: () => exportActiveDocument() },
    { label: 'Load Sample Pack (2 PDFs)', cat: 'Document', run: () => loadSamplePack() },
    { label: 'Open PDF File(s)', cat: 'Document', run: () => openPdfInput.click() },
    { label: 'Find Text in PDF (Ctrl+F)', cat: 'Navigate', run: () => openFindBar() },
    { label: 'Toggle Dark / Light Drafting Desk', cat: 'View', run: () => toggleDeskTheme() },
    { label: 'Fit Page Width', cat: 'View', run: () => fitCanvasWidth() },
    { label: 'Fit Full Page', cat: 'View', run: () => fitCanvasPage() },
    { label: 'Add PDF Bookmark at Current Page', cat: 'Outlines', run: () => addBmBtn.click() },
    { label: 'Open E-Signature & Initials Drawer', cat: 'Sign', run: () => openModal('ps-sig-modal') },
    { label: 'Open Built-in & Custom Stamps', cat: 'Stamp', run: () => openModal('ps-stamp-modal') },
    { label: 'Apply Permanent Redactions (Pixel-Burn)', cat: 'Security', run: () => applyActiveRedactions() },
    { label: 'Open Checkpoint History & Rollback Ledger', cat: 'Safety', run: () => openModal('ps-ckpt-modal') },
    { label: 'Launch Edit PDF + Sign PDF Split View', cat: 'Split Panes', run: () => launchDemoSplit() },
    { label: 'Keyboard Shortcuts Cheatsheet (?)', cat: 'Help', run: () => openModal('ps-keys-modal') },
  ];

  for (const r of STUDIO_RECIPES) {
    cmds.push({
      label: `Load Preset Recipe: ${r.name}`,
      cat: 'Pipeline Recipe',
      run: () => {
        setRightDockTab('pipeline');
        pipelineSteps = r.steps.map((s) => ({
          id: uid('step'),
          slug: s.slug,
          enabled: true,
          config: { ...(PIPELINE_STEPS[s.slug]?.defaults || {}), ...(s.config || {}) },
        }));
        renderPipelineQueue();
      },
    });
  }

  for (const t of TOOLS) {
    cmds.push({
      label: `Open Pane: ${t.title}`,
      cat: '42 Tools',
      run: () => openToolInPane(t.slug),
    });
    if (isPipelineSupported(t.slug)) {
      cmds.push({
        label: `Add to Pipeline: ${t.title}`,
        cat: 'Pipeline',
        run: () => addPipelineStep(t.slug),
      });
    }
  }
  return cmds;
}

let cmdFiltered = [];
let cmdActiveIdx = 0;

function renderCommandPalette(query) {
  const q = String(query || '').trim().toLowerCase();
  const all = getCommandCatalog();
  cmdFiltered = q ? all.filter((c) => `${c.label} ${c.cat}`.toLowerCase().includes(q)).slice(0, 18) : all.slice(0, 16);
  cmdActiveIdx = 0;
  const el = $('ps-cmd-results');
  if (!cmdFiltered.length) {
    el.innerHTML = '<p class="ps-empty-note">No matching commands or tools.</p>';
    return;
  }
  el.innerHTML = cmdFiltered
    .map(
      (c, idx) => `
      <button type="button" class="ps-cmd-item${idx === cmdActiveIdx ? ' is-active' : ''}" data-cmd-idx="${idx}" role="option">
        <span>${escapeHtml(c.label)}</span>
        <span class="ps-cmd-cat">${escapeHtml(c.cat)}</span>
      </button>
    `
    )
    .join('');
  el.querySelectorAll('[data-cmd-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cmd = cmdFiltered[Number(btn.getAttribute('data-cmd-idx'))];
      closeModal('ps-cmd-modal');
      cmd?.run();
    });
  });
}

$('ps-cmd-input').addEventListener('input', (e) => renderCommandPalette(e.target.value));
$('ps-cmd-input').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    cmdActiveIdx = Math.min(cmdFiltered.length - 1, cmdActiveIdx + 1);
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    cmdActiveIdx = Math.max(0, cmdActiveIdx - 1);
  } else if (e.key === 'Enter' && cmdFiltered[cmdActiveIdx]) {
    e.preventDefault();
    const cmd = cmdFiltered[cmdActiveIdx];
    closeModal('ps-cmd-modal');
    cmd.run();
    return;
  } else {
    return;
  }
  $('ps-cmd-results')
    .querySelectorAll('[data-cmd-idx]')
    .forEach((b, i) => b.classList.toggle('is-active', i === cmdActiveIdx));
});

// ---- Navigation, Zoom, Find, Export, Print, Protect ----
function setActiveTool(tool) {
  activeTool = tool;
  document.querySelectorAll('.ps-tool-btn[data-tool]').forEach((b) => {
    b.classList.toggle('is-active', b.getAttribute('data-tool') === tool);
  });
  canvasStageEl.classList.toggle('is-hand-mode', tool === 'hand');
  if (tool === 'crop') {
    const doc = getActiveDoc();
    if (doc && !doc.cropBox) {
      doc.cropBox = { page: doc.currentPage, x: 0.08, y: 0.08, w: 0.84, h: 0.84 };
    }
  }
  if (tool !== 'select') selectedAnnId = null;
  renderAllPageOverlays();
  renderInspector();
  updateStatusBar();
}

function setLeftRailTab(tabName) {
  activeLeftRail = tabName;
  workspaceEl.classList.remove('left-collapsed');
  toggleLeftBtn.classList.add('is-active');
  toggleLeftBtn.setAttribute('aria-pressed', 'true');
  document.querySelectorAll('.ps-rail-tab').forEach((b) => {
    const active = b.getAttribute('data-rail') === tabName;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-selected', String(active));
  });
  ['thumbnails', 'bookmarks', 'comments', 'properties'].forEach((id) => {
    $(`ps-rail-${id}`).classList.toggle('hidden', id !== tabName);
  });
}

function setRightDockTab(tabName) {
  activeRightDock = tabName;
  workspaceEl.classList.remove('right-collapsed');
  toggleRightBtn.classList.add('is-active');
  toggleRightBtn.setAttribute('aria-pressed', 'true');
  document.querySelectorAll('.ps-dock-tab').forEach((b) => {
    const active = b.getAttribute('data-dock') === tabName;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-selected', String(active));
  });
  ['inspector', 'pipeline', 'tools'].forEach((id) => {
    $(`ps-dock-${id}`).classList.toggle('hidden', id !== tabName);
  });
}

function jumpToPage(pNum) {
  const doc = getActiveDoc();
  if (!doc) return;
  const clamped = Math.max(1, Math.min(doc.pageCount, pNum));
  doc.currentPage = clamped;
  pageInput.value = String(clamped);
  updateStatusBar();
  if (viewMode === 'single') {
    renderCanvasPages();
  } else {
    const el = pagesViewportEl.querySelector(`.ps-page-shell[data-page="${clamped}"]`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

async function setZoomLevel(nextZoom) {
  zoom = Math.max(0.25, Math.min(3, Math.round(nextZoom * 100) / 100));
  // Ensure closest option or dynamic option exists in select
  const valStr = String(zoom);
  if (!Array.from(zoomSelect.options).some((o) => o.value === valStr)) {
    const opt = document.createElement('option');
    opt.value = valStr;
    opt.textContent = `${Math.round(zoom * 100)}%`;
    zoomSelect.appendChild(opt);
  }
  zoomSelect.value = valStr;
  await renderCanvasPages();
}

async function fitCanvasWidth() {
  const doc = getActiveDoc();
  if (!doc) return;
  const pSize = doc.pageSizes[doc.currentPage - 1] || { width: 595.28, height: 841.89 };
  const avail = Math.max(260, canvasStageEl.clientWidth - 64);
  const divisor = viewMode === 'facing' ? pSize.width * 2 + 24 : pSize.width;
  await setZoomLevel(avail / divisor);
}

async function fitCanvasPage() {
  const doc = getActiveDoc();
  if (!doc) return;
  const pSize = doc.pageSizes[doc.currentPage - 1] || { width: 595.28, height: 841.89 };
  const availW = Math.max(240, canvasStageEl.clientWidth - 64);
  const availH = Math.max(260, canvasStageEl.clientHeight - 72);
  await setZoomLevel(Math.min(availW / pSize.width, availH / pSize.height));
}

function toggleDeskTheme() {
  deskTheme = deskTheme === 'dark' ? 'light' : 'dark';
  canvasStageEl.dataset.desk = deskTheme;
  deskIcoEl.innerHTML = getStudioIcon(deskTheme === 'dark' ? 'deskDark' : 'deskLight', 16);
  deskToggleBtn.setAttribute('aria-pressed', String(deskTheme === 'dark'));
}

function openFindBar() {
  setStageMode('canvas');
  findBarEl.classList.remove('hidden');
  findInput.focus();
  findInput.select();
}

function runFind(stepDelta = 0) {
  const doc = getActiveDoc();
  if (!doc) return;
  if (stepDelta === 0) {
    doc.searchMatches = findTextMatches(doc.searchIndex, findInput.value, { caseSensitive: findCaseInput.checked });
    doc.searchActiveIdx = doc.searchMatches.length ? 0 : -1;
  } else if (doc.searchMatches.length) {
    doc.searchActiveIdx = (doc.searchActiveIdx + stepDelta + doc.searchMatches.length) % doc.searchMatches.length;
  }
  renderSearchHighlights();
  if (doc.searchActiveIdx >= 0) {
    const m = doc.searchMatches[doc.searchActiveIdx];
    if (m.page !== doc.currentPage) jumpToPage(m.page);
    setTimeout(() => {
      pagesViewportEl.querySelector('.ps-search-hit.is-current')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  }
}

async function saveStudioProject() {
  if (!docs.length && !pipelineSteps.length) {
    showToast('Open a PDF or add pipeline steps before saving a project.', 'info');
    return;
  }
  try {
    const active = getActiveDoc();
    const projectName = active ? active.name.replace(/\.pdf$/i, '') : 'porkfolio-workspace';
    const { blob, filename } = await buildStudioProjectArchive({
      projectName,
      docs,
      activeDocId,
      pipelineSteps,
      openPanes,
      paneLayout,
      zoom,
      viewMode,
      deskTheme,
      stageMode,
      activeLeftRail,
      activeRightDock,
      toolDefaults,
    });
    downloadBlob(blob, filename, 'application/zip');
    showToast(`Saved local project "${filename}" (${formatBytes(blob.size)})!`, 'success');
  } catch (err) {
    showToast(`Could not save project: ${err?.message || err}`, 'error');
  }
}

async function loadStudioProjectFile(file) {
  if (!file) return;
  try {
    // Strictly validate & parse FIRST before mutating any current Studio state
    const restored = await parseStudioProjectArchive(file);

    // Tear down old pdf.js document handles only AFTER validation succeeds
    for (const cached of pdfJsCache.values()) {
      try { await cached.destroy(); } catch {}
    }
    pdfJsCache.clear();

    docs = restored.docs;
    activeDocId =
      docs.find((d) => d.id === restored.ui.activeDocId)?.id || docs[0]?.id || null;
    pipelineSteps = restored.pipelineSteps || [];

    // Restore UI state cleanly
    if (typeof restored.ui.zoom === 'number' && restored.ui.zoom >= 0.25 && restored.ui.zoom <= 3) {
      zoom = restored.ui.zoom;
      const valStr = String(zoom);
      if (!Array.from(zoomSelect.options).some((o) => o.value === valStr)) {
        const opt = document.createElement('option');
        opt.value = valStr;
        opt.textContent = `${Math.round(zoom * 100)}%`;
        zoomSelect.appendChild(opt);
      }
      zoomSelect.value = valStr;
    }
    if (['single', 'continuous', 'facing'].includes(restored.ui.viewMode)) {
      viewMode = restored.ui.viewMode;
      document.querySelectorAll('[data-vmode]').forEach((b) =>
        b.classList.toggle('is-active', b.getAttribute('data-vmode') === viewMode)
      );
    }
    if (restored.ui.deskTheme === 'light' || restored.ui.deskTheme === 'dark') {
      deskTheme = restored.ui.deskTheme;
      canvasStageEl.dataset.desk = deskTheme;
      deskIcoEl.innerHTML = getStudioIcon(deskTheme === 'dark' ? 'deskDark' : 'deskLight', 16);
      deskToggleBtn.setAttribute('aria-pressed', String(deskTheme === 'dark'));
    }
    if (restored.ui.toolDefaults && typeof restored.ui.toolDefaults === 'object') {
      toolDefaults = { ...toolDefaults, ...restored.ui.toolDefaults };
    }

    // Restore Split Panes cleanly
    openPanes = [];
    activePaneId = null;
    panesGridEl.innerHTML = '';
    if (restored.ui.paneLayout === 'split' || restored.ui.paneLayout === 'tabs') {
      paneLayout = restored.ui.paneLayout;
    }
    for (const p of restored.ui.openPanes || []) {
      const t = TOOLS.find((x) => x.slug === p.slug);
      if (t) {
        const paneObj = { id: uid('pane'), slug: t.slug, title: t.title, file: t.file, ready: false };
        openPanes.push(paneObj);
        if (!activePaneId) activePaneId = paneObj.id;
      }
    }

    // Rebuild pdf.js documents + search indices for every restored tab
    for (const d of docs) {
      await refreshPdfJsForDoc(d);
    }

    selectedAnnId = null;
    renderPipelineQueue();
    renderPanes();
    if (restored.ui.activeLeftRail) setLeftRailTab(restored.ui.activeLeftRail);
    if (restored.ui.activeRightDock) setRightDockTab(restored.ui.activeRightDock);
    setStageMode(restored.ui.stageMode === 'panes' && openPanes.length ? 'panes' : 'canvas');
    await renderEntireWorkspace();

    showToast(
      `Loaded project "${restored.name}" (${docs.length} tab(s), ${pipelineSteps.length} pipeline step(s))!`,
      'success'
    );
  } catch (err) {
    showToast(err?.message || 'Could not load .porkfolio project file.', 'error', 5000);
  }
}

async function exportActiveDocument() {
  const doc = getActiveDoc();
  if (!doc) return;
  try {
    const outBytes = await exportStudioDocument(doc);
    const outName = doc.name.replace(/\.pdf$/i, '') + '-studio.pdf';
    downloadBlob(outBytes, outName, 'application/pdf');
    showToast(`Exported "${outName}" (${formatBytes(outBytes.byteLength)})!`, 'success');
  } catch (err) {
    showToast(friendlyPdfError(err), 'error');
  }
}

async function printActiveDocument() {
  const doc = getActiveDoc();
  if (!doc) return;
  const outBytes = await exportStudioDocument(doc);
  const blobUrl = URL.createObjectURL(new Blob([outBytes], { type: 'application/pdf' }));
  const win = window.open(blobUrl, '_blank', 'noopener');
  if (win) {
    win.addEventListener('load', () => {
      try { win.print(); } catch {}
    });
  } else {
    showToast('Allow pop-ups to print directly, or click Export PDF.', 'info');
  }
}

function launchDemoSplit() {
  openToolInPane('edit-pdf');
  openToolInPane('sign-pdf');
  paneLayout = 'split';
  setStageMode('panes');
  renderPanes();
}

// ---- Event Bindings ----
$('ps-open-btn').addEventListener('click', () => openPdfInput.click());
$('ps-empty-open-btn').addEventListener('click', () => openPdfInput.click());
$('ps-sample-btn').addEventListener('click', loadSamplePack);
$('ps-empty-sample-btn').addEventListener('click', loadSamplePack);
$('ps-empty-load-proj-btn').addEventListener('click', () => loadProjectInput.click());
saveProjectBtn.addEventListener('click', saveStudioProject);
loadProjectBtn.addEventListener('click', () => loadProjectInput.click());
loadProjectInput.addEventListener('change', async () => {
  const file = loadProjectInput.files?.[0];
  loadProjectInput.value = '';
  await loadStudioProjectFile(file);
});
$('ps-empty-blank-btn').addEventListener('click', async () => {
  const bytes = await createBlankPdfBytes('Untitled PorkFolio Document');
  await openPdfAsTab('untitled-a4.pdf', bytes, { activate: true });
  showToast('Created new blank A4 PDF tab.', 'success');
});

openPdfInput.addEventListener('change', async () => {
  const files = Array.from(openPdfInput.files || []);
  openPdfInput.value = '';
  for (let i = 0; i < files.length; i++) {
    try {
      const bytes = await readFileAsBytes(files[i]);
      await openPdfAsTab(files[i].name, bytes, { activate: i === 0 });
    } catch (err) {
      showToast(friendlyPdfError(err), 'error');
    }
  }
  if (files.length) showToast(`Opened ${files.length} PDF tab(s).`, 'success');
});

imageInput.addEventListener('change', () => {
  const f = imageInput.files?.[0];
  imageInput.value = '';
  if (!f) return;
  const reader = new FileReader();
  reader.onload = () => {
    activePendingImage = reader.result;
    setActiveTool('image');
    showToast(`Image "${f.name}" ready — click any page to place it!`, 'info');
  };
  reader.readAsDataURL(f);
});

// Ribbon tools
document.querySelectorAll('.ps-tool-btn[data-tool]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tool = btn.getAttribute('data-tool');
    setStageMode('canvas');
    setActiveTool(tool);
    if (tool === 'stamp') openModal('ps-stamp-modal');
    if (tool === 'signature') openModal('ps-sig-modal');
    if (tool === 'image' && !activePendingImage) imageInput.click();
  });
});

// Rail & Dock tabs
document.querySelectorAll('.ps-rail-tab').forEach((btn) => {
  btn.addEventListener('click', () => setLeftRailTab(btn.getAttribute('data-rail')));
});
document.querySelectorAll('.ps-dock-tab').forEach((btn) => {
  btn.addEventListener('click', () => setRightDockTab(btn.getAttribute('data-dock')));
});

toggleLeftBtn.addEventListener('click', () => {
  const collapsed = workspaceEl.classList.toggle('left-collapsed');
  toggleLeftBtn.classList.toggle('is-active', !collapsed);
  toggleLeftBtn.setAttribute('aria-pressed', String(!collapsed));
});

toggleRightBtn.addEventListener('click', () => {
  const collapsed = workspaceEl.classList.toggle('right-collapsed');
  toggleRightBtn.classList.toggle('is-active', !collapsed);
  toggleRightBtn.setAttribute('aria-pressed', String(!collapsed));
});

expandBtn.addEventListener('click', () => {
  const expanded = studioAppEl.classList.toggle('is-expanded');
  expandBtn.setAttribute('aria-pressed', String(expanded));
  expandLbl.textContent = expanded ? 'Standard' : 'Expand';
  if (expanded) studioAppEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

// Stage switch & Split Panes actions
viewCanvasBtn.addEventListener('click', () => setStageMode('canvas'));
viewPanesBtn.addEventListener('click', () => setStageMode('panes'));
paneLayoutBtn.addEventListener('click', () => {
  paneLayout = paneLayout === 'split' ? 'tabs' : 'split';
  renderPanes();
});
pushAllPanesBtn.addEventListener('click', () => openPanes.forEach((p) => pushActiveDocToPane(p.id)));
$('ps-demo-split-btn').addEventListener('click', launchDemoSplit);
$('ps-empty-split-launch-btn').addEventListener('click', launchDemoSplit);

// Merge Tabs & Compare Tabs
mergeTabsBtn.addEventListener('click', async () => {
  if (docs.length < 2) return;
  try {
    const { PDFDocument } = await import('./pdf-core.js').then((m) => m.ensurePdfLib());
    const merged = await PDFDocument.create();
    for (const d of docs) {
      const b = d.annotations.length ? await exportStudioDocument(d) : d.bytes.slice();
      const src = await loadPdfLibDocument(b);
      const copied = await merged.copyPages(src, src.getPageIndices());
      copied.forEach((p) => merged.addPage(p));
    }
    const out = await merged.save();
    await openPdfAsTab('merged-tabs.pdf', out, { activate: true });
    showToast(`Merged ${docs.length - 1} open tabs into "merged-tabs.pdf"!`, 'success');
  } catch (err) {
    showToast(friendlyPdfError(err), 'error');
  }
});

compareTabsBtn.addEventListener('click', () => {
  openToolInPane('compare-pdf');
  showToast('Opened Compare Two PDFs pane — push any open tab or upload drafts to diff!', 'info');
});

// Top ribbon utility actions
undoBtn.addEventListener('click', performUndo);
redoBtn.addEventListener('click', performRedo);
findBtn.addEventListener('click', openFindBar);
cmdBtn.addEventListener('click', () => openModal('ps-cmd-modal'));
deskToggleBtn.addEventListener('click', toggleDeskTheme);
$('ps-shortcuts-btn').addEventListener('click', () => openModal('ps-keys-modal'));
ckptBtn.addEventListener('click', () => openModal('ps-ckpt-modal'));
openCkptModalBtn.addEventListener('click', () => openModal('ps-ckpt-modal'));
bakeCkptBtn.addEventListener('click', () => bakeActiveEditsToCheckpoint('Manual checkpoint snapshot'));
exportBtn.addEventListener('click', exportActiveDocument);
printBtn.addEventListener('click', printActiveDocument);
protectBtn.addEventListener('click', () => {
  addPipelineStep('protect-pdf');
  showToast('Added AES-256 Password Protect to Safe Pipeline — set your password and click Run!', 'info');
});

// Find Bar bindings
findInput.addEventListener('input', () => runFind(0));
findCaseInput.addEventListener('change', () => runFind(0));
$('ps-find-next').addEventListener('click', () => runFind(1));
$('ps-find-prev').addEventListener('click', () => runFind(-1));
$('ps-find-close').addEventListener('click', () => {
  findBarEl.classList.add('hidden');
  findInput.value = '';
  const doc = getActiveDoc();
  if (doc) {
    doc.searchMatches = [];
    doc.searchActiveIdx = -1;
    renderSearchHighlights();
  }
});
findInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    runFind(e.shiftKey ? -1 : 1);
  }
  if (e.key === 'Escape') $('ps-find-close').click();
});

// Status bar page & zoom bindings
prevPgBtn.addEventListener('click', () => {
  const doc = getActiveDoc();
  if (doc) jumpToPage(doc.currentPage - 1);
});
nextPgBtn.addEventListener('click', () => {
  const doc = getActiveDoc();
  if (doc) jumpToPage(doc.currentPage + 1);
});
pageInput.addEventListener('change', () => jumpToPage(Number(pageInput.value) || 1));

document.querySelectorAll('[data-vmode]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    viewMode = btn.getAttribute('data-vmode');
    document.querySelectorAll('[data-vmode]').forEach((b) => b.classList.toggle('is-active', b === btn));
    await renderCanvasPages();
  });
});

zoomOutBtn.addEventListener('click', () => setZoomLevel(zoom - 0.15));
zoomInBtn.addEventListener('click', () => setZoomLevel(zoom + 0.15));
zoomSelect.addEventListener('change', () => setZoomLevel(Number(zoomSelect.value) || 1));
fitWidthBtn.addEventListener('click', fitCanvasWidth);
fitPageBtn.addEventListener('click', fitCanvasPage);

// Global Keyboard Shortcuts
window.addEventListener('keydown', (e) => {
  const target = e.target;
  const isTyping = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    openModal('ps-cmd-modal');
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    saveStudioProject();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
    e.preventDefault();
    openFindBar();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    if (isTyping) return;
    e.preventDefault();
    if (e.shiftKey) performRedo();
    else performUndo();
    return;
  }
  if (e.key === 'Escape') {
    document.querySelectorAll('.ps-modal-backdrop:not(.hidden)').forEach((m) => m.classList.add('hidden'));
    if (!findBarEl.classList.contains('hidden')) $('ps-find-close').click();
    setActiveTool('select');
    return;
  }
  if (isTyping) return;

  if ((e.key === 'Delete' || e.key === 'Backspace') && selectedAnnId) {
    const doc = getActiveDoc();
    if (doc) {
      e.preventDefault();
      pushUndo(doc);
      doc.annotations = doc.annotations.filter((a) => a.id !== selectedAnnId);
      selectedAnnId = null;
      refreshAfterAnnotationChange();
    }
    return;
  }

  const keyMap = {
    v: 'select',
    h: 'hand',
    t: 'text',
    l: 'highlight',
    u: 'underline',
    s: 'strike',
    n: 'note',
    d: 'ink',
    p: 'marker',
    r: 'redact',
    f: 'form',
    k: 'link',
    c: 'crop',
    e: 'measure',
  };
  const low = e.key.toLowerCase();
  if (keyMap[low]) {
    setActiveTool(keyMap[low]);
  } else if (low === 'm') {
    setActiveTool('stamp');
    openModal('ps-stamp-modal');
  } else if (low === 'g') {
    setActiveTool('signature');
    openModal('ps-sig-modal');
  } else if (e.key === '?') {
    openModal('ps-keys-modal');
  } else if (e.key === '+' || e.key === '=') {
    setZoomLevel(zoom + 0.15);
  } else if (e.key === '-') {
    setZoomLevel(zoom - 0.15);
  }
});

// ---- Initial Boot ----
if (window.innerWidth < 768) {
  workspaceEl.classList.add('left-collapsed');
  toggleLeftBtn.classList.remove('is-active');
  toggleLeftBtn.setAttribute('aria-pressed', 'false');
}

let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (window.innerWidth < 768 && getActiveDoc()) {
      workspaceEl.classList.add('left-collapsed');
      toggleLeftBtn.classList.remove('is-active');
      fitCanvasWidth();
    }
  }, 180);
});

renderRecipes();
renderPipelineQueue();
renderToolsCatChips();
renderAll42ToolsList();
renderInspector();
updateGlobalControlsState();
updateStatusBar();

/**
 * PorkFolio — Smart Auto-Splitter
 * Extracts text per page via PDF.js and auto-detects split boundaries by
 * Invoice Number, Chapter/Section heading, PDF bookmarks, or Custom Regex.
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
  downloadBlob,
  downloadZip,
  friendlyPdfError,
} from '../pdf-core.js';

initBarnPage({ slug: 'smart-auto-split' });

renderSpeechTip(
  '#auto-tip',
  '<strong>Barnaby’s Tip:</strong> Try clicking <strong>Try with a Sample PDF</strong> and flipping between <strong>Invoice Number</strong> and <strong>Chapter / Section</strong> to see how Barnaby regroups and renames each section automatically!'
);

const workspaceEl = document.getElementById('auto-workspace');
const fileNameEl = document.getElementById('auto-file-name');
const pageBadgeEl = document.getElementById('auto-page-badge');
const customPanelEl = document.getElementById('custom-rule-panel');
const customPatternInput = document.getElementById('custom-pattern-input');
const customIgnoreCase = document.getElementById('custom-ignore-case');
const customGroupSame = document.getElementById('custom-group-same');
const groupsListEl = document.getElementById('groups-list');
const groupsCountBadge = document.getElementById('groups-count-badge');
const groupsSubtitle = document.getElementById('groups-subtitle');
const zipFilenameInput = document.getElementById('zip-filename');
const exportBtn = document.getElementById('export-zip-btn');
const resultBox = document.getElementById('auto-result');
const resultHeadline = document.getElementById('result-headline');
const resultMeta = document.getElementById('result-meta');
const downloadAgainBtn = document.getElementById('download-again-btn');
const startOverBtn = document.getElementById('start-over-btn');
const individualLinksEl = document.getElementById('individual-group-links');

const progress = createProgressTrough('#auto-progress');

let sourceBytes = null;
let sourceBase = 'barn-auto-split';
let pageTexts = []; // string[] (0-based index -> full text of page)
let outlineEntries = []; // [{ title, pageNum (1-based) }]
let activeRule = 'invoice';
/** @type {Array<{ id: string, name: string, pages: number[], trigger: string, enabled: boolean }>} */
let detectedGroups = [];
let lastEntries = [];
let lastZipName = 'barn-auto-split.zip';

function sanitizeFileSlug(raw, fallback) {
  const clean = String(raw || '')
    .trim()
    .replace(/[^\w\-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  return clean || fallback;
}

/** Build a rich 6-page sample bundle with 3 two-page invoices & 3 chapters */
async function createInvoiceChapterSample() {
  const { PDFDocument, StandardFonts, rgb } = await ensurePdfLib();
  const doc = await PDFDocument.create();
  doc.setTitle('Quarterly Barn Invoices & Chapters');
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const reg = await doc.embedFont(StandardFonts.Helvetica);

  const sections = [
    { inv: 'INV-2026-101', ch: 'Chapter 1: Hay & Grain Supply', vendor: 'Clover Meadow Co-op', amt: '$420.00' },
    { inv: 'INV-2026-102', ch: 'Chapter 2: Red Barn Paint & Timber', vendor: 'Oakridge Hardware', amt: '$895.50' },
    { inv: 'INV-2026-103', ch: 'Chapter 3: Tractor Tune-Up & Tires', vendor: 'Sunnybrook Mechanics', amt: '$610.25' },
  ];

  sections.forEach((sec, sIdx) => {
    for (let sub = 1; sub <= 2; sub++) {
      const page = doc.addPage([595.28, 841.89]);
      const { width, height } = page.getSize();
      page.drawRectangle({ x: 36, y: height - 104, width: width - 72, height: 68, color: rgb(0.76, 0.23, 0.17) });
      page.drawText(sub === 1 ? sec.ch : `${sec.ch} (Continued)`, {
        x: 52,
        y: height - 65,
        size: 18,
        font: bold,
        color: rgb(1, 1, 1),
      });
      page.drawText(`Invoice #${sec.inv}  |  Vendor: ${sec.vendor}  |  Part ${sub} of 2`, {
        x: 52,
        y: height - 88,
        size: 11,
        font: reg,
        color: rgb(0.99, 0.94, 0.84),
      });

      const body = [
        `Document Reference: Invoice #${sec.inv}`,
        `Supplier: ${sec.vendor}`,
        sub === 1
          ? `Summary: Primary line items for batch #${sIdx + 1}. Total Due: ${sec.amt}`
          : `Continuation Sheet: Delivery receipt & signed inspection log for ${sec.inv}.`,
        'Generated 100% locally in PorkFolio to demonstrate Smart Auto-Splitter.',
      ];
      body.forEach((line, lIdx) => {
        page.drawText(line, {
          x: 52,
          y: height - 155 - lIdx * 28,
          size: 12,
          font: lIdx === 0 ? bold : reg,
          color: rgb(0.23, 0.16, 0.12),
        });
      });
    }
  });

  const bytes = await doc.save();
  return new File([bytes], 'quarterly-barn-invoices.pdf', { type: 'application/pdf' });
}

const dropzone = mountDropzone('#auto-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'detective',
  title: 'Drop a bundled PDF to auto-detect split points',
  subtitle: 'Detects Invoice Numbers, Chapter titles, PDF Bookmarks, or your own regex — 100% offline.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Sample PDF',
  onFiles: (files) => loadPdf(files[0]),
  onSample: async () => {
    progress.start('Baking a 6-page multi-invoice sample bundle…');
    const file = await createInvoiceChapterSample();
    progress.hide();
    await loadPdf(file);
    showToast('Loaded 6-page sample PDF! Detected 3 multi-page invoices automatically.', 'success');
  },
});

async function loadPdf(file) {
  if (!file) return;
  resultBox.classList.add('hidden');
  progress.start(`Scanning text inside "${file.name}"…`);

  try {
    const bytes = await readFileAsBytes(file);
    await loadPdfLibDocument(bytes); // verify readable & unencrypted
    const pdfJsDoc = await openPdfJsDocument(bytes);
    const total = pdfJsDoc.numPages;

    pageTexts = [];
    for (let p = 1; p <= total; p++) {
      progress.update(10 + Math.round((p / total) * 76), `Reading text on page ${p} of ${total}…`);
      const page = await pdfJsDoc.getPage(p);
      const tc = await page.getTextContent();
      const lines = tc.items.map((it) => it.str || '').join(' ');
      pageTexts.push(lines);
    }

    // Also inspect top-level PDF outline bookmarks if present
    outlineEntries = [];
    try {
      const outline = await pdfJsDoc.getOutline();
      if (Array.isArray(outline) && outline.length) {
        for (const item of outline) {
          let dest = item.dest;
          if (typeof dest === 'string') {
            dest = await pdfJsDoc.getDestination(dest);
          }
          if (Array.isArray(dest) && dest[0]) {
            const pageIdx = await pdfJsDoc.getPageIndex(dest[0]);
            outlineEntries.push({
              title: item.title || `Section ${outlineEntries.length + 1}`,
              pageNum: pageIdx + 1,
            });
          }
        }
        outlineEntries.sort((a, b) => a.pageNum - b.pageNum);
      }
    } catch {
      outlineEntries = [];
    }

    await pdfJsDoc.destroy();

    sourceBytes = bytes;
    sourceBase = file.name.replace(/\.pdf$/i, '') || 'barn-auto-split';
    fileNameEl.textContent = file.name;
    pageBadgeEl.textContent = `${total} page${total === 1 ? '' : 's'} scanned`;
    zipFilenameInput.value = `${sourceBase}-split.zip`;

    workspaceEl.classList.remove('hidden');
    progress.hide();
    runDetection();
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

function buildGroupsFromPageMatches(matches, groupSameKey = true) {
  const total = pageTexts.length;
  const groups = [];

  for (let i = 0; i < total; i++) {
    const pNum = i + 1;
    const hit = matches[i]; // { key, label, trigger } | null

    if (hit) {
      const prev = groups[groups.length - 1];
      if (groupSameKey && prev && prev._key && prev._key === hit.key) {
        prev.pages.push(pNum);
      } else {
        groups.push({
          id: `grp-${i}-${Math.random().toString(36).slice(2, 6)}`,
          _key: hit.key,
          name: `${sanitizeFileSlug(hit.label, `part-${groups.length + 1}`)}.pdf`,
          pages: [pNum],
          trigger: hit.trigger,
          enabled: true,
        });
      }
    } else if (groups.length > 0) {
      // Continuation page belonging to previous group
      groups[groups.length - 1].pages.push(pNum);
    } else {
      // Leading pages before the first detected boundary
      groups.push({
        id: `grp-lead-${i}`,
        _key: '__lead__',
        name: `${sanitizeFileSlug(`${sourceBase}-intro`, 'part-01')}.pdf`,
        pages: [pNum],
        trigger: 'Leading pages before first match',
        enabled: true,
      });
    }
  }

  // Deduplicate identical filenames cleanly
  const used = new Map();
  groups.forEach((g) => {
    const base = g.name.replace(/\.pdf$/i, '');
    const seen = used.get(base.toLowerCase()) || 0;
    used.set(base.toLowerCase(), seen + 1);
    if (seen > 0) g.name = `${base}-${seen + 1}.pdf`;
  });

  return groups;
}

function runDetection() {
  if (!pageTexts.length) return;
  const total = pageTexts.length;

  if (activeRule === 'invoice') {
    const invRegex = /(?:Invoice\s*(?:#|No\.?|Number)?\s*:?\s*|#\s*)(INV[-_A-Z0-9]{3,}|[A-Z]{2,5}-\d{3,}[-A-Z0-9]*|\d{4,})/i;
    const altInvRegex = /\b(INV[-_/]?\d{2,}[-_/A-Z0-9]*)\b/i;

    const matches = pageTexts.map((txt) => {
      const m = txt.match(invRegex) || txt.match(altInvRegex);
      if (!m) return null;
      const id = (m[1] || m[0]).trim();
      return { key: id.toUpperCase(), label: id, trigger: `Matched "${m[0].trim()}"` };
    });
    detectedGroups = buildGroupsFromPageMatches(matches, true);
    groupsSubtitle.textContent = 'Consecutive pages sharing an Invoice ID stay bundled together.';
  } else if (activeRule === 'chapter') {
    const chRegex = /\b((?:Chapter|Section|Part|Module|Exhibit|Appendix)\s+[A-Z0-9]+)(?:\s*[:\-–]\s*([^\n|]{3,42}))?/i;
    const matches = pageTexts.map((txt) => {
      const m = txt.match(chRegex);
      if (!m) return null;
      // Ignore "(Continued)" continuation headers so multi-page chapters stay together
      if (/\(continued\)/i.test(txt.slice(m.index, m.index + 80))) {
        return { key: m[1].toUpperCase(), label: m[1], trigger: `Continuation of "${m[1]}"` };
      }
      const title = m[2] ? `${m[1]}-${m[2].trim()}` : m[1];
      return { key: m[1].toUpperCase(), label: title, trigger: `Matched "${m[0].trim()}"` };
    });
    detectedGroups = buildGroupsFromPageMatches(matches, true);
    groupsSubtitle.textContent = 'Each Chapter, Section, Part, or Exhibit starts a cleanly named PDF.';
  } else if (activeRule === 'outline') {
    if (!outlineEntries.length) {
      detectedGroups = [
        {
          id: 'grp-all',
          name: `${sanitizeFileSlug(sourceBase, 'document')}-full.pdf`,
          pages: Array.from({ length: total }, (_, i) => i + 1),
          trigger: 'No embedded PDF bookmarks found in this file — try Invoice, Chapter, or Custom Regex.',
          enabled: true,
        },
      ];
      groupsSubtitle.textContent = 'This PDF does not contain an embedded bookmark outline.';
    } else {
      detectedGroups = outlineEntries.map((entry, idx) => {
        const start = entry.pageNum;
        const end = idx + 1 < outlineEntries.length ? Math.max(start, outlineEntries[idx + 1].pageNum - 1) : total;
        const pages = [];
        for (let p = start; p <= end; p++) pages.push(p);
        return {
          id: `grp-out-${idx}`,
          name: `${sanitizeFileSlug(entry.title, `bookmark-${idx + 1}`)}.pdf`,
          pages,
          trigger: `Bookmark: "${entry.title}"`,
          enabled: true,
        };
      });
      groupsSubtitle.textContent = `Found ${outlineEntries.length} embedded PDF bookmark sections.`;
    }
  } else if (activeRule === 'custom') {
    const patternStr = customPatternInput.value.trim();
    if (!patternStr) {
      showToast('Type a keyword or regex pattern first.', 'info');
      return;
    }
    let rx;
    try {
      rx = new RegExp(patternStr, customIgnoreCase.checked ? 'i' : '');
    } catch (err) {
      showToast(`Invalid regex: ${err.message}`, 'error');
      return;
    }
    const matches = pageTexts.map((txt, idx) => {
      const m = txt.match(rx);
      if (!m) return null;
      const key = (m[1] || m[0]).trim();
      return {
        key: customIgnoreCase.checked ? key.toUpperCase() : key,
        label: key || `match-p${idx + 1}`,
        trigger: `Matched "${m[0].trim().slice(0, 60)}"`,
      };
    });
    detectedGroups = buildGroupsFromPageMatches(matches, customGroupSame.checked);
    groupsSubtitle.textContent = `Custom pattern scan across all ${total} pages.`;
  }

  renderGroups();
}

function formatPageRangeLabel(pages) {
  if (!pages.length) return '0 pages';
  if (pages.length === 1) return `Page ${pages[0]}`;
  return `Pages ${pages[0]}–${pages[pages.length - 1]} (${pages.length}p)`;
}

function renderGroups() {
  const activeCount = detectedGroups.filter((g) => g.enabled).length;
  groupsCountBadge.textContent = `${activeCount} of ${detectedGroups.length} group${detectedGroups.length === 1 ? '' : 's'} active`;
  exportBtn.disabled = activeCount === 0;

  groupsListEl.innerHTML = detectedGroups
    .map(
      (grp, idx) => `
      <div class="group-row" data-grp-idx="${idx}" style="${grp.enabled ? '' : 'opacity:0.55;'}">
        <input type="checkbox" data-toggle-idx="${idx}" ${grp.enabled ? 'checked' : ''} aria-label="Include group ${idx + 1}">
        <div>
          <span class="badge badge-scoped mono" style="font-size:0.76rem;">${formatPageRangeLabel(grp.pages)}</span>
        </div>
        <div style="min-width:0;">
          <input
            type="text"
            class="barn-input mono"
            style="padding:0.38rem 0.6rem; font-size:0.86rem;"
            value="${escapeHtml(grp.name)}"
            data-name-idx="${idx}"
            aria-label="Filename for group ${idx + 1}"
          >
          <div class="group-trigger" title="${escapeHtml(grp.trigger)}">${escapeHtml(grp.trigger)}</div>
        </div>
        <div class="toolbar-group">
          ${
            idx > 0
              ? `<button type="button" class="btn btn-sm btn-paper" data-merge-up="${idx}" title="Merge into previous group">Merge ↑</button>`
              : ''
          }
        </div>
      </div>
    `
    )
    .join('');

  groupsListEl.querySelectorAll('[data-toggle-idx]').forEach((cb) => {
    cb.addEventListener('change', () => {
      detectedGroups[Number(cb.dataset.toggleIdx)].enabled = cb.checked;
      renderGroups();
    });
  });

  groupsListEl.querySelectorAll('[data-name-idx]').forEach((inp) => {
    inp.addEventListener('input', () => {
      detectedGroups[Number(inp.dataset.nameIdx)].name = inp.value;
    });
  });

  groupsListEl.querySelectorAll('[data-merge-up]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.mergeUp);
      if (idx <= 0) return;
      detectedGroups[idx - 1].pages = [...detectedGroups[idx - 1].pages, ...detectedGroups[idx].pages];
      detectedGroups.splice(idx, 1);
      renderGroups();
    });
  });
}

document.querySelectorAll('.auto-rule-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeRule = btn.dataset.rule;
    document.querySelectorAll('.auto-rule-btn').forEach((b) => {
      const on = b === btn;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    });
    customPanelEl.classList.toggle('hidden', activeRule !== 'custom');
    resultBox.classList.add('hidden');
    runDetection();
  });
});

document.getElementById('run-custom-scan-btn')?.addEventListener('click', runDetection);
customIgnoreCase?.addEventListener('change', runDetection);
customGroupSame?.addEventListener('change', runDetection);

document.getElementById('change-file-btn')?.addEventListener('click', () => dropzone?.openPicker());
startOverBtn?.addEventListener('click', () => {
  sourceBytes = null;
  pageTexts = [];
  detectedGroups = [];
  workspaceEl.classList.add('hidden');
  resultBox.classList.add('hidden');
  progress.hide();
});

downloadAgainBtn?.addEventListener('click', async () => {
  if (lastEntries.length) await downloadZip(lastEntries, lastZipName);
});

exportBtn?.addEventListener('click', async () => {
  const chosen = detectedGroups.filter((g) => g.enabled && g.pages.length);
  if (!sourceBytes || !chosen.length) return;

  exportBtn.disabled = true;
  resultBox.classList.add('hidden');
  progress.start(`Slicing ${chosen.length} named PDF${chosen.length === 1 ? '' : 's'}…`);

  try {
    const { PDFDocument } = await ensurePdfLib();
    const srcDoc = await loadPdfLibDocument(sourceBytes);
    const entries = [];
    const seenNames = new Set();

    for (let i = 0; i < chosen.length; i++) {
      const grp = chosen[i];
      progress.update(12 + Math.round((i / chosen.length) * 76), `Building "${grp.name}" (${i + 1}/${chosen.length})…`);
      const outDoc = await PDFDocument.create();
      outDoc.setProducer('PorkFolio — The Offline PDF Barn');
      const copied = await outDoc.copyPages(srcDoc, grp.pages.map((p) => p - 1));
      copied.forEach((pg) => outDoc.addPage(pg));
      const bytes = await outDoc.save();

      let cleanName = (grp.name || `group-${i + 1}.pdf`).trim();
      if (!cleanName.toLowerCase().endsWith('.pdf')) cleanName += '.pdf';
      let unique = cleanName;
      let suffix = 2;
      while (seenNames.has(unique.toLowerCase())) {
        unique = cleanName.replace(/\.pdf$/i, `-${suffix++}.pdf`);
      }
      seenNames.add(unique.toLowerCase());
      entries.push({ name: unique, data: bytes, pageCount: grp.pages.length });
    }

    let zipName = (zipFilenameInput.value || `${sourceBase}-split.zip`).trim();
    if (!zipName.toLowerCase().endsWith('.zip')) zipName += '.zip';

    lastEntries = entries;
    lastZipName = zipName;

    progress.update(94, `Packing ${entries.length} named PDFs into ${zipName}…`);
    await downloadZip(entries, zipName);
    progress.done(`Done! Packed ${entries.length} PDFs into ${zipName}`);

    const totalBytes = entries.reduce((sum, e) => sum + e.data.byteLength, 0);
    resultHeadline.textContent = `🎉 Auto-split into ${entries.length} named PDFs!`;
    resultMeta.textContent = `${zipName} · ${formatBytes(totalBytes)} total · Zero bytes uploaded.`;

    individualLinksEl.innerHTML = entries
      .slice(0, 8)
      .map(
        (e, idx) =>
          `<button type="button" class="btn btn-sm btn-paper" data-grp-dl="${idx}">📄 ${escapeHtml(e.name)} (${e.pageCount}p)</button>`
      )
      .join('');
    individualLinksEl.querySelectorAll('[data-grp-dl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const entry = lastEntries[Number(btn.dataset.grpDl)];
        if (entry) downloadBlob(entry.data, entry.name, 'application/pdf');
      });
    });

    resultBox.classList.remove('hidden');
    showToast(`Downloaded ${zipName} (${entries.length} PDFs)!`, 'success');
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  } finally {
    exportBtn.disabled = false;
  }
});

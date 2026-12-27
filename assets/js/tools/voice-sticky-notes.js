/**
 * PorkFolio — Voice-to-Comment Sticky Notes
 * Web Speech API live voice-to-text dictation with graceful typing fallback,
 * optional MediaRecorder / WAV audio clip embedded via pdfDoc.attach(),
 * and draggable visual sticky-note callout placed on any PDF page.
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
  createSamplePdf,
  downloadBlob,
  friendlyPdfError,
} from '../pdf-core.js';

initBarnPage({ slug: 'voice-sticky-notes' });

renderSpeechTip(
  '#vn-tip',
  '<strong>Barnaby’s Tip:</strong> Reviewing a long report hands-free? Hit <strong>Start Dictation</strong> to talk your note out loud, then click <strong>Place Sticky Note on Page</strong> and drag it right beside the paragraph!'
);

const workspaceEl = document.getElementById('vn-workspace');
const fileBadge = document.getElementById('vn-file-badge');
const countBadge = document.getElementById('vn-count-badge');
const previewCanvas = document.getElementById('vn-preview-canvas');
const overlayEl = document.getElementById('vn-overlay');
const pageIndicator = document.getElementById('vn-page-indicator');
const prevPageBtn = document.getElementById('vn-prev-page');
const nextPageBtn = document.getElementById('vn-next-page');

const speechBadge = document.getElementById('vn-speech-badge');
const langSelect = document.getElementById('vn-lang');
const dictateBtn = document.getElementById('vn-dictate-btn');
const authorInput = document.getElementById('vn-author');
const textInput = document.getElementById('vn-text');
const interimHint = document.getElementById('vn-interim-hint');
const colorDots = Array.from(document.querySelectorAll('.vn-color-dot'));

const recordAudioBtn = document.getElementById('vn-record-audio-btn');
const sampleAudioBtn = document.getElementById('vn-sample-audio-btn');
const audioUploadInput = document.getElementById('vn-audio-upload');
const audioPreviewBox = document.getElementById('vn-audio-preview-box');
const audioNameEl = document.getElementById('vn-audio-name');
const audioPlayer = document.getElementById('vn-audio-player');
const clearAudioBtn = document.getElementById('vn-clear-audio');

const placeNoteBtn = document.getElementById('vn-place-note-btn');
const listCountEl = document.getElementById('vn-list-count');
const notesListEl = document.getElementById('vn-notes-list');
const filenameInput = document.getElementById('vn-filename');

const changeFileBtn = document.getElementById('vn-change-file');
const saveBtn = document.getElementById('vn-save-btn');
const resultBox = document.getElementById('vn-result');
const resultHeadline = document.getElementById('vn-result-headline');
const resultMeta = document.getElementById('vn-result-meta');
const downloadAgainBtn = document.getElementById('vn-download-again');

const progress = createProgressTrough('#vn-progress');

const NOTE_PALETTES = {
  hay:  { bgCss: '#FFF3B0', headCss: '#F4C44E', bgRgb: [1.0, 0.95, 0.69], headRgb: [0.95, 0.77, 0.31], borderRgb: [0.55, 0.37, 0.24] },
  pig:  { bgCss: '#FADCE5', headCss: '#F0A8BE', bgRgb: [0.98, 0.86, 0.90], headRgb: [0.94, 0.66, 0.75], borderRgb: [0.65, 0.26, 0.36] },
  mint: { bgCss: '#DCF3DE', headCss: '#8AC992', bgRgb: [0.86, 0.95, 0.87], headRgb: [0.54, 0.79, 0.57], borderRgb: [0.23, 0.49, 0.27] },
  sky:  { bgCss: '#DCEEFF', headCss: '#8BC1F7', bgRgb: [0.86, 0.93, 1.0], headRgb: [0.55, 0.76, 0.97], borderRgb: [0.19, 0.39, 0.65] },
};

const state = {
  pdfBytes: null,
  pdfName: '',
  pdfJsDoc: null,
  pageCount: 0,
  currentPage: 1,
  pageWidthPt: 595.28,
  pageHeightPt: 841.89,
  colorKey: 'hay',
  /** @type {{ bytes: Uint8Array, mime: string, name: string, url: string } | null} */
  pendingAudio: null,
  /** @type {Array<{ id: string, page: number, xPt: number, yTopPt: number, wPt: number, hPt: number, author: string, text: string, colorKey: string, timestamp: string, audioBytes?: Uint8Array, audioMime?: string, audioName?: string }>} */
  notes: [],
  selectedId: null,
  recognition: null,
  isDictating: false,
  mediaRecorder: null,
  mediaStream: null,
  isRecordingAudio: false,
  lastOutBytes: null,
  lastOutName: 'porkfolio-voice-notes.pdf',
};

// ---- Web Speech API Detection & Live Dictation ----
const SpeechRecCtor = window.SpeechRecognition || window.webkitSpeechRecognition || null;

if (SpeechRecCtor) {
  speechBadge.textContent = '🎙️ Voice Dictation Ready (Web Speech API)';
  speechBadge.className = 'vn-mic-status';
} else {
  speechBadge.textContent = '⌨️ Typing Mode (Browser lacks Web Speech API)';
  speechBadge.className = 'vn-mic-status is-fallback';
  dictateBtn.disabled = true;
  dictateBtn.title = 'Web Speech API is not supported in this browser — type your note directly below.';
}

function stopDictation() {
  state.isDictating = false;
  if (state.recognition) {
    try { state.recognition.stop(); } catch { /* ignore */ }
  }
  dictateBtn.textContent = '🎙️ Start Dictation';
  interimHint.textContent = '';
  if (SpeechRecCtor) {
    speechBadge.textContent = '🎙️ Voice Dictation Ready (Web Speech API)';
    speechBadge.className = 'vn-mic-status';
  }
}

dictateBtn?.addEventListener('click', () => {
  if (!SpeechRecCtor) return;
  if (state.isDictating) {
    stopDictation();
    return;
  }

  try {
    const rec = new SpeechRecCtor();
    rec.lang = langSelect.value || 'en-US';
    rec.continuous = true;
    rec.interimResults = true;

    rec.onstart = () => {
      state.isDictating = true;
      dictateBtn.textContent = '⏹️ Stop Dictation';
      speechBadge.textContent = '🔴 Listening… speak your sticky note';
      speechBadge.className = 'vn-mic-status is-recording';
    };

    rec.onresult = (event) => {
      let finalChunk = '';
      let interimChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0]?.transcript || '';
        if (event.results[i].isFinal) finalChunk += transcript;
        else interimChunk += transcript;
      }
      if (finalChunk) {
        const prefix = textInput.value && !textInput.value.endsWith(' ') ? ' ' : '';
        textInput.value = `${textInput.value}${prefix}${finalChunk.trim()}`;
      }
      interimHint.textContent = interimChunk ? `Hearing: "${interimChunk}"` : '';
    };

    rec.onerror = (event) => {
      showToast(`Voice dictation paused (${event.error || 'unavailable'}). You can type directly anytime!`, 'info');
      stopDictation();
    };

    rec.onend = () => {
      if (state.isDictating) stopDictation();
    };

    state.recognition = rec;
    rec.start();
  } catch {
    showToast('Could not start voice dictation — typing fallback is ready below!', 'info');
    stopDictation();
  }
});

// ---- Optional MediaRecorder Audio Clip & Sample WAV Generator ----
function setPendingAudio(bytes, mime, name) {
  if (state.pendingAudio?.url) URL.revokeObjectURL(state.pendingAudio.url);
  const blob = new Blob([bytes], { type: mime });
  const url = URL.createObjectURL(blob);
  state.pendingAudio = { bytes, mime, name, url };
  audioNameEl.textContent = `${name} (${formatBytes(bytes.byteLength)})`;
  audioPlayer.src = url;
  audioPreviewBox.classList.remove('hidden');
}

function clearPendingAudio() {
  if (state.pendingAudio?.url) URL.revokeObjectURL(state.pendingAudio.url);
  state.pendingAudio = null;
  audioPlayer.removeAttribute('src');
  audioPreviewBox.classList.add('hidden');
}

clearAudioBtn?.addEventListener('click', clearPendingAudio);

/** Generate a tiny valid 0.35-second 16-bit PCM WAV chime locally for 1-click testing */
function createSampleWavBytes() {
  const sampleRate = 8000;
  const durationSec = 0.35;
  const numSamples = Math.floor(sampleRate * durationSec);
  const dataSize = numSamples * 2;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);

  const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const freq = t < 0.16 ? 523.25 : 659.25; // C5 -> E5 barn bell chime
    const env = Math.min(1, t * 25) * Math.max(0, 1 - t / durationSec);
    const sample = Math.round(Math.sin(2 * Math.PI * freq * t) * 14000 * env);
    view.setInt16(44 + i * 2, sample, true);
  }
  return new Uint8Array(buf);
}

sampleAudioBtn?.addEventListener('click', () => {
  const wav = createSampleWavBytes();
  setPendingAudio(wav, 'audio/wav', `barn-voice-chime-${state.notes.length + 1}.wav`);
  showToast('Attached sample WAV audio clip! Place your sticky note to bundle it into the PDF.', 'success');
});

audioUploadInput?.addEventListener('change', async () => {
  const file = audioUploadInput.files?.[0];
  if (!file) return;
  const bytes = await readFileAsBytes(file);
  setPendingAudio(bytes, file.type || 'audio/mpeg', file.name);
  audioUploadInput.value = '';
  showToast(`Ready to attach "${file.name}" with your next sticky note!`, 'success');
});

recordAudioBtn?.addEventListener('click', async () => {
  if (state.isRecordingAudio && state.mediaRecorder) {
    state.mediaRecorder.stop();
    return;
  }

  if (!navigator.mediaDevices?.getUserMedia || typeof window.MediaRecorder === 'undefined') {
    showToast('Microphone recording is unavailable in this browser — you can upload an audio file or attach a sample chime!', 'info');
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = [];
    const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = async () => {
      state.isRecordingAudio = false;
      recordAudioBtn.textContent = '⏺️ Record Mic Clip';
      stream.getTracks().forEach((t) => t.stop());
      const finalMime = recorder.mimeType || 'audio/webm';
      const blob = new Blob(chunks, { type: finalMime });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const ext = finalMime.includes('ogg') ? 'ogg' : finalMime.includes('mp4') ? 'm4a' : 'webm';
      setPendingAudio(bytes, finalMime, `voice-note-${state.notes.length + 1}.${ext}`);
      showToast('Recorded voice clip! Click Place Sticky Note to link it to a page.', 'success');
    };

    state.mediaStream = stream;
    state.mediaRecorder = recorder;
    state.isRecordingAudio = true;
    recordAudioBtn.textContent = '⏹️ Stop Recording';
    recorder.start();
  } catch {
    showToast('Microphone permission was denied or no mic was found. Typing and sample chime work great instead!', 'info');
  }
});

// ---- Dropzone & PDF Loading ----
const dropzone = mountDropzone('#vn-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'quill',
  title: 'Drop a PDF to attach voice & sticky-note comments',
  subtitle: 'Dictate or type sticky notes and optionally embed audio clips inside the PDF.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Sample PDF',
  onFiles: (files) => loadPdfFile(files[0]),
  onSample: async () => {
    progress.start('Baking a fresh 2-page review draft PDF…');
    const sample = await createSamplePdf({
      title: 'Barn Renovation Draft for Review',
      pages: 2,
      accentRgb: [0.55, 0.37, 0.24],
      filename: 'barn-renovation-draft.pdf',
    });
    progress.hide();
    await loadPdfFile(sample.file);
    showToast('Loaded sample draft! Dictate or type a note and click Place Sticky Note on Page.', 'success');
  },
});

changeFileBtn?.addEventListener('click', () => dropzone?.openPicker());

async function loadPdfFile(file) {
  if (!file) return;
  resultBox.classList.add('hidden');
  progress.start(`Opening "${file.name}"…`);
  try {
    const bytes = await readFileAsBytes(file);
    const pdfLibDoc = await loadPdfLibDocument(bytes);
    const pageCount = pdfLibDoc.getPageCount();
    if (state.pdfJsDoc) {
      await state.pdfJsDoc.destroy().catch(() => {});
    }
    state.pdfBytes = bytes;
    state.pdfName = file.name;
    state.pageCount = pageCount;
    state.currentPage = 1;
    state.notes = [];
    state.selectedId = null;
    state.pdfJsDoc = await openPdfJsDocument(bytes);

    const stem = file.name.replace(/\.pdf$/i, '');
    filenameInput.value = `${stem}-voice-notes.pdf`;
    fileBadge.textContent = `${file.name} · ${pageCount} page${pageCount === 1 ? '' : 's'} · ${formatBytes(bytes.byteLength)}`;

    workspaceEl.classList.remove('hidden');
    await renderCurrentPage();
    renderNotesList();
    progress.hide();
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

async function renderCurrentPage() {
  if (!state.pdfJsDoc) return;
  const page = await state.pdfJsDoc.getPage(state.currentPage);
  const vp1 = page.getViewport({ scale: 1 });
  state.pageWidthPt = vp1.width;
  state.pageHeightPt = vp1.height;

  await renderPageToCanvas(state.pdfJsDoc, state.currentPage, {
    maxWidth: 640,
    canvas: previewCanvas,
  });

  pageIndicator.textContent = `Page ${state.currentPage} / ${state.pageCount}`;
  prevPageBtn.disabled = state.currentPage <= 1;
  nextPageBtn.disabled = state.currentPage >= state.pageCount;

  renderNotesOverlay();
}

colorDots.forEach((dot) => {
  dot.addEventListener('click', () => {
    state.colorKey = dot.dataset.noteColor;
    colorDots.forEach((d) => d.classList.toggle('is-active', d === dot));
  });
});

function formatShortTime() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

placeNoteBtn?.addEventListener('click', () => {
  if (!state.pdfBytes) return;
  const text = (textInput.value || '').trim();
  if (!text) {
    showToast('Dictate or type a note message before placing a sticky note.', 'info');
    return;
  }

  const author = (authorInput.value || 'Reviewer').trim();
  const offset = (state.notes.filter((n) => n.page === state.currentPage).length % 5) * 22;
  const wPt = 196;
  const lines = Math.max(2, Math.ceil(text.length / 28));
  const hPt = Math.min(185, Math.max(76, 38 + lines * 14 + (state.pendingAudio ? 16 : 0)));

  const note = {
    id: `vn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    page: state.currentPage,
    xPt: Math.max(16, Math.min(state.pageWidthPt - wPt - 16, state.pageWidthPt - wPt - 36 - offset)),
    yTopPt: Math.max(16, Math.min(state.pageHeightPt - hPt - 16, 130 + offset)),
    wPt,
    hPt,
    author,
    text,
    colorKey: state.colorKey,
    timestamp: formatShortTime(),
    audioBytes: state.pendingAudio?.bytes || null,
    audioMime: state.pendingAudio?.mime || null,
    audioName: state.pendingAudio?.name || null,
  };

  state.notes.push(note);
  state.selectedId = note.id;
  clearPendingAudio();
  renderNotesOverlay();
  renderNotesList();
  showToast('Sticky note placed! Drag it to the exact spot on the page.', 'success');
});

function renderNotesOverlay() {
  countBadge.textContent = `${state.notes.length} sticky note${state.notes.length === 1 ? '' : 's'}`;
  const onPage = state.notes.filter((n) => n.page === state.currentPage);

  overlayEl.innerHTML = onPage
    .map((n) => {
      const pal = NOTE_PALETTES[n.colorKey] || NOTE_PALETTES.hay;
      const leftPct = (n.xPt / state.pageWidthPt) * 100;
      const topPct = (n.yTopPt / state.pageHeightPt) * 100;
      const widthPct = (n.wPt / state.pageWidthPt) * 100;
      const heightPct = (n.hPt / state.pageHeightPt) * 100;
      const sel = n.id === state.selectedId ? 'is-selected' : '';

      return `
        <div
          class="vn-note-box ${sel}"
          data-nid="${n.id}"
          style="left:${leftPct}%; top:${topPct}%; width:${widthPct}%; height:${heightPct}%; background:${pal.bgCss};"
        >
          <div class="vn-note-head" style="background:${pal.headCss};">
            <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">📌 ${escapeHtml(n.author)}</span>
            <button type="button" class="vn-del-btn" data-del="${n.id}" aria-label="Delete sticky note">✕</button>
          </div>
          <div class="vn-note-body">${escapeHtml(n.text)}</div>
          <div class="vn-note-foot">${n.audioName ? `🔊 ${escapeHtml(n.audioName)}` : escapeHtml(n.timestamp)}</div>
        </div>
      `;
    })
    .join('');
}

function renderNotesList() {
  listCountEl.textContent = String(state.notes.length);
  if (!state.notes.length) {
    notesListEl.innerHTML = `<span class="field-hint">No sticky notes placed yet.</span>`;
    return;
  }
  notesListEl.innerHTML = state.notes
    .map(
      (n) => `
      <div class="vn-notes-item ${n.id === state.selectedId ? 'is-selected' : ''}" data-jump="${n.id}">
        <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
          ${n.audioName ? '🔊' : '📌'} ${escapeHtml(n.text)}
        </span>
        <span class="mono text-muted">p.${n.page}</span>
      </div>
    `
    )
    .join('');

  notesListEl.querySelectorAll('[data-jump]').forEach((row) => {
    row.addEventListener('click', async () => {
      const target = state.notes.find((n) => n.id === row.dataset.jump);
      if (!target) return;
      state.selectedId = target.id;
      if (target.page !== state.currentPage) {
        state.currentPage = target.page;
        await renderCurrentPage();
      } else {
        renderNotesOverlay();
      }
      renderNotesList();
    });
  });
}

// Drag sticky note on PDF overlay
let dragNote = null;

overlayEl?.addEventListener('pointerdown', (e) => {
  const delBtn = e.target.closest('[data-del]');
  if (delBtn) {
    e.preventDefault();
    e.stopPropagation();
    const id = delBtn.dataset.del;
    state.notes = state.notes.filter((n) => n.id !== id);
    if (state.selectedId === id) state.selectedId = null;
    renderNotesOverlay();
    renderNotesList();
    return;
  }

  const box = e.target.closest('[data-nid]');
  if (!box) return;
  const note = state.notes.find((n) => n.id === box.dataset.nid);
  if (!note) return;

  e.preventDefault();
  const rect = overlayEl.getBoundingClientRect();
  state.selectedId = note.id;
  renderNotesOverlay();
  renderNotesList();

  dragNote = {
    note,
    rect,
    startX: e.clientX,
    startY: e.clientY,
    origX: note.xPt,
    origY: note.yTopPt,
  };
  box.setPointerCapture?.(e.pointerId);
});

window.addEventListener('pointermove', (e) => {
  if (!dragNote) return;
  const dxPt = ((e.clientX - dragNote.startX) / dragNote.rect.width) * state.pageWidthPt;
  const dyPt = ((e.clientY - dragNote.startY) / dragNote.rect.height) * state.pageHeightPt;
  dragNote.note.xPt = Math.max(0, Math.min(state.pageWidthPt - dragNote.note.wPt, dragNote.origX + dxPt));
  dragNote.note.yTopPt = Math.max(0, Math.min(state.pageHeightPt - dragNote.note.hPt, dragNote.origY + dyPt));
  renderNotesOverlay();
});

window.addEventListener('pointerup', () => {
  dragNote = null;
});

prevPageBtn?.addEventListener('click', () => {
  if (state.currentPage > 1) {
    state.currentPage -= 1;
    renderCurrentPage();
  }
});
nextPageBtn?.addEventListener('click', () => {
  if (state.currentPage < state.pageCount) {
    state.currentPage += 1;
    renderCurrentPage();
  }
});

downloadAgainBtn?.addEventListener('click', () => {
  if (state.lastOutBytes) {
    downloadBlob(state.lastOutBytes, state.lastOutName, 'application/pdf');
  }
});

/** Sanitize to WinAnsi-safe ASCII characters for StandardFonts in pdf-lib */
function sanitizeWinAnsi(str) {
  return String(str || '').replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ');
}

function wrapTextLines(text, font, fontSize, maxWidth) {
  const words = sanitizeWinAnsi(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (font.widthOfTextAtSize(test, fontSize) <= maxWidth) {
      line = test;
    } else {
      if (line) lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  return lines;
}

saveBtn?.addEventListener('click', async () => {
  if (!state.pdfBytes) return;
  if (!state.notes.length) {
    showToast('Place at least one sticky note on a page first!', 'info');
    return;
  }

  saveBtn.disabled = true;
  resultBox.classList.add('hidden');
  progress.start('Pinning visual sticky notes and audio attachments into PDF…');

  try {
    const { StandardFonts, rgb } = await ensurePdfLib();
    const doc = await loadPdfLibDocument(state.pdfBytes);
    const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
    const fontReg = await doc.embedFont(StandardFonts.Helvetica);

    let attachedAudioCount = 0;

    for (let i = 0; i < state.notes.length; i++) {
      const n = state.notes[i];
      progress.update(15 + Math.round(((i + 1) / state.notes.length) * 72), `Embedding sticky note ${i + 1} of ${state.notes.length}…`);

      const page = doc.getPage(Math.max(0, Math.min(doc.getPageCount() - 1, n.page - 1)));
      const box = page.getCropBox() || page.getMediaBox();
      const pal = NOTE_PALETTES[n.colorKey] || NOTE_PALETTES.hay;

      const pdfX = box.x + n.xPt;
      const pdfY = box.y + box.height - n.yTopPt - n.hPt;
      const headerH = 18;
      const footerH = 14;

      // Sticky-note card background
      page.drawRectangle({
        x: pdfX,
        y: pdfY,
        width: n.wPt,
        height: n.hPt,
        color: rgb(...pal.bgRgb),
        borderColor: rgb(...pal.borderRgb),
        borderWidth: 1.4,
      });

      // Header band
      page.drawRectangle({
        x: pdfX,
        y: pdfY + n.hPt - headerH,
        width: n.wPt,
        height: headerH,
        color: rgb(...pal.headRgb),
        borderColor: rgb(...pal.borderRgb),
        borderWidth: 1,
      });

      const headerTitle = sanitizeWinAnsi(`Note: ${n.author}`);
      page.drawText(headerTitle.slice(0, 32), {
        x: pdfX + 6,
        y: pdfY + n.hPt - headerH + 5,
        size: 8.5,
        font: fontBold,
        color: rgb(0.23, 0.16, 0.12),
      });

      // Wrapped body lines
      const bodySize = 8.8;
      const lineStep = 11.2;
      const lines = wrapTextLines(n.text, fontReg, bodySize, n.wPt - 12);
      const maxLines = Math.max(1, Math.floor((n.hPt - headerH - footerH - 8) / lineStep));
      let curY = pdfY + n.hPt - headerH - 13;
      for (let li = 0; li < Math.min(lines.length, maxLines); li++) {
        page.drawText(lines[li], {
          x: pdfX + 6,
          y: curY,
          size: bodySize,
          font: fontReg,
          color: rgb(0.2, 0.14, 0.1),
        });
        curY -= lineStep;
      }

      // Attach audio clip as real embedded PDF file attachment if present
      let footerText = sanitizeWinAnsi(n.timestamp);
      if (n.audioBytes && n.audioName) {
        const attachName = `note-${i + 1}-${n.audioName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        await doc.attach(n.audioBytes, attachName, {
          mimeType: n.audioMime || 'audio/wav',
          description: `Voice note by ${sanitizeWinAnsi(n.author)} on Page ${n.page}: ${sanitizeWinAnsi(n.text).slice(0, 120)}`,
          creationDate: new Date(),
          modificationDate: new Date(),
        });
        attachedAudioCount += 1;
        footerText = sanitizeWinAnsi(`[Audio Attached: ${attachName}]`);
      }

      page.drawText(footerText.slice(0, 36), {
        x: pdfX + 6,
        y: pdfY + 4,
        size: 7.5,
        font: fontBold,
        color: rgb(0.35, 0.25, 0.2),
      });
    }

    progress.update(94, 'Saving PDF with sticky notes & attachments…');
    const outBytes = await doc.save();
    let outName = (filenameInput.value || 'porkfolio-voice-notes.pdf').trim();
    if (!outName.toLowerCase().endsWith('.pdf')) outName += '.pdf';

    state.lastOutBytes = outBytes;
    state.lastOutName = outName;

    progress.done(`Saved ${state.notes.length} sticky note${state.notes.length === 1 ? '' : 's'}!`);
    downloadBlob(outBytes, outName, 'application/pdf');

    const audioSummary = attachedAudioCount
      ? ` + ${attachedAudioCount} embedded audio attachment${attachedAudioCount === 1 ? '' : 's'}`
      : '';
    resultHeadline.textContent = `🎉 Embedded ${state.notes.length} sticky note${state.notes.length === 1 ? '' : 's'}${audioSummary}!`;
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

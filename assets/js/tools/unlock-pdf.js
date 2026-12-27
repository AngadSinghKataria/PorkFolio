/**
 * PorkFolio — Remove PDF Password Tool (qpdf-wasm)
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
  loadPdfLibDocument,
  runQpdf,
  createSamplePdf,
  downloadBlob,
} from '../pdf-core.js';

initBarnPage({ slug: 'unlock-pdf' });

renderSpeechTip(
  '#unlock-tip',
  '<strong>Barnaby’s Tip:</strong> If your PDF opens without asking for a password but disables printing or copying, just leave the password box empty and click <strong>Unlock PDF</strong>!'
);

const workspaceEl = document.getElementById('unlock-workspace');
const fileNameEl = document.getElementById('unlock-file-name');
const fileSizeEl = document.getElementById('unlock-file-size');
const changeBtn = document.getElementById('unlock-change-btn');
const sampleHintEl = document.getElementById('unlock-sample-hint');
const unlockForm = document.getElementById('unlock-form');
const pwInput = document.getElementById('unlock-password');
const togglePwBtn = document.getElementById('toggle-unlock-pw');
const outputNameInput = document.getElementById('unlock-output-name');
const unlockBtn = document.getElementById('unlock-now-btn');
const errorBox = document.getElementById('unlock-error-box');
const resultBox = document.getElementById('unlock-result');
const resultHeadline = document.getElementById('unlock-result-headline');
const resultMeta = document.getElementById('unlock-result-meta');
const downloadBtn = document.getElementById('unlock-download-btn');

const progress = createProgressTrough('#unlock-progress');

let lockedBytes = null;
let lockedName = '';
let lastUnlockedBytes = null;
let lastUnlockedName = 'unlocked.pdf';

const dropzone = mountDropzone('#unlock-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'lock',
  title: 'Drop a password-locked PDF through the barn doors',
  subtitle: 'Enter its known password to decrypt a clean, unlocked copy locally.',
  buttonText: 'Choose Locked PDF',
  sampleLabel: 'Try with a Sample Locked PDF',
  onFiles: (files) => handleFile(files[0], false),
  onSample: async () => {
    progress.start('Creating a real AES-256 locked sample PDF in your browser…');
    try {
      const sample = await createSamplePdf({
        title: 'Barn Secret Recipe Book',
        pages: 2,
        accentRgb: [0.23, 0.49, 0.27],
        filename: 'barn-secret-recipes.pdf',
      });
      progress.update(55, 'Locking sample with password "barnaby123" via qpdf-wasm…');
      const enc = await runQpdf(sample.bytes, [
        '--encrypt',
        'barnaby123',
        'barnaby123',
        '256',
        '--print=none',
        '--extract=n',
        '--',
        '/in.pdf',
        '/out.pdf',
      ]);
      if (!enc.bytes || enc.bytes.byteLength === 0) {
        throw new Error(enc.stderr || 'Could not encrypt sample PDF.');
      }
      const lockedFile = new File([enc.bytes], 'barn-secret-recipes-locked.pdf', { type: 'application/pdf' });
      progress.hide();
      await handleFile(lockedFile, true);
      pwInput.value = 'barnaby123';
      showToast('Loaded AES-256 sample PDF (password: barnaby123)! Click Unlock PDF.', 'success');
    } catch (err) {
      progress.hide();
      showToast(`Could not prepare locked sample: ${err?.message || err}`, 'error', 6500);
    }
  },
});

changeBtn?.addEventListener('click', () => dropzone?.openPicker());

togglePwBtn?.addEventListener('click', () => {
  const showing = pwInput.type === 'text';
  pwInput.type = showing ? 'password' : 'text';
  togglePwBtn.textContent = showing ? '👁️' : '🙈';
});

async function handleFile(file, isSample = false) {
  if (!file) return;
  resultBox.classList.add('hidden');
  errorBox.classList.add('hidden');
  lastUnlockedBytes = null;

  try {
    lockedBytes = await readFileAsBytes(file);
    lockedName = file.name;
    fileNameEl.textContent = lockedName;
    fileSizeEl.textContent = formatBytes(lockedBytes.byteLength);

    const base = lockedName.replace(/-?(locked|protected)\.pdf$/i, '').replace(/\.pdf$/i, '') || 'document';
    outputNameInput.value = `${base}-unlocked.pdf`;
    sampleHintEl.classList.toggle('hidden', !isSample);
    pwInput.value = '';
    workspaceEl.classList.remove('hidden');
    pwInput.focus();
  } catch (err) {
    showToast(`Could not read file: ${err?.message || err}`, 'error');
  }
}

unlockForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!lockedBytes) return;

  const pw = pwInput.value;
  errorBox.classList.add('hidden');
  resultBox.classList.add('hidden');
  unlockBtn.disabled = true;
  progress.start('Lazy-loading qpdf-wasm decryption engine…');

  try {
    progress.update(45, 'Checking password and decrypting PDF locally…');
    const args = pw
      ? [`--password=${pw}`, '--decrypt', '/in.pdf', '/out.pdf']
      : ['--decrypt', '/in.pdf', '/out.pdf'];

    const res = await runQpdf(lockedBytes, args);
    const stderrLower = (res.stderr || '').toLowerCase();

    if (
      stderrLower.includes('invalid password') ||
      (res.exitCode === 2 && (!res.bytes || res.bytes.byteLength === 0))
    ) {
      progress.hide();
      errorBox.innerHTML = '🐷 <strong>Oops — that password did not unlock this PDF.</strong> Double-check spelling, Caps Lock, or trailing spaces and try again.';
      errorBox.classList.remove('hidden');
      pwInput.select();
      showToast('Incorrect password — please try again.', 'error');
      return;
    }

    if (!res.bytes || res.bytes.byteLength === 0 || (res.exitCode !== 0 && res.exitCode !== 3)) {
      throw new Error(res.stderr || `qpdf could not unlock this file (exit code ${res.exitCode}).`);
    }

    progress.update(85, 'Verifying unlocked pages…');
    let pageCountLabel = '';
    try {
      const verifiedDoc = await loadPdfLibDocument(res.bytes);
      const count = verifiedDoc.getPageCount();
      pageCountLabel = `${count} page${count === 1 ? '' : 's'} verified · `;
    } catch {
      // qpdf succeeded even if pdf-lib has minor parser quirks
    }

    let filename = (outputNameInput.value || 'unlocked.pdf').trim();
    if (!filename.toLowerCase().endsWith('.pdf')) filename += '.pdf';

    lastUnlockedBytes = res.bytes;
    lastUnlockedName = filename;

    progress.done(`Unlocked! Saved ${filename}`);
    downloadBlob(res.bytes, filename, 'application/pdf');

    resultHeadline.textContent = '🎉 PDF unlocked successfully!';
    resultMeta.textContent = `${filename} · ${pageCountLabel}${formatBytes(res.bytes.byteLength)} · Password & restrictions removed.`;
    resultBox.classList.remove('hidden');
    showToast(`Unlocked and downloaded ${filename}!`, 'success');
  } catch (err) {
    progress.hide();
    errorBox.textContent = `🐷 Barnaby couldn’t unlock that file: ${err?.message || err}`;
    errorBox.classList.remove('hidden');
    showToast('Could not unlock PDF.', 'error');
  } finally {
    unlockBtn.disabled = false;
  }
});

downloadBtn?.addEventListener('click', () => {
  if (lastUnlockedBytes) {
    downloadBlob(lastUnlockedBytes, lastUnlockedName, 'application/pdf');
  }
});

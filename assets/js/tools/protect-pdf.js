/**
 * PorkFolio — Password Protect & Restrict PDF (qpdf-wasm AES-256)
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
  friendlyPdfError,
} from '../pdf-core.js';

initBarnPage({ slug: 'protect-pdf' });

renderSpeechTip(
  '#protect-tip',
  '<strong>Barnaby’s Tip:</strong> Write your password down somewhere safe! Because PorkFolio runs 100% locally in your browser, nobody — not even Barnaby — can reset a forgotten AES-256 password.'
);

const workspaceEl = document.getElementById('protect-workspace');
const fileNameEl = document.getElementById('protect-file-name');
const fileMetaEl = document.getElementById('protect-file-meta');
const changeBtn = document.getElementById('protect-change-btn');
const userPwInput = document.getElementById('user-password');
const ownerPwInput = document.getElementById('owner-password');
const toggleUserPwBtn = document.getElementById('toggle-user-pw');
const toggleOwnerPwBtn = document.getElementById('toggle-owner-pw');
const strengthBar = document.getElementById('pw-strength-bar');
const strengthLabel = document.getElementById('pw-strength-label');
const restrictPrintCb = document.getElementById('restrict-print');
const restrictCopyCb = document.getElementById('restrict-copy');
const restrictModifyCb = document.getElementById('restrict-modify');
const outputNameInput = document.getElementById('protect-output-name');
const protectBtn = document.getElementById('protect-now-btn');
const resultBox = document.getElementById('protect-result');
const resultHeadline = document.getElementById('protect-result-headline');
const resultMeta = document.getElementById('protect-result-meta');
const downloadBtn = document.getElementById('protect-download-btn');

const progress = createProgressTrough('#protect-progress');

let currentBytes = null;
let currentName = '';
let currentPageCount = 0;
let lastProtectedBytes = null;
let lastProtectedName = 'protected.pdf';

const dropzone = mountDropzone('#protect-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'lock',
  title: 'Drop a PDF to lock with AES-256 encryption',
  subtitle: 'Set an open password and real print/copy/modify restrictions locally.',
  buttonText: 'Choose a PDF File',
  sampleLabel: 'Try with a Sample PDF',
  onFiles: (files) => handlePdfFile(files[0]),
  onSample: async () => {
    progress.start('Baking a fresh sample PDF…');
    const sample = await createSamplePdf({
      title: 'Confidential Barn Ledger',
      pages: 2,
      accentRgb: [0.76, 0.23, 0.17],
      filename: 'confidential-barn-ledger.pdf',
    });
    progress.hide();
    await handlePdfFile(sample.file);
    showToast('Loaded sample PDF! Enter a password and click Lock PDF with AES-256.', 'success');
  },
});

changeBtn?.addEventListener('click', () => dropzone?.openPicker());

function setupToggle(btn, input) {
  btn?.addEventListener('click', () => {
    const showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    btn.textContent = showing ? '👁️' : '🙈';
  });
}
setupToggle(toggleUserPwBtn, userPwInput);
setupToggle(toggleOwnerPwBtn, ownerPwInput);

userPwInput?.addEventListener('input', () => {
  const pw = userPwInput.value;
  let score = 0;
  if (pw.length >= 4) score += 20;
  if (pw.length >= 8) score += 25;
  if (pw.length >= 12) score += 15;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 15;
  if (/\d/.test(pw)) score += 12;
  if (/[^A-Za-z0-9]/.test(pw)) score += 13;
  score = Math.min(100, score);

  strengthBar.style.width = `${score}%`;
  if (!pw) {
    strengthBar.style.backgroundColor = 'transparent';
    strengthLabel.textContent = 'Tip: 8+ characters with numbers or symbols is toughest to guess.';
  } else if (score < 45) {
    strengthBar.style.backgroundColor = '#C23B2B';
    strengthLabel.textContent = 'Strength: Light latch — add more characters or symbols.';
  } else if (score < 75) {
    strengthBar.style.backgroundColor = '#E6A832';
    strengthLabel.textContent = 'Strength: Solid barn bolt.';
  } else {
    strengthBar.style.backgroundColor = '#3A7D44';
    strengthLabel.textContent = 'Strength: Heavy iron padlock!';
  }
});

async function handlePdfFile(file) {
  if (!file) return;
  resultBox.classList.add('hidden');
  lastProtectedBytes = null;
  progress.start(`Checking "${file.name}"…`);

  try {
    const bytes = await readFileAsBytes(file);
    const doc = await loadPdfLibDocument(bytes);
    currentBytes = bytes;
    currentName = file.name;
    currentPageCount = doc.getPageCount();

    fileNameEl.textContent = currentName;
    fileMetaEl.textContent = `${currentPageCount} page${currentPageCount === 1 ? '' : 's'} · ${formatBytes(bytes.byteLength)}`;
    const base = currentName.replace(/\.pdf$/i, '') || 'document';
    outputNameInput.value = `${base}-protected.pdf`;

    workspaceEl.classList.remove('hidden');
    progress.hide();
    userPwInput.focus();
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

protectBtn?.addEventListener('click', async () => {
  if (!currentBytes) return;

  const userPw = userPwInput.value;
  const ownerPw = ownerPwInput.value || userPw;

  if (!userPw && !ownerPw) {
    showToast('Please enter a User Password (or an Owner Password for permissions-only locking).', 'error');
    userPwInput.focus();
    return;
  }

  protectBtn.disabled = true;
  resultBox.classList.add('hidden');
  progress.start('Lazy-loading qpdf-wasm AES-256 engine…');

  try {
    const printFlag = restrictPrintCb.checked ? '--print=none' : '--print=full';
    const extractFlag = restrictCopyCb.checked ? '--extract=n' : '--extract=y';
    const modifyFlag = restrictModifyCb.checked ? '--modify=none' : '--modify=all';
    const annotateFlag = restrictModifyCb.checked ? '--annotate=n' : '--annotate=y';

    const args = [
      '--encrypt',
      userPw,
      ownerPw,
      '256',
      printFlag,
      extractFlag,
      modifyFlag,
      annotateFlag,
      '--',
      '/in.pdf',
      '/out.pdf',
    ];

    progress.update(45, 'Encrypting PDF with 256-bit AES locally…');
    const res = await runQpdf(currentBytes, args);

    if (!res.bytes || res.bytes.byteLength === 0 || (res.exitCode !== 0 && res.exitCode !== 3)) {
      throw new Error(res.stderr || `qpdf exited with code ${res.exitCode}`);
    }

    let filename = (outputNameInput.value || 'protected.pdf').trim();
    if (!filename.toLowerCase().endsWith('.pdf')) filename += '.pdf';

    lastProtectedBytes = res.bytes;
    lastProtectedName = filename;

    const appliedRules = [];
    if (userPw) appliedRules.push('Open password');
    if (ownerPwInput.value) appliedRules.push('Separate owner key');
    if (restrictPrintCb.checked) appliedRules.push('No printing');
    if (restrictCopyCb.checked) appliedRules.push('No copying');
    if (restrictModifyCb.checked) appliedRules.push('No modifying');

    progress.done(`AES-256 encryption complete! Saved ${filename}`);
    downloadBlob(res.bytes, filename, 'application/pdf');

    resultHeadline.textContent = '🔒 Your PDF is locked with AES-256!';
    resultMeta.textContent = `${filename} · ${formatBytes(res.bytes.byteLength)} · ${appliedRules.join(' · ')}`;
    resultBox.classList.remove('hidden');
    showToast(`Encrypted & downloaded ${filename}!`, 'success');
  } catch (err) {
    progress.hide();
    showToast(`Could not encrypt PDF: ${err?.message || err}`, 'error', 7000);
  } finally {
    protectBtn.disabled = false;
  }
});

downloadBtn?.addEventListener('click', () => {
  if (lastProtectedBytes) {
    downloadBlob(lastProtectedBytes, lastProtectedName, 'application/pdf');
  }
});

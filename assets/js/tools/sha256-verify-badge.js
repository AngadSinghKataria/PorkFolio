/**
 * PorkFolio — SHA-256 Verification Badge & Document Integrity Verifier
 * 100% browser-local Web Crypto API (crypto.subtle.digest('SHA-256')).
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
  ensureQrCode,
  readFileAsBytes,
  loadPdfLibDocument,
  createSamplePdf,
  downloadBlob,
  friendlyPdfError,
} from '../pdf-core.js';

initBarnPage({ slug: 'sha256-verify-badge' });

renderSpeechTip(
  '#sha-tip',
  '<strong>Barnaby’s Tip:</strong> Keep the <code>.json</code> proof receipt alongside your PDF! It records both the original PDF’s SHA-256 and the stamped PDF’s SHA-256 so anyone can verify either file offline.'
);

const tabBtnStamp = document.getElementById('tab-btn-stamp');
const tabBtnVerify = document.getElementById('tab-btn-verify');
const panelStamp = document.getElementById('tab-panel-stamp');
const panelVerify = document.getElementById('tab-panel-verify');

const stampWorkspace = document.getElementById('stamp-workspace');
const stampFileNameEl = document.getElementById('stamp-file-name');
const stampFileMetaEl = document.getElementById('stamp-file-meta');
const stampChangeBtn = document.getElementById('stamp-change-btn');
const sourceHashDisplay = document.getElementById('source-hash-display');
const copySourceHashBtn = document.getElementById('copy-source-hash-btn');
const signerInput = document.getElementById('badge-signer');
const noteInput = document.getElementById('badge-note');
const positionSelect = document.getElementById('badge-position');
const includeQrCb = document.getElementById('badge-include-qr');
const stampNowBtn = document.getElementById('stamp-now-btn');
const stampResultBox = document.getElementById('stamp-result');
const stampResultMeta = document.getElementById('stamp-result-meta');
const downloadStampedBtn = document.getElementById('download-stamped-pdf-btn');
const downloadReceiptBtn = document.getElementById('download-receipt-btn');
const sendToVerifyBtn = document.getElementById('send-to-verify-btn');
const receiptPreviewEl = document.getElementById('receipt-json-preview');

const verifyExpectedInput = document.getElementById('verify-expected-input');
const receiptFileInput = document.getElementById('receipt-file-input');
const verifyTamperDemoBtn = document.getElementById('verify-tamper-demo-btn');
const verifyFileLabel = document.getElementById('verify-file-label');
const verifyComputedHashEl = document.getElementById('verify-computed-hash');
const runVerifyBtn = document.getElementById('run-verify-btn');
const verdictBox = document.getElementById('verify-verdict');
const verdictTitle = document.getElementById('verdict-title');
const verdictDetail = document.getElementById('verdict-detail');

const progress = createProgressTrough('#stamp-progress');

let sourceBytes = null;
let sourceName = '';
let sourceHash = '';
let lastStampedBytes = null;
let lastStampedName = 'verified-badge.pdf';
let lastReceiptObj = null;

let verifyFileBytes = null;
let verifyFileName = '';
let verifyComputedHash = '';

async function computeSha256Hex(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const digest = await crypto.subtle.digest('SHA-256', arr);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function switchTab(tab) {
  const isStamp = tab === 'stamp';
  tabBtnStamp.classList.toggle('is-active', isStamp);
  tabBtnStamp.setAttribute('aria-selected', String(isStamp));
  tabBtnVerify.classList.toggle('is-active', !isStamp);
  tabBtnVerify.setAttribute('aria-selected', String(!isStamp));
  panelStamp.classList.toggle('hidden', !isStamp);
  panelVerify.classList.toggle('hidden', isStamp);
}

tabBtnStamp?.addEventListener('click', () => switchTab('stamp'));
tabBtnVerify?.addEventListener('click', () => switchTab('verify'));

const stampDropzone = mountDropzone('#stamp-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'lock',
  title: 'Drop a PDF to fingerprint & stamp with SHA-256',
  subtitle: 'Computes exact local Web Crypto SHA-256 and embeds a crisp verification badge.',
  buttonText: 'Choose PDF to Stamp',
  sampleLabel: 'Try with a Sample PDF',
  onFiles: (files) => loadStampPdf(files[0]),
  onSample: async () => {
    const sample = await createSamplePdf({
      title: 'Barn Agreement Final Copy',
      pages: 2,
      accentRgb: [0.23, 0.49, 0.27],
      filename: 'barn-agreement-final.pdf',
    });
    await loadStampPdf(sample.file);
    showToast('Loaded sample PDF & computed SHA-256! Click Stamp Verification Badge.', 'success');
  },
});

mountDropzone('#verify-dropzone', {
  accept: '.pdf,application/pdf',
  multiple: false,
  mascot: 'detective',
  title: 'Drop any PDF to check for tampering',
  subtitle: 'We compute its live SHA-256 locally and match it against your expected hash or JSON receipt.',
  buttonText: 'Choose PDF to Verify',
  sampleLabel: 'Try with a Sample Verified Pair',
  onFiles: (files) => loadVerifyPdf(files[0]),
  onSample: async () => {
    const sample = await createSamplePdf({
      title: 'Barn Agreement Final Copy',
      pages: 2,
      accentRgb: [0.23, 0.49, 0.27],
      filename: 'barn-agreement-final.pdf',
    });
    const hash = await computeSha256Hex(sample.bytes);
    verifyExpectedInput.value = hash;
    await loadVerifyPdf(sample.file);
    evaluateVerification();
    showToast('Loaded sample PDF and its matching SHA-256 hash!', 'success');
  },
});

stampChangeBtn?.addEventListener('click', () => stampDropzone?.openPicker());

async function loadStampPdf(file) {
  if (!file) return;
  stampResultBox.classList.add('hidden');
  progress.start(`Computing SHA-256 of "${file.name}"…`);
  try {
    const bytes = await readFileAsBytes(file);
    const doc = await loadPdfLibDocument(bytes);
    const hash = await computeSha256Hex(bytes);

    sourceBytes = bytes;
    sourceName = file.name;
    sourceHash = hash;

    stampFileNameEl.textContent = sourceName;
    stampFileMetaEl.textContent = `${doc.getPageCount()} page${doc.getPageCount() === 1 ? '' : 's'} · ${formatBytes(bytes.byteLength)}`;
    sourceHashDisplay.textContent = hash;
    stampWorkspace.classList.remove('hidden');
    progress.hide();
  } catch (err) {
    progress.hide();
    showToast(friendlyPdfError(err), 'error', 6500);
  }
}

copySourceHashBtn?.addEventListener('click', async () => {
  if (!sourceHash) return;
  try {
    await navigator.clipboard.writeText(sourceHash);
    showToast('Copied SHA-256 fingerprint!', 'success');
  } catch {
    showToast('Select and copy the hash manually.', 'info');
  }
});

/** Render a crisp QR PNG Uint8Array using vendored qrcode.min.js */
async function makeQrPngBytes(text) {
  const qrcode = await ensureQrCode();
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const count = qr.getModuleCount();
  const scale = 6;
  const margin = 2;
  const size = (count + margin * 2) * scale;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFDF8';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#3B2820';
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.isDark(r, c)) {
        ctx.fillRect((c + margin) * scale, (r + margin) * scale, scale, scale);
      }
    }
  }
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

/** Safe WinAnsi sanitizer for pdf-lib Helvetica */
function safePdfText(str) {
  return String(str || '').replace(/[^\x20-\x7E]/g, '?');
}

stampNowBtn?.addEventListener('click', async () => {
  if (!sourceBytes || !sourceHash) return;

  stampNowBtn.disabled = true;
  stampResultBox.classList.add('hidden');
  progress.start('Building pig-themed SHA-256 verification badge…');

  try {
    const { StandardFonts, rgb } = await ensurePdfLib();
    const doc = await loadPdfLibDocument(sourceBytes);
    const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
    const fontMono = await doc.embedFont(StandardFonts.Courier);
    const fontReg = await doc.embedFont(StandardFonts.Helvetica);

    const signer = safePdfText((signerInput.value || 'PorkFolio User').trim());
    const note = safePdfText((noteInput.value || '').trim());
    const timestampUtc = new Date().toISOString();
    const shortHash = `${sourceHash.slice(0, 12)}...${sourceHash.slice(-8)}`;
    const position = positionSelect.value;

    let qrImg = null;
    if (includeQrCb.checked) {
      progress.update(45, 'Generating offline verification QR code…');
      const qrPayload = `SHA256:${sourceHash}`;
      const qrBytes = await makeQrPngBytes(qrPayload);
      qrImg = await doc.embedPng(qrBytes);
    }

    progress.update(72, 'Embedding verification badge into PDF…');

    if (position === 'cert-page') {
      const page = doc.addPage([595.28, 841.89]);
      const { width, height } = page.getSize();
      page.drawRectangle({ x: 36, y: 36, width: width - 72, height: height - 72, color: rgb(0.98, 0.96, 0.92), borderColor: rgb(0.23, 0.16, 0.12), borderWidth: 2.5 });
      page.drawRectangle({ x: 36, y: height - 118, width: width - 72, height: 82, color: rgb(0.23, 0.49, 0.27) });
      page.drawText('PORKFOLIO LOCAL SHA-256 VERIFICATION CERTIFICATE', { x: 56, y: height - 74, size: 16, font: fontBold, color: rgb(1, 1, 1) });
      page.drawText('Deterministic Browser Web Crypto Fingerprint (No Blockchain / No Server)', { x: 56, y: height - 98, size: 10, font: fontReg, color: rgb(0.94, 0.98, 0.92) });

      let y = height - 165;
      const rows = [
        ['Source Filename', safePdfText(sourceName)],
        ['Source Size', `${sourceBytes.byteLength} bytes`],
        ['Issued / Signed By', signer],
        ['UTC Timestamp', timestampUtc],
      ];
      if (note) rows.push(['Reference Note', note]);

      for (const [k, v] of rows) {
        page.drawText(`${k}:`, { x: 56, y, size: 11, font: fontBold, color: rgb(0.23, 0.16, 0.12) });
        page.drawText(v, { x: 185, y, size: 11, font: fontReg, color: rgb(0.23, 0.16, 0.12) });
        y -= 26;
      }

      y -= 14;
      page.drawText('Exact Source SHA-256 Digest:', { x: 56, y, size: 11, font: fontBold, color: rgb(0.76, 0.23, 0.17) });
      y -= 22;
      page.drawRectangle({ x: 56, y: y - 12, width: width - 112, height: 32, color: rgb(1, 0.99, 0.96), borderColor: rgb(0.23, 0.16, 0.12), borderWidth: 1.5 });
      page.drawText(sourceHash, { x: 64, y, size: 9.2, font: fontMono, color: rgb(0.18, 0.12, 0.09) });

      if (qrImg) {
        page.drawImage(qrImg, { x: 56, y: y - 165, width: 128, height: 128 });
        page.drawText('Scan QR to inspect raw SHA-256 string', { x: 200, y: y - 90, size: 10.5, font: fontReg, color: rgb(0.35, 0.26, 0.2) });
        page.drawText('Verify anytime at PorkFolio -> SHA-256 Verification Badge', { x: 200, y: y - 112, size: 10, font: fontBold, color: rgb(0.23, 0.49, 0.27) });
      }
    } else {
      const page = doc.getPage(0);
      const { width, height } = page.getSize();
      const boxW = qrImg ? 268 : 216;
      const boxH = 66;
      const pad = 18;
      let bx = width - boxW - pad;
      let by = pad;
      if (position === 'bottom-left') {
        bx = pad;
        by = pad;
      } else if (position === 'top-right') {
        bx = width - boxW - pad;
        by = height - boxH - pad;
      }

      // Badge card background with barn-ink border & pasture accent strip
      page.drawRectangle({
        x: bx,
        y: by,
        width: boxW,
        height: boxH,
        color: rgb(0.99, 0.97, 0.92),
        borderColor: rgb(0.23, 0.16, 0.12),
        borderWidth: 1.8,
      });
      page.drawRectangle({ x: bx, y: by + boxH - 16, width: boxW, height: 16, color: rgb(0.23, 0.49, 0.27) });

      // Tiny pig snout emblem on badge header
      page.drawEllipse({ x: bx + 13, y: by + boxH - 8, xScale: 6.5, yScale: 4.5, color: rgb(0.96, 0.71, 0.77) });
      page.drawCircle({ x: bx + 10.8, y: by + boxH - 8, size: 1.1, color: rgb(0.23, 0.16, 0.12) });
      page.drawCircle({ x: bx + 15.2, y: by + boxH - 8, size: 1.1, color: rgb(0.23, 0.16, 0.12) });

      page.drawText('PORKFOLIO SHA-256 VERIFIED', {
        x: bx + 24,
        y: by + boxH - 11.5,
        size: 7.5,
        font: fontBold,
        color: rgb(1, 1, 1),
      });

      const textX = bx + 8;
      page.drawText(`SHA256: ${shortHash}`, { x: textX, y: by + 35, size: 7.6, font: fontMono, color: rgb(0.23, 0.16, 0.12) });
      page.drawText(`By: ${signer.slice(0, 26)}`, { x: textX, y: by + 22, size: 7.5, font: fontBold, color: rgb(0.23, 0.16, 0.12) });
      page.drawText(`UTC: ${timestampUtc.slice(0, 19).replace('T', ' ')}Z`, { x: textX, y: by + 10, size: 7, font: fontReg, color: rgb(0.42, 0.31, 0.25) });

      if (qrImg) {
        page.drawImage(qrImg, { x: bx + boxW - 50, y: by + 4, width: 44, height: 44 });
      }
    }

    doc.setKeywords([`PorkFolio-Source-SHA256:${sourceHash}`, `PorkFolio-Signer:${signer}`]);
    doc.setProducer('PorkFolio — Local Web Crypto SHA-256 Badge');

    const stampedBytes = await doc.save();
    const stampedHash = await computeSha256Hex(stampedBytes);

    const base = sourceName.replace(/\.pdf$/i, '') || 'document';
    lastStampedBytes = stampedBytes;
    lastStampedName = `${base}-sha256-badge.pdf`;

    lastReceiptObj = {
      tool: 'PorkFolio SHA-256 Verification Badge (Local Web Crypto)',
      algorithm: 'SHA-256',
      blockchainOrServerUsed: false,
      fileName: sourceName,
      fileSizeBytes: sourceBytes.byteLength,
      sourceSha256: sourceHash,
      stampedFileName: lastStampedName,
      stampedSha256: stampedHash,
      signer,
      note: note || undefined,
      timestampUtc,
    };

    receiptPreviewEl.textContent = JSON.stringify(lastReceiptObj, null, 2);
    stampResultMeta.textContent = `${lastStampedName} (${formatBytes(stampedBytes.byteLength)}) · Source & stamped hashes saved in proof receipt.`;
    stampResultBox.classList.remove('hidden');

    progress.done('Verification badge stamped & proof receipt ready!');
    downloadBlob(stampedBytes, lastStampedName, 'application/pdf');
    showToast('Stamped verification badge and downloaded PDF!', 'success');
  } catch (err) {
    progress.hide();
    showToast(`Could not stamp badge: ${err?.message || err}`, 'error', 6500);
  } finally {
    stampNowBtn.disabled = false;
  }
});

downloadStampedBtn?.addEventListener('click', () => {
  if (lastStampedBytes) {
    downloadBlob(lastStampedBytes, lastStampedName, 'application/pdf');
  }
});

downloadReceiptBtn?.addEventListener('click', () => {
  if (!lastReceiptObj) return;
  const base = sourceName.replace(/\.pdf$/i, '') || 'document';
  const jsonText = JSON.stringify(lastReceiptObj, null, 2);
  downloadBlob(new Blob([jsonText], { type: 'application/json' }), `${base}-sha256-receipt.json`, 'application/json');
  showToast('Downloaded JSON proof receipt!', 'success');
});

sendToVerifyBtn?.addEventListener('click', async () => {
  if (!lastStampedBytes || !lastReceiptObj) return;
  switchTab('verify');
  verifyExpectedInput.value = JSON.stringify(lastReceiptObj, null, 2);
  const file = new File([lastStampedBytes], lastStampedName, { type: 'application/pdf' });
  await loadVerifyPdf(file);
  evaluateVerification();
});

async function loadVerifyPdf(file) {
  if (!file) return;
  verifyFileBytes = await readFileAsBytes(file);
  verifyFileName = file.name;
  verifyComputedHash = await computeSha256Hex(verifyFileBytes);
  verifyFileLabel.textContent = `${verifyFileName} · ${formatBytes(verifyFileBytes.byteLength)}`;
  verifyComputedHashEl.textContent = verifyComputedHash;
  if (verifyExpectedInput.value.trim()) {
    evaluateVerification();
  }
}

receiptFileInput?.addEventListener('change', async () => {
  const f = receiptFileInput.files?.[0];
  if (!f) return;
  verifyExpectedInput.value = await f.text();
  receiptFileInput.value = '';
  if (verifyComputedHash) evaluateVerification();
});

verifyTamperDemoBtn?.addEventListener('click', async () => {
  const sample = await createSamplePdf({
    title: 'Barn Contract Original',
    pages: 1,
    filename: 'barn-contract.pdf',
  });
  const originalHash = await computeSha256Hex(sample.bytes);
  // Flip one single trailing byte to simulate tampering
  const tampered = sample.bytes.slice();
  tampered[tampered.length - 1] = tampered[tampered.length - 1] ^ 0x01;
  verifyExpectedInput.value = originalHash;
  await loadVerifyPdf(new File([tampered], 'barn-contract-tampered.pdf', { type: 'application/pdf' }));
  evaluateVerification();
  showToast('Flipped 1 byte in a sample PDF — notice how SHA-256 caught it immediately!', 'info');
});

function evaluateVerification() {
  if (!verifyComputedHash) {
    showToast('Drop a PDF on the Verify tab first so Barnaby can compute its SHA-256.', 'info');
    return;
  }
  const rawExpected = verifyExpectedInput.value.trim();
  if (!rawExpected) {
    showToast('Paste an expected 64-character SHA-256 hash or JSON proof receipt.', 'info');
    return;
  }

  let expectedCandidates = [];
  try {
    const parsed = JSON.parse(rawExpected);
    if (parsed.sourceSha256) expectedCandidates.push({ label: 'Original Source PDF', hash: String(parsed.sourceSha256).toLowerCase() });
    if (parsed.stampedSha256) expectedCandidates.push({ label: 'Stamped Badged PDF', hash: String(parsed.stampedSha256).toLowerCase() });
  } catch {
    const hexMatch = rawExpected.match(/[a-fA-F0-9]{64}/);
    if (hexMatch) {
      expectedCandidates.push({ label: 'Expected SHA-256 Hash', hash: hexMatch[0].toLowerCase() });
    }
  }

  if (!expectedCandidates.length) {
    showToast('Could not find a valid 64-character hex SHA-256 hash in that input.', 'error');
    return;
  }

  const matched = expectedCandidates.find((c) => c.hash === verifyComputedHash.toLowerCase());
  verdictBox.classList.remove('hidden', 'is-match', 'is-mismatch');

  if (matched) {
    verdictBox.classList.add('is-match');
    verdictTitle.textContent = '✅ VERIFIED MATCH — Zero Tampering Detected!';
    verdictDetail.textContent = `"${verifyFileName}" is byte-for-byte identical to the ${matched.label} fingerprint (${verifyComputedHash.slice(0, 16)}…).`;
  } else {
    verdictBox.classList.add('is-mismatch');
    verdictTitle.textContent = '🚨 MISMATCH — File Does Not Match Expected Hash!';
    verdictDetail.textContent = `"${verifyFileName}" produced ${verifyComputedHash.slice(0, 16)}…, which differs from ${expectedCandidates[0].hash.slice(0, 16)}…. Even a 1-byte edit triggers this alert.`;
  }
}

runVerifyBtn?.addEventListener('click', evaluateVerification);

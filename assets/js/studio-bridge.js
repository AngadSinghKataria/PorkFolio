/**
 * PorkFolio Studio — Same-Origin Embedded Tool Pane Bridge
 * Activated ONLY when a tool page is loaded inside a Studio iframe with `?studio=1`.
 * Zero overhead or UI changes on standalone tool pages.
 */

import { getWoodcutIcon } from './mascots.js';

export function initStudioBridge({ slug }) {
  if (window.parent === window) return;

  document.documentElement.classList.add('is-studio-pane');
  document.body.classList.add('is-studio-pane');

  // Inject compact embedded-mode styles so the tool workbench fills the pane cleanly
  const style = document.createElement('style');
  style.textContent = `
    body.is-studio-pane #barn-header,
    body.is-studio-pane #barn-breadcrumbs,
    body.is-studio-pane .tool-hero,
    body.is-studio-pane .aeo-box,
    body.is-studio-pane #related-stalls,
    body.is-studio-pane #barn-footer,
    body.is-studio-pane section[aria-labelledby="howto-heading"],
    body.is-studio-pane section[aria-labelledby="faq-heading"] {
      display: none !important;
    }
    body.is-studio-pane main {
      padding-top: 0.35rem;
    }
    body.is-studio-pane .container {
      max-width: 100%;
      padding: 0 0.65rem 1rem;
    }
    body.is-studio-pane .barn-card {
      box-shadow: 3px 3px 0 var(--ink);
      padding: 1rem;
    }
    .studio-pane-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      background-color: var(--timber-dark);
      color: var(--paper-bright);
      border-bottom: 2.5px solid var(--ink);
      padding: 0.42rem 0.75rem;
      font-family: var(--font-mono);
      font-size: 0.76rem;
      font-weight: 700;
    }
    .studio-pane-bar-left {
      display: inline-flex;
      align-items: center;
      gap: 0.42rem;
    }
    .studio-pane-btn {
      font-family: var(--font-display);
      font-weight: 800;
      font-size: 0.75rem;
      padding: 0.24rem 0.6rem;
      background: var(--hay-bright);
      color: var(--ink);
      border: 2px solid var(--ink);
      border-radius: 2px;
      cursor: pointer;
    }
    .studio-pane-btn:hover {
      background: var(--paper-bright);
    }
  `;
  document.head.appendChild(style);

  // Add subtle top Studio connection ribbon inside the pane
  const bar = document.createElement('div');
  bar.className = 'studio-pane-bar';
  bar.innerHTML = `
    <span class="studio-pane-bar-left">
      ${getWoodcutIcon('pig-seal', 16)}
      <span id="studio-pane-status">Connected to Studio Vault &middot; Exports capture back automatically</span>
    </span>
    <button type="button" class="studio-pane-btn" id="studio-pull-btn">Pull Active PDF from Vault</button>
  `;
  document.body.prepend(bar);

  const statusEl = bar.querySelector('#studio-pane-status');
  const pullBtn = bar.querySelector('#studio-pull-btn');

  pullBtn?.addEventListener('click', () => {
    window.parent.postMessage({ type: 'porkfolio:request-active-pdf', slug }, window.location.origin);
  });

  // Intercept downloadBlob() in pdf-core.js to capture exported PDF bytes back into Studio Vault
  window.__porkfolioStudioCapture = async (blobOrBytes, filename, mimeType) => {
    try {
      let bytes;
      if (blobOrBytes instanceof Blob) {
        bytes = new Uint8Array(await blobOrBytes.arrayBuffer());
      } else if (blobOrBytes instanceof Uint8Array) {
        bytes = blobOrBytes.slice();
      } else {
        bytes = new Uint8Array(blobOrBytes);
      }
      const isPdf = (mimeType || '').includes('pdf') || String(filename || '').toLowerCase().endsWith('.pdf');
      window.parent.postMessage(
        {
          type: 'porkfolio:export-artifact',
          slug,
          filename: filename || `${slug}-output.pdf`,
          mimeType: mimeType || 'application/pdf',
          isPdf,
          bytes: bytes.buffer,
        },
        window.location.origin,
        [bytes.buffer]
      );
      if (statusEl) {
        statusEl.textContent = isPdf
          ? `Captured "${filename}" back to Studio Vault as a new checkpoint!`
          : `Sent "${filename}" artifact to Studio Vault!`;
      }
    } catch {
      // Fallback: standalone download still succeeds
    }
  };

  // Receive active PDF pushed from Studio and inject into the tool's file input
  window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin) return;
    const msg = event.data;
    if (!msg || msg.type !== 'porkfolio:load-pdf' || !msg.bytes) return;

    const bytes = msg.bytes instanceof Uint8Array ? msg.bytes : new Uint8Array(msg.bytes);
    const filename = msg.filename || 'studio-document.pdf';
    const file = new File([bytes], filename, { type: 'application/pdf' });

    const inputs = Array.from(document.querySelectorAll('input[type="file"]'));
    const pdfInputs = inputs.filter((inp) => {
      const acc = (inp.accept || '').toLowerCase();
      return !acc || acc.includes('pdf');
    });

    if (!pdfInputs.length) {
      if (statusEl) {
        statusEl.textContent = 'This tool creates PDFs from images/HTML — exported PDFs still capture straight to Studio Vault!';
      }
      return;
    }

    // For dual-PDF tools like Compare Two PDFs, fill the first empty PDF input (or fall back to the first)
    const targetInput = pdfInputs.find((inp) => !inp.files || inp.files.length === 0) || pdfInputs[0];

    try {
      const dt = new DataTransfer();
      dt.items.add(file);
      targetInput.files = dt.files;
      targetInput.dispatchEvent(new Event('change', { bubbles: true }));
      if (statusEl) {
        statusEl.textContent = `Loaded "${filename}" from Studio Vault — edits export right back!`;
      }
      // Scroll ONLY inside the embedded iframe (never scrolling the parent Studio window)
      window.setTimeout(() => {
        const wb = document.querySelector('#workspace:not(.hidden), .studio-layout:not(.hidden), canvas');
        if (wb) {
          const top = Math.max(0, wb.getBoundingClientRect().top + window.scrollY - 48);
          window.scrollTo({ top, behavior: 'instant' });
        }
      }, 350);
    } catch (err) {
      if (statusEl) statusEl.textContent = `Could not auto-load PDF: ${err?.message || err}`;
    }
  });

  // Announce readiness to parent Studio
  window.parent.postMessage({ type: 'porkfolio:pane-ready', slug }, window.location.origin);
}

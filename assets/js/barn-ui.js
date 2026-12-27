/**
 * PorkFolio — Shared Cartoon Rustic & Woodcut Barn UI Shell
 * Zero raw system emojis — all icons use custom hand-inked woodcut SVGs.
 */

import { TOOLS, CATEGORIES, getToolBySlug, getCategoryById, getRelatedTools, BADGE_META } from './tools-registry.js';
import { getMiniPigAvatar, getPigMascot, getTrottingPigSvg, getWoodcutIcon } from './mascots.js';

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

let toastStack = null;
function ensureToastStack() {
  if (toastStack && document.body.contains(toastStack)) return toastStack;
  toastStack = document.createElement('div');
  toastStack.className = 'barn-toast-stack';
  toastStack.setAttribute('aria-live', 'polite');
  toastStack.setAttribute('aria-atomic', 'false');
  document.body.appendChild(toastStack);
  return toastStack;
}

/**
 * Show a nailed-parchment broadsheet toast notice with custom woodcut SVG icon.
 * @param {string} message
 * @param {'info'|'success'|'error'} type
 * @param {number} durationMs
 */
export function showToast(message, type = 'info', durationMs = 4200) {
  const stack = ensureToastStack();
  const iconName = type === 'success' ? 'pig-seal' : type === 'error' ? 'alert' : 'hay';
  const toast = document.createElement('div');
  toast.className = `barn-toast is-${type}`;
  toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
  toast.innerHTML = `<span class="toast-seal">${getWoodcutIcon(iconName, 20)}</span><span>${escapeHtml(message)}</span>`;
  stack.appendChild(toast);
  window.setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.2s ease';
    window.setTimeout(() => toast.remove(), 220);
  }, durationMs);
}

/**
 * Render Barnaby's woodcut speech-bubble helper tip inside a container.
 */
export function renderSpeechTip(container, htmlOrText) {
  const el = typeof container === 'string' ? document.querySelector(container) : container;
  if (!el) return;
  el.innerHTML = `
    <div class="pig-tip">
      <div class="pig-tip-avatar">${getMiniPigAvatar(56)}</div>
      <div class="pig-tip-bubble">${htmlOrText}</div>
    </div>
  `;
}

/**
 * Initialize shared Weathered Timber Barn-Beam Header, Carved Breadcrumbs,
 * Timber Arrow Signposts, and Woodblock Footer.
 */
export function initBarnPage({ slug = null, basePath = null } = {}) {
  const isToolPage = Boolean(slug);
  const rootPrefix = basePath !== null ? basePath : isToolPage ? '../' : './';
  const currentTool = slug ? getToolBySlug(slug) : null;

  // 1. Weathered Timber Barn-Beam Marquee Header
  const headerMount = document.getElementById('barn-header');
  if (headerMount) {
    headerMount.className = 'barn-header';
    headerMount.innerHTML = `
      <div class="container barn-nav-inner">
        <a class="barn-brand" href="${rootPrefix}index.html">
          <span class="barn-brand-logo">${getMiniPigAvatar(48)}</span>
          <span class="barn-brand-text">
            <span class="barn-brand-name">PorkFolio</span>
            <span class="barn-brand-tag">The Offline PDF Barn</span>
          </span>
        </a>
        <div class="privacy-ribbon" title="Every tool runs inside your browser with zero server uploads">
          <span class="privacy-dot" aria-hidden="true"></span>
          <span>No uploads! Your papers stay right inside your own barn.</span>
        </div>
        <button type="button" class="nav-toggle" id="barn-nav-toggle" aria-expanded="false" aria-controls="barn-nav-links">
          ${getWoodcutIcon('menu', 16)} Stalls
        </button>
        <nav class="barn-nav-links" id="barn-nav-links" aria-label="Main navigation">
          <a class="barn-nav-link" href="${rootPrefix}index.html#stalls" ${!isToolPage ? 'aria-current="page"' : ''}>All 42 Stalls</a>
          <a class="barn-nav-link" href="${rootPrefix}tools/merge-pdf.html" ${slug === 'merge-pdf' ? 'aria-current="page"' : ''}>Merge</a>
          <a class="barn-nav-link" href="${rootPrefix}tools/compress-pdf.html" ${slug === 'compress-pdf' ? 'aria-current="page"' : ''}>Compress</a>
          <a class="barn-nav-link" href="${rootPrefix}tools/redact-pdf.html" ${slug === 'redact-pdf' ? 'aria-current="page"' : ''}>Redact</a>
        </nav>
      </div>
    `;

    const toggle = headerMount.querySelector('#barn-nav-toggle');
    const navLinks = headerMount.querySelector('#barn-nav-links');
    if (toggle && navLinks) {
      toggle.addEventListener('click', () => {
        const open = navLinks.classList.toggle('is-open');
        toggle.setAttribute('aria-expanded', String(open));
      });
    }
  }

  // 2. Carved Timber Breadcrumb Signpost
  const crumbMount = document.getElementById('barn-breadcrumbs');
  if (crumbMount && currentTool) {
    const cat = getCategoryById(currentTool.category);
    crumbMount.innerHTML = `
      <nav class="breadcrumb" aria-label="Breadcrumb">
        <a href="${rootPrefix}index.html">${getWoodcutIcon('barn', 15)} Home Barn</a>
        <span class="breadcrumb-sep" aria-hidden="true">/</span>
        <a href="${rootPrefix}index.html?cat=${encodeURIComponent(cat.id)}#stalls">${escapeHtml(cat.shortLabel)}</a>
        <span class="breadcrumb-sep" aria-hidden="true">/</span>
        <span aria-current="page">${escapeHtml(currentTool.title)}</span>
      </nav>
    `;
  }

  // 3. Inject Expressive Woodcut Barnaby Mascot in Tool Hero Medallion
  const mascotMount = document.getElementById('tool-hero-mascot');
  if (mascotMount && currentTool) {
    mascotMount.innerHTML = getPigMascot(currentTool.mascot, {
      size: 112,
      label: `Barnaby the cartoon woodcut pig helping with ${currentTool.title}`,
    });
  }

  // 4. Timber Arrow-Signpost Related Stalls
  const relatedMount = document.getElementById('related-stalls');
  if (relatedMount && currentTool) {
    const related = getRelatedTools(slug);
    if (related.length) {
      relatedMount.innerHTML = `
        <section class="signpost-section" aria-labelledby="signpost-heading">
          <h2 id="signpost-heading">${getWoodcutIcon('signpost', 24)} Nearby Barn Stalls</h2>
          <p class="mb-0">Done here? Follow the timber signpost to another offline stall — still zero uploads.</p>
          <div class="signpost-grid">
            ${related
              .map(
                (t) => `
              <a class="signpost-card" href="${rootPrefix}${t.file}">
                <strong>${escapeHtml(t.title)} &rarr;</strong>
                <span>${escapeHtml(t.shortDesc)}</span>
              </a>
            `
              )
              .join('')}
          </div>
        </section>
      `;
    }
  }

  // 5. Shared Timber Woodblock Footer
  const footerMount = document.getElementById('barn-footer');
  if (footerMount) {
    footerMount.className = 'barn-footer';
    footerMount.innerHTML = `
      <div class="container">
        <div class="barn-footer-inner">
          <div>
            <h3>${getWoodcutIcon('pig-seal', 22)} PorkFolio — The Offline PDF Barn</h3>
            <p class="mb-1" style="color:#EADCC6;">
              42 hand-crafted offline PDF stalls that run 100% inside your own browser. No servers, no cloud queues, no sign-ups, and no sneaking peeks at your papers.
            </p>
            <p class="mb-0" style="font-size:0.86rem; color:#D7C4A3;">
              Your original files are never overwritten — PorkFolio always hands back a fresh copy.
            </p>
          </div>
          <div>
            <h3>Popular Stalls</h3>
            <ul>
              <li><a href="${rootPrefix}tools/merge-pdf.html">Merge PDFs</a></li>
              <li><a href="${rootPrefix}tools/split-pdf.html">Split PDF by Page Range</a></li>
              <li><a href="${rootPrefix}tools/compress-pdf.html">Compress PDF Size</a></li>
              <li><a href="${rootPrefix}tools/redact-pdf.html">Permanently Redact PDF</a></li>
              <li><a href="${rootPrefix}tools/sign-pdf.html">Sign PDF Electronically</a></li>
            </ul>
          </div>
          <div>
            <h3>Clever Bonus Stalls</h3>
            <ul>
              <li><a href="${rootPrefix}tools/pii-auto-redact.html">PII Auto-Redaction Scanner</a></li>
              <li><a href="${rootPrefix}tools/whatsapp-telegram-compress.html">WhatsApp &amp; Telegram Compressor</a></li>
              <li><a href="${rootPrefix}tools/dark-mode-reader.html">Nighttime Dark-Mode Reader</a></li>
              <li><a href="${rootPrefix}tools/scan-glare-remover.html">Camera Glare &amp; Shadow Remover</a></li>
              <li><a href="${rootPrefix}tools/csv-mail-merge-pdf.html">Bulk CSV Mail-Merge PDF</a></li>
            </ul>
          </div>
        </div>
        <div class="barn-footer-bottom">
          <span>Zero-backend static printshop for GitHub Pages &middot; ${TOOLS.length} Offline Stalls</span>
          <span><a href="${rootPrefix}index.html">Back to Home Barn</a> &middot; <a href="${rootPrefix}sitemap.xml">Sitemap</a></span>
        </div>
      </div>
    `;
  }
}

/**
 * Mount the 3D Double Red-Timber Barn Door Dropzone with iron ring-latches & sample button.
 */
export function mountDropzone(container, options) {
  const root = typeof container === 'string' ? document.querySelector(container) : container;
  if (!root) return null;

  const {
    accept = '.pdf,application/pdf',
    multiple = false,
    title = multiple ? 'Swing open the barn doors & drop your PDFs' : 'Swing open the barn doors & drop your PDF',
    subtitle = 'No uploads! Everything happens right inside your own browser.',
    buttonText = multiple ? 'Choose PDF Files' : 'Choose a PDF File',
    sampleLabel = 'Try with a Sample PDF',
    mascot = 'wave',
    onFiles,
    onSample = null,
  } = options;

  const inputId = `barn-file-input-${Math.random().toString(36).slice(2, 8)}`;

  root.innerHTML = `
    <div class="barn-dropzone" role="region" aria-label="File upload dropzone" tabindex="0">
      <input
        id="${inputId}"
        type="file"
        accept="${escapeHtml(accept)}"
        ${multiple ? 'multiple' : ''}
        class="sr-only"
      />
      <div class="barn-door-stage" aria-hidden="true">
        <div class="barn-roof-cap"></div>
        <div class="barn-door-frame">
          <div class="barn-door-interior">
            ${getPigMascot(mascot, { size: 112, label: '' })}
          </div>
          <div class="barn-door-leaf barn-door-left"><span class="barn-door-latch"></span></div>
          <div class="barn-door-leaf barn-door-right"><span class="barn-door-latch"></span></div>
        </div>
      </div>
      <div class="dropzone-title">${escapeHtml(title)}</div>
      <p class="dropzone-sub">${escapeHtml(subtitle)}</p>
      <div class="dropzone-actions">
        <button type="button" class="btn btn-primary" data-dz-pick>${getWoodcutIcon('folder', 18)} ${escapeHtml(buttonText)}</button>
        ${
          onSample
            ? `<button type="button" class="btn btn-hay" data-dz-sample>${getWoodcutIcon('pig-seal', 18)} ${escapeHtml(sampleLabel)}</button>`
            : ''
        }
      </div>
      <p class="dropzone-fineprint">100% Browser Local &middot; Original Files Never Altered</p>
    </div>
  `;

  const zone = root.querySelector('.barn-dropzone');
  const fileInput = root.querySelector(`#${inputId}`);
  const pickBtn = root.querySelector('[data-dz-pick]');
  const sampleBtn = root.querySelector('[data-dz-sample]');

  const filterAndDispatch = (fileList) => {
    const incoming = Array.from(fileList || []);
    if (!incoming.length) return;

    const acceptTokens = accept
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    const valid = incoming.filter((file) => {
      if (!acceptTokens.length || acceptTokens.includes('*/*')) return true;
      const name = file.name.toLowerCase();
      const type = (file.type || '').toLowerCase();
      return acceptTokens.some((tok) => {
        if (tok.startsWith('.')) return name.endsWith(tok);
        if (tok.endsWith('/*')) return type.startsWith(tok.slice(0, -1));
        return type === tok;
      });
    });

    if (!valid.length) {
      showToast(`Barnaby couldn't use that file type. Please pick: ${accept}`, 'error');
      return;
    }

    if (valid.length < incoming.length) {
      showToast(`Skipped ${incoming.length - valid.length} unsupported file(s).`, 'info');
    }

    const finalFiles = multiple ? valid : [valid[0]];
    onFiles(finalFiles);
  };

  pickBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    fileInput.click();
  });

  if (sampleBtn && onSample) {
    sampleBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      sampleBtn.disabled = true;
      try {
        await onSample();
      } catch (err) {
        showToast(err?.message || 'Could not create the sample file.', 'error');
      } finally {
        sampleBtn.disabled = false;
      }
    });
  }

  zone.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    fileInput.click();
  });

  zone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      if (document.activeElement === zone) {
        e.preventDefault();
        fileInput.click();
      }
    }
  });

  fileInput.addEventListener('change', () => {
    filterAndDispatch(fileInput.files);
    fileInput.value = '';
  });

  let dragDepth = 0;
  zone.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragDepth += 1;
    zone.classList.add('is-dragover');
  });
  zone.addEventListener('dragover', (e) => {
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  });
  zone.addEventListener('dragleave', (e) => {
    e.preventDefault();
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) zone.classList.remove('is-dragover');
  });
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    zone.classList.remove('is-dragover');
    filterAndDispatch(e.dataTransfer?.files);
  });

  return {
    openPicker: () => fileInput.click(),
    element: zone,
  };
}

/**
 * Create a trotting-pig woodcut progress trough controller inside a container.
 */
export function createProgressTrough(container) {
  const el = typeof container === 'string' ? document.querySelector(container) : container;
  if (!el) {
    return { start() {}, update() {}, done() {}, hide() {} };
  }

  el.innerHTML = `
    <div class="pig-progress hidden" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
      <div class="pig-progress-head">
        <span data-prog-label>Barnaby is warming up the press&hellip;</span>
        <span class="mono" data-prog-pct>0%</span>
      </div>
      <div class="pig-trough-track">
        <div class="pig-trough-fill" data-prog-fill></div>
        <div class="pig-trough-runner" data-prog-runner>${getTrottingPigSvg()}</div>
      </div>
    </div>
  `;

  const box = el.querySelector('.pig-progress');
  const labelEl = el.querySelector('[data-prog-label]');
  const pctEl = el.querySelector('[data-prog-pct]');
  const fillEl = el.querySelector('[data-prog-fill]');
  const runnerEl = el.querySelector('[data-prog-runner]');

  const setPct = (pct, label) => {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    box.classList.remove('hidden');
    box.setAttribute('aria-valuenow', String(clamped));
    fillEl.style.width = `${clamped}%`;
    runnerEl.style.left = `${Math.max(4, Math.min(96, clamped))}%`;
    pctEl.textContent = `${clamped}%`;
    if (label) labelEl.textContent = label;
  };

  return {
    start(label = 'Barnaby is getting your barn tools ready…') {
      runnerEl.classList.add('is-trotting');
      setPct(6, label);
    },
    update(pct, label) {
      runnerEl.classList.add('is-trotting');
      setPct(pct, label);
    },
    done(label = 'All done! Fresh off the barn press.') {
      runnerEl.classList.remove('is-trotting');
      setPct(100, label);
    },
    hide() {
      runnerEl.classList.remove('is-trotting');
      box.classList.add('hidden');
    },
  };
}

const PEN_MASCOT_BY_CATEGORY = {
  organize: 'merge',
  edit: 'paint',
  stamp: 'stamp',
  forms: 'quill',
  convert: 'baler',
  security: 'lock',
  workshop: 'lantern',
};

const COMPACT_TAG_META = {
  bonus: { label: 'BONUS', cls: 'pen-tag-bonus' },
  wasm: { label: 'WASM', cls: 'pen-tag-wasm' },
  scoped: { label: 'SCOPED', cls: 'pen-tag-scoped' },
};

/**
 * Render an ultra-compact woodcut tool tile inside a Pig Pen.
 * Carries `.tool-card.pen-tile` for full selector compatibility.
 */
export function renderPenTileHtml(tool, rootPrefix = './') {
  const tag = COMPACT_TAG_META[tool.badge];
  const tagHtml = tag ? `<span class="pen-tag ${tag.cls}">${tag.label}</span>` : '';
  return `
    <a class="tool-card pen-tile" href="${rootPrefix}${tool.file}" data-category="${tool.category}" data-slug="${tool.slug}" title="${escapeHtml(tool.title)} — ${escapeHtml(tool.shortDesc)}">
      <span class="pen-tile-icon" aria-hidden="true">${getPigMascot(tool.mascot, { size: 28, label: '' })}</span>
      <span class="pen-tile-body">
        <span class="pen-tile-head">
          <span class="pen-tile-title">${escapeHtml(tool.title)}</span>
          ${tagHtml}
        </span>
        <span class="pen-tile-desc">${escapeHtml(tool.shortDesc)}</span>
      </span>
    </a>
  `;
}

/**
 * Render one Cartoon Woodcut Pig Pen enclosure holding all tools for a category.
 */
export function renderPigPenHtml(category, tools, { isWide = false, isSolo = false, rootPrefix = './' } = {}) {
  const mascot = PEN_MASCOT_BY_CATEGORY[category.id] || 'wave';
  const classes = ['pig-pen'];
  if (isWide) classes.push('is-wide');
  if (isSolo) classes.push('is-solo');
  const countLabel = `${tools.length} stall${tools.length === 1 ? '' : 's'}`;

  return `
    <section class="${classes.join(' ')}" data-pen-cat="${escapeHtml(category.id)}" aria-label="${escapeHtml(category.label)}">
      <span class="pen-post pen-post-tl" aria-hidden="true"></span>
      <span class="pen-post pen-post-tr" aria-hidden="true"></span>
      <span class="pen-post pen-post-bl" aria-hidden="true"></span>
      <span class="pen-post pen-post-br" aria-hidden="true"></span>
      <header class="pig-pen-header">
        <div class="pig-pen-title-wrap">
          <span class="pig-pen-peeker" aria-hidden="true">${getPigMascot(mascot, { size: 34, label: '' })}</span>
          <h3 class="pig-pen-title">${escapeHtml(category.shortLabel)}</h3>
        </div>
        <span class="pig-pen-count">${countLabel}</span>
      </header>
      <div class="pig-pen-tiles">
        ${tools.map((t) => renderPenTileHtml(t, rootPrefix)).join('')}
      </div>
    </section>
  `;
}

/**
 * Backward-compatible alias for rendering a single tool tile.
 */
export function renderToolCardHtml(tool, rootPrefix = './') {
  return renderPenTileHtml(tool, rootPrefix);
}

export { TOOLS, CATEGORIES, BADGE_META, getWoodcutIcon };

/**
 * PorkFolio — Homepage Cartoon Woodcut Farmstead & Compact Pig Pens Controller
 */

import { initBarnPage, renderPigPenHtml, TOOLS, CATEGORIES } from './barn-ui.js';
import { getHomePanoramaSvg, getPigMascot, getWoodcutIcon, getWoodcutDivider } from './mascots.js';

initBarnPage({ slug: null, basePath: './' });

const studioSeal = document.getElementById('studio-showcase-seal');
if (studioSeal) {
  studioSeal.innerHTML = getPigMascot('stamp', { size: 84, label: '' });
}

// Inject Full-Bleed Cartoon Woodcut Farmstead Panorama
const heroArt = document.getElementById('home-hero-art');
if (heroArt) {
  heroArt.innerHTML = getHomePanoramaSvg();
}

// Inject crisp custom woodcut SVG icons (zero raw emojis!)
const ribbonIcon = document.getElementById('ribbon-icon');
if (ribbonIcon) ribbonIcon.innerHTML = getWoodcutIcon('pig-seal', 18);

const searchSubmitBtn = document.getElementById('search-submit-btn');
if (searchSubmitBtn) {
  searchSubmitBtn.innerHTML = `${getWoodcutIcon('magnifier', 18)} Find Stall`;
}

const railLabel = document.getElementById('rail-label');
if (railLabel) {
  railLabel.innerHTML = `${getWoodcutIcon('door', 20)} <span>Popular Barn Doors</span>`;
}

const stallsHeading = document.getElementById('stalls-heading');
if (stallsHeading) {
  stallsHeading.innerHTML = `${getWoodcutIcon('barn', 26)} Explore All 42 Barn Stalls`;
}

const faqHeading = document.getElementById('home-faq-heading');
if (faqHeading) {
  faqHeading.innerHTML = `${getWoodcutIcon('question', 24)} Frequently Asked Barn Questions`;
}

const divider1 = document.getElementById('home-divider-1');
if (divider1) {
  divider1.innerHTML = getWoodcutDivider();
}

const tabsEl = document.getElementById('stall-tabs');
const gridEl = document.getElementById('tool-grid');
const searchInput = document.getElementById('tool-search');
const searchForm = document.getElementById('home-search-form');
const countLabel = document.getElementById('stall-count-label');
const emptyState = document.getElementById('empty-search-state');
const resetBtn = document.getElementById('reset-filters-btn');
const emptyResetBtn = document.getElementById('empty-reset-btn');

// Balanced desktop 2-column pairing:
// Row 1: Organize (6) + Edit & Redact (6)
// Row 2: Stamp & Layout (6) + Bonus Workshop (6)
// Row 3: Forms & Sign (4) + OCR & Security (5)
// Row 4: Convert & Compress (9, full-width 3x3)
const PEN_DISPLAY_ORDER = ['organize', 'edit', 'stamp', 'workshop', 'forms', 'security', 'convert'];

const params = new URLSearchParams(window.location.search);
let activeCategory = CATEGORIES.some((c) => c.id === params.get('cat')) ? params.get('cat') : 'all';
let searchQuery = (params.get('q') || '').trim();

if (searchInput && searchQuery) {
  searchInput.value = searchQuery;
}

function renderTabs() {
  if (!tabsEl) return;
  tabsEl.innerHTML = CATEGORIES.map((cat) => {
    const count = cat.id === 'all' ? TOOLS.length : TOOLS.filter((t) => t.category === cat.id).length;
    const isActive = cat.id === activeCategory;
    return `
      <button
        type="button"
        role="tab"
        aria-selected="${isActive}"
        class="stall-tab ${isActive ? 'is-active' : ''}"
        data-cat="${cat.id}"
      >
        ${cat.shortLabel} (${count})
      </button>
    `;
  }).join('');

  tabsEl.querySelectorAll('.stall-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeCategory = btn.dataset.cat;
      renderTabs();
      renderDirectory();
    });
  });
}

function matchesSearch(tool, q) {
  if (!q) return true;
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const haystack = [
    tool.title,
    tool.shortDesc,
    tool.slug,
    tool.category,
    ...(tool.keywords || []),
  ]
    .join(' ')
    .toLowerCase();
  return terms.every((term) => haystack.includes(term));
}

function renderDirectory() {
  if (!gridEl) return;
  gridEl.className = 'pig-pens-grid';

  const catIds = activeCategory === 'all' ? PEN_DISPLAY_ORDER : [activeCategory];
  const visibleGroups = [];
  let totalShown = 0;

  for (const catId of catIds) {
    const cat = CATEGORIES.find((c) => c.id === catId);
    if (!cat) continue;
    const tools = TOOLS.filter((t) => t.category === catId && matchesSearch(t, searchQuery));
    if (tools.length > 0) {
      visibleGroups.push({ cat, tools });
      totalShown += tools.length;
    }
  }

  const isSinglePen = visibleGroups.length === 1;
  gridEl.innerHTML = visibleGroups
    .map(({ cat, tools }) =>
      renderPigPenHtml(cat, tools, {
        isWide: cat.id === 'convert' || tools.length >= 8,
        isSolo: isSinglePen,
        rootPrefix: './',
      })
    )
    .join('');

  const isFiltered = activeCategory !== 'all' || Boolean(searchQuery);
  if (resetBtn) resetBtn.classList.toggle('hidden', !isFiltered);
  if (emptyState) emptyState.classList.toggle('hidden', totalShown > 0);

  if (countLabel) {
    if (!isFiltered) {
      countLabel.textContent = `Showing all ${TOOLS.length} offline PDF tools across ${visibleGroups.length} wooden pig pens`;
    } else {
      const cat = CATEGORIES.find((c) => c.id === activeCategory);
      const suffix = searchQuery ? ` matching “${searchQuery}”` : '';
      const penNote = visibleGroups.length > 0 ? ` in ${visibleGroups.length} pen${visibleGroups.length === 1 ? '' : 's'}` : '';
      countLabel.textContent = `Showing ${totalShown} stall${totalShown === 1 ? '' : 's'}${activeCategory !== 'all' ? ` in ${cat?.shortLabel}` : penNote}${suffix}`;
    }
  }
}

function resetFilters() {
  activeCategory = 'all';
  searchQuery = '';
  if (searchInput) searchInput.value = '';
  renderTabs();
  renderDirectory();
}

if (searchInput) {
  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value.trim();
    renderDirectory();
  });
}

if (searchForm) {
  searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    searchQuery = (searchInput?.value || '').trim();
    renderDirectory();
    document.getElementById('stalls')?.scrollIntoView({ behavior: 'smooth' });
  });
}

resetBtn?.addEventListener('click', resetFilters);
emptyResetBtn?.addEventListener('click', resetFilters);

renderTabs();
renderDirectory();

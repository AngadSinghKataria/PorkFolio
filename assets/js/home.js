/**
 * PorkFolio — Homepage Barn Directory Controller
 */

import { initBarnPage, renderToolCardHtml, TOOLS, CATEGORIES } from './barn-ui.js';
import { getBarnHeroScene } from './mascots.js';

initBarnPage({ slug: null, basePath: './' });

const heroArt = document.getElementById('home-hero-art');
if (heroArt) {
  heroArt.innerHTML = getBarnHeroScene();
}

const tabsEl = document.getElementById('stall-tabs');
const gridEl = document.getElementById('tool-grid');
const searchInput = document.getElementById('tool-search');
const searchForm = document.getElementById('home-search-form');
const countLabel = document.getElementById('stall-count-label');
const emptyState = document.getElementById('empty-search-state');
const resetBtn = document.getElementById('reset-filters-btn');
const emptyResetBtn = document.getElementById('empty-reset-btn');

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
  const filtered = TOOLS.filter(
    (tool) => (activeCategory === 'all' || tool.category === activeCategory) && matchesSearch(tool, searchQuery)
  );

  gridEl.innerHTML = filtered.map((t) => renderToolCardHtml(t, './')).join('');

  const isFiltered = activeCategory !== 'all' || Boolean(searchQuery);
  if (resetBtn) resetBtn.classList.toggle('hidden', !isFiltered);
  if (emptyState) emptyState.classList.toggle('hidden', filtered.length > 0);

  if (countLabel) {
    if (!isFiltered) {
      countLabel.textContent = `Showing all ${TOOLS.length} offline PDF tools`;
    } else {
      const cat = CATEGORIES.find((c) => c.id === activeCategory);
      const suffix = searchQuery ? ` matching “${searchQuery}”` : '';
      countLabel.textContent = `Showing ${filtered.length} stall${filtered.length === 1 ? '' : 's'} in ${cat ? cat.shortLabel : 'All Tools'}${suffix}`;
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

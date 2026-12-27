/**
 * PorkFolio Studio — Hand-Inked Woodcut Desktop App Icons
 * Zero raw system emojis; crisp 16-20px vector strokes matching PorkFolio's warm craft identity.
 */

export function getStudioIcon(name, size = 16) {
  const s = Number(size) || 16;
  const wrap = (inner) =>
    `<svg class="ps-ico" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${inner}</svg>`;

  const icons = {
    select: wrap(`<path d="M5 3l14 9-6.2 1.8L9.8 20 5 3z" fill="currentColor" fill-opacity="0.16"/>`),
    hand: wrap(`<path d="M9 11V6a1.5 1.5 0 0 1 3 0v4m0-5a1.5 1.5 0 0 1 3 0v5m0-3.5a1.5 1.5 0 0 1 3 0V14a6 6 0 0 1-6 6h-1a6 6 0 0 1-5.2-3l-2.3-4a1.5 1.5 0 0 1 2.6-1.5L9 13"/>`),
    text: wrap(`<path d="M4 6V4h16v2M12 4v16M8 20h8"/>`),
    highlight: wrap(`<path d="M15.5 4.5l4 4L9 19H5v-4L15.5 4.5z" fill="#D9A03C" fill-opacity="0.45"/><path d="M4 21h16"/>`),
    underline: wrap(`<path d="M6 4v7a6 6 0 0 0 12 0V4M4 20h16"/>`),
    strike: wrap(`<path d="M16 7.5C16 5.5 14 4.5 12 4.5s-4 1-4 3c0 1.4.8 2.2 2.2 2.7M4 12h16M8 16.5c0 2 2 3 4 3s4-1 4-3c0-1.3-.7-2.1-2-2.6"/>`),
    note: wrap(`<path d="M4 4h16v11l-5 5H4V4z" fill="#EEDBB3" fill-opacity="0.6"/><path d="M15 20v-5h5"/>`),
    ink: wrap(`<path d="M3 17.5c2.5-3.5 5-3.5 7 0s4.5 3.5 7 0 2-3.5 4-2"/><path d="M17 4l3 3-8 8-3.5.5.5-3.5L17 4z"/>`),
    marker: wrap(`<path d="M14 4l6 6-9 9H5v-6l9-9z" fill="#D9A03C" fill-opacity="0.5"/><path d="M12 6l6 6"/>`),
    shape: wrap(`<rect x="3.5" y="4.5" width="10" height="10" rx="1" fill="currentColor" fill-opacity="0.12"/><circle cx="15.5" cy="15.5" r="5" fill="#EFE1C4"/>`),
    rect: wrap(`<rect x="4" y="5" width="16" height="14" rx="1.5"/>`),
    ellipse: wrap(`<ellipse cx="12" cy="12" rx="8.5" ry="6"/>`),
    line: wrap(`<line x1="4" y1="20" x2="20" y2="4"/>`),
    arrow: wrap(`<line x1="5" y1="19" x2="19" y2="5"/><polyline points="10 5 19 5 19 14"/>`),
    callout: wrap(`<path d="M4 5h16v10H10l-4 4v-4H4V5z"/>`),
    image: wrap(`<rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><circle cx="9" cy="9.5" r="1.6" fill="currentColor"/><path d="M20.5 16l-5-5-4.5 4.5-2.5-2.5-5 5"/>`),
    stamp: wrap(`<path d="M9.5 4.5a2.5 2.5 0 0 1 5 0L13.5 12h-3L9.5 4.5z"/><rect x="4" y="12" width="16" height="5" rx="1" fill="#9E2B1C" fill-opacity="0.3"/><path d="M5 19.5h14"/>`),
    sign: wrap(`<path d="M3 17.5c2-4 4.2-6 5.5-4.5 1 1.2-.5 4.5 1 4.5 1.5 0 3.2-3.8 4.8-3.8 1.2 0 1.2 2.3 2.5 2.3 1.2 0 2.5-1.2 4.2-2.5"/><path d="M3 20.5h18"/>`),
    redact: wrap(`<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><rect x="6.5" y="9" width="11" height="6" fill="currentColor"/>`),
    form: wrap(`<rect x="3.5" y="4" width="17" height="16" rx="1.5"/><path d="M7 9h10M7 14h4"/><rect x="13.5" y="12.5" width="3.5" height="3.5"/>`),
    link: wrap(`<path d="M10 14a4.5 4.5 0 0 1 0-6.4l2.2-2.2a4.5 4.5 0 0 1 6.4 6.4L17 13.4"/><path d="M14 10a4.5 4.5 0 0 1 0 6.4l-2.2 2.2a4.5 4.5 0 0 1-6.4-6.4L7 10.6"/>`),
    crop: wrap(`<path d="M6.5 3v14.5H21M3 6.5h14.5V21"/>`),
    ruler: wrap(`<path d="M3 15.5L15.5 3 21 8.5 8.5 21 3 15.5z"/><path d="M9.5 9l2 2M12.5 6l2 2M6.5 12l2 2"/>`),
    undo: wrap(`<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 1 1 0 11H11"/>`),
    redo: wrap(`<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 1 0 0 11H13"/>`),
    search: wrap(`<circle cx="10.5" cy="10.5" r="6.5"/><line x1="15.5" y1="15.5" x2="21" y2="21"/>`),
    command: wrap(`<path d="M18 3a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3H6a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3V6a3 3 0 0 0-3-3 3 3 0 0 0-3 3 3 3 0 0 0 3 3h12a3 3 0 0 0 3-3 3 3 0 0 0-3-3z"/>`),
    deskDark: wrap(`<path d="M20 14.5A7.5 7.5 0 1 1 9.5 4a6 6 0 0 0 10.5 10.5z" fill="currentColor" fill-opacity="0.22"/>`),
    deskLight: wrap(`<circle cx="12" cy="12" r="4.5" fill="#D9A03C" fill-opacity="0.4"/><path d="M12 2.5v2.2M12 19.3v2.2M4.7 4.7l1.6 1.6M17.7 17.7l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.7 19.3l1.6-1.6M17.7 6.3l1.6-1.6"/>`),
    download: wrap(`<path d="M12 3v12M7.5 10.5L12 15l4.5-4.5M4 17.5V20h16v-2.5"/>`),
    upload: wrap(`<path d="M12 15V3M7.5 7.5L12 3l4.5 4.5M4 17.5V20h16v-2.5"/>`),
    print: wrap(`<path d="M6 9V4h12v5"/><rect x="4" y="9" width="16" height="8" rx="1.5"/><path d="M7 14h10v6H7v-6z" fill="#F7EEDB"/>`),
    lock: wrap(`<rect x="4.5" y="11" width="15" height="10" rx="1.5" fill="#C48829" fill-opacity="0.3"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/>`),
    thumbs: wrap(`<rect x="3.5" y="3.5" width="7" height="7" rx="1"/><rect x="13.5" y="3.5" width="7" height="7" rx="1"/><rect x="3.5" y="13.5" width="7" height="7" rx="1"/><rect x="13.5" y="13.5" width="7" height="7" rx="1"/>`),
    bookmark: wrap(`<path d="M6 3.5h12v17.5l-6-4.2-6 4.2V3.5z" fill="#9E2B1C" fill-opacity="0.25"/>`),
    comments: wrap(`<path d="M4 5h16v11H9l-5 4V5z"/><path d="M8 9.5h8M8 13h5"/>`),
    info: wrap(`<circle cx="12" cy="12" r="9"/><line x1="12" y1="11" x2="12" y2="16.5"/><circle cx="12" cy="7.5" r="0.8" fill="currentColor"/>`),
    panelLeft: wrap(`<rect x="3" y="4" width="18" height="16" rx="1.5"/><line x1="9" y1="4" x2="9" y2="20"/>`),
    panelRight: wrap(`<rect x="3" y="4" width="18" height="16" rx="1.5"/><line x1="15" y1="4" x2="15" y2="20"/>`),
    split: wrap(`<rect x="3" y="4" width="18" height="16" rx="1.5"/><line x1="12" y1="4" x2="12" y2="20"/>`),
    pipeline: wrap(`<circle cx="5.5" cy="12" r="2.5"/><circle cx="12" cy="12" r="2.5"/><circle cx="18.5" cy="12" r="2.5"/><path d="M8 12h1.5M14.5 12H16"/>`),
    tools: wrap(`<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4l-5.8 5.8a1.5 1.5 0 0 0 2.1 2.1l5.8-5.8a4 4 0 0 0 5.4-5.4l-2.3 2.3-2.1-2.1 2.3-2.3z"/>`),
    inspector: wrap(`<line x1="4" y1="7" x2="20" y2="7"/><circle cx="9" cy="7" r="2" fill="#F7EEDB"/><line x1="4" y1="12" x2="20" y2="12"/><circle cx="15" cy="12" r="2" fill="#F7EEDB"/><line x1="4" y1="17" x2="20" y2="17"/><circle cx="10" cy="17" r="2" fill="#F7EEDB"/>`),
    rotateCw: wrap(`<path d="M20 12a8 8 0 1 1-2.3-5.7"/><polyline points="20 3.5 20 8.5 15 8.5"/>`),
    rotateCcw: wrap(`<path d="M4 12a8 8 0 1 0 2.3-5.7"/><polyline points="4 3.5 4 8.5 9 8.5"/>`),
    plus: wrap(`<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>`),
    minus: wrap(`<line x1="5" y1="12" x2="19" y2="12"/>`),
    trash: wrap(`<polyline points="4 7 20 7"/><path d="M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/>`),
    copy: wrap(`<rect x="8" y="8" width="12" height="12" rx="1.5"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>`),
    history: wrap(`<path d="M4 12a8 8 0 1 0 2.3-5.7L4 8.5"/><polyline points="4 4 4 8.5 8.5 8.5"/><polyline points="12 7.5 12 12 15 14"/>`),
    check: wrap(`<polyline points="4.5 12.5 9.5 17.5 19.5 6.5"/>`),
    warn: wrap(`<path d="M12 3.5L21 19.5H3L12 3.5z" fill="#D9A03C" fill-opacity="0.35"/><line x1="12" y1="9.5" x2="12" y2="14"/><circle cx="12" cy="17" r="0.8" fill="currentColor"/>`),
    keyboard: wrap(`<rect x="2.5" y="5.5" width="19" height="13" rx="1.5"/><path d="M6 9.5h1M10 9.5h1M14 9.5h1M18 9.5h0.5M6 13h1M10 13h4M17 13h1M8 16h8"/>`),
    singlePage: wrap(`<rect x="6" y="3.5" width="12" height="17" rx="1.5"/>`),
    scrollPages: wrap(`<rect x="6" y="2.5" width="12" height="8.5" rx="1"/><rect x="6" y="13" width="12" height="8.5" rx="1"/>`),
    facingPages: wrap(`<rect x="2.5" y="4.5" width="8.5" height="15" rx="1"/><rect x="13" y="4.5" width="8.5" height="15" rx="1"/>`),
    paperclip: wrap(`<path d="M21 11.5l-8.5 8.5a5 5 0 0 1-7.1-7.1l9.2-9.2a3.3 3.3 0 0 1 4.7 4.7l-9.2 9.2a1.7 1.7 0 0 1-2.4-2.4l8.5-8.5"/>`),
    extract: wrap(`<path d="M14 4h6v6M10 14L20 4"/><path d="M18 13v6.5H4.5V6H11"/>`),
    merge: wrap(`<path d="M6 4v6a4 4 0 0 0 4 4h8"/><path d="M6 20v-6"/><polyline points="15 10 19 14 15 18"/>`),
    compare: wrap(`<rect x="3" y="4.5" width="7.5" height="15" rx="1"/><rect x="13.5" y="4.5" width="7.5" height="15" rx="1"/><path d="M10.5 12h3"/>`),
    saveProject: wrap(`<path d="M4.5 4h12l3 3v13a1 1 0 0 1-1 1h-14a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" fill="currentColor" fill-opacity="0.14"/><path d="M8 4v5h7V4"/><rect x="7.5" y="13" width="9" height="7" rx="0.5"/>`),
    loadProject: wrap(`<path d="M3 7a1.5 1.5 0 0 1 1.5-1.5h5l2 2h8A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5V7z" fill="#D9A03C" fill-opacity="0.3"/><path d="M12 16v-5M9.5 13.5L12 11l2.5 2.5"/>`),
  };

  return icons[name] || icons.info;
}

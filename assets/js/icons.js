/* The app's icons: flat SVG, drawn in currentColor so they follow the theme. Nothing in the UI uses Unicode symbols as icons
 * (Android and iOS draw many of them as colour emoji). Markup: <span class="ic" data-icon="play"></span>, filled in at load;
 * from code: Icons.svg(name) / Icons.html(name). Sizes come from CSS (.ic svg). */
(function (root) {
  'use strict';
  const solid = 'fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"';      // transport shapes
  const line = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
  const bar = (x) => '<rect x="' + x + '" y="5" width="2.5" height="14" rx="1"/>';
  const I = {
    // transport
    first: [solid, bar(3) + '<path d="M15 5.5v13L7 12zM22 5.5v13l-8-6.5z"/>'],
    prevM: [solid, bar(4) + '<path d="M20 5.5v13L8 12z"/>'],
    prevB: [solid, '<path d="M18 5.5v13L6 12z"/>'],
    play: [solid, '<path d="M7 5v14l12-7z"/>'],
    pause: [solid, '<rect x="6.5" y="5" width="3.5" height="14" rx="1"/><rect x="14" y="5" width="3.5" height="14" rx="1"/>'],
    nextB: [solid, '<path d="M6 5.5v13l12-6.5z"/>'],
    nextM: [solid, '<path d="M4 5.5v13l12-6.5z"/>' + bar(17.5)],
    minus: [line, '<path d="M6 12h12"/>'],
    plus: [line, '<path d="M12 6v12M6 12h12"/>'],
    // chrome
    settings: [line, '<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/>'],
    fullscreen: [line, '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>'],
    'fullscreen-exit': [line, '<path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/>'],
    menu: [line, '<path d="M4 7h16M4 12h16M4 17h16"/>'],
    close: [line, '<path d="M6 6l12 12M18 6L6 18"/>'],
    'chev-d': [line, '<path d="M6 9l6 6 6-6"/>'],
    'chev-r': [line, '<path d="M9 6l6 6-6 6"/>'],
    'chev-l': [line, '<path d="M15 6l-6 6 6 6"/>'],
    keys: [line, '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M7.5 12v6M12 12v6M16.5 12v6"/>'],
    // sound and visibility
    'spk-on': ['', '<path fill="currentColor" d="M3 9v6h4l5 4V5L7 9H3z"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>'],
    'spk-off': ['', '<path fill="currentColor" d="M3 9v6h4l5 4V5L7 9H3z"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M16 9.5l5 5M21 9.5l-5 5"/>'],
    eye: ['', '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3" fill="currentColor"/>'],
    'eye-off': ['', '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M4 20L20 4"/>'],
  };
  const svg = (name) => { const i = I[name]; if (!i) throw new Error('unknown icon: ' + name); return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" ' + i[0] + '>' + i[1] + '</svg>'; };
  const html = (name) => '<span class="ic">' + svg(name) + '</span>';
  const set = (el, name) => { el.innerHTML = svg(name); };
  const hydrate = (scope) => (scope || document).querySelectorAll('[data-icon]').forEach((el) => set(el, el.dataset.icon));
  root.Icons = { svg, html, set, hydrate, names: Object.keys(I) };
  hydrate();
})(window);

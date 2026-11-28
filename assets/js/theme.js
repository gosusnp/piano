/* Colours the canvas code needs, read from the CSS custom properties in style.css (the single source of truth). */
(function (root) {
  'use strict';
  const cs = getComputedStyle(document.documentElement);
  const v = (name) => cs.getPropertyValue(name).trim();
  root.Theme = {
    v,
    tracks: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => v('--track-' + i)),
    ok: v('--ok'), bad: v('--bad'), warn: v('--warn'), playhead: v('--playhead'),
    bg: v('--bg'), timelineBg: v('--timeline-bg'),
    keyWhite: v('--key-white'), keyBlack: v('--key-black'), keyEdge: v('--key-edge'), keyLabel: v('--key-label'),
  };
})(window);

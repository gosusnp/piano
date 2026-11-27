/* Builds a small demo .mid in memory (Ode to Joy, 2 hands, tempo changes) so the app works with no file. */
(function (root) {
  'use strict';
  const PPQ = 480;
  const vlq = (n) => { const o = [n & 127]; while ((n >>= 7) > 0) o.unshift((n & 127) | 128); return o; };
  const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const u16 = (n) => [(n >> 8) & 255, n & 255];
  const str = (s) => [...s].map((c) => c.charCodeAt(0));

  function track(events) {
    events.sort((a, b) => a.tick - b.tick || a.ord - b.ord);
    const out = []; let last = 0;
    for (const e of events) { out.push(...vlq(e.tick - last), ...e.bytes); last = e.tick; }
    out.push(0, 0xff, 0x2f, 0);
    return [...str('MTrk'), ...u32(out.length), ...out];
  }
  const meta = (tick, type, data) => ({ tick, ord: -1, bytes: [0xff, type, ...vlq(data.length), ...data] });
  const tempo = (tick, bpm) => { const us = Math.round(60e6 / bpm); return meta(tick, 0x51, [(us >> 16) & 255, (us >> 8) & 255, us & 255]); };

  function build() {
    const melody = [
      [[64, 1], [64, 1], [65, 1], [67, 1]], [[67, 1], [65, 1], [64, 1], [62, 1]],
      [[60, 1], [60, 1], [62, 1], [64, 1]], [[64, 1.5], [62, 0.5], [62, 2]],
      [[64, 1], [64, 1], [65, 1], [67, 1]], [[67, 1], [65, 1], [64, 1], [62, 1]],
      [[60, 1], [60, 1], [62, 1], [64, 1]], [[62, 1.5], [60, 0.5], [60, 2]],
      [[62, 1], [62, 1], [64, 1], [60, 1]], [[62, 1], [64, 0.5], [65, 0.5], [64, 1], [60, 1]],
      [[62, 1], [64, 0.5], [65, 0.5], [64, 1], [62, 1]], [[60, 1], [62, 1], [55, 2]],
    ];
    const roots = [48, 48, 48, 43, 48, 48, 43, 48, 43, 43, 48, 43];

    const cond = [meta(0, 0x03, str('Conductor')), meta(0, 0x58, [4, 2, 24, 8]), meta(0, 0x59, [0, 0]), tempo(0, 100), tempo(8 * 4 * PPQ, 116), tempo(11 * 4 * PPQ, 80)];
    const rh = [meta(0, 0x03, str('Right hand')), { tick: 0, ord: 0, bytes: [0xc0, 0] }];
    const lh = [meta(0, 0x03, str('Left hand')), { tick: 0, ord: 0, bytes: [0xc1, 0] }];

    melody.forEach((bar, bi) => {
      let t = bi * 4 * PPQ;
      for (const [note, q] of bar) {
        const len = q * PPQ;
        rh.push({ tick: t, ord: 1, bytes: [0x90, note, 84] });
        rh.push({ tick: t + Math.round(len * 0.92), ord: 0, bytes: [0x80, note, 0] });
        t += len;
      }
      const r = roots[bi], base = bi * 4 * PPQ;
      [[r, 0], [r + 7, 2]].forEach(([n, beat]) => {
        lh.push({ tick: base + beat * PPQ, ord: 1, bytes: [0x91, n, 64] });
        lh.push({ tick: base + (beat + 2) * PPQ - 20, ord: 0, bytes: [0x81, n, 0] });
      });
    });
    // final chord
    for (const n of [48, 52, 55]) {
      lh.push({ tick: 11 * 4 * PPQ + 2 * PPQ, ord: 1, bytes: [0x91, n, 70] });
      lh.push({ tick: 12 * 4 * PPQ, ord: 0, bytes: [0x81, n, 0] });
    }

    const body = [...track(cond), ...track(rh), ...track(lh)];
    return new Uint8Array([...str('MThd'), ...u32(6), ...u16(1), ...u16(3), ...u16(PPQ), ...body]);
  }

  const api = { buildDemoMidi: build };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Demo = api;
})(typeof window !== 'undefined' ? window : globalThis);

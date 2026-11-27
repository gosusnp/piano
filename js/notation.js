/* MIDI → engraver-ready score data (no rendering here, so it can be tested without a browser).
 *   - key: from the file's key-signature event, otherwise detected (Krumhansl-Schmuckler)
 *   - hands: split at middle C (>= 60 → treble, else bass)
 *   - quantize to a grid (default 16th), split notes at bar lines (ties), assign voices, fill gaps with rests
 * Limits (v1): no tuplets/triplets, one key for the whole piece, at most 3 voices per staff. */
(function (root) {
  'use strict';

  const SF_NAMES = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#']; // index = sharps/flats + 7
  const MAJOR_SF = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5];                                            // major tonic pitch class → sharps/flats
  const SHARPS = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'];
  const FLATS = ['c', 'db', 'd', 'eb', 'e', 'f', 'gb', 'g', 'ab', 'a', 'bb', 'b'];
  const KR_MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const KR_MIN = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  // [units (1 = 32nd note), VexFlow duration, dots]
  const DURS = [[32, 'w', 0], [24, 'h', 1], [16, 'h', 0], [12, 'q', 1], [8, 'q', 0], [6, '8', 1], [4, '8', 0], [3, '16', 1], [2, '16', 0], [1, '32', 0]];
  const BEAT_U = 8;                                                                                      // a quarter note, in 32nd units
  const MAX_VOICES = 3;

  function corr(a, b) {
    const n = a.length; let ma = 0, mb = 0; for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; } ma /= n; mb /= n;
    let num = 0, da = 0, db = 0; for (let i = 0; i < n; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
    return da && db ? num / Math.sqrt(da * db) : 0;
  }

  function detectKey(song, show) {
    const prof = new Array(12).fill(0);
    for (const n of song.notes) if (show[n.track] && !song.tracks[n.track].drums) prof[n.midi % 12] += Math.max(0.05, n.end - n.time);
    let best = null;
    for (let t = 0; t < 12; t++) for (const minor of [false, true]) {
      const ref = minor ? KR_MIN : KR_MAJ;
      const r = corr(prof, prof.map((_, i) => ref[(i - t + 12) % 12]));
      if (!best || r > best.r) best = { t, minor, r };
    }
    return { sf: MAJOR_SF[best.minor ? (best.t + 3) % 12 : best.t], minor: best.minor };
  }

  function keyInfo(song, show) {
    const ks = song.keySigs && song.keySigs[0];
    const k = ks ? { sf: ks.sf, minor: ks.minor, source: 'file' } : { ...detectKey(song, show), source: 'detected' };
    k.sf = Math.max(-7, Math.min(7, k.sf));
    k.name = SF_NAMES[k.sf + 7];            // the major key with the same signature, which is what VexFlow wants
    return k;
  }

  /** VexFlow key string for a MIDI note, spelled to suit the key ("f#/4", "bb/3"). */
  const spell = (midi, sf) => (sf < 0 ? FLATS : SHARPS)[midi % 12] + '/' + (Math.floor(midi / 12) - 1);

  /** Split a span into standard note values that never cross a beat unless they start on one. */
  function splitSpan(startU, lenU) {
    const out = []; let pos = startU, rem = lenU;
    while (rem > 0) {
      const d = DURS.find(([u]) => u <= rem && (u > BEAT_U ? pos % BEAT_U === 0 : (pos % BEAT_U) + u <= BEAT_U)) || DURS[DURS.length - 1];
      out.push({ u: d[0], dur: d[1], dots: d[2], sU: pos }); pos += d[0]; rem -= d[0];
    }
    return out;
  }

  /** One measure of one staff: chord grouping → voices → items (notes / rests / ghosts). */
  function buildStaff(evs, U) {
    if (!evs.length) return { voices: [[{ kind: 'rest', dur: 'w', dots: 0, sU: 0, center: true }]] };

    const groups = new Map();
    for (const e of evs) {
      const k = e.sU + '-' + e.eU;
      if (!groups.has(k)) groups.set(k, { sU: e.sU, eU: e.eU, midis: [], tieIn: new Set(), tieOut: new Set() });
      const g = groups.get(k);
      if (!g.midis.includes(e.midi)) g.midis.push(e.midi);
      if (e.tieIn) g.tieIn.add(e.midi);
      if (e.tieOut) g.tieOut.add(e.midi);
    }
    const list = [...groups.values()].sort((a, b) => a.sU - b.sU || b.eU - a.eU);
    list.forEach((g) => g.midis.sort((a, b) => a - b));

    // voices = greedy interval colouring (overlapping notes go to different voices)
    const voices = [];
    for (const g of list) {
      let v = voices.find((x) => x.end <= g.sU);
      if (!v && voices.length < MAX_VOICES) { v = { end: 0, groups: [] }; voices.push(v); }
      if (!v) continue;                                   // more simultaneous lines than we can show: drop
      v.groups.push(g); v.end = g.eU;
    }
    // highest voice first (stems up), lower voices below
    voices.sort((a, b) => avg(b) - avg(a));
    function avg(v) { let s = 0, c = 0; for (const g of v.groups) for (const m of g.midis) { s += m; c++; } return c ? s / c : 0; }

    // legato snapping: a gap of one 16th or less after a note (up to the next note or the bar line) is played articulation, not a rest
    const SNAP_U = 2;
    for (const v of voices) v.groups.forEach((g, i) => {
      const nextStart = i + 1 < v.groups.length ? v.groups[i + 1].sU : U;
      if (nextStart > g.eU && nextStart - g.eU <= SNAP_U) g.eU = nextStart;
    });

    return {
      voices: voices.map((v, vi) => {
        const items = []; let cur = 0;
        const gap = (to) => { for (const r of splitSpan(cur, to - cur)) items.push({ kind: vi === 0 ? 'rest' : 'ghost', dur: r.dur, dots: r.dots, sU: r.sU }); };
        for (const g of v.groups) {
          if (g.sU > cur) gap(g.sU);
          const pieces = splitSpan(g.sU, g.eU - g.sU);
          pieces.forEach((p, i) => items.push({
            kind: 'note', dur: p.dur, dots: p.dots, sU: p.sU, midis: g.midis,
            tieIn: i === 0 ? [...g.tieIn] : [],
            tieNext: i < pieces.length - 1 ? g.midis.slice() : [...g.tieOut],   // pieces of one note are tied; the last piece ties into the next bar if it continues
            lastPiece: i === pieces.length - 1,
          }));
          cur = g.eU;
        }
        if (cur < U) gap(U);
        return items;
      }),
    };
  }

  function buildScore(song, show, opts = {}) {
    const ppq = song.ppq, u = ppq / 8, g = (opts.gridU || 2) * u;     // grid: 16th note by default
    const key = keyInfo(song, show);
    const meas = song.measures;
    const out = meas.map((m, i) => ({ idx: i, n: m.n, tick: m.tick, len: m.len, num: m.num, den: m.den, U: Math.max(1, Math.round(m.len / u)), ev: { treble: [], bass: [] } }));
    const mt = meas.map((m) => m.tick);
    const measureAt = (tick) => { let lo = 0, hi = mt.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (mt[mid] <= tick + 1e-6) lo = mid + 1; else hi = mid; } return Math.max(0, lo - 1); };

    for (const n of song.notes) {
      if (!show[n.track] || song.tracks[n.track].drums) continue;
      const staff = n.midi >= 60 ? 'treble' : 'bass';                  // middle C and above → right hand
      const qs = Math.round(n.tick / g) * g; let qe = Math.round(n.endTick / g) * g; if (qe <= qs) qe = qs + g;
      for (let mi = measureAt(qs); mi < meas.length; mi++) {
        const m0 = meas[mi].tick, m1 = m0 + meas[mi].len; if (m0 >= qe) break;
        const s = Math.max(qs, m0), e = Math.min(qe, m1); if (e <= s) continue;
        const sU = Math.round((s - m0) / u), eU = Math.min(out[mi].U, Math.round((e - m0) / u));
        if (eU <= sU) continue;
        out[mi].ev[staff].push({ sU, eU, midi: n.midi, tieIn: s > qs, tieOut: e < qe });
      }
    }
    const measures = out.map((m) => ({ idx: m.idx, n: m.n, tick: m.tick, len: m.len, num: m.num, den: m.den, U: m.U,
      staves: { treble: buildStaff(m.ev.treble, m.U), bass: buildStaff(m.ev.bass, m.U) } }));
    return { key, ppq, unit: u, measures };
  }

  const api = { buildScore, keyInfo, detectKey, spell, splitSpan, SF_NAMES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Notation = api;
})(typeof window !== 'undefined' ? window : globalThis);

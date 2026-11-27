/* Standard MIDI File parser (formats 0/1/2, running status, tempo map, time sigs).
 * Output times are in seconds; ticks are kept for measure/beat math. */
(function (root) {
  'use strict';

  const lb = (arr, v, get) => {
    let lo = 0, hi = arr.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (get(arr[m]) < v) lo = m + 1; else hi = m; }
    return lo;
  };

  function parse(input) {
    const u = input instanceof Uint8Array ? input : new Uint8Array(input);
    let p = 0;

    // tolerate RIFF/RMID wrappers or junk before the header
    let start = -1;
    for (let i = 0; i + 4 <= Math.min(u.length, 4096); i++) {
      if (u[i] === 0x4d && u[i + 1] === 0x54 && u[i + 2] === 0x68 && u[i + 3] === 0x64) { start = i; break; }
    }
    if (start < 0) throw new Error('Not a MIDI file (no MThd header found).');

    const u32 = () => { const v = ((u[p] << 24) | (u[p + 1] << 16) | (u[p + 2] << 8) | u[p + 3]) >>> 0; p += 4; return v; };
    const u16 = () => { const v = (u[p] << 8) | u[p + 1]; p += 2; return v; };
    const tag = () => String.fromCharCode(u[p], u[p + 1], u[p + 2], u[p + 3]);

    p = start + 4;
    const hlen = u32();
    const format = u16();
    const ntrk = u16();
    const division = u16();
    p = start + 8 + Math.max(6, hlen);

    let ppq = division, smpte = false;
    if (division & 0x8000) {            // SMPTE time division: fixed ticks/second, tempo events ignored
      const fps = 256 - (division >> 8), tpf = division & 0xff;
      ppq = (fps * tpf) / 2;            // with the default 500000us tempo => 1/(fps*tpf) s per tick
      smpte = true;
    }
    if (!ppq) throw new Error('Invalid MIDI time division.');

    const tempoEv = [], tsEv = [], keyEv = [];
    const groups = [];                  // {name, ch, notes[], program}
    let maxTick = 0, found = 0;

    while (found < ntrk && p + 8 <= u.length) {
      const id = tag(); p += 4;
      const len = u32();
      const end = Math.min(p + len, u.length);
      if (id !== 'MTrk') { p = end; continue; }
      found++;

      let tick = 0, status = 0, trackName = '';
      const open = new Map();
      const notes = [];
      const program = new Array(16).fill(null);

      while (p < end) {
        let b, dv = 0;
        do { b = u[p++]; dv = dv * 128 + (b & 127); } while ((b & 128) && p < end);
        tick += dv;
        if (p >= end) break;

        const s = u[p];
        if (s & 0x80) { status = s; p++; } else if (!status) break; // data byte with no running status

        if (status === 0xff) {
          const type = u[p++];
          let l = 0, c;
          do { c = u[p++]; l = l * 128 + (c & 127); } while ((c & 128) && p < end);
          if (type === 0x51 && l === 3) tempoEv.push({ tick, us: (u[p] << 16) | (u[p + 1] << 8) | u[p + 2] });
          else if (type === 0x58 && l >= 2) tsEv.push({ tick, num: u[p], den: Math.pow(2, u[p + 1]) });
          else if (type === 0x59 && l >= 2) keyEv.push({ tick, sf: (u[p] << 24) >> 24, minor: u[p + 1] === 1 });
          else if (type === 0x03 && !trackName) trackName = latin1(u, p, l).trim();
          p += l;
          if (type === 0x2f) break;
        } else if (status === 0xf0 || status === 0xf7) {
          let l = 0, c;
          do { c = u[p++]; l = l * 128 + (c & 127); } while ((c & 128) && p < end);
          p += l; status = 0;
        } else if (status >= 0xf0) {
          p += status === 0xf2 ? 2 : (status === 0xf1 || status === 0xf3) ? 1 : 0; status = 0;
        } else {
          const hi = status & 0xf0, ch = status & 0x0f;
          const n = (hi === 0xc0 || hi === 0xd0) ? 1 : 2;
          const d1 = u[p], d2 = n === 2 ? u[p + 1] : 0;
          p += n;
          const key = ch * 128 + d1;
          if (hi === 0x90 && d2 > 0) {
            let q = open.get(key); if (!q) open.set(key, q = []);
            q.push({ midi: d1, tick, vel: d2 / 127, ch });
          } else if (hi === 0x80 || hi === 0x90) {
            const q = open.get(key);
            if (q && q.length) { const o = q.shift(); o.endTick = tick; notes.push(o); }
          } else if (hi === 0xc0 && program[ch] === null) program[ch] = d1;
        }
      }
      p = end;
      // close hanging notes at end of track
      for (const q of open.values()) for (const o of q) { o.endTick = tick; notes.push(o); }
      maxTick = Math.max(maxTick, tick);

      const byCh = new Map();
      for (const n of notes) { if (!byCh.has(n.ch)) byCh.set(n.ch, []); byCh.get(n.ch).push(n); }
      for (const [ch, list] of byCh) {
        const multi = byCh.size > 1;
        const base = trackName || 'Track ' + groups.length;
        groups.push({
          name: multi || !trackName ? base + (multi ? ' · ch ' + (ch + 1) : '') : trackName,
          ch, drums: ch === 9, program: program[ch], notes: list
        });
      }
    }
    if (!groups.length) throw new Error('No notes found in this MIDI file.');

    // ---- tempo map ----
    let tempos = smpte ? [] : tempoEv.slice().sort((a, b) => a.tick - b.tick);
    const dedup = [];
    for (const t of tempos) { if (dedup.length && dedup[dedup.length - 1].tick === t.tick) dedup[dedup.length - 1] = t; else dedup.push(t); }
    tempos = dedup;
    if (!tempos.length || tempos[0].tick > 0) tempos.unshift({ tick: 0, us: 500000 });
    for (let i = 0; i < tempos.length; i++) {
      tempos[i].sec = i === 0 ? 0
        : tempos[i - 1].sec + ((tempos[i].tick - tempos[i - 1].tick) * tempos[i - 1].us) / 1e6 / ppq;
      tempos[i].bpm = smpte ? null : 60e6 / tempos[i].us;
    }
    const tickToSec = (tick) => {
      const e = tempos[Math.max(0, lb(tempos, tick + 1, (x) => x.tick) - 1)];
      return e.sec + ((tick - e.tick) * e.us) / 1e6 / ppq;
    };

    // ---- notes ----
    const tracks = [], notes = [];
    let endTick = 0;
    for (const g of groups) {
      const idx = tracks.length;
      for (const n of g.notes) {
        notes.push({
          midi: n.midi, vel: n.vel, track: idx, ch: n.ch,
          time: tickToSec(n.tick), end: tickToSec(Math.max(n.endTick, n.tick + 1)),
          tick: n.tick, endTick: n.endTick
        });
        endTick = Math.max(endTick, n.endTick);
      }
      tracks.push({ index: idx, name: g.name, channel: g.ch, drums: g.drums, program: g.program, noteCount: g.notes.length });
    }
    notes.sort((a, b) => a.time - b.time || a.midi - b.midi);
    let duration = 0, minNote = 127, maxNote = 0, maxDur = 0;
    for (const n of notes) {
      duration = Math.max(duration, n.end); maxDur = Math.max(maxDur, n.end - n.time);
      if (!tracks[n.track].drums) { minNote = Math.min(minNote, n.midi); maxNote = Math.max(maxNote, n.midi); }
    }
    if (minNote > maxNote) { minNote = notes.reduce((a, n) => Math.min(a, n.midi), 127); maxNote = notes.reduce((a, n) => Math.max(a, n.midi), 0); }

    // ---- measures & beats ----
    let tsList = tsEv.slice().sort((a, b) => a.tick - b.tick).filter((t) => t.num > 0 && t.den > 0);
    if (!tsList.length || tsList[0].tick > 0) tsList.unshift({ tick: 0, num: 4, den: 4 });
    const measures = [], beats = [];
    let tick = 0, ti = 0, mn = 1;
    while (measures.length < 20000) {
      while (ti + 1 < tsList.length && tsList[ti + 1].tick <= tick) ti++;
      const { num, den } = tsList[ti];
      const mLen = (ppq * 4 * num) / den;
      const nb = den >= 8 && num % 3 === 0 && num > 3 ? num / 3 : num; // compound meters beat in dotted units
      const bt = mLen / nb;
      const tempo = tempos[Math.max(0, lb(tempos, tick + 1, (x) => x.tick) - 1)];
      const m = { n: mn++, tick, len: mLen, time: tickToSec(tick), num, den, bpm: tempo.bpm, beatStart: beats.length, beatCount: nb };
      for (let b = 0; b < nb; b++) beats.push({ time: tickToSec(tick + b * bt), measure: m.n, beat: b + 1 });
      measures.push(m);
      tick += mLen;
      if (tick >= endTick) break;
    }
    for (let i = 0; i < measures.length; i++) {
      measures[i].end = i + 1 < measures.length ? measures[i + 1].time : tickToSec(tick);
    }

    const keySigs = keyEv.sort((a, b) => a.tick - b.tick);
    return { format, ppq, smpte, tracks, notes, tempos, timeSigs: tsList, keySigs, measures, beats, duration, minNote, maxNote, maxDur };
  }

  function latin1(u, p, l) { let s = ''; for (let i = 0; i < l; i++) s += String.fromCharCode(u[p + i]); return s; }

  const api = { parse };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MidiParser = api;
})(typeof window !== 'undefined' ? window : globalThis);

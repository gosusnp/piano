/* Piano Guide — one clock (S.t, song seconds) drives canvas, timeline, time sheet and audio scheduling. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const COLORS = Theme.tracks, OK = Theme.ok, BAD = Theme.bad, WARN = Theme.warn;
  const SPK_ON = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M3 9v6h4l5 4V5L7 9H3z"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>', SPK_OFF = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M3 9v6h4l5 4V5L7 9H3z"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';
  const EYE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3" fill="currentColor"/></svg>', EYE_OFF = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M4 20L20 4"/></svg>';
  const BLACK = [1, 3, 6, 8, 10];
  const isBlack = (m) => BLACK.includes(m % 12);
  const lb = (arr, v, get) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (get(arr[m]) < v) lo = m + 1; else hi = m; } return lo; };
  const lastLE = (arr, t) => Math.max(0, lb(arr, t + 1e-6, (x) => x.time) - 1);
  const fmt = (t) => { t = Math.max(0, t); const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1); };

  const S = {
    song: null, t: 0, playing: false, speed: 1, lastPerf: 0, cursor: 0,
    viewMode: 'water', splitFrac: 0.46, colTimes: false, colTracks: false, sideCollapsed: false, drawer: false, wake: true, reverb: true, sound: true, look: 4.8, lookBeats: 8, beatSec: 0.6, beatsPerBar: 4, range: 'auto', show: [], snd: [], follow: true,
    act: new Array(128).fill(null), actAge: new Array(128).fill(Infinity), flashOnly: true, curMeasure: -1, curBeat: -1,
    // wait mode + live input
    wait: false, steps: [], stepIdx: 0, waiting: false, done: 0, wrong: 0,
    held: new Set(), hit: new Set(), expect: new Set(), expectNotes: new Set(), pedal: false, sustained: new Set(),
    // key lights (MIDI out) + small-keyboard handling
    lights: false, anyOct: false, kbLow: 48, kbCount: 24, calStep: 0, calLow: 0, solo: null, soloBackup: null, tol: 0.5, presses: [],
  };
  let hadSaved = false;
  try { const saved = JSON.parse(localStorage.getItem('piano.kb') || 'null'); if (saved) { hadSaved = true; Object.assign(S, { kbLow: saved.kbLow, kbCount: saved.kbCount, anyOct: !!saved.anyOct, flashOnly: saved.flashOnly !== false, tol: saved.tol === undefined ? 0.5 : +saved.tol, lookBeats: saved.lookBeats || (saved.lookBars ? Math.round(saved.lookBars * 4) : 8), range: ['auto', 'kb', 'full'].includes(saved.range) ? saved.range : 'auto', viewMode: ['water', 'split', 'sheet'].includes(saved.view) ? saved.view : 'water', splitFrac: Math.min(0.8, Math.max(0.15, +saved.split || 0.46)), colTimes: !!saved.colTimes, colTracks: !!saved.colTracks, sideCollapsed: !!saved.side, wake: saved.wake !== false, reverb: saved.reverb !== false }); } } catch (e) { /* ignore */ }
  const saveKb = () => { try { localStorage.setItem('piano.kb', JSON.stringify({ kbLow: S.kbLow, kbCount: S.kbCount, anyOct: S.anyOct, flashOnly: S.flashOnly, tol: S.tol, lookBeats: S.lookBeats, range: S.range, view: S.viewMode, split: S.splitFrac, colTimes: S.colTimes, colTracks: S.colTracks, side: S.sideCollapsed, wake: S.wake, reverb: S.reverb })); } catch (e) {} };
  const setTgl = (b, on) => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); };   // toggle button state
  const pk = (m) => (S.anyOct ? m % 12 : m);        // key used to match played vs expected notes
  const synth = new Synth();
  const STAT = { loading: 'Loading piano samples…', ready: 'Piano samples ready', error: 'Samples failed — using synth' };
  if ('status' in synth) {
    const showStat = (st) => { $('audiostat').textContent = STAT[st] || ''; };
    synth.onstatus = showStat; showStat(synth.status);
  }
  if (synth.setReverb) synth.setReverb(S.reverb);
  const G = { W: 0, H: 0, dpr: 1, kbH: 120, lo: 21, hi: 108, keys: [] };

  const NARROW = window.matchMedia('(max-width: 860px), (max-height: 520px)');
  let toggleFs = () => {};
  const view = $('view'), water = $('water'), canvas = $('piano'), c = canvas.getContext('2d');
  const tl = $('timeline'), tc = tl.getContext('2d');
  let tlBg = null;

  // ───────────────────────── transport / clock ─────────────────────────
  function sndOn(n) { return S.sound && S.snd[n.track] && !(S.wait && S.show[n.track]); } // in wait mode the player supplies the shown tracks

  /** Re-anchor audio to S.t: silence everything, rewind the schedule cursor, re-trigger notes held across t. */
  function resync() {
    synth.stopAll();
    const s = S.song; if (!s) return;
    S.cursor = lb(s.notes, S.t, (n) => n.time);
    if (!S.playing || !synth.ctx) return;
    for (let i = lb(s.notes, S.t - s.maxDur, (n) => n.time); i < S.cursor; i++) {
      const n = s.notes[i];
      if (n.end > S.t + 0.03 && sndOn(n)) synth.play(n.midi, n.vel, synth.now, (n.end - S.t) / S.speed);
    }
  }

  let lastActive = performance.now();                      // loading the page counts as activity (it is explicit, not an accident of the clock)
  const markActive = () => { lastActive = performance.now(); };

  function seek(t) {
    markActive();
    const s = S.song; if (!s) return;
    S.t = Math.min(Math.max(0, t), s.duration);
    syncStep();
    resync();
    if (S.playing) S.lastPerf = performance.now();
  }

  function play() {
    markActive();
    const s = S.song; if (!s || S.playing) return;
    synth.ensure();
    if (S.t >= s.duration - 0.01) S.t = 0;
    S.playing = true; S.lastPerf = performance.now();
    resync();
    syncTransport();
  }
  function pause() {
    if (!S.playing) return;
    S.playing = false; synth.stopAll();
    syncTransport();
  }
  const toggle = () => (S.playing ? pause() : play());
  // Play and Wait are exclusive modes of the same transport: each starts the song in its mode. Pressing Play while playing pauses; pressing Wait while in wait mode leaves it, stopped.
  function syncTransport() {
    $('play').innerHTML = S.playing && !S.wait ? '⏸<span class="lbl-sm"> Pause</span>' : '▶<span class="lbl-sm"> Play</span>';
    $('wait').classList.toggle('on', S.wait);
  }
  const pressPlay = () => { if (S.playing && !S.wait) return pause(); if (S.wait) setWait(false); play(); };
  const pressWait = () => { if (S.wait) { pause(); setWait(false); } else { setWait(true); play(); } };   // on: start in wait mode · off: back to plain Play, stopped

  function setSpeed(v) {
    S.speed = Math.min(2, Math.max(0.25, Math.round(v * 20) / 20));
    $('speed').value = S.speed;
    const sel = $('speedSel'), pct = Math.round(S.speed * 100), preset = [...sel.options].find((o) => o.value !== '' && Math.round(+o.value * 100) === pct);
    if (preset) sel.value = preset.value;
    else { const c = $('speedCustom'); c.textContent = pct + '%'; c.value = String(S.speed); c.hidden = false; sel.value = c.value; }   // slider between presets
    if (S.playing) { S.lastPerf = performance.now(); resync(); }
  }

  function stepBeat(dir) {
    const s = S.song; if (!s) return;
    if (dir > 0) { const i = lb(s.beats, S.t + 0.001, (b) => b.time); seek(i < s.beats.length ? s.beats[i].time : s.duration); }
    else { const i = lb(s.beats, S.t - 0.03, (b) => b.time) - 1; seek(i >= 0 ? s.beats[i].time : 0); }
  }
  function stepMeasure(dir) {
    const s = S.song; if (!s) return;
    if (dir > 0) { const i = lb(s.measures, S.t + 0.001, (m) => m.time); seek(i < s.measures.length ? s.measures[i].time : s.duration); }
    else { const i = lb(s.measures, S.t - 0.3, (m) => m.time) - 1; seek(i >= 0 ? s.measures[i].time : 0); }
  }

  /** Advance the clock and schedule audio. Idempotent: called from rAF and a 25ms timer. */
  function update() {
    const s = S.song; if (!s || !S.playing) return;
    const now = performance.now();
    const dt = (now - S.lastPerf) / 1000;
    S.lastPerf = now;
    if (S.waiting) return;                                   // clock frozen until the player hits the notes
    let nt = S.t + dt * S.speed;
    let st = S.wait ? S.steps[S.stepIdx] : null;
    while (st && nt >= st.time) {
      S.t = st.time; startWait(st);
      if (S.waiting) return;                                  // clock freezes until the player completes the step
      st = S.steps[S.stepIdx];                                // played early: pass straight through to the next step
    }
    S.t = nt;
    if (S.t >= s.duration) { S.t = s.duration; pause(); return; }
    if (!synth.ctx || !S.sound) { while (S.cursor < s.notes.length && s.notes[S.cursor].time < S.t) S.cursor++; return; }
    let horizon = S.t + 0.3 * S.speed;
    if (st) horizon = Math.min(horizon, st.time);            // never schedule audio past a gate
    while (S.cursor < s.notes.length) {
      const n = s.notes[S.cursor];
      if (n.time >= horizon) break;
      S.cursor++;
      if (n.time < S.t - 0.1 || !sndOn(n)) continue;         // stale (tab stalled) or muted
      synth.play(n.midi, n.vel, synth.now + Math.max(0, (n.time - S.t) / S.speed), Math.max(0.05, (n.end - n.time) / S.speed));
    }
  }

  // ───────────────────────── wait mode ─────────────────────────
  /** Steps = groups of shown-track notes starting within 40ms of each other (wait mode follows what is shown). */
  function buildSteps() {
    const s = S.song; S.steps = []; if (!s) return;
    let g = null;
    for (const n of s.notes) {
      if (!S.show[n.track]) continue;
      if (!g || n.time - g.time > 0.04) { g = { time: n.time, tick: n.tick, notes: [] }; S.steps.push(g); }
      if (!g.notes.some((x) => x.midi === n.midi)) g.notes.push({ midi: n.midi, track: n.track });
    }
  }
  function syncStep() {
    S.stepIdx = lb(S.steps, S.t - 1e-6, (x) => x.time);
    S.waiting = false; S.hit.clear(); S.expect = new Set(); S.expectNotes = new Set(); S.presses = [];
  }
  function startWait(st) {
    S.waiting = true; S.hit.clear();
    S.expect = new Set(st.notes.map((n) => pk(n.midi))); S.expectNotes = new Set(st.notes.map((n) => n.midi));
    // Early-press credit: notes played up to S.tol song-seconds before the clock reached this step count toward it
    // (each press is used once, so a repeated note still needs its own press). Covers rushing, chords and sweeps across the freeze.
    if (S.tol > 0) for (const p of S.presses) {
      const k = pk(p.m);
      if (!p.used && S.expect.has(k) && !S.hit.has(k) && st.time - p.Tp <= S.tol) { S.hit.add(k); p.used = true; }
    }
    S.presses = S.presses.filter((p) => !p.used && S.t - p.Tp < 2);               // drop used / stale presses
    checkWait();                                                                  // fully played already → passes without stopping
  }
  function checkWait() {
    if (!S.waiting) return;
    const st = S.steps[S.stepIdx];
    if (st && !st.notes.every((n) => S.hit.has(pk(n.midi)))) return;
    S.waiting = false; S.expect = new Set(); S.expectNotes = new Set(); S.stepIdx++; S.done++;
    S.lastPerf = performance.now();
  }
  function setWait(on) {
    S.wait = on; syncTransport(); S.done = 0; S.wrong = 0;
    if (S.song) { syncStep(); resync(); }
    if (on && !midiReady) toast('Wait mode: connect a MIDI controller (🎹) or click the on-screen keys.');
  }

  // ───────────────────────── live input (MIDI controller / mouse) ─────────────────────────
  function noteOn(m, vel) {
    markActive();
    S.held.add(m); S.sustained.delete(m);
    if (S.sound) { synth.ensure(); synth.live(m, vel, true); }
    if (S.waiting) { const k = pk(m); if (S.expect.has(k)) S.hit.add(k); else S.wrong++; checkWait(); }
    else if (S.wait && S.song && S.playing && S.tol > 0) S.presses.push({ m, Tp: S.t, used: false });   // early press: remembered for the next step
  }
  function noteOff(m) {
    S.held.delete(m);
    if (S.pedal) S.sustained.add(m); else synth.live(m, 0, false);
  }
  /** Safety net: forget every held key (window blur, all-notes-off, device change) so nothing can stay red/green. */
  function releaseAllHeld() { for (const m of [...S.held]) noteOff(m); S.held.clear(); S.sustained.clear(); }
  function pedal(down) {
    S.pedal = down;
    if (!down) { for (const m of S.sustained) if (!S.held.has(m)) synth.live(m, 0, false); S.sustained.clear(); }
  }

  let midiAccess = null, midiReady = false, midiOut = null;
  async function connectMidi() {
    if (!navigator.requestMIDIAccess) { $('midistat').textContent = 'Web MIDI unsupported — use Chrome or Edge'; return; }
    try { midiAccess = await navigator.requestMIDIAccess(); } catch (e) { $('midistat').textContent = 'MIDI access denied'; return; }
    midiAccess.onstatechange = refreshMidi; refreshMidi();
  }
  function refreshMidi() {
    const sel = $('midiin'), prev = sel.value; let n = 0;
    sel.innerHTML = '<option value="all">All inputs</option>';
    for (const inp of midiAccess.inputs.values()) {
      if (inp.state === 'disconnected') continue;
      n++; inp.onmidimessage = onMidi;
      sel.append(Object.assign(document.createElement('option'), { value: inp.id, textContent: inp.name }));
    }
    if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
    sel.hidden = !n; midiReady = n > 0;
    $('midistat').textContent = n ? 'MIDI connected' : 'No MIDI input found';

    // outputs → key lights (LUMI / ROLI lights up the key for every note-on it receives)
    const out = $('midiout'), prevOut = out.value; const outs = [...midiAccess.outputs.values()].filter((o) => o.state !== 'disconnected');
    out.innerHTML = '<option value="">No light output</option>';
    for (const o of outs) out.append(Object.assign(document.createElement('option'), { value: o.id, textContent: o.name }));
    $('lightctl').hidden = !outs.length;
    let pick = outs.find((o) => o.id === prevOut) || outs.find((o) => /lumi|roli/i.test(o.name));
    if (pick && !prevOut && /lumi|roli/i.test(pick.name)) { S.lights = true; if (!hadSaved) { S.anyOct = true; toast('LUMI detected — key lights on. Press “Calibrate”, then your lowest and highest keys.'); } }
    out.value = pick ? pick.id : ''; setOut(pick ? pick.id : ''); layout();
    refreshLow(); setTgl($('anyoct'), S.anyOct); $('flash').classList.toggle('on', S.flashOnly); $('lights').classList.toggle('on', S.lights);
  }
  function onMidi(e) {
    const sel = $('midiin').value;
    if (sel !== 'all' && e.target.id !== sel) return;
    const [st, d1, d2] = e.data, k = st & 0xf0;
    if (k === 0xf0) return;            // system messages (active sensing, clock…): many keyboards stream these forever, never user activity
    const isOn = k === 0x90 && d2 > 0, isOff = k === 0x80 || (k === 0x90 && d2 === 0);
    // markActive() (keeps the screen awake) runs only once a message is known to be real: not an echo of our key lights, not a stray
    if (isOn) {
      // the keyboard may echo our light note-ons back at velocity 100 within a few ms: ignore only those
      const dt = performance.now() - (echo.get(d1) ?? -1e9);
      if (d2 === 100 && dt > -5 && dt < 60) return;
      markActive();
      if (S.calStep) { calibrateKey(d1); return; }                            // calibration consumes the key press
      noteOn(d1, d2 / 127);
    } else if (isOff) {
      if (!S.held.has(d1)) return;                                            // stray or echoed note-off: never a real release
      markActive();
      if (lit.has(d1)) { sendLight(d1, false); sendLight(d1, true); }         // releasing a key extinguishes it: relight
      noteOff(d1);                                                            // a real release is ALWAYS processed
    } else {                                                                  // pedal, knobs, pitch bend…
      markActive();
      if (k === 0xb0 && d1 === 64) pedal(d2 >= 64);
      else if (k === 0xb0 && (d1 === 123 || d1 === 120)) releaseAllHeld();    // all notes off / all sound off
    }
  }

  // ───────────────────────── key lights (MIDI out) ─────────────────────────
  function refreshLow() { $('lowout').textContent = 'Range ' + noteName(S.kbLow) + '–' + noteName(S.kbLow + S.kbCount - 1) + ' · ' + S.kbCount + ' keys'; }
  /** Calibration: press the lowest key, then the highest. Lights always use exactly these key pitches. */
  function calibrateKey(d) {
    if (S.calStep === 1) { S.calLow = d; S.calStep = 2; $('calib').textContent = 'Press highest key…'; toast('Lowest key: ' + noteName(d) + '. Now press the highest key.'); return; }
    const lo = Math.min(S.calLow, d), hi = Math.max(S.calLow, d);
    S.calStep = 0; $('calib').textContent = 'Calibrate';
    if (hi - lo < 11) { toast('That range is under an octave — try again: press the lowest, then the highest key.'); return; }
    lightsOff(); S.kbLow = lo; S.kbCount = hi - lo + 1; saveKb(); refreshLow(); layout();
    toast('Keyboard range set: ' + noteName(lo) + '–' + noteName(hi) + ' (' + S.kbCount + ' keys).');
  }
  const NN = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const noteName = (m) => NN[m % 12] + (Math.floor(m / 12) - 1);
  const lit = new Set(), echo = new Map(); let lastClean = 0, lastLightTxt = '', nextSlot = 0;
  const devWindow = () => Array.from({ length: S.kbCount }, (_, i) => S.kbLow + i).filter((p) => p >= 0 && p <= 127);
  /** Place a set of real pitches onto the small keyboard as a group: shift by whole octaves so the notes keep their
   *  real spacing and as many as possible land on their own key; the rest are folded to a free key of the same pitch class. */
  /** The keyboard's range is fixed: [kbLow, kbLow + kbCount - 1] in real pitches. Returns the key to light, or null.
   *  In range → the note itself. Out of range → folded by whole octaves into the range (only in "any octave" mode). */
  function place(p) {
    const lo = S.kbLow, hi = S.kbLow + S.kbCount - 1;
    if (p >= lo && p <= hi) return { key: p, folded: false };
    if (!S.anyOct) return { key: null, folded: true };
    let q = p; while (q < lo) q += 12; while (q > hi) q -= 12;
    return { key: q, folded: true };
  }
  function setOut(id) {
    lightsOff(); midiOut = id && midiAccess ? midiAccess.outputs.get(id) || null : null;
  }
  function sendLight(p, on) {
    if (!midiOut) return;
    const note = p;                                // lights use exactly the pitches the keys send
    if (note < 0 || note > 127) return;
    // space messages ~3ms apart (Web MIDI timestamps) so the keyboard never receives a burst
    const at = Math.max(performance.now(), nextSlot); nextSlot = at + 3;
    echo.set(note, at);
    midiOut.send(on ? [0x90, note, 100] : [0x80, note, 0], at);
  }
  function lightsOff() {
    if (midiOut) for (const p of new Set([...lit, ...devWindow()])) sendLight(p, false);
    lit.clear();
  }
  function wantedLights() {
    const want = new Set();
    if (S.sweepStart) {                                        // "Test": light one pitch at a time, from an octave below the window to an octave above
      const lo = S.kbLow - 12, idx = Math.floor((performance.now() - S.sweepStart) / 250);
      if (idx > S.kbCount + 24) S.sweepStart = 0;
      else { const m = lo + idx; S.lightRaw = 1; if (m >= 0 && m <= 127) want.add(m); return want; }   // no mapping here
    }
    const s = S.song; S.lightRaw = 0;
    if (!S.lights || !midiOut || !s) return want;
    const shown = new Set();
    if (S.waiting) {
      const st = S.steps[S.stepIdx];
      if (st) for (const n of st.notes) if (!S.hit.has(pk(n.midi))) shown.add(n.midi);
    } else {
      const t = S.t, ahead = 0.2 * S.speed, hold = S.flashOnly ? 0.3 * S.speed : Infinity;   // flash mode: a key is lit only around its strike
      for (let i = lb(s.notes, t - s.maxDur, (n) => n.time); i < s.notes.length; i++) {
        const n = s.notes[i]; if (n.time > t + ahead) break;
        if (n.end > t && S.show[n.track] && t < n.time + hold) shown.add(n.midi);
      }
    }
    S.folded = new Set();
    for (const m of shown) { const r = place(m); if (r.folded) S.folded.add(m); if (r.key !== null) want.add(r.key); }
    S.lightRaw = shown.size;
    return want;
  }
  function updateLights() {
    if (!midiOut) return;
    const want = wantedLights(), now = performance.now();
    const clean = now - lastClean > 1500 || (!want.size && lit.size);        // periodic sweep clears any stuck light
    if (clean) lastClean = now;
    for (const p of lit) if (!want.has(p)) sendLight(p, false);
    for (const p of want) if (!lit.has(p) || clean) sendLight(p, true);                // sweep also re-asserts every wanted light
    if (clean) for (const p of devWindow()) if (!want.has(p)) sendLight(p, false);
    lit.clear(); want.forEach((p) => lit.add(p));
    const names = [...want].sort((a, b) => a - b).map(noteName).join(' ');
    const txt = S.calStep ? 'Calibrating: press the ' + (S.calStep === 1 ? 'lowest' : 'highest') + ' key…' : S.sweepStart && want.size ? 'Test: sending MIDI note ' + [...want][0] + ' — which key lights?' : want.size ? 'Lit: ' + names + (S.lightRaw > want.size ? '  (' + S.lightRaw + ' notes → ' + want.size + ' keys: same key in different octaves)' : '') : '';
    if (txt !== lastLightTxt) { $('lightstat').textContent = txt; lastLightTxt = txt; }
  }

  // on-screen keyboard (mouse / touch)
  function keyAt(x, y) {
    const ph = G.H - G.kbH; if (y < ph) return null;
    for (let m = G.lo; m <= G.hi; m++) { const k = G.keys[m]; if (k.black && x >= k.x && x < k.x + k.w && y < ph + G.kbH * 0.62) return m; }
    for (let m = G.lo; m <= G.hi; m++) { const k = G.keys[m]; if (!k.black && x >= k.x && x < k.x + k.w) return m; }
    return null;
  }
  let mouseKey = null;
  const rel = (e) => { const r = canvas.getBoundingClientRect(); return keyAt(e.clientX - r.left, e.clientY - r.top); };
  canvas.addEventListener('pointerdown', (e) => { const m = rel(e); if (m === null) return; canvas.setPointerCapture(e.pointerId); mouseKey = m; noteOn(m, 0.8); });
  canvas.addEventListener('pointermove', (e) => {
    if (mouseKey === null) return;
    const m = rel(e); if (m === null || m === mouseKey) return;
    noteOff(mouseKey); mouseKey = m; noteOn(m, 0.8);
  });
  const mouseUp = () => { if (mouseKey !== null) noteOff(mouseKey); mouseKey = null; };
  canvas.addEventListener('pointerup', mouseUp); canvas.addEventListener('pointercancel', mouseUp);

  /** Look-ahead is set in beats and converted ONCE per song (typical beat length), so the scroll speed stays constant during playback. */
  function applyLook() {
    S.look = Math.min(12, Math.max(1.5, S.lookBeats * S.beatSec));
    const bars = Math.max(0.5, Math.round((S.lookBeats / S.beatsPerBar) * 2) / 2);
    $('lookOut').textContent = S.lookBeats + ' beats (' + bars + (bars === 1 ? ' bar' : ' bars') + ', ' + S.look.toFixed(1) + ' s)';
  }

  // ───────────────────────── loading ─────────────────────────
  function toast(text) {
    const m = $('msg'); m.textContent = text; m.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => (m.hidden = true), 5000);
  }

  function load(buf, name) {
    let song;
    try { song = MidiParser.parse(buf); } catch (e) { toast(e.message); return; }
    pause(); markActive();
    S.song = song; S.t = 0; S.cursor = 0; S.curMeasure = S.curBeat = -1;
    {
      const med = (a) => { a = a.slice().sort((x, y) => x - y); return a.length ? a[a.length >> 1] : null; };
      const bt = []; for (let i = 0; i + 1 < song.beats.length; i++) { const d = song.beats[i + 1].time - song.beats[i].time; if (d > 0.02) bt.push(d); }
      S.beatSec = med(bt) || 0.6; S.beatsPerBar = med(song.measures.map((m) => m.beatCount)) || 4; applyLook();
    }
    lastPos = ''; lastWait = null;
    S.show = song.tracks.map((t) => !t.drums);
    S.snd = S.show.slice();
    if (!S.show.some(Boolean)) { S.show = S.show.map(() => true); S.snd = S.show.slice(); }
    S.done = 0; S.wrong = 0; S.solo = null; S.soloBackup = null;
    buildSteps(); syncStep();
    $('songname').textContent = name; $('songname').title = name;
    $('drop').hidden = true;
    buildTracks(); buildSheet(); layout(); buildTimelineBg();
    if (Sheet.ok) { Sheet.setSong(song, S.show); refreshSheetInfo(); }
    document.querySelectorAll('.transport button').forEach((b) => (b.disabled = false));
    $('allTracks').disabled = false;
  }

  async function openFile(file) {
    if (!file) return;
    load(await file.arrayBuffer(), file.name);
  }

  // ───────────────────────── side panels ─────────────────────────
  function buildTracks() {
    const box = $('tracks'); box.innerHTML = '';
    S.song.tracks.forEach((t, i) => {
      const row = document.createElement('div'); row.className = 'trk';
      row.innerHTML = '<span class="sw"></span><span class="nm"></span><span class="tbtns"></span>';
      const btns = row.querySelector('.tbtns');
      const refreshOff = () => row.classList.toggle('off', !S.show[i] && !S.snd[i]);
      const tgl = { show: { on: EYE, off: EYE_OFF, label: 'Show on the keyboard and sheet (wait mode waits for shown tracks)' }, snd: { on: SPK_ON, off: SPK_OFF, label: 'Play this track\'s sound' } };
      const paint = () => { for (const k of ['show', 'snd']) { const b = tgl[k].btn, v = S[k][i]; b.classList.toggle('on', v); b.innerHTML = v ? tgl[k].on : tgl[k].off; b.setAttribute('aria-pressed', String(v)); } refreshOff(); };
      for (const k of ['show', 'snd']) {
        const b = tgl[k].btn = document.createElement('button'); b.className = 'iconbtn'; b.title = tgl[k].label; b.setAttribute('aria-label', tgl[k].label);
        b.onclick = () => { S[k][i] = !S[k][i]; S.solo = null; row.classList.remove('solo'); paint(); if (k === 'show') { sheetSync(); buildSteps(); syncStep(); } resync(); };
        btns.append(b);
      }
      const only = document.createElement('button'); only.className = 'only'; only.textContent = 'only';
      only.title = 'Only this track: show and sound it, everything else off. Click again to restore.'; only.onclick = () => toggleSolo(i);
      btns.append(only);
      row.classList.toggle('solo', S.solo === i);
      paint();
      // clicking the title toggles the whole row: show and sound on, or (if both were on) both off
      const toggleRow = () => {
        const v = !(S.show[i] && S.snd[i]);
        S.show[i] = S.snd[i] = v; S.solo = null; row.classList.remove('solo');
        paint(); sheetSync(); buildSteps(); syncStep(); resync();
      };
      for (const el of [row.querySelector('.sw'), row.querySelector('.nm')]) { el.onclick = toggleRow; el.title = 'Click to toggle show and sound for this track'; }
      row.querySelector('.sw').style.background = COLORS[i % COLORS.length];
      row.querySelector('.nm').append(t.name + ' ', Object.assign(document.createElement('small'), { textContent: t.noteCount + ' notes' + (t.drums ? ' · drums' : '') }));
      box.append(row);
    });
  }

  /** "only": this track on (show + sound), every other track off. Click again to restore the previous settings. */
  function toggleSolo(i) {
    if (S.solo === i) {
      S.show = S.soloBackup.show.slice(); S.snd = S.soloBackup.snd.slice(); S.solo = null;
    } else {
      if (S.solo === null) S.soloBackup = { show: S.show.slice(), snd: S.snd.slice() };
      S.show = S.show.map((_, j) => j === i); S.snd = S.show.slice(); S.solo = i;
    }
    buildTracks(); sheetSync(); buildSteps(); syncStep(); resync();
  }

  /** Every (non-drum) track back on: show + sound. Drum tracks keep whatever they were set to. */
  function showAllTracks() {
    const t = S.song.tracks;
    for (let j = 0; j < t.length; j++) if (!t[j].drums) { S.show[j] = S.snd[j] = true; }
    S.solo = null; S.soloBackup = null;
    buildTracks(); sheetSync(); buildSteps(); syncStep(); resync();
  }

  function buildSheet() {
    const sheet = $('sheet'); sheet.innerHTML = '';
    const frag = document.createDocumentFragment();
    S.song.measures.forEach((m, i) => {
      const row = document.createElement('div'); row.className = 'row'; row.dataset.i = i;
      const b = document.createElement('button'); b.className = 'main'; b.dataset.i = i;
      b.innerHTML = '<span class="mn"></span><span class="tm"></span><span class="meta"></span>';
      b.children[0].textContent = m.n; b.children[1].textContent = fmt(m.time);
      b.children[2].textContent = (m.bpm ? '♩=' + Math.round(m.bpm) + ' · ' : '') + m.num + '/' + m.den;
      const beats = document.createElement('div'); beats.className = 'beats';
      row.append(b, beats); frag.append(row);
    });
    sheet.append(frag);
  }

  $('sheet').addEventListener('click', (e) => {
    const s = S.song; if (!s) return;
    const beat = e.target.closest('[data-b]');
    if (beat) return seek(s.beats[+beat.dataset.b].time);
    const main = e.target.closest('.main');
    if (main) seek(s.measures[+main.dataset.i].time);
  });

  function updateSheet() {
    const s = S.song; if (!s) return;
    const idx = lastLE(s.measures, S.t);
    if (idx !== S.curMeasure) {
      const sheet = $('sheet');
      const prev = sheet.children[S.curMeasure]; if (prev) prev.classList.remove('active');
      const row = sheet.children[idx]; row.classList.add('active');
      const m = s.measures[idx], holder = row.querySelector('.beats');
      if (!holder.childElementCount) {
        for (let b = 0; b < m.beatCount; b++) {
          const x = document.createElement('button'); x.textContent = b + 1; x.dataset.b = m.beatStart + b; holder.append(x);
        }
      }
      S.curMeasure = idx; S.curBeat = -1;
      if (S.follow) sheet.scrollTop = row.offsetTop - sheet.offsetTop - sheet.clientHeight / 3;
    }
    const bi = lastLE(s.beats, S.t);
    if (bi !== S.curBeat) {
      const holder = $('sheet').children[S.curMeasure].querySelector('.beats');
      for (const x of holder.children) x.classList.toggle('cur', +x.dataset.b === bi);
      S.curBeat = bi;
      const b = s.beats[bi], m = s.measures[S.curMeasure];
      $('pos').title = 'Bar ' + b.measure + ' · beat ' + b.beat + ' · ' + (m.bpm ? '♩=' + Math.round(m.bpm * S.speed) + ' · ' : '') + m.num + '/' + m.den;   // the position readout's tooltip
    }
  }

  // ───────────────────────── piano view ─────────────────────────
  function computeRange() {
    const s = S.song;
    let lo = 21, hi = 108;
    if (s && S.range === 'auto') {
      lo = Math.max(21, Math.floor(s.minNote / 12) * 12);
      hi = Math.min(108, Math.floor(s.maxNote / 12) * 12 + 11);
      while (hi - lo < 35) { if (lo > 21) lo = Math.max(21, lo - 12); if (hi - lo < 35 && hi < 108) hi = Math.min(108, hi + 12); if (lo === 21 && hi === 108) break; }
    }
    if (S.range === 'kb') { lo = Math.max(21, S.kbLow); hi = Math.min(108, S.kbLow + S.kbCount - 1); }     // exactly the controller's calibrated range
    else if (S.lights && midiOut) { lo = Math.min(lo, Math.max(21, S.kbLow)); hi = Math.max(hi, Math.min(108, S.kbLow + S.kbCount - 1)); }   // other views still include the keyboard's range
    if (isBlack(lo)) lo--; if (isBlack(hi)) hi++;
    G.lo = lo; G.hi = hi;
  }

  function layout() {
    computeRange();
    const w = water.clientWidth, h = water.clientHeight, dpr = window.devicePixelRatio || 1;
    if (!w || !h) return;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    // The keyboard is sized from the whole view (which is the same in every view mode), not from the pane it sits in, so it keeps
    // one size across Waterfall / Split / Sheet. In Sheet mode the pane is exactly this tall (CSS var --kb-h).
    let kb = Math.round(Math.min(143, Math.max(60, view.clientHeight * 0.165)));          // a quarter shorter than the original 0.22 / 80 / 190
    view.style.setProperty('--kb-h', kb + 'px');
    kb = S.viewMode === 'sheet' ? Math.min(kb, h) : Math.min(kb, Math.max(40, h - 24));   // never taller than its pane, whatever the view
    Object.assign(G, { W: w, H: h, dpr, kbH: kb });
    let nw = 0; for (let m = G.lo; m <= G.hi; m++) if (!isBlack(m)) nw++;
    const ww = w / nw, bw = ww * 0.6; let wi = 0;
    G.keys = [];
    for (let m = G.lo; m <= G.hi; m++) {
      if (isBlack(m)) G.keys[m] = { x: wi * ww - bw / 2, w: bw, black: true };
      else G.keys[m] = { x: wi++ * ww, w: ww, black: false };
    }
    buildTimelineBg();
  }

  function roundRect(x, y, w, h, r) {
    c.beginPath();
    if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h);
  }

  const hexRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const mixRgb = (a, b, f) => a.map((v, i) => Math.round(v + (b[i] - v) * f));
  const rgbStr = (a) => 'rgb(' + a.join(',') + ')';
  /** A struck key flashes bright and settles (~250ms) to a muted tint while the note rings. */
  function ringTint(col, m) {
    const c = hexRgb(col), base = isBlack(m) ? [21, 23, 29] : [242, 243, 246];
    const settled = mixRgb(c, base, 0.45), bright = mixRgb(c, [255, 255, 255], 0.3);
    return rgbStr(mixRgb(settled, bright, Math.exp(-(S.actAge[m] || 0) / 0.25)));
  }

  function keyColor(m) {
    if (S.waiting && S.expectNotes.has(m) && S.hit.has(pk(m))) return OK;          // expected key, played (any octave)
    if (S.held.has(m)) return S.waiting && !S.expect.has(pk(m)) ? BAD : OK; // green = good, red = wrong note
    return S.act[m] ? ringTint(S.act[m], m) : null;
  }

  function draw() {
    const { W, H } = G; if (!W) return;
    c.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
    c.fillStyle = Theme.bg; c.fillRect(0, 0, W, H);
    const ph = H - G.kbH, s = S.song, t = S.t;
    S.act.fill(null); S.actAge.fill(Infinity);

    // lane shading for black keys, octave lines at each C
    for (let m = G.lo; m <= G.hi; m++) {
      const k = G.keys[m];
      if (k.black) { c.fillStyle = 'rgba(255,255,255,.025)'; c.fillRect(k.x, 0, k.w, ph); }
      else if (m % 12 === 0 || m % 12 === 5) { c.fillStyle = m % 12 === 0 ? 'rgba(255,255,255,.12)' : 'rgba(255,255,255,.05)'; c.fillRect(k.x, 0, 1, ph); }
    }

    if (s) {
      const pps = ph / S.look;
      c.save(); c.beginPath(); c.rect(0, 0, W, ph); c.clip();

      // beat / measure grid
      c.font = '11px system-ui'; c.textBaseline = 'top';
      for (let i = lb(s.beats, t - 0.05, (b) => b.time); i < s.beats.length; i++) {
        const b = s.beats[i]; if (b.time > t + S.look) break;
        const y = Math.round(ph - (b.time - t) * pps) + 0.5;
        c.strokeStyle = b.beat === 1 ? 'rgba(255,255,255,.28)' : 'rgba(255,255,255,.08)';
        c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke();
        if (b.beat === 1) { c.fillStyle = 'rgba(255,255,255,.55)'; c.fillText(String(b.measure), 6, y + 3); }
      }

      // notes
      const notes = s.notes, tEnd = t + S.look;
      for (let i = lb(notes, t - s.maxDur, (n) => n.time); i < notes.length; i++) {
        const n = notes[i]; if (n.time > tEnd) break;
        if (n.end < t || !S.show[n.track]) continue;
        const k = G.keys[n.midi]; if (!k) continue;
        const col = COLORS[n.track % COLORS.length];
        const yb0 = ph - (n.time - t) * pps;                   // true start of the note (reaches the hit line when struck)
        const yb = Math.min(ph, yb0) - 1;
        let yt = ph - (n.end - t) * pps; if (yb - yt < 4) yt = yb - 4;
        const struck = n.time <= t && n.end > t, age = (t - n.time) / S.speed;
        if (struck) { S.act[n.midi] = col; if (!(age >= S.actAge[n.midi])) S.actAge[n.midi] = age; }
        const inset = k.black ? 1 : 2, x = k.x + inset, w = k.w - inset * 2;
        c.globalAlpha = 0.4 + 0.25 * n.vel;                    // body: dim, so a ringing note reads as "already played"
        c.fillStyle = col; roundRect(x, yt, w, yb - yt, 4); c.fill();
        if (!struck) {                                         // attack cap: bright block at the start of every note
          const capH = Math.min(12, yb - yt);
          c.globalAlpha = 1; c.fillStyle = rgbStr(mixRgb(hexRgb(col), [255, 255, 255], 0.3)); roundRect(x, yb - capH, w, capH, 4); c.fill();
        } else if (age < 0.12) { c.globalAlpha = 1; c.strokeStyle = '#fff'; c.lineWidth = 1.5; roundRect(x, yt, w, yb - yt, 4); c.stroke(); }
      }
      c.globalAlpha = 1; c.restore();
    }

    // hint: keys the player still has to press
    if (S.waiting) { const st = S.steps[S.stepIdx]; if (st) for (const n of st.notes) if (!S.hit.has(pk(n.midi)) && !S.act[n.midi]) { S.act[n.midi] = COLORS[n.track % COLORS.length]; S.actAge[n.midi] = 0; } }

    // hit line
    c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(0, ph - 1, W, 2);

    // keyboard
    const bh = G.kbH * 0.62;
    for (let m = G.lo; m <= G.hi; m++) {
      const k = G.keys[m]; if (k.black) continue;
      c.fillStyle = keyColor(m) || Theme.keyWhite; c.fillRect(k.x + 0.5, ph, k.w - 1, G.kbH);
      c.fillStyle = Theme.keyEdge; c.fillRect(k.x, ph, 1, G.kbH);
      if (m % 12 === 0) { c.fillStyle = Theme.keyLabel; c.font = '10px system-ui'; c.textBaseline = 'alphabetic'; c.fillText('C' + (m / 12 - 1), k.x + 3, H - 5); }
    }
    for (let m = G.lo; m <= G.hi; m++) {
      const k = G.keys[m]; if (!k.black) continue;
      c.fillStyle = keyColor(m) || Theme.keyBlack; c.fillRect(k.x, ph, k.w, bh);
      c.strokeStyle = '#000'; c.lineWidth = 1; c.strokeRect(k.x + 0.5, ph + 0.5, k.w - 1, bh);
    }
    if (S.lights && midiOut) {                                // the keyboard's range: fixed, from calibration + key count
      const lo = Math.max(G.lo, S.kbLow), hi = Math.min(G.hi, S.kbLow + S.kbCount - 1);
      const k0 = G.keys[lo], k1 = G.keys[hi];
      if (k0 && k1 && lo <= hi) {
        const x0 = k0.x, x1 = k1.x + k1.w;
        c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(0, ph, x0, G.kbH); c.fillRect(x1, ph, W - x1, G.kbH);   // dim keys you can't reach
        c.fillStyle = 'rgba(93,255,160,.05)'; c.fillRect(x0, 0, x1 - x0, ph);
        c.fillStyle = 'rgba(93,255,160,.7)'; c.fillRect(x0 - 1, 0, 2, H); c.fillRect(x1 - 1, 0, 2, H);
        c.font = '11px system-ui'; c.textBaseline = 'top'; c.fillText('keyboard range ' + noteName(S.kbLow) + '–' + noteName(S.kbLow + S.kbCount - 1), x0 + 6, 20);
      }
      if (S.folded && S.folded.size) {                        // notes that don't fit: dashed orange outline, they are shown folded on the keyboard
        c.strokeStyle = WARN; c.lineWidth = 2.5; c.setLineDash([5, 4]);
        for (const m of S.folded) { const k = G.keys[m]; if (k) c.strokeRect(k.x + 1.5, ph + 1.5, k.w - 3, (k.black ? bh : G.kbH) - 3); }
        c.setLineDash([]);
      }
    }
    if (S.waiting) {                                          // pulsing outline on keys still to be played
      c.strokeStyle = 'rgba(255,255,255,' + (0.5 + 0.5 * Math.sin(performance.now() / 160)) + ')'; c.lineWidth = 3;
      for (const m of S.expectNotes) { const k = G.keys[m]; if (k && !S.hit.has(pk(m))) c.strokeRect(k.x + 1.5, ph + 1.5, k.w - 3, (k.black ? bh : G.kbH) - 3); }
    }
  }

  // ───────────────────────── timeline ─────────────────────────
  function buildTimelineBg() {
    const w = tl.clientWidth, h = tl.clientHeight, dpr = window.devicePixelRatio || 1;
    if (!w || !h) return;
    tl.width = Math.round(w * dpr); tl.height = Math.round(h * dpr);
    tlBg = null;
    const s = S.song; if (!s) return;
    const off = document.createElement('canvas'); off.width = tl.width; off.height = tl.height;
    const o = off.getContext('2d'); o.scale(dpr, dpr);
    o.fillStyle = Theme.timelineBg; o.fillRect(0, 0, w, h);
    const bins = new Float32Array(Math.ceil(w)); let mx = 1;
    for (const n of s.notes) {
      if (s.tracks[n.track].drums) continue;
      const a = Math.floor((n.time / s.duration) * (bins.length - 1)), b = Math.max(a, Math.floor((n.end / s.duration) * (bins.length - 1)));
      for (let i = a; i <= b; i++) mx = Math.max(mx, ++bins[i]);
    }
    o.fillStyle = 'rgba(76,201,240,.45)';
    for (let i = 0; i < bins.length; i++) { const bh = (bins[i] / mx) * (h - 18); o.fillRect(i, h - bh, 1, bh); }
    // measure ticks + labels
    const ms = s.measures; let step = 1; while ((w / ms.length) * step < 5) step *= 2;
    let labelStep = 1; while ((w / ms.length) * labelStep < 46) labelStep *= 2;
    o.font = '10px system-ui'; o.textBaseline = 'top';
    ms.forEach((m, i) => {
      if (i % step) return;
      const x = Math.round((m.time / s.duration) * w) + 0.5;
      o.strokeStyle = 'rgba(255,255,255,.18)'; o.beginPath(); o.moveTo(x, 0); o.lineTo(x, i % labelStep ? 6 : 12); o.stroke();
      if (!(i % labelStep)) { o.fillStyle = 'rgba(255,255,255,.55)'; o.fillText(String(m.n), x + 3, 1); }
    });
    tlBg = off;
  }

  function drawTimeline() {
    const w = tl.clientWidth, h = tl.clientHeight, s = S.song;
    tc.setTransform(1, 0, 0, 1, 0, 0);
    tc.clearRect(0, 0, tl.width, tl.height);
    if (tlBg) tc.drawImage(tlBg, 0, 0);
    if (!s) return;
    tc.setTransform(tl.width / w, 0, 0, tl.height / h, 0, 0);
    const x = (S.t / s.duration) * w;
    tc.fillStyle = 'rgba(76,201,240,.16)'; tc.fillRect(0, 0, x, h);
    tc.fillStyle = '#fff'; tc.fillRect(x - 1, 0, 2, h);
    tc.beginPath(); tc.moveTo(x - 5, 0); tc.lineTo(x + 5, 0); tc.lineTo(x, 7); tc.fill();
  }

  let drag = null;
  const tlTime = (e) => { const r = tl.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * S.song.duration; };
  tl.addEventListener('pointerdown', (e) => {
    if (!S.song) return;
    tl.setPointerCapture(e.pointerId);
    drag = { was: S.playing }; pause(); seek(tlTime(e));
  });
  tl.addEventListener('pointermove', (e) => { if (drag) seek(tlTime(e)); });
  const endDrag = () => { if (!drag) return; const was = drag.was; drag = null; if (was) play(); };
  tl.addEventListener('pointerup', endDrag);
  tl.addEventListener('pointercancel', endDrag);

  // ───────────────────────── UI wiring ─────────────────────────
  let lastPos = '', lastWait = null;
  function updateUI() {
    const s = S.song; if (!s) return;
    const p = fmt(S.t) + ' / ' + fmt(s.duration);
    if (p !== lastPos) { $('pos').textContent = p; lastPos = p; }
    updateSheet();
    const step = Math.min(S.stepIdx + 1, S.steps.length) + '/' + S.steps.length;
    const w = S.wait ? 'Step ' + step + ' · ' + S.wrong + ' wrong' : '';
    if (w !== lastWait) {
      lastWait = w;
      $('waitCount').textContent = S.wait ? ' ' + step : '';                      // the step count lives inside the Wait button
      $('wait').title = 'Wait for me (W): plays the song and stops at each step until you play its notes. Click again to leave wait mode' + (S.wait ? ' · ' + S.wrong + ' wrong notes' : '');
    }
  }

  // ───────────────────────── sheet music + view modes ─────────────────────────
  function sheetSync() { if (Sheet.ok && S.song) { Sheet.setShow(S.show); refreshSheetInfo(); } }
  function refreshSheetInfo() {
    const k = Sheet.score && Sheet.score.key; if (!k) return;
    $('sheetInfo').textContent = 'Key: ' + k.name + (k.minor ? ' (minor?)' : '') + ' · ' + (k.source === 'file' ? 'from file' : k.source === 'manual' ? 'set by you' : 'detected') + ' · hands split at middle C';
    const sel = $('sheetKey'); sel.options[0].textContent = 'Auto (' + (Sheet.keyOverride === null ? k.name : '…') + ')';
  }
  /** Draggable divider between sheet and waterfall (Split mode). The sheet's share of the view height is remembered. */
  function setSplit(frac, save) {
    const H = view.clientHeight || 600, min = 130 / H, max = 1 - ((G.kbH || 120) + 90) / H;   // sheet ≥130px; the lower pane keeps the full keyboard plus ≥90px of notes
    S.splitFrac = Math.min(Math.max(min, max), Math.max(Math.min(min, max), frac));
    view.style.setProperty('--sheet-h', (S.splitFrac * 100).toFixed(2) + '%');
    if (save) saveKb();
  }
  function initSplitHandle() {
    const h = $('splitHandle');
    const at = (e) => (e.clientY - view.getBoundingClientRect().top) / view.clientHeight;
    h.addEventListener('pointerdown', (e) => { h.setPointerCapture(e.pointerId); h.classList.add('drag'); document.body.classList.add('dragging-split'); e.preventDefault(); });
    h.addEventListener('pointermove', (e) => { if (h.classList.contains('drag')) setSplit(at(e), false); });
    const end = () => { if (!h.classList.contains('drag')) return; h.classList.remove('drag'); document.body.classList.remove('dragging-split'); saveKb(); };
    h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end);
    h.addEventListener('dblclick', () => setSplit(0.46, true));
    h.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault(); e.stopPropagation();                                  // don't trigger the speed hotkeys
      setSplit(S.splitFrac + (e.key === 'ArrowUp' ? -0.03 : 0.03), true);
    });
    setSplit(S.splitFrac, false);
  }

  /** Collapse / expand the side panels. Both collapsed → the sidebar shrinks to a slim rail and the stage gets the width. */
  function applyPanels(save) {
    $('panelTimes').classList.toggle('collapsed', S.colTimes);
    $('panelTracks').classList.toggle('collapsed', S.colTracks);
    for (const [id, c] of [['colTimes', S.colTimes], ['colTracks', S.colTracks]]) { $(id).textContent = c ? '▸' : '▾'; $(id).setAttribute('aria-expanded', String(!c)); }
    const narrow = NARROW.matches;                                   // on narrow screens the sidebar is a drawer, not a rail
    const rail = !narrow && (S.sideCollapsed || (S.colTimes && S.colTracks));
    $('mainGrid').classList.toggle('rail', rail);
    $('mainGrid').classList.toggle('drawer', narrow && S.drawer);
    const closed = narrow ? false : rail;
    $('sideToggle').textContent = closed ? '⟨' : '⟩'; $('sideToggle').title = closed ? 'Expand the sidebar (B)' : narrow ? 'Close (B)' : 'Collapse the sidebar (B)'; $('sideToggle').setAttribute('aria-expanded', String(!closed));
    document.querySelector('aside').classList.toggle('tracks-grow', S.colTimes && !S.colTracks && !S.sideCollapsed);
    if (!S.colTimes) S.curMeasure = -1;                     // re-centre the time sheet on the current bar when it reappears
    if (save) saveKb();
  }
  // settings popover (narrow screens) and full screen
  function initChrome() {
    const bar = $('topbar'), more = $('moreBtn');
    more.addEventListener('click', () => { const o = bar.classList.toggle('more-open'); more.setAttribute('aria-expanded', String(o)); });
    document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#hdrMore, #moreBtn')) { bar.classList.remove('more-open'); more.setAttribute('aria-expanded', 'false'); } });
    const de = document.documentElement, ok = document.fullscreenEnabled || document.webkitFullscreenEnabled;
    const isFs = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
    const sync = () => { $('fsBtn').textContent = isFs() ? '⤡' : '⛶'; $('fsBtn').title = (isFs() ? 'Exit full screen' : 'Full screen') + ' (F)'; };
    toggleFs = () => {
      if (!ok) return;
      try {
        const r = isFs() ? (document.exitFullscreen || document.webkitExitFullscreen).call(document) : (de.requestFullscreen || de.webkitRequestFullscreen).call(de);
        if (r && r.catch) r.catch(() => {});
      } catch (e) { /* not allowed here */ }
    };
    $('fsBtn').hidden = !ok; $('fsBtn').addEventListener('click', toggleFs);
    document.addEventListener('fullscreenchange', sync); document.addEventListener('webkitfullscreenchange', sync);
  }

  // offline cache: register the service worker and offer "Reload" when a new version has been downloaded
  function initOffline() {
    if (!('serviceWorker' in navigator)) return;
    if (!(location.protocol === 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname))) return;
    const bar = $('update'); let reloadForUpdate = false;
    $('updateLater').onclick = () => { bar.hidden = true; };          // dismissing works however the bar appeared
    const offer = (worker) => {
      $('updateMsg').textContent = 'A new version is ready.'; bar.hidden = false;
      $('updateBtn').onclick = () => { reloadForUpdate = true; worker.postMessage('skipWaiting'); };
    };
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloadForUpdate) { location.reload(); return; }
      if (hadController) {          // another tab accepted the update: this page still runs the old code
        $('updateMsg').textContent = 'Updated in another tab.'; bar.hidden = false;
        $('updateBtn').onclick = () => location.reload();
      }
    });
    navigator.serviceWorker.register('sw.js').then((reg) => {
      if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing; if (!w) return;
        w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
      });
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });   // an installed app can stay open for days
    }).catch(() => {});
  }

  function initPanels() {
    for (const [h, key] of [[$('panelTimes').querySelector('h2'), 'colTimes'], [$('panelTracks').querySelector('h2'), 'colTracks']]) {
      h.addEventListener('click', (e) => {
        if (e.target.closest('#follow, #allTracks')) return;                  // Follow and "Show all" keep their own behaviour
        if ($('mainGrid').classList.contains('rail')) { S.sideCollapsed = false; S[key] = false; }      // in the rail, a title reopens the sidebar on that panel
        else S[key] = !S[key];
        applyPanels(true);
      });
    }
    $('sideToggle').addEventListener('click', toggleSidebar);
    $('drawerBtn').addEventListener('click', toggleSidebar);
    $('scrim').addEventListener('click', () => { S.drawer = false; applyPanels(false); });
    NARROW.addEventListener('change', () => { S.drawer = false; $('topbar').classList.remove('more-open'); applyPanels(false); });
    applyPanels(false);
  }
  function toggleSidebar() {
    if (NARROW.matches) { S.drawer = !S.drawer; applyPanels(false); return; }
    if ($('mainGrid').classList.contains('rail')) { S.sideCollapsed = false; if (S.colTimes && S.colTracks) S.colTimes = S.colTracks = false; }
    else S.sideCollapsed = true;
    applyPanels(true);
  }

  function setView(mode) {
    S.viewMode = mode; saveKb();
    view.className = 'view mode-' + mode + (view.classList.contains('dragover') ? ' dragover' : '');
    document.querySelectorAll('#viewSeg button').forEach((b) => b.classList.toggle('on', b.dataset.v === mode));
    layout(); Sheet.dirty = true;
  }
  function sheetFrame() {
    const s = S.song; if (!s || S.viewMode === 'water') return;
    const idx = lastLE(s.measures, S.t), m = s.measures[idx];
    const frac = Math.min(1, Math.max(0, (S.t - m.time) / Math.max(1e-6, m.end - m.time)));
    const st = S.wait ? S.steps[S.stepIdx] : null;
    Sheet.frame({ measure: idx, tick: m.tick + frac * m.len, step: st ? { tick: st.tick, midis: st.notes.map((n) => n.midi) } : null, isHit: (mm) => S.hit.has(pk(mm)) });
  }
  function initSheet() {
    const ok = Sheet.init({ wrap: $('sheetWrap'), host: $('sheetHost'), overlay: $('sheetOverlay'), onSeek: (i) => { if (S.song) seek(S.song.measures[i].time); } });
    const keyNames = Notation.SF_NAMES, minors = ['Abm', 'Ebm', 'Bbm', 'Fm', 'Cm', 'Gm', 'Dm', 'Am', 'Em', 'Bm', 'F#m', 'C#m', 'G#m', 'D#m', 'A#m'];
    const sel = $('sheetKey'); sel.innerHTML = '<option value="">Auto</option>';
    keyNames.forEach((n, i) => sel.append(Object.assign(document.createElement('option'), { value: String(i - 7), textContent: n + ' / ' + minors[i] })));
    sel.onchange = () => { Sheet.setKey(sel.value === '' ? null : +sel.value); refreshSheetInfo(); };
    $('sheetGrid').onchange = (e) => { Sheet.setGrid(+e.target.value); refreshSheetInfo(); };
    new ResizeObserver(() => Sheet.layout($('sheetWrap').clientWidth, $('sheetWrap').clientHeight)).observe($('sheetWrap'));
    document.querySelectorAll('#viewSeg button').forEach((b) => {
      b.onclick = () => setView(b.dataset.v);
      if (!ok && b.dataset.v !== 'water') { b.disabled = true; b.title = 'Sheet music needs the VexFlow library (could not be loaded)'; }
    });
    if (!ok) S.viewMode = 'water';
    setView(S.viewMode);
  }

  // ───────────────────────── keep the screen awake ─────────────────────────
  // Phones dim and lock after ~30 s without touch, and MIDI input (or wait mode sitting still) does not count as touch.
  // Hold a screen wake lock while there is something to follow: playing, wait mode, or recent activity. Release it otherwise,
  // so walking away still lets the screen sleep. The browser drops the lock whenever the page is hidden; we take it again then.
  let wakeLock = null, wakeBusy = false, wakeRetryAt = 0, wakeCheckedAt = 0;
  const WAKE_IDLE_MS = 120000;
  async function syncWake(force) {
    if (!('wakeLock' in navigator) || wakeBusy) return;
    const now = performance.now();
    if (!force && now - wakeCheckedAt < 1000) return;
    wakeCheckedAt = now;
    const want = S.wake && !!S.song && !document.hidden && (S.playing || S.wait || now - lastActive < WAKE_IDLE_MS);
    if (want && !wakeLock && now >= wakeRetryAt) {
      wakeBusy = true;
      try {
        const lock = await navigator.wakeLock.request('screen');
        wakeLock = lock; lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = null; });
      } catch (e) { wakeRetryAt = performance.now() + 10000; }      // refused (e.g. battery saver): try again later, don't spin
      finally { wakeBusy = false; }
    } else if (!want && wakeLock) {
      const lock = wakeLock; wakeLock = null;
      try { await lock.release(); } catch (e) { /* already released */ }
    }
  }
  function initWake() {
    const btn = $('wake');
    if (!('wakeLock' in navigator)) return;                         // older browsers: the button stays hidden
    btn.hidden = false; btn.classList.toggle('on', S.wake);
    btn.addEventListener('click', () => { S.wake = !S.wake; btn.classList.toggle('on', S.wake); saveKb(); syncWake(true); });
    document.addEventListener('visibilitychange', () => { wakeRetryAt = 0; syncWake(true); });
    document.addEventListener('pointerdown', markActive, { passive: true });
    document.addEventListener('keydown', markActive);                // shortcuts (M, W, V, …) count as activity too
  }

  function frame() {
    syncWake(); update(); updateLights(); draw(); sheetFrame(); drawTimeline(); updateUI();
    requestAnimationFrame(frame);
  }

  $('file').addEventListener('change', (e) => { openFile(e.target.files[0]); e.target.value = ''; });
  // Open menu: Demo song, File
  {
    const menu = $('openMenu'), btn = $('openBtn'), list = $('openList');
    const items = () => [...list.querySelectorAll('button:not([hidden])')];
    const setOpen = (o, focus) => {
      list.hidden = !o; btn.setAttribute('aria-expanded', String(o));
      if (o && focus) items()[0].focus();
    };
    btn.onclick = () => setOpen(list.hidden);
    document.addEventListener('pointerdown', (e) => { if (!menu.contains(e.target)) setOpen(false); });
    list.addEventListener('keydown', (e) => {
      const k = e.key, it = items(), i = it.indexOf(document.activeElement);
      if (k === 'Escape') { setOpen(false); btn.focus(); }
      else if (k === 'ArrowDown') it[(i + 1) % it.length].focus();
      else if (k === 'ArrowUp') it[(i + it.length - 1) % it.length].focus();
      else return;
      e.preventDefault(); e.stopPropagation();
    });
    list.addEventListener('click', () => setOpen(false));
    $('openDemo').onclick = () => load(Demo.buildDemoMidi().buffer, 'Demo — Ode to Joy');
    $('openLocal').onclick = () => $('file').click();
  }
  $('play').onclick = pressPlay;
  $('allTracks').onclick = () => { if (S.song) showAllTracks(); };
  $('toStart').onclick = () => { seek(0); S.wrong = 0; S.done = 0; };
  $('prevB').onclick = () => stepBeat(-1); $('nextB').onclick = () => stepBeat(1);
  $('prevM').onclick = () => stepMeasure(-1); $('nextM').onclick = () => stepMeasure(1);
  $('slower').onclick = () => setSpeed(S.speed - 0.05); $('faster').onclick = () => setSpeed(S.speed + 0.05);
  $('speed').oninput = (e) => setSpeed(+e.target.value);
  $('speedSel').onchange = (e) => { if (e.target.value !== '') setSpeed(+e.target.value); e.target.blur(); };
  $('zoom').value = S.lookBeats; applyLook();
  $('zoom').oninput = (e) => { S.lookBeats = +e.target.value; applyLook(); saveKb(); };
  setTgl($('reverb'), S.reverb);
  $('reverb').onclick = () => { S.reverb = !S.reverb; setTgl($('reverb'), S.reverb); if (synth.setReverb) synth.setReverb(S.reverb); saveKb(); };
  $('vol').oninput = (e) => synth.setVolume(+e.target.value);
  $('range').value = S.range;
  $('range').onchange = (e) => { S.range = e.target.value; saveKb(); layout(); };
  $('follow').onclick = () => { S.follow = !S.follow; setTgl($('follow'), S.follow); };
  function toggleSound() { S.sound = !S.sound; showSound(); resync(); }
  function showSound() { const b = $('snd'); b.innerHTML = S.sound ? SPK_ON : SPK_OFF; $('vol').disabled = !S.sound; b.classList.toggle('muted', !S.sound); b.title = (S.sound ? 'Mute' : 'Unmute') + ' (M)'; b.setAttribute('aria-label', b.title); }
  $('snd').onclick = toggleSound;
  $('tol').value = String(S.tol); $('tol').onchange = (e) => { S.tol = +e.target.value; saveKb(); };
  $('wait').onclick = pressWait;
  $('midibtn').onclick = connectMidi;
  $('flash').onclick = () => { S.flashOnly = !S.flashOnly; $('flash').classList.toggle('on', S.flashOnly); saveKb(); };
  $('lights').onclick = () => { S.lights = !S.lights; $('lights').classList.toggle('on', S.lights); if (!S.lights) lightsOff(); layout(); };
  $('midiout').onchange = (e) => { setOut(e.target.value); layout(); };
  $('ltest').onclick = () => { if (!midiOut) return toast('Pick a light output first.'); S.sweepStart = performance.now(); };
  $('calib').onclick = () => {
    if (S.calStep) { S.calStep = 0; $('calib').textContent = 'Calibrate'; return toast('Calibration cancelled.'); }
    S.calStep = 1; $('calib').textContent = 'Press lowest key…'; toast('Press the lowest key on your keyboard.');
  };
  $('anyoct').onclick = () => { S.anyOct = !S.anyOct; setTgl($('anyoct'), S.anyOct); saveKb(); if (S.song) { syncStep(); } };
  setTgl($('anyoct'), S.anyOct); setTgl($('follow'), S.follow);
  window.addEventListener('pagehide', lightsOff);

  // buttons shouldn't keep focus (otherwise Space would re-click them)
  document.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) b.blur(); });

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t.closest('.menu') || t.tagName === 'SELECT' || (t.tagName === 'INPUT' && t.type !== 'range' && t.type !== 'checkbox')) return;
    let h = true;
    switch (e.key) {
      case ' ': toggle(); break;
      case 'ArrowLeft': e.shiftKey ? stepMeasure(-1) : stepBeat(-1); break;
      case 'ArrowRight': e.shiftKey ? stepMeasure(1) : stepBeat(1); break;
      case 'PageUp': stepMeasure(-1); break;
      case 'PageDown': stepMeasure(1); break;
      case 'Home': $('toStart').click(); break;
      case 'End': if (S.song) seek(S.song.duration); break;
      case 'ArrowUp': case '+': case '=': setSpeed(S.speed + 0.05); break;
      case 'ArrowDown': case '-': case '_': setSpeed(S.speed - 0.05); break;
      case 'm': case 'M': toggleSound(); break;
      case 'b': case 'B': toggleSidebar(); break;
      case 'f': case 'F': toggleFs(); break;
      case 'Escape': $('topbar').classList.remove('more-open'); $('moreBtn').setAttribute('aria-expanded', 'false'); if (S.drawer) { S.drawer = false; applyPanels(false); } else h = false; break;
      case 'v': case 'V': { const o = ['water', 'split', 'sheet']; if (Sheet.ok) setView(o[(o.indexOf(S.viewMode) + 1) % 3]); break; }
      case 'w': case 'W': pressWait(); break;
      default: h = false;
    }
    if (h) e.preventDefault();
  });
  document.addEventListener('keyup', (e) => { if (e.key === ' ') e.preventDefault(); });

  document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); releaseAllHeld(); } });
  window.addEventListener('blur', releaseAllHeld);

  // drag & drop
  ['dragenter', 'dragover'].forEach((ev) => window.addEventListener(ev, (e) => { e.preventDefault(); view.classList.add('dragover'); }));
  ['dragleave', 'drop'].forEach((ev) => window.addEventListener(ev, (e) => { e.preventDefault(); view.classList.remove('dragover'); }));
  window.addEventListener('drop', (e) => openFile(e.dataTransfer.files[0]));

  new ResizeObserver(layout).observe(water);
  new ResizeObserver(layout).observe(view);          // the keyboard's size follows the view, which can change while the pane does not (Sheet mode)
  new ResizeObserver(buildTimelineBg).observe(tl);
  setInterval(update, 25);          // keeps audio scheduling alive when rAF is slow
  document.querySelectorAll('.transport button').forEach((b) => (b.disabled = true));
  window.__piano = { G, S, Sheet, syncWake, wakeState: () => !!wakeLock, echoAge: (n) => performance.now() - (echo.get(n) ?? -1e9), setView, setSplit, applyPanels, toggleSidebar, place, toggleSolo, showAllTracks, update, updateLights, noteOn, noteOff, seek, play, pause, setWait, onMidi };   // debug/test hook
  initSheet(); initSplitHandle(); initPanels(); initChrome(); initOffline(); initWake();
  layout(); frame();
})();

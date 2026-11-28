/* Engraved sheet music (VexFlow) with a live overlay: current bar, playhead, and wait-mode note rings.
 * Layout: the score is cut into systems (lines of bars); we show the system containing the playhead (plus the next ones that fit)
 * and turn the page by line. Everything dynamic is drawn on a canvas over the SVG, driven by the app's single clock. */
(function (root) {
  'use strict';

  const SYS_H = 215;          // height of one grand-staff system (VexFlow units)
  const BASS_DY = 90;         // bass stave offset from the treble stave
  const MARGIN = 12;
  const TOP = 6;

  const Sheet = {
    ok: false, song: null, score: null, show: [], gridU: 2, keyOverride: null,
    W: 0, H: 0, dpr: 1, scale: 1, systems: [], sysOf: [], rows: 1, top: -1, dirty: true, info: new Map(), onSeek: null,

    init({ wrap, host, overlay, onSeek }) {
      this.wrap = wrap; this.host = host; this.overlay = overlay; this.octx = overlay.getContext('2d'); this.onSeek = onSeek;
      this.ok = !!(root.Vex && root.Vex.Flow && root.Notation);
      overlay.addEventListener('pointerdown', (e) => {
        const r = overlay.getBoundingClientRect(), x = (e.clientX - r.left) / this.scale, y = (e.clientY - r.top) / this.scale;
        for (const [idx, m] of this.info) if (x >= m.x && x < m.x + m.w && y >= m.y0 && y <= m.y1) { this.onSeek && this.onSeek(idx); break; }
      });
      return this.ok;
    },

    setSong(song, show) { this.song = song; this.show = show.slice(); this.rebuild(); },
    setShow(show) { this.show = show.slice(); this.rebuild(); },
    setGrid(gridU) { this.gridU = gridU; this.rebuild(); },
    setKey(sf) { this.keyOverride = sf; this.rebuild(); },
    /** (Re)build the score data, then re-cut into systems. */
    rebuild() {
      if (!this.ok || !this.song) return;
      this.score = Notation.buildScore(this.song, this.show, { gridU: this.gridU });
      if (this.keyOverride !== null) {
        const sf = this.keyOverride; this.score.key = { sf, minor: false, source: 'manual', name: Notation.SF_NAMES[sf + 7] };
      }
      this.cut(); this.dirty = true;
    },

    layout(w, h) {
      if (!w || !h) return;
      this.dpr = window.devicePixelRatio || 1;
      this.W = w; this.H = h;
      this.rows = Math.max(1, Math.min(4, Math.floor((h - TOP) / (SYS_H * 0.8))));          // as many lines as fit at a readable size…
      this.scale = Math.max(0.55, Math.min(1.15, (h - TOP) / (this.rows * SYS_H)));          // …then scale so they fill the pane
      this.overlay.width = Math.round(w * this.dpr); this.overlay.height = Math.round(h * this.dpr);
      this.overlay.style.width = w + 'px'; this.overlay.style.height = h + 'px';
      this.cut(); this.dirty = true;
    },

    /** Estimated natural width of each bar → greedy cut into systems → widths justified to the line. */
    cut() {
      this.systems = []; this.sysOf = [];
      const sc = this.score; if (!sc || !this.W) return;
      const avail = this.W / this.scale - 2 * MARGIN;
      const est = sc.measures.map((m) => {
        let n = 1; for (const s of ['treble', 'bass']) for (const v of m.staves[s].voices) n = Math.max(n, v.length);
        let chordExtra = 0; for (const s of ['treble', 'bass']) for (const v of m.staves[s].voices) for (const it of v) if (it.midis && it.midis.length > 1) chordExtra += 4;
        return 46 + 30 * n + chordExtra;
      });
      const lead = 44 + 9 * Math.abs(sc.key.sf) + 22;                 // clef + key signature + time signature (first bar of a line)
      let cur = [], sum = 0;
      const flush = () => { if (cur.length) this.systems.push({ measures: cur }); cur = []; sum = 0; };
      sc.measures.forEach((m, i) => {
        const w = est[i] + (cur.length ? 0 : lead);
        if (cur.length && sum + w > avail) flush();
        sum += cur.length ? est[i] : est[i] + lead; cur.push(i);
      });
      flush();
      this.systems.forEach((sys, si) => {
        const nat = sys.measures.map((i, k) => est[i] + (k === 0 ? lead : 0)), tot = nat.reduce((a, b) => a + b, 0);
        const last = si === this.systems.length - 1;
        const f = last ? Math.min(1.35, avail / tot) : avail / tot;
        sys.widths = nat.map((w) => w * f);
        sys.measures.forEach((i) => (this.sysOf[i] = si));
      });
    },

    /** Called every frame: turns the page when the playhead leaves the shown systems, then paints the overlay. */
    frame(st) {
      if (!this.ok || !this.score || !this.systems.length) { this.clear(); return; }
      const top = this.sysOf[Math.min(st.measure, this.sysOf.length - 1)] ?? 0;
      if (this.dirty || top !== this.top) this.render(top);
      this.paint(st);
    },

    clear() { if (this.octx) this.octx.clearRect(0, 0, this.overlay.width, this.overlay.height); },

    // ───────────── engraving ─────────────
    render(top) {
      const VF = root.Vex.Flow, sc = this.score;
      this.top = top; this.dirty = false; this.info = new Map();
      this.host.innerHTML = '';
      const r = new VF.Renderer(this.host, VF.Renderer.Backends.SVG);
      r.resize(this.W, this.H);
      const ctx = r.getContext(); ctx.scale(this.scale, this.scale);
      for (let row = 0; row < this.rows; row++) {
        const sys = this.systems[top + row]; if (!sys) break;
        this.drawSystem(VF, ctx, sys, TOP + row * SYS_H);
      }
    },

    drawSystem(VF, ctx, sys, y0) {
      const sc = this.score, key = sc.key, unit = sc.unit;
      let x = MARGIN, carry = { treble: new Map(), bass: new Map() };
      sys.measures.forEach((mi, k) => {
        const m = sc.measures[mi], prev = sc.measures[mi - 1], w = sys.widths[k];
        const first = k === 0, tsChange = !prev || prev.num !== m.num || prev.den !== m.den;
        const tS = new VF.Stave(x, y0, w), bS = new VF.Stave(x, y0 + BASS_DY, w);
        if (first) { tS.addClef('treble'); bS.addClef('bass'); if (key.sf !== 0) { tS.addKeySignature(key.name); bS.addKeySignature(key.name); } }
        if (first || tsChange) { if (tsChange) { tS.addTimeSignature(m.num + '/' + m.den); bS.addTimeSignature(m.num + '/' + m.den); } }
        tS.setMeasure(m.n);
        tS.setContext(ctx).draw(); bS.setContext(ctx).draw();
        if (first) { for (const t of ['brace', 'singleLeft']) new VF.StaveConnector(tS, bS).setType(t).setContext(ctx).draw(); }
        new VF.StaveConnector(tS, bS).setType('singleRight').setContext(ctx).draw();

        const built = { treble: this.voices(VF, m, 'treble', 'treble', key), bass: this.voices(VF, m, 'bass', 'bass', key) };
        for (const s of ['treble', 'bass']) VF.Accidental.applyAccidentals(built[s].voices, key.name);
        const f = new VF.Formatter();
        f.joinVoices(built.treble.voices); f.joinVoices(built.bass.voices);
        f.format([...built.treble.voices, ...built.bass.voices], Math.max(20, tS.getNoteEndX() - tS.getNoteStartX() - 14));

        const beams = [];
        for (const s of ['treble', 'bass']) for (const nl of built[s].noteLists) { try { beams.push(...VF.Beam.generateBeams(nl.filter((n) => n instanceof VF.StaveNote))); } catch (e) { /* ignore */ } }
        built.treble.voices.forEach((v) => v.draw(ctx, tS)); built.bass.voices.forEach((v) => v.draw(ctx, bS));
        beams.forEach((b) => b.setContext(ctx).draw());

        // ties (within the bar between pieces of one note; across the bar line only inside this system)
        const nextCarry = { treble: new Map(), bass: new Map() };
        for (const s of ['treble', 'bass']) {
          const stave = s === 'treble' ? tS : bS;
          built[s].items.forEach((vi, vIdx) => vi.forEach((rec, i) => {
            const it = rec.item, note = rec.note; if (it.kind !== 'note') return;
            const tie = (a, ai, b, bi) => { try { new VF.StaveTie({ first_note: a, last_note: b, first_indices: [ai], last_indices: [bi] }).setContext(ctx).draw(); } catch (e) { /* ignore */ } };
            if (!it.lastPiece) { const nx = vi[i + 1]; if (nx && nx.item.kind === 'note') it.midis.forEach((mm, ai) => { const bi = nx.item.midis.indexOf(mm); if (bi >= 0) tie(note, ai, nx.note, bi); }); }
            else if (it.tieNext.length) it.tieNext.forEach((mm) => nextCarry[s].set(mm, { note, idx: it.midis.indexOf(mm) }));
            if (it.tieIn.length) it.tieIn.forEach((mm) => { const c = carry[s].get(mm); if (c) tie(c.note, c.idx, note, it.midis.indexOf(mm)); });
          }));
          void stave;
        }
        carry = nextCarry;

        // anchors for the playhead / note rings
        const anchors = [{ u: 0, x: tS.getNoteStartX() }], chords = [];
        for (const s of ['treble', 'bass']) built[s].items.forEach((vi) => vi.forEach((rec) => {
          anchors.push({ u: rec.item.sU, x: rec.note.getAbsoluteX() });
          if (rec.item.kind === 'note') chords.push({ tick: m.tick + rec.item.sU * unit, midis: rec.item.midis, note: rec.note });
        }));
        anchors.sort((a, b) => a.u - b.u);
        anchors.push({ u: m.U, x: tS.getNoteEndX() });
        this.info.set(mi, { x, w, y0: y0 + 28, y1: y0 + BASS_DY + 92, anchors, chords, U: m.U, tick: m.tick, len: m.len });
        x += w;
      });
    },

    voices(VF, m, staff, clef, key) {
      const items = m.staves[staff].voices, nV = items.length, voices = [], noteLists = [], recs = [];
      items.forEach((vitems, vi) => {
        const list = vitems.map((it) => ({ item: it, note: this.makeNote(VF, it, clef, key, vi, nV) }));
        const notes = list.map((r) => r.note);
        voices.push(new VF.Voice({ num_beats: m.num, beat_value: m.den }).setStrict(false).addTickables(notes));
        noteLists.push(notes); recs.push(list);
      });
      return { voices, noteLists, items: recs };
    },

    makeNote(VF, it, clef, key, vi, nV) {
      const dur = it.dur + 'd'.repeat(it.dots);
      if (it.kind === 'ghost') return new VF.GhostNote({ duration: dur });
      if (it.kind === 'rest') {
        const n = new VF.StaveNote({ keys: [clef === 'treble' ? 'b/4' : 'd/3'], duration: dur + 'r', clef });
        if (it.dots) n.addDotToAll();
        if (it.center) { try { n.setCenterAlignment(true); } catch (e) { /* ignore */ } }
        return n;
      }
      const cfg = { keys: it.midis.map((mm) => Notation.spell(mm, key.sf)), duration: dur, clef };
      if (nV > 1) cfg.stem_direction = vi === 0 ? 1 : -1; else cfg.auto_stem = true;
      const n = new VF.StaveNote(cfg);
      if (it.dots) n.addDotToAll();
      return n;
    },

    // ───────────── overlay (current bar, playhead, wait-mode rings) ─────────────
    x(info, units) {
      const a = info.anchors; if (units <= a[0].u) return a[0].x;
      for (let i = 1; i < a.length; i++) if (units <= a[i].u) { const p = a[i - 1], q = a[i]; return q.u === p.u ? q.x : p.x + ((units - p.u) / (q.u - p.u)) * (q.x - p.x); }
      return a[a.length - 1].x;
    },

    paint(st) {
      const c = this.octx; c.setTransform(this.dpr * this.scale, 0, 0, this.dpr * this.scale, 0, 0);
      c.clearRect(0, 0, this.W / this.scale, this.H / this.scale);
      const info = this.info.get(st.measure); if (!info) return;
      c.fillStyle = 'rgba(30, 144, 255, .13)'; c.fillRect(info.x, info.y0, info.w, info.y1 - info.y0);
      // playhead
      const units = Math.max(0, Math.min(info.U, ((st.tick - info.tick) / info.len) * info.U)), px = this.x(info, units);
      c.fillStyle = Theme.playhead; c.fillRect(px - 1, info.y0, 2, info.y1 - info.y0);
      // wait mode: ring the notes still owed, fill the ones already hit
      if (st.step) {
        const tol = this.score.unit * 2;
        for (const [, mi] of this.info) for (const ch of mi.chords) {
          if (Math.abs(ch.tick - st.step.tick) > tol) continue;
          const ys = ch.note.getYs(), x = ch.note.getAbsoluteX() + 6;
          ch.midis.forEach((mm, idx) => {
            if (!st.step.midis.includes(mm)) return;
            const hit = st.isHit(mm);
            c.beginPath(); c.arc(x, ys[idx], 9, 0, Math.PI * 2);
            if (hit) { c.fillStyle = 'rgba(46, 204, 113, .55)'; c.fill(); }
            else { c.lineWidth = 2.5; c.strokeStyle = 'rgba(255,140,0,' + (0.55 + 0.45 * Math.sin(performance.now() / 160)) + ')'; c.stroke(); }
          });
        }
      }
    },
  };

  root.Sheet = Sheet;
})(window);

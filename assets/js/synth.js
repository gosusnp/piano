/* Tone.js-backed voice engine (sampled Salamander grand piano via Tone.Sampler).
 * Tone is used ONLY to make sound: no Tone.Transport — the app's single clock schedules every note.
 * Interface matches BasicSynth: ensure / now / play / stopAll / setVolume / ctx. Falls back to BasicSynth if Tone is missing. */
(function (root) {
  'use strict';
  if (typeof root.Tone === 'undefined') { root.Synth = root.BasicSynth; return; }

  const BASE = 'samples/salamander/';       // bundled with the app (Salamander Grand Piano, CC BY 3.0 — see credits.html)
  const URLS = { A0: 'A0.mp3', C8: 'C8.mp3' };
  for (let o = 1; o <= 7; o++) for (const n of ['C', 'D#', 'F#', 'A']) URLS[n + o] = n.replace('#', 's') + o + '.mp3';

  class ToneSynth {
    constructor() {
      this.ctx = null; this.volume = 0.8; this.loaded = false; this.status = 'loading'; this.onstatus = null;
      this.cur = null; this.dirty = false;
      // Tone adds a 0.1 s look-ahead to now() so its own Transport can schedule safely. We don't use the Transport: playback is queued
      // ~0.3 s ahead by the app's clock and live notes should sound at once, so the look-ahead would only make every note 100 ms late.
      Tone.getContext().lookAhead = 0;
      this.master = new Tone.Gain(this.volume).toDestination();
      this.bus = new Tone.Gain(1);                 // every voice feeds the bus; the bus feeds the reverb or, with it off, the master
      this.reverb = null; this.setReverb(true);
      this.buffers = new Tone.ToneAudioBuffers({
        urls: URLS, baseUrl: BASE,
        onload: () => this._set('ready'),
        onerror: () => this._set('error'),
      });
    }

    _set(s) { this.loaded = s === 'ready'; this.status = s; if (this.onstatus) this.onstatus(s); }

    /** The convolution reverb is the heaviest part of the audio graph: off removes it entirely (nothing is computed). */
    setReverb(on) {
      this.bus.disconnect();
      const old = this.reverb; this.reverb = null;
      if (old) setTimeout(() => { try { old.dispose(); } catch (e) {} }, 2500);        // let its tail ring out
      if (on) { this.reverb = new Tone.Reverb({ decay: 2.2, wet: 0.14 }).connect(this.master); this.bus.connect(this.reverb); }
      else this.bus.connect(this.master);
    }

    ensure() { Tone.start(); return (this.ctx = Tone.getContext().rawContext); }
    get now() { return Tone.now(); }
    setVolume(v) { this.volume = v; this.master.gain.rampTo(v, 0.03); }

    _build() {
      if (this.loaded) {
        const urls = {}; for (const k of Object.keys(URLS)) urls[k] = this.buffers.get(k);
        return { v: new Tone.Sampler({ urls, release: 0.8 }), kind: 'sampler' };
      }
      const v = new Tone.PolySynth(Tone.Synth, { maxPolyphony: 48, oscillator: { type: 'triangle' },
        envelope: { attack: 0.005, decay: 0.8, sustain: 0.15, release: 0.4 } });
      v.volume.value = -8;
      return { v, kind: 'synth' };
    }

    _voice() {
      // switch from the fallback synth to the piano as soon as samples are ready
      if (!this.cur || (this.cur.kind === 'synth' && this.loaded)) {
        const old = this.cur;
        const g = new Tone.Gain(1).connect(this.bus);
        const { v, kind } = this._build(); v.connect(g);
        this.cur = { v, g, kind };
        if (old) this._retire(old);
      }
      return this.cur.v;
    }

    /** when: Tone/AudioContext time (use .now + delay); dur: seconds of audio time. */
    play(midi, vel, when, dur) {
      const v = this._voice(); this.dirty = true;
      v.triggerAttackRelease(440 * Math.pow(2, (midi - 69) / 12), Math.max(0.05, dur), when, Math.max(0.05, vel));
    }

    /** Live (controller) notes use their own voice bank so seeks/pauses never cut the player's playing. */
    live(midi, vel, on) {
      const f = 440 * Math.pow(2, (midi - 69) / 12);
      if (on) {
        if (!this.liveV || (this.liveV.kind === 'synth' && this.loaded)) {
          const old = this.liveV;
          this.liveV = this._build(); this.liveV.v.connect(this.bus);
          if (old) { try { old.v.releaseAll(); } catch (e) {} setTimeout(() => { try { old.v.dispose(); } catch (e) {} }, 2000); }
        }
        this.liveV.v.triggerAttack(f, Tone.now(), Math.max(0.05, vel));
      } else if (this.liveV) this.liveV.v.triggerRelease(f, Tone.now());
    }

    _retire(o) {
      try { o.v.releaseAll(Tone.now()); } catch (e) { /* nothing playing */ }
      o.g.gain.rampTo(0, 0.04);                 // also silences notes scheduled but not yet started
      setTimeout(() => { try { o.v.dispose(); o.g.dispose(); } catch (e) {} }, 1500);
    }

    /** Drops the current voice bank (fading it out) — the next play() builds a fresh one, so nothing stays scheduled. */
    stopAll() {
      if (!this.dirty) return;
      this.dirty = false;
      const old = this.cur; this.cur = null;
      if (old) this._retire(old);
    }
  }

  root.Synth = ToneSynth;
})(window);

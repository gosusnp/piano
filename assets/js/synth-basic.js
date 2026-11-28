/* Small Web Audio piano-ish synth. All timing is given by the caller (derived from the single song clock);
 * stopAll() fades every voice, so seeks/pauses/speed changes can never leave stuck notes. */
(function (root) {
  'use strict';
  const MAX_VOICES = 96;

  class Synth {
    constructor() { this.ctx = null; this.voices = new Set(); this.volume = 0.8; }

    ensure() {
      if (!this.ctx) {
        const AC = root.AudioContext || root.webkitAudioContext;
        if (!AC) return null;
        const ctx = (this.ctx = new AC({ latencyHint: 'interactive' }));
        this.master = ctx.createGain();
        this.master.gain.value = this.volume;
        const comp = ctx.createDynamicsCompressor();
        this.master.connect(comp); comp.connect(ctx.destination);
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    }

    get now() { return this.ctx ? this.ctx.currentTime : 0; }

    setVolume(v) {
      this.volume = v;
      if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
    }

    /** when: AudioContext time; dur: seconds of audio time. */
    play(midi, vel, when, dur) {
      const ctx = this.ctx; if (!ctx) return;
      if (this.voices.size >= MAX_VOICES) this.voices.values().next().value.kill();

      const f = 440 * Math.pow(2, (midi - 69) / 12);
      const pos = (midi - 21) / 87;
      const t0 = Math.max(when, ctx.currentTime);
      const t1 = t0 + Math.max(0.06, dur);
      const peak = 0.3 * (0.2 + 0.8 * vel * vel) * (1 - 0.4 * pos);
      const tau = 1.8 - 1.3 * pos;

      const g = ctx.createGain(); g.gain.value = 0;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
      lp.frequency.value = Math.min(14000, f * (3 + 9 * vel)); lp.Q.value = 0.4;
      const o1 = ctx.createOscillator(); o1.type = 'triangle'; o1.frequency.value = f;
      const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2;
      const g2 = ctx.createGain(); g2.gain.value = 0.35;
      const o3 = ctx.createOscillator(); o3.type = 'sawtooth'; o3.frequency.value = f; o3.detune.value = 4;
      const g3 = ctx.createGain(); g3.gain.value = 0.12;
      o1.connect(lp); o2.connect(g2); g2.connect(lp); o3.connect(g3); g3.connect(lp);
      lp.connect(g); g.connect(this.master);

      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + 0.006);
      g.gain.setTargetAtTime(peak * 0.22, t0 + 0.006, tau);
      g.gain.setTargetAtTime(0, t1, 0.07);                     // release
      const oscs = [o1, o2, o3];
      oscs.forEach((o) => { o.start(t0); o.stop(t1 + 0.7); });

      const voice = {
        kill: () => {
          const n = ctx.currentTime;
          g.gain.cancelScheduledValues(n);
          g.gain.setTargetAtTime(0, n, 0.012);
          oscs.forEach((o) => { try { o.stop(n + 0.08); } catch (e) { /* already stopped */ } });
        },
      };
      o1.onended = () => { this.voices.delete(voice); try { g.disconnect(); lp.disconnect(); } catch (e) {} };
      this.voices.add(voice);
    }

    live(midi, vel, on) { if (on && this.ctx) this.play(midi, vel, this.ctx.currentTime, 1.5); }

    stopAll() { for (const v of [...this.voices]) v.kill(); }
  }

  root.BasicSynth = Synth;
})(window);

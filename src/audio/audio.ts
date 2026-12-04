// Son procédural (WebAudio) : souffle et ton qui montent avec la vitesse, frottement de glissade,
// pas, sauts, impacts. Démarre au premier geste de l'utilisateur (obligatoire sur mobile).
import type { ViewParams } from '../render/presentation';
import type { SimEvent } from '../sim/world';

export class Audio {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private windGain!: GainNode;
  private windFilter!: BiquadFilterNode;
  private slideGain!: GainNode;
  private slideFilter!: BiquadFilterNode;
  private toneOsc!: OscillatorNode;
  private toneGain!: GainNode;
  private noise!: AudioBuffer;
  private stepAcc = 0;

  constructor(private view: ViewParams) {}

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = this.view.volume;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);

    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // souffle
    const wn = ctx.createBufferSource(); wn.buffer = this.noise; wn.loop = true;
    this.windFilter = ctx.createBiquadFilter(); this.windFilter.type = 'bandpass'; this.windFilter.Q.value = 0.7; this.windFilter.frequency.value = 400;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    wn.connect(this.windFilter).connect(this.windGain).connect(this.master); wn.start();

    // frottement de glissade
    const sn = ctx.createBufferSource(); sn.buffer = this.noise; sn.loop = true; sn.playbackRate.value = 0.7;
    this.slideFilter = ctx.createBiquadFilter(); this.slideFilter.type = 'bandpass'; this.slideFilter.Q.value = 2; this.slideFilter.frequency.value = 1200;
    this.slideGain = ctx.createGain(); this.slideGain.gain.value = 0;
    sn.connect(this.slideFilter).connect(this.slideGain).connect(this.master); sn.start();

    // ton de vitesse
    this.toneOsc = ctx.createOscillator(); this.toneOsc.type = 'sawtooth'; this.toneOsc.frequency.value = 60;
    const tf = ctx.createBiquadFilter(); tf.type = 'lowpass'; tf.frequency.value = 600;
    this.toneGain = ctx.createGain(); this.toneGain.gain.value = 0;
    this.toneOsc.connect(tf).connect(this.toneGain).connect(this.master); this.toneOsc.start();
  }

  /** Appelé chaque image affichée. */
  update(speed: number, grounded: boolean, sliding: boolean, alive: boolean, moved: number, dt: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime, V = this.view;
    this.master.gain.setTargetAtTime(V.volume, t, 0.05);
    const f = alive ? Math.min(1, Math.max(0, (speed - 100) / 200)) : 0;
    this.windGain.gain.setTargetAtTime(f * f * 0.55 * V.wind, t, 0.08);
    this.windFilter.frequency.setTargetAtTime(250 + f * 2600, t, 0.08);
    this.toneGain.gain.setTargetAtTime(Math.max(0, f - 0.15) * 0.08 * V.speedTone, t, 0.1);
    this.toneOsc.frequency.setTargetAtTime(55 + f * 140, t, 0.1);
    const sl = alive && grounded && sliding && speed > 30 ? Math.min(1, speed / 150) : 0;
    this.slideGain.gain.setTargetAtTime(sl * 0.35 * V.sfx, t, 0.03);
    this.slideFilter.frequency.setTargetAtTime(700 + sl * 2200, t, 0.05);

    // pas de course
    if (alive && grounded && !sliding && speed > 30) {
      this.stepAcc += moved;
      if (this.stepAcc > 14) { this.stepAcc = 0; this.thud(0.07, 900 + Math.random() * 300, 0.03); }
    }
    void dt;
  }

  onEvents(events: SimEvent[]) {
    if (!this.ctx) return;
    for (const e of events) {
      switch (e.type) {
        case 'jump': this.sweep(240, 520, 0.09, 0.12, 'triangle'); this.thud(0.08, 1200, 0.03); break;
        case 'slidejump': this.sweep(200, 700, 0.12, 0.13, 'triangle'); this.thud(0.15, 2500, 0.08); break;
        case 'room': this.chime([660, 990], 0.08); break;
        case 'dash': this.thud(0.22, 2800, 0.13); this.sweep(520, 160, 0.12, 0.09, 'sawtooth'); break;
        case 'superjump': case 'superwalljump': this.sweep(180, 900, 0.2, 0.14, 'triangle'); this.boom(0.25, 90); break;
        case 'refill': this.chime([1320], 0.05); break;
        case 'hook': this.thud(0.16, 3500, 0.04); this.chime([1500, 2250], 0.04); break;
        case 'unhook': this.sweep(420, 260, 0.06, 0.05, 'triangle'); break;
        case 'walljump': this.sweep(280, 620, 0.1, 0.12, 'triangle'); this.thud(0.14, 1600, 0.05); break;
        case 'land': {
          const k = Math.min(1, e.v / 240);
          this.boom(0.12 + k * 0.55, 90 + k * 40);
          this.thud(0.08 + k * 0.25, 500 + k * 400, 0.06 + k * 0.08);
          break;
        }
        case 'slide': this.thud(0.15, 2500, 0.12); break;
        case 'bump': this.boom(Math.min(0.4, e.v / 400), 70); this.thud(0.2, 700, 0.06); break;
        case 'bonk': this.sweep(500, 300, 0.07, 0.1, 'square'); break;
        case 'death': this.sweep(320, 50, 0.45, 0.3, 'sawtooth'); this.thud(0.5, 400, 0.3); break;
        case 'respawn': this.sweep(300, 900, 0.18, 0.08, 'sine'); break;
        case 'finish': this.chime([523, 659, 784, 1047], 0.16); break;
      }
    }
  }

  private out(gain: number) {
    const g = this.ctx!.createGain();
    g.gain.value = gain * this.view.sfx;
    g.connect(this.master);
    return g;
  }

  private thud(gain: number, freq: number, dur: number) {
    const ctx = this.ctx!, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
    const g = this.out(gain);
    g.gain.setValueAtTime(gain * this.view.sfx, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g);
    src.start(t, Math.random() * 1.5, dur + 0.02);
  }

  private boom(gain: number, freq: number) {
    const ctx = this.ctx!, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(freq * 1.6, t);
    o.frequency.exponentialRampToValueAtTime(freq * 0.45, t + 0.18);
    const g = this.out(gain);
    g.gain.setValueAtTime(gain * this.view.sfx, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g); o.start(t); o.stop(t + 0.25);
  }

  private sweep(f0: number, f1: number, dur: number, gain: number, type: OscillatorType) {
    const ctx = this.ctx!, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = this.out(gain);
    g.gain.setValueAtTime(gain * this.view.sfx, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); o.start(t); o.stop(t + dur + 0.02);
  }

  private chime(freqs: number[], gain: number) {
    const ctx = this.ctx!, t0 = ctx.currentTime;
    freqs.forEach((f, i) => {
      const t = t0 + i * 0.07;
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      const g = this.out(gain);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain * this.view.sfx, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      o.connect(g); o.start(t); o.stop(t + 0.4);
    });
  }
}

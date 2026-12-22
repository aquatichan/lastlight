/** Everything you hear is synthesised here. There are no audio files. */
type Osc = OscillatorType;
const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

/** One progression per place: D minor in the city, wider over the water, major by dawn. */
const CHORDS: readonly (readonly number[])[][] = [
  [[50, 57, 60, 65], [46, 53, 58, 62], [41, 53, 57, 60], [48, 55, 58, 64]],
  [[43, 50, 58, 62], [50, 57, 60, 65], [46, 53, 57, 62], [48, 55, 60, 63]],
  [[41, 53, 57, 60], [48, 55, 60, 64], [50, 57, 60, 65], [46, 53, 58, 62]],
];
const LADDER = [62, 65, 67, 69, 72, 74, 77, 79, 81];

export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private tone!: BiquadFilterNode;
  private music!: GainNode;
  private feed!: GainNode;
  private rain!: GainNode;
  private noise!: AudioBuffer;
  private next = 0;
  private step = 0;
  private clackAt = 0;
  private feedStep = 0;
  private feedNext = 0;
  muted = false;
  act = 0;
  energy = 0;
  onReel = false;
  reelTime = 0;
  running = false;

  async start(): Promise<void> {
    if (!this.ctx) this.build();
    if (this.ctx!.state !== 'running') await this.ctx!.resume().catch(() => {});
  }

  private build(): void {
    const c = (this.ctx = new AudioContext({ latencyHint: 'interactive' }));
    const squash = c.createDynamicsCompressor();
    squash.threshold.value = -16;
    squash.ratio.value = 5;
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : 1.5;
    this.tone = c.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = 18000;
    this.tone.connect(squash).connect(this.master).connect(c.destination);
    const bus = (v: number) => { const g = c.createGain(); g.gain.value = v; g.connect(this.tone); return g; };
    this.music = bus(0.5);
    this.feed = bus(0);
    this.rain = bus(0.05);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const band = c.createBiquadFilter();
    band.type = 'highpass';
    band.frequency.value = 1400;
    src.connect(band).connect(this.rain);
    src.start();
    this.next = this.feedNext = this.clackAt = c.currentTime + 0.05;
  }

  setMuted(m: boolean): void { this.muted = m; if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 1.5, this.ctx.currentTime, 0.03); }
  suspend(): void { void this.ctx?.suspend(); }
  resume(): void { void this.ctx?.resume(); }

  private note(freq: number, at: number, len: number, vol: number, type: Osc, to: AudioNode = this.tone, bend = 0, attack = 0.006): void {
    const c = this.ctx!;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (bend) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * bend), at + len);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(vol, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g).connect(to);
    o.start(at);
    o.stop(at + len + 0.02);
  }
  private burst(at: number, len: number, vol: number, freq: number, q: number, type: BiquadFilterType = 'bandpass', to: AudioNode = this.tone, sweep = 1): void {
    const c = this.ctx!;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, at);
    if (sweep !== 1) f.frequency.exponentialRampToValueAtTime(freq * sweep, at + len);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    s.connect(f).connect(g).connect(to);
    s.start(at, Math.random());
    s.stop(at + len + 0.02);
  }

  /** Called every frame; schedules a little ahead. `pace` is how fast the rails are passing. */
  update(pace: number, wet: number, asleep: boolean): void {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const now = c.currentTime;
    this.tone.frequency.setTargetAtTime(asleep ? 260 : 18000, now, asleep ? 0.12 : 0.35);
    this.rain.gain.setTargetAtTime(0.055 * wet, now, 0.4);
    this.feed.gain.setTargetAtTime(this.onReel ? 0.5 : 0, now, 0.12);
    this.music.gain.setTargetAtTime(this.onReel ? 0.1 : 0.5, now, 0.15);
    if (this.next < now - 0.3) this.next = this.feedNext = this.clackAt = now;

    // da-dum, da-dum: the rails are the metronome.
    while (this.running && this.clackAt < now + 0.12) {
      const gap = 0.56 / Math.max(0.35, pace);
      for (const [d, v] of [[0, 1], [0.085, 0.75], [0.2, 0.42], [0.275, 0.32]] as const) {
        this.burst(this.clackAt + d, 0.045, 0.16 * v, 1700, 1.4);
        this.note(92, this.clackAt + d, 0.07, 0.17 * v, 'sine', this.tone, 0.6);
      }
      this.clackAt += gap;
    }
    while (this.next < now + 0.12) { this.beat(this.next); this.next += 60 / 112 / 4; this.step++; }
    while (this.feedNext < now + 0.12) { if (this.onReel) this.feedBeat(this.feedNext); this.feedNext += 60 / 128 / 4; this.feedStep++; }
  }

  private beat(at: number): void {
    const s = this.step % 16;
    const bars = CHORDS[this.act]!;
    const chord = bars[Math.floor(this.step / 16) % bars.length]!;
    if (s === 0) for (const n of chord) {
      this.note(hz(n), at, 2.3, 0.05, 'triangle', this.music, 0, 0.35);
      this.note(hz(n) * 1.004, at, 2.3, 0.022, 'sawtooth', this.music, 0, 0.5);
    }
    if (!this.running) { if (s % 8 === 4) this.note(hz(chord[(this.step >> 3) % 4]! + 24), at, 0.9, 0.05, 'sine', this.music); return; }
    if (s % 4 === 0) this.note(118, at, 0.16, 0.34, 'sine', this.music, 0.34);
    if (s === 0 || s === 6 || s === 10) this.note(hz(chord[0]! - 12), at, 0.24, 0.24, 'triangle', this.music);
    if (s % 4 === 2) this.burst(at, 0.035, 0.07, 7600, 0.8, 'highpass', this.music);
    if (this.energy > 1 && s % 2 === 0) {
      const n = chord[(s / 2 + (this.step >> 4)) % 4]! + 12 + (s % 8 === 6 ? 12 : 0);
      this.note(hz(n), at, 0.16, 0.045 + Math.min(0.045, this.energy * 0.006), 'square', this.music);
    }
    if (this.energy > 3 && (s === 4 || s === 12)) this.burst(at, 0.12, 0.15, 1900, 0.7, 'bandpass', this.music);
  }

  /** Catchy for four seconds. Then you notice it hasn't changed, and it's going flat. */
  private feedBeat(at: number): void {
    const s = this.feedStep % 16;
    const flat = Math.pow(2, -Math.min(5, this.reelTime * 0.42) / 12);
    const hook = [81, 0, 84, 0, 86, 84, 0, 81, 79, 0, 81, 0, 77, 0, 79, 0][s]!;
    if (hook) this.note(hz(hook) * flat, at, 0.13, 0.13, 'square', this.feed);
    if (s % 4 === 0) this.note(140, at, 0.12, 0.4, 'sine', this.feed, 0.3);
    if (s % 4 === 2) this.note(hz(s < 8 ? 45 : 41) * flat, at, 0.15, 0.24, 'sawtooth', this.feed);
    if (s === 4 || s === 12) this.burst(at, 0.09, 0.3, 2400, 0.6, 'bandpass', this.feed);
  }

  private get t(): number | null { return this.ctx?.state === 'running' ? this.ctx.currentTime : null; }

  jump(): void { const t = this.t; if (t !== null) { this.note(260, t, 0.13, 0.11, 'triangle', this.tone, 1.9); this.burst(t, 0.09, 0.07, 900, 0.7); } }
  dive(): void { const t = this.t; if (t !== null) this.burst(t, 0.22, 0.16, 2600, 0.9, 'bandpass', this.tone, 0.25); }
  land(hard: boolean): void { const t = this.t; if (t !== null) { this.note(hard ? 130 : 165, t, 0.13, hard ? 0.4 : 0.24, 'sine', this.tone, 0.42); this.burst(t, 0.07, hard ? 0.2 : 0.1, 620, 0.9); } }
  car(i: number): void { const t = this.t; if (t !== null) { const f = hz(LADDER[Math.min(i, LADDER.length - 1)]!); this.note(f, t, 0.26, 0.13, 'triangle'); this.note(f * 2, t, 0.12, 0.04, 'sine'); } }
  trip(): void { const t = this.t; if (t !== null) { this.note(1318, t, 0.1, 0.16, 'square'); this.note(988, t + 0.09, 0.16, 0.14, 'square'); this.burst(t, 0.16, 0.28, 420, 0.8); } }
  detach(near: boolean): void { const t = this.t; if (t !== null) { this.burst(t, 0.18, near ? 0.32 : 0.08, 2900, 3, 'bandpass', this.tone, 0.5); this.note(74, t, 0.24, near ? 0.36 : 0.08, 'sawtooth', this.tone, 0.6); } }
  heartbeat(): void { const t = this.t; if (t !== null) for (const d of [0, 0.16, 0.52, 0.68]) this.note(62, t + d, 0.13, d % 0.52 ? 0.38 : 0.55, 'sine', this.tone, 0.6); }
  save(): void { const t = this.t; if (t !== null) [69, 74, 81].forEach((n, i) => this.note(hz(n), t + i * 0.055, 0.3, 0.12, 'triangle')); }
  whistle(big: boolean): void {
    const t = this.t;
    if (t === null) return;
    const len = big ? 0.95 : 0.55;
    for (const n of [62, 65, 69, 74]) { this.note(hz(n) * 0.985, t, len, 0.062, 'sawtooth', this.tone, 1.018, 0.05); this.note(hz(n + 12), t, len, 0.04, 'sine', this.tone, 1.01, 0.04); }
    this.burst(t, len * 0.9, 0.12, 3300, 0.7, 'bandpass');
    this.burst(t + 0.02, 0.5, 0.16, 700, 0.5, 'lowpass');
  }
  reel(): void { const t = this.t; if (t !== null) [77, 81, 84, 89].forEach((n, i) => this.note(hz(n), t + i * 0.04, 0.2, 0.08, 'square')); }
  bell(): void { const t = this.t; if (t !== null) for (const d of [0, 0.42]) for (const [k, v] of [[1, 0.16], [2.76, 0.07], [5.4, 0.03]] as const) this.note(523 * k, t + d, 1.5 / Math.sqrt(k), v, 'sine'); }
  sleep(): void { const t = this.t; if (t !== null) { [69, 65, 62, 57].forEach((n, i) => this.note(hz(n), t + i * 0.16, 1.4, 0.13, 'sine', this.master)); this.breath(t + 0.6); } }
  private breath(t: number): void { this.burst(t, 1.1, 0.05, 480, 0.8, 'bandpass', this.master, 1.8); }
  wake(): void { const t = this.t; if (t !== null) [62, 69, 74, 78].forEach((n, i) => this.note(hz(n), t + i * 0.09, 1.2, 0.12, 'triangle', this.master)); }
  dawn(): void { const t = this.t; if (t !== null) [53, 60, 65, 69, 72, 77, 81].forEach((n, i) => this.note(hz(n), t + i * 0.13, 3.2, 0.1, 'triangle', this.tone, 0, 0.05)); }
  flap(n = 6): void { const t = this.t; if (t !== null) for (let i = 0; i < n; i++) this.burst(t + i * 0.048 + Math.random() * 0.01, 0.018, 0.075, 3000 + Math.random() * 1600, 1.6); }
  tap(): void { const t = this.t; if (t !== null) { this.burst(t, 0.03, 0.12, 2100, 1.6); this.note(330, t, 0.07, 0.07, 'triangle'); } }
}

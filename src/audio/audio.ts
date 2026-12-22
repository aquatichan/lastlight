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
  /** Turned down when a voice is talking over the game. */
  level = 2.1;
  act = 0;
  energy = 0;
  onReel = false;
  reelTime = 0;
  running = false;
  /** 0 to 1: the Sleeper is near, and everything else steps back. */
  hush = 0;
  tired = 0;
  airborne = false;
  /** How much birdsong. Only the morning sets this. */
  birds = 0;
  private wind!: GainNode;
  private birdAt = 0;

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
    this.master.gain.value = this.muted ? 0 : this.level;
    this.tone = c.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = 18000;
    // A chime can land on top of a whistle. The limiter keeps that from crackling.
    const limit = c.createDynamicsCompressor();
    limit.threshold.value = -5;
    limit.knee.value = 2;
    limit.ratio.value = 20;
    limit.attack.value = 0.001;
    limit.release.value = 0.12;
    const out = c.createGain();
    out.gain.value = 0.75;
    this.tone.connect(squash).connect(this.master).connect(limit).connect(out).connect(c.destination);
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
    band.frequency.value = 700;
    // Without a ceiling this is static, not rain.
    const roof = c.createBiquadFilter();
    roof.type = 'lowpass';
    roof.frequency.value = 2600;
    roof.Q.value = 0.3;
    src.connect(band).connect(roof).connect(this.rain);
    src.start();
    this.wind = bus(0);
    const air = c.createBufferSource();
    air.buffer = this.noise;
    air.loop = true;
    air.playbackRate.value = 0.6;
    const low = c.createBiquadFilter();
    low.type = 'bandpass';
    low.frequency.value = 340;
    low.Q.value = 0.8;
    const gust = c.createOscillator();
    const depth = c.createGain();
    gust.frequency.value = 0.21;
    depth.gain.value = 170;
    gust.connect(depth).connect(low.frequency);
    gust.start();
    air.connect(low).connect(this.wind);
    air.start();
    this.next = this.feedNext = this.clackAt = c.currentTime + 0.05;
  }

  setMuted(m: boolean): void { this.muted = m; if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : this.level, this.ctx.currentTime, 0.03); }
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
    // Tired ears: the world goes behind a wall long before your eyes do.
    const ears = 18000 * Math.pow(0.13, Math.max(0, (this.tired - 0.5) * 2)) * (1 - this.hush * 0.55);
    this.tone.frequency.setTargetAtTime(asleep ? 260 : ears, now, asleep ? 0.12 : 0.35);
    this.wind.gain.setTargetAtTime((this.running ? [0, 0.2, 0.14][this.act]! * (this.airborne ? 1.7 : 1) : 0) * (1 - this.hush * 0.7), now, 0.25);
    this.rain.gain.setTargetAtTime(0.055 * wet, now, 0.4);
    this.feed.gain.setTargetAtTime(this.onReel ? 0.5 : 0, now, 0.12);
    this.music.gain.setTargetAtTime(this.onReel ? 0.1 : 0.5 - this.hush * 0.14, now, 0.15);
    if (this.next < now - 0.3) this.next = this.feedNext = this.clackAt = now;

    // da-dum, da-dum: the rails are the metronome.
    while (this.running && this.clackAt < now + 0.12) {
      const gap = 0.56 / Math.max(0.35, pace);
      for (const [d, v] of [[0, 1], [0.085, 0.75], [0.2, 0.42], [0.275, 0.32]] as const) {
        // Loud under your feet, further off in the air, hollow over the water, soft by the sea.
        const k = v * (this.airborne ? 0.5 : 1) * (this.onReel ? 0.45 : 1) * (1 - this.hush * 0.75) * (this.act === 2 ? 0.75 : 1);
        this.burst(this.clackAt + d, 0.045, 0.16 * k, this.act === 1 ? 1150 : 1700, 1.4);
        this.note(this.act === 1 ? 74 : 92, this.clackAt + d, this.act === 1 ? 0.12 : 0.07, 0.17 * k, 'sine', this.tone, 0.6);
        if (this.act === 1 && d === 0) this.burst(this.clackAt, 0.34, 0.075 * k, 420, 5);
      }
      this.clackAt += gap;
    }
    if (this.birds > 0 && this.birdAt < now) { this.chirp(now + 0.05); this.birdAt = now + (0.25 + Math.random() * 1.1) / this.birds; }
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
    if (this.hush > 0.5) {
      // A lullaby, on the same chords. No drums.
      const n = [0, 2, 1, 3, 2, 1, 3, 2][(s >> 1) % 8]!;
      if (s % 2 === 0) this.note(hz(chord[n]! + 24), at, 0.7, 0.085, 'sine', this.music, 0, 0.02);
      return;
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
  /** Each ship in a row lifts the whistle a step. */
  whistle(big: boolean, combo = 1): void {
    const t = this.t;
    if (t === null) return;
    const lift = [0, 0, 2, 3, 5, 7][Math.min(5, combo)]!;
    const len = big ? 0.95 : 0.55;
    for (const n of [62, 65, 69, 74]) { this.note(hz(n + lift) * 0.985, t, len, 0.062, 'sawtooth', this.tone, 1.018, 0.05); this.note(hz(n + lift + 12), t, len, 0.04, 'sine', this.tone, 1.01, 0.04); }
    this.burst(t, len * 0.9, 0.12, 3300, 0.7, 'bandpass');
    this.burst(t + 0.02, 0.5, 0.16, 700, 0.5, 'lowpass');
  }
  reel(): void { const t = this.t; if (t !== null) [77, 81, 84, 89].forEach((n, i) => this.note(hz(n), t + i * 0.04, 0.2, 0.08, 'square')); }
  /** Station chime, then a low blue swell. Nothing else in the game sounds like this. */
  arriving(first: boolean): void {
    const t = this.t;
    if (t === null) return;
    [76, 72, 67].forEach((n, i) => { for (const [k, v] of [[1, 0.2], [2, 0.05], [3.01, 0.025]] as const) this.note(hz(n) * k, t + i * 0.42, 1.7 / k, v, 'sine', this.master); });
    if (first) for (const n of [41, 48, 53]) this.note(hz(n), t + 1.1, 3.4, 0.1, 'triangle', this.master, 0, 1.6);
  }
  board(first: boolean): void {
    const t = this.t;
    if (t === null) return;
    this.note(82, t, 0.7, 0.4, 'sine', this.master, 0.5);
    if (first) [65, 69, 72, 77].forEach((n, i) => this.note(hz(n), t + 0.1 + i * 0.2, 1.8, 0.09, 'sine', this.master, 0, 0.03));
  }
  falling(first: boolean): void {
    const t = this.t;
    if (t === null) return;
    const len = first ? 0.75 : 0.28;
    this.burst(t, len, 0.22, 1900, 0.8, 'bandpass', this.tone, 0.16);
    this.note(620, t, len, 0.09, 'sine', this.tone, 0.3);
  }
  near(): void { const t = this.t; if (t !== null) { this.burst(t, 0.1, 0.13, 3600, 1.2, 'bandpass', this.tone, 1.6); this.note(hz(88), t, 0.12, 0.06, 'triangle'); } }
  tick(k: number): void { const t = this.t; if (t !== null) this.note(420 + k * 520, t, 0.035, 0.06, 'triangle'); }
  stamp(good: boolean): void {
    const t = this.t;
    if (t === null) return;
    this.note(good ? 110 : 70, t, 0.3, 0.5, 'sine', this.tone, 0.45);
    this.burst(t, 0.08, 0.3, 900, 0.7);
    (good ? [65, 69, 72, 77, 81] : [57, 56]).forEach((n, i) => this.note(hz(n), t + 0.05 + i * 0.05, good ? 1.4 : 0.9, 0.1, 'triangle'));
  }
  private chirp(t: number): void {
    const base = 2300 + Math.random() * 1900;
    const n = 1 + Math.floor(Math.random() * 4);
    const vol = 0.018 + Math.random() * 0.028;
    for (let i = 0; i < n; i++) this.note(base * (1 + (i % 2) * 0.12), t + i * 0.11, 0.075, vol, 'sine', this.tone, Math.random() < 0.6 ? 1.35 : 0.75, 0.012);
  }
  sleep(): void { const t = this.t; if (t !== null) { [69, 65, 62, 57].forEach((n, i) => this.note(hz(n), t + i * 0.16, 1.4, 0.13, 'sine', this.master)); this.breath(t + 0.6); } }
  private breath(t: number): void { this.burst(t, 1.1, 0.05, 480, 0.8, 'bandpass', this.master, 1.8); }
  wake(): void { const t = this.t; if (t !== null) [62, 69, 74, 78].forEach((n, i) => this.note(hz(n), t + i * 0.09, 1.2, 0.12, 'triangle', this.master)); }
  dawn(rested: boolean): void { const t = this.t; if (t !== null) (rested ? [53, 60, 65, 69, 72, 77, 81] : [50, 57, 62, 65]).forEach((n, i) => this.note(hz(n), t + i * 0.13, 3.2, 0.1, 'triangle', this.tone, 0, 0.05)); }
  flap(n = 6): void { const t = this.t; if (t !== null) for (let i = 0; i < n; i++) this.burst(t + i * 0.048 + Math.random() * 0.01, 0.018, 0.075, 3000 + Math.random() * 1600, 1.6); }
  tap(): void { const t = this.t; if (t !== null) { this.burst(t, 0.03, 0.12, 2100, 1.6); this.note(330, t, 0.07, 0.07, 'triangle'); } }
}

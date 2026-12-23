/** Gerçek kayıtlar (public/sounds, kaynakları KAYNAKLAR.md); oyun içi kısa efektler dosyasız, sentezlenir */
const SAMPLES = ['trampet', 'dum-tis', 'vizt', 'fanfar', 'kazanan'] as const;
export type SampleName = (typeof SAMPLES)[number];
/** Trampet kaydında son vuruşun yeri (sn) */
const ROLL_HIT = 4.04;

/** Ses efektleri. İlk "Başlat" tıklamasıyla açılır. */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  muted = false;
  private lastPlayed = new Map<string, number>();
  private samples = new Map<string, AudioBuffer>();

  /** Aynı efekt çok sık gelirse (ör. 6 araba aynı anda çarpışınca) tek sefer çalsın. */
  private gate(name: string, gapSec: number): boolean {
    const now = performance.now() / 1000;
    if (now - (this.lastPlayed.get(name) ?? -1e9) < gapSec) return false;
    this.lastPlayed.set(name, now);
    return true;
  }

  unlock() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      for (const name of SAMPLES) void this.load(name);
    }
    void this.ctx.resume();
  }

  private async load(name: SampleName) {
    try {
      const res = await fetch(`/sounds/${name}.mp3`);
      this.samples.set(name, await this.ctx!.decodeAudioData(await res.arrayBuffer()));
    } catch (err) {
      console.warn(`Ses yüklenemedi: ${name}`, err);
    }
  }

  /** Kayıt çalar. from: başlangıç (sn) · seconds: bu kadar çalıp söner. Yüklenmediyse false. */
  sample(name: SampleName, o: { vol?: number; from?: number; seconds?: number } = {}): boolean {
    const ctx = this.ctx;
    const buf = this.samples.get(name);
    if (!ctx || !this.master || this.muted || !buf) return false;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    const vol = o.vol ?? 1;
    const t = ctx.currentTime;
    g.gain.setValueAtTime(vol, t);
    src.connect(g).connect(this.master);
    const from = o.from ?? 0;
    if (o.seconds !== undefined && o.seconds < buf.duration - from) {
      const fade = Math.min(1.2, o.seconds * 0.5);
      g.gain.setValueAtTime(vol, t + o.seconds - fade);
      g.gain.linearRampToValueAtTime(0, t + o.seconds);
    }
    // stop, start'tan önce çağrılırsa tarayıcı hata verir
    src.start(t, from);
    if (o.seconds !== undefined) src.stop(t + o.seconds + 0.05);
    return true;
  }

  setVolume(v: number) {
    if (this.master) this.master.gain.value = v;
  }

  tone(freq: number, dur = 0.15, type: OscillatorType = 'square', vol = 0.25, slideTo?: number, delay = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  noise(dur = 0.3, vol = 0.3, filterFreq = 1200) {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted) return;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = filterFreq;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(this.master);
    src.start();
  }

  join() { this.tone(660, 0.08, 'triangle', 0.25); this.tone(990, 0.12, 'triangle', 0.25, undefined, 0.08); }
  leave() { this.tone(440, 0.15, 'triangle', 0.2, 220); }
  jump() {
    if (!this.gate('jump', 0.08)) return;
    this.tone(320, 0.12, 'square', 0.08, 640); }
  beep() {
    if (!this.gate('beep', 0.3)) return;
    this.tone(520, 0.18, 'square', 0.22); }
  go() { this.tone(1040, 0.45, 'square', 0.25); }
  pickup() {
    if (!this.gate('pickup', 0.12)) return;
    [880, 1175, 1568].forEach((f, i) => this.tone(f, 0.08, 'triangle', 0.18, undefined, i * 0.05)); }
  boost() {
    if (!this.gate('boost', 0.2)) return;
    this.tone(180, 0.6, 'sawtooth', 0.2, 900); this.noise(0.5, 0.25, 2500); }
  throwIt() {
    if (!this.gate('throw', 0.15)) return;
    this.tone(700, 0.2, 'sine', 0.2, 300); }
  hit() {
    if (!this.gate('hit', 0.18)) return;
    this.noise(0.35, 0.5, 600); this.tone(160, 0.25, 'square', 0.2, 60); }
  slip() {
    if (!this.gate('slip', 0.25)) return;
    this.tone(1200, 0.5, 'sine', 0.15, 300); }
  bump() {
    if (!this.gate('bump', 0.3)) return;
    this.noise(0.12, 0.25, 300); }
  secret() { [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.12, 'triangle', 0.2, undefined, i * 0.06)); }
  finish() { [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.18, 'square', 0.2, undefined, i * 0.09)); }
  tick() { this.tone(1500, 0.03, 'square', 0.06); }
  /** Bozukluk toplandı */
  coin() { this.tone(988, 0.06, 'square', 0.12); this.tone(1319, 0.14, 'square', 0.12, undefined, 0.06); }
  /** Elektrik kesintisi */
  zap() { this.tone(180, 0.5, 'sawtooth', 0.22, 40); this.noise(0.35, 0.25, 3000); }
  /** Zabıta sireni */
  siren() { [0, 0.28, 0.56].forEach((d) => { this.tone(740, 0.14, 'square', 0.14, undefined, d); this.tone(990, 0.14, 'square', 0.14, undefined, d + 0.14); }); }
  /** Nazar / metrobüs başladı */
  power() { [523, 784, 1047, 1568].forEach((f, i) => this.tone(f, 0.1, 'triangle', 0.18, undefined, i * 0.05)); }
  /** Drift başladı: kısa lastik cızırtısı */
  drift() {
    if (!this.gate('drift', 0.25)) return;
    this.noise(0.22, 0.12, 2600);
  }
  /** Mini-turbo: seviye yükseldikçe daha tiz ve uzun (1 mavi, 2 turuncu, 3 mor) */
  turbo(level: number) {
    this.tone(300 + level * 140, 0.2 + level * 0.08, 'sawtooth', 0.16, 900 + level * 300);
    this.noise(0.18 + level * 0.06, 0.14, 1500);
  }
  /** Roket start */
  rocket() {
    this.tone(220, 0.55, 'sawtooth', 0.2, 1200);
    this.noise(0.5, 0.25, 1800);
  }
  fanfare() {
    if (this.sample('fanfar', { vol: 0.8 })) return;
    const notes = [523, 523, 523, 659, 784, 659, 784, 1047];
    notes.forEach((f, i) => this.tone(f, 0.22, 'square', 0.2, undefined, i * 0.16));
  }
  /** Trampet: son vuruşu tam seconds sonra gelir */
  drumroll(seconds = 2) {
    this.sample('trampet', { from: Math.max(0.2, ROLL_HIT - seconds) });
  }
  whoosh() {
    if (!this.gate('whoosh', 0.5)) return;
    this.noise(0.4, 0.2, 900); }

  engine(on: boolean, intensity = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    if (on && !this.engineOsc) {
      this.engineOsc = ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineGain = ctx.createGain();
      this.engineGain.gain.value = 0;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 500;
      this.engineOsc.connect(f).connect(this.engineGain).connect(this.master);
      this.engineOsc.start();
    }
    if (!on && this.engineOsc) {
      this.engineOsc.stop();
      this.engineOsc = null;
      this.engineGain = null;
      return;
    }
    if (this.engineOsc && this.engineGain) {
      this.engineOsc.frequency.setTargetAtTime(55 + intensity * 90, ctx.currentTime, 0.1);
      this.engineGain.gain.setTargetAtTime(this.muted ? 0 : 0.05 + intensity * 0.05, ctx.currentTime, 0.1);
    }
  }
}

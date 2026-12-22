import type { Vector3 } from "three";

const LOUDEST = 0.75;

/** Synthesised sound. The enemy is heard from where it really is: vital in a blind fight. */
export class Sound {
  private ctx?: BaseAudioContext;
  private master?: GainNode;
  /** Weapons go through a saturating stage that makes them fat and loud. */
  private drive?: WaveShaperNode;
  private engineGain?: GainNode;
  private engineFilter?: BiquadFilterNode;
  private noise?: AudioBuffer;
  private enemy?: { panner: PannerNode; gain: GainNode; filter: BiquadFilterNode };
  private nextAlarm = 0;
  private level = LOUDEST;

  constructor(private readonly createContext: () => BaseAudioContext = () => new AudioContext()) {}

  /** Must be called from a click: browsers block sound until then. */
  start(): void {
    if (this.ctx) {
      if (this.ctx instanceof AudioContext) void this.ctx.resume();
      return;
    }
    const ctx = this.createContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.level;
    // Glues the layers together and keeps a busy fight from clipping.
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.ratio.value = 5;
    compressor.attack.value = 0.002;
    compressor.release.value = 0.12;
    this.master.connect(compressor).connect(ctx.destination);

    this.drive = ctx.createWaveShaper();
    this.drive.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(((i - 512) / 512) * 3.2));
    this.drive.oversample = "2x";
    this.drive.connect(this.master);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = "lowpass";
    this.engineFilter.frequency.value = 120;
    this.engineFilter.connect(this.engineGain).connect(this.master);
    for (const frequency of [41, 55.5, 82.4]) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = frequency;
      const gain = ctx.createGain();
      gain.gain.value = 0.22;
      osc.connect(gain).connect(this.engineFilter);
      osc.start();
    }
    const rumble = ctx.createBufferSource();
    rumble.buffer = this.noise;
    rumble.loop = true;
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0.3;
    rumble.connect(rumbleGain).connect(this.engineFilter);
    rumble.start();

    // The hunter's two engines: higher, slightly detuned, beating against each other.
    const panner = this.panner(90);
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 260;
    filter.Q.value = 0.8;
    filter.connect(gain).connect(panner);
    for (const frequency of [92, 95.5, 184]) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = frequency;
      osc.connect(filter);
      osc.start();
    }
    this.enemy = { panner, gain, filter };
  }

  pause(): void {
    if (this.ctx instanceof AudioContext) void this.ctx.suspend();
  }

  /** `volume` is 0 .. 1. */
  setVolume(volume: number, muted: boolean): void {
    this.level = muted ? 0 : volume * LOUDEST;
    if (this.ctx) this.master!.gain.setTargetAtTime(this.level, this.ctx.currentTime, 0.03);
  }

  engine(throttle: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.engineGain!.gain.setTargetAtTime(0.1 + throttle * 0.32, now, 0.12);
    this.engineFilter!.frequency.setTargetAtTime(110 + throttle * 420, now, 0.15);
  }

  crossing(): void {
    this.burst("bandpass", 300, 2600, 0.55, 0.5);
  }

  impact(strength: number): void {
    this.burst("lowpass", 700, 60, 0.6, 0.5 + strength * 0.6);
  }

  /** `position` is relative to the pilot's head. */
  enemyEngine(position: Vector3, throttle: number, audible: boolean): void {
    if (!this.ctx || !this.enemy) return;
    const now = this.ctx.currentTime;
    const { panner, gain, filter } = this.enemy;
    this.aimPanner(panner, position);
    gain.gain.setTargetAtTime(audible ? 0.75 + throttle * 1.5 : 0, now, 0.15);
    filter.frequency.setTargetAtTime(230 + throttle * 380, now, 0.2);
  }

  /** Beeps faster the closer the torpedo is. Call every frame while one is near. */
  torpedoAlarm(distance: number): void {
    if (!this.ctx || this.ctx.currentTime < this.nextAlarm) return;
    this.nextAlarm = this.ctx.currentTime + 0.09 + distance / 900;
    this.tone("square", 1250, 1250, 0.06, 0.16);
  }

  /** Three layers: a hard crack, the falling zap and a low thump underneath. */
  phaser(at?: Vector3): void {
    const v = at ? 2 : 1;
    // No two shots alike, or rapid fire turns into a buzz.
    const pitch = 0.92 + 0.16 * Math.random();
    this.burst("highpass", 3200, 1200, 0.045, v * 1.5, at, true);
    this.tone("sawtooth", 2300 * pitch, 170, 0.13, v * 0.75, at, 0, true);
    this.tone("square", 1150 * pitch, 85, 0.1, v * 0.45, at, 0, true);
    this.tone("sine", 210, 48, 0.12, v * 1.1, at, 0, true);
  }

  /** A heavy launch tube: clunk, deep punch, then the roar leaving the ship. */
  torpedo(at?: Vector3): void {
    const v = at ? 2.4 : 1;
    this.burst("bandpass", 2200, 700, 0.05, v * 0.9, at, true);
    this.tone("square", 130, 60, 0.09, v * 0.5, at, 0, true);
    this.tone("sine", 190, 30, 0.55, v * 1.5, at, 0, true);
    this.burst("lowpass", 2800, 120, 0.75, v * 0.95, at, true);
    this.tone("sawtooth", 420, 55, 0.5, v * 0.3, at, 0.03, true);
  }

  explosion(size: number, at: Vector3): void {
    this.burst("highpass", 1800, 500, 0.07, 1.6, at, true);
    this.tone("sine", 130, 24, 0.5 + size * 0.45, 2.4 + size, at, 0, true);
    this.burst("lowpass", 1700, 45, 0.7 + size * 0.6, 2.4 + size * 1.4, at, true);
  }

  /** Dry metallic tick, or a crunch for a torpedo: the shot landed. */
  hitConfirmed(heavy: boolean): void {
    this.tone("square", 2100, 1500, 0.045, 0.2);
    if (!heavy) return;
    this.tone("square", 900, 140, 0.2, 0.4, undefined, 0.02, true);
    this.burst("bandpass", 900, 200, 0.3, 0.8, undefined, true);
  }

  lock(on: boolean): void {
    this.tone("square", on ? 700 : 900, on ? 1400 : 450, 0.12, 0.14);
  }

  cloak(on: boolean): void {
    this.tone("sine", on ? 900 : 180, on ? 160 : 900, 0.5, 0.35);
  }

  hyperspace(): void {
    this.tone("sawtooth", 80, 2600, 0.5, 0.2);
    this.burst("bandpass", 200, 5000, 0.6, 0.5);
  }

  refused(): void {
    this.tone("square", 150, 120, 0.13, 0.2);
  }

  result(won: boolean): void {
    const notes = won ? [392, 523, 659, 784] : [330, 262, 208, 165];
    notes.forEach((f, i) => this.tone("square", f, f, 0.24, 0.16, undefined, i * 0.15));
  }

  private panner(reference: number): PannerNode {
    const panner = this.ctx!.createPanner();
    panner.panningModel = "HRTF";
    panner.distanceModel = "inverse";
    panner.refDistance = reference;
    panner.rolloffFactor = 1.3;
    panner.connect(this.master!);
    return panner;
  }

  private aimPanner(panner: PannerNode, { x, y, z }: Vector3): void {
    const now = this.ctx!.currentTime;
    panner.positionX.setTargetAtTime(x, now, 0.03);
    panner.positionY.setTargetAtTime(y, now, 0.03);
    panner.positionZ.setTargetAtTime(z, now, 0.03);
  }

  /** Where a one-shot goes: straight to the speakers or to a place in space. */
  private output(at: Vector3 | undefined, driven: boolean): AudioNode {
    if (!at) return driven ? this.drive! : this.master!;
    const panner = this.panner(80);
    panner.positionX.value = at.x;
    panner.positionY.value = at.y;
    panner.positionZ.value = at.z;
    return panner;
  }

  private tone(
    type: OscillatorType,
    from: number,
    to: number,
    seconds: number,
    volume: number,
    at?: Vector3,
    delay = 0,
    driven = false,
  ): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, now);
    osc.frequency.exponentialRampToValueAtTime(to, now + seconds);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + seconds);
    const out = this.output(at, driven);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + seconds);
    if (at) osc.onended = () => out.disconnect();
  }

  private burst(type: BiquadFilterType, from: number, to: number, seconds: number, volume: number, at?: Vector3, driven = false) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noise!;
    source.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(from, now);
    filter.frequency.exponentialRampToValueAtTime(to, now + seconds);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + seconds);
    const out = this.output(at, driven);
    source.connect(filter).connect(gain).connect(out);
    if (at) source.onended = () => out.disconnect();
    // Start somewhere random in the noise, so repeats differ.
    source.start(now, Math.random() * 1.5);
    source.stop(now + seconds);
  }
}

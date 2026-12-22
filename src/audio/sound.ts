import type { Vector3 } from "three";

/** Synthesised sound. The enemy is heard from where it really is: vital in a blind fight. */
export class Sound {
  private ctx?: AudioContext;
  private master?: GainNode;
  private engineGain?: GainNode;
  private engineFilter?: BiquadFilterNode;
  private noise?: AudioBuffer;
  private enemy?: { panner: PannerNode; gain: GainNode; filter: BiquadFilterNode };
  private nextAlarm = 0;
  private isMuted = false;

  /** Must be called from a click: browsers block sound until then. */
  start(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.isMuted ? 0 : 0.6;
    this.master.connect(ctx.destination);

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
    void this.ctx?.suspend();
  }

  set muted(value: boolean) {
    this.isMuted = value;
    if (this.ctx) this.master!.gain.setTargetAtTime(value ? 0 : 0.6, this.ctx.currentTime, 0.03);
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

  phaser(at?: Vector3): void {
    this.tone("sawtooth", 1900, 240, 0.2, at ? 1.2 : 0.28, at);
  }

  torpedo(at?: Vector3): void {
    this.tone("sine", 620, 90, 0.42, at ? 2 : 0.55, at);
    this.burst("bandpass", 1400, 300, 0.35, at ? 1.4 : 0.3, at);
  }

  explosion(size: number, at: Vector3): void {
    this.burst("lowpass", 900, 40, 0.7 + size * 0.5, 1.6 + size * 1.4, at);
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
  private output(at?: Vector3): AudioNode {
    if (!at) return this.master!;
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
    const out = this.output(at);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + seconds);
    if (at) osc.onended = () => out.disconnect();
  }

  private burst(type: BiquadFilterType, from: number, to: number, seconds: number, volume: number, at?: Vector3) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noise!;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(from, now);
    filter.frequency.exponentialRampToValueAtTime(to, now + seconds);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + seconds);
    const out = this.output(at);
    source.connect(filter).connect(gain).connect(out);
    if (at) source.onended = () => out.disconnect();
    source.start();
    source.stop(now + seconds);
  }
}

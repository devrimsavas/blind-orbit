/** Synthesised cockpit sound: engine hum, membrane whoosh and hull impact. */
export class Sound {
  private ctx?: AudioContext;
  private master?: GainNode;
  private engineGain?: GainNode;
  private engineFilter?: BiquadFilterNode;
  private noise?: AudioBuffer;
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

  private burst(type: BiquadFilterType, from: number, to: number, seconds: number, volume: number) {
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
    source.connect(filter).connect(gain).connect(this.master!);
    source.start();
    source.stop(now + seconds);
  }
}

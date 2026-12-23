// Every sound is synthesised with WebAudio — no audio files. The engine
// is a pair of oscillators whose pitch follows the kart, drift is filtered
// noise, and the one-shots (pickup, boost, hit, countdown, fanfare) are
// short envelopes. The context starts on the first input, as browsers ask.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensureStarted() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    this.master.connect(ctx.destination);

    // Engine: sawtooth growl plus a square sub, through a lowpass.
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 700;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter.connect(this.engineGain).connect(this.master);
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 70;
    this.engineSub = ctx.createOscillator();
    this.engineSub.type = 'square';
    this.engineSub.frequency.value = 35;
    this.engineOsc.connect(this.engineFilter);
    this.engineSub.connect(this.engineFilter);
    this.engineOsc.start();
    this.engineSub.start();

    // Drift / skid: looped white noise through a bandpass.
    const len = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = white * 0.55 + last * 2.2;
    }
    this.noiseBuffer = buffer;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    this.skidFilter = ctx.createBiquadFilter();
    this.skidFilter.type = 'bandpass';
    this.skidFilter.frequency.value = 1100;
    this.skidFilter.Q.value = 0.8;
    this.skidGain = ctx.createGain();
    this.skidGain.gain.value = 0;
    noise.connect(this.skidFilter).connect(this.skidGain).connect(this.master);
    noise.start();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.55;
    return this.muted;
  }

  // speedRatio 0..1.2, drifting 0..1, running = race under way.
  updateEngine(speedRatio, drifting, running) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const pitch = 62 + speedRatio * 210;
    this.engineOsc.frequency.setTargetAtTime(pitch, t, 0.05);
    this.engineSub.frequency.setTargetAtTime(pitch / 2, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(500 + speedRatio * 1600, t, 0.08);
    this.engineGain.gain.setTargetAtTime(running ? 0.05 + speedRatio * 0.045 : 0.015, t, 0.1);
    this.skidGain.gain.setTargetAtTime(drifting * 0.11, t, 0.05);
    this.skidFilter.frequency.setTargetAtTime(900 + drifting * 700, t, 0.05);
  }

  tone(freq, dur, type = 'sine', gain = 0.16, slideTo = null, delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  noiseBurst(dur, gain = 0.2, freq = 1600, delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  countdownBeep(final) {
    this.tone(final ? 880 : 440, final ? 0.42 : 0.16, 'square', 0.12);
  }

  pickup() {
    [660, 880, 1320].forEach((f, i) => this.tone(f, 0.14, 'triangle', 0.15, null, i * 0.06));
  }

  rouletteTick() {
    this.tone(1200, 0.04, 'square', 0.05);
  }

  boost() {
    this.noiseBurst(0.55, 0.22, 700);
    this.tone(220, 0.5, 'sawtooth', 0.07, 880);
  }

  driftReady() {
    this.tone(1560, 0.12, 'triangle', 0.12, 2090);
  }

  hit() {
    this.noiseBurst(0.28, 0.3, 320);
    this.tone(160, 0.3, 'square', 0.14, 60);
  }

  spinOut() {
    this.tone(900, 0.7, 'triangle', 0.14, 180);
    this.noiseBurst(0.5, 0.12, 900);
  }

  wallScrape() {
    this.noiseBurst(0.14, 0.16, 2400);
  }

  lapChime() {
    [784, 1046].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.14, null, i * 0.11));
  }

  positionUp() {
    this.tone(587, 0.12, 'triangle', 0.12);
    this.tone(880, 0.18, 'triangle', 0.12, null, 0.09);
  }

  fanfare() {
    [523, 659, 784, 1046, 784, 1046].forEach((f, i) =>
      this.tone(f, 0.34, 'triangle', 0.16, null, i * 0.16));
  }
}

/**
 * Web Audio API procedural sound and ambience manager.
 * Provides separate Music/Ambience and SFX gain controls,
 * spatial waterfall proximity attenuation, and all required combat/event effects.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private waterfallGain: GainNode | null = null;
  private caveAmbienceStarted = false;
  private noiseBuffer: AudioBuffer | null = null;
  private crystalTimer = 0;

  private musicVolume = 0.55;
  private sfxVolume = 0.75;
  private isPaused = false;

  unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicVolume;
      this.sfxGain.gain.value = this.sfxVolume;

      this.musicGain.connect(this.ctx.destination);
      this.sfxGain.connect(this.ctx.destination);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx, 2.5);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    if (!this.caveAmbienceStarted) {
      this.startCaveAmbience();
    }
  }

  setMusicVolume(vol: number): void {
    this.musicVolume = Math.max(0, Math.min(1, vol));
    if (this.musicGain && this.ctx) {
      const target = this.isPaused ? this.musicVolume * 0.25 : this.musicVolume;
      this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.06);
    }
  }

  setSfxVolume(vol: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, vol));
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.04);
    }
  }

  getMusicVolume(): number {
    return this.musicVolume;
  }

  getSfxVolume(): number {
    return this.sfxVolume;
  }

  setPaused(paused: boolean): void {
    this.isPaused = paused;
    if (this.musicGain && this.ctx) {
      const target = paused ? this.musicVolume * 0.22 : this.musicVolume;
      this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.12);
    }
  }

  private createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Pink-ish noise for warm waterfall & fire texture
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.4));
    }
    return buffer;
  }

  private startCaveAmbience(): void {
    if (!this.ctx || !this.musicGain || !this.noiseBuffer) return;
    this.caveAmbienceStarted = true;
    const now = this.ctx.currentTime;

    // 1. Deep resonant underground cave pad drone
    const padBus = this.ctx.createGain();
    padBus.gain.value = 0.16;
    const padFilter = this.ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 340;
    padBus.connect(padFilter);
    padFilter.connect(this.musicGain);

    const droneFreqs = [65.41, 98.0, 146.83, 196.0]; // C2, G2, D3, G3 mysterious open fifths
    droneFreqs.forEach((freq, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.value = freq;

      const oscGain = this.ctx.createGain();
      oscGain.gain.value = idx === 0 ? 0.36 : 0.14;

      // Subtle breathing LFO
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 0.08 + idx * 0.03;
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.value = 0.04;
      lfo.connect(lfoGain);
      lfoGain.connect(oscGain.gain);

      osc.connect(oscGain);
      oscGain.connect(padBus);
      osc.start(now);
      lfo.start(now);
    });

    // 2. Continuous waterfall ambience (distance-modulated in update())
    const wfSource = this.ctx.createBufferSource();
    wfSource.buffer = this.noiseBuffer;
    wfSource.loop = true;

    const wfFilter = this.ctx.createBiquadFilter();
    wfFilter.type = 'bandpass';
    wfFilter.frequency.value = 780;
    wfFilter.Q.value = 0.65;

    this.waterfallGain = this.ctx.createGain();
    this.waterfallGain.gain.value = 0.09;

    wfSource.connect(wfFilter);
    wfFilter.connect(this.waterfallGain);
    this.waterfallGain.connect(this.musicGain);
    wfSource.start(now);
  }

  /**
   * Called per frame to modulate waterfall proximity and trigger gentle crystal chimes.
   */
  update(delta: number, distanceToWaterfall: number): void {
    if (!this.ctx || !this.caveAmbienceStarted || this.isPaused) return;

    if (this.waterfallGain) {
      const proximity = Math.max(0.03, Math.min(0.28, 1.8 / (distanceToWaterfall + 4.5)));
      this.waterfallGain.gain.setTargetAtTime(proximity, this.ctx.currentTime, 0.15);
    }

    // Subtle crystal environmental ambience chime every 3.5 - 6.5s
    this.crystalTimer -= delta;
    if (this.crystalTimer <= 0) {
      this.crystalTimer = 3.6 + Math.random() * 3.4;
      this.playCrystalShimmer();
    }
  }

  private playCrystalShimmer(): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 987.77, 1174.66, 1318.51];
    const freq = notes[Math.floor(Math.random() * notes.length)];

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.045, now + 0.09);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.2);

    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + 2.3);
  }

  playMoveHop(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160 + Math.random() * 25, now);
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.09);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playJump(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.16);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  playPlayerAttack(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Watery magicule slash whoosh
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(320, now + 0.18);
    filter.Q.value = 1.6;

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.32, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + 0.2);

    // Crisp tone accent
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.14);
    const oGain = this.ctx.createGain();
    oGain.gain.setValueAtTime(0.16, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(oGain);
    oGain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playWolfGrowl(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.linearRampToValueAtTime(84, now + 0.42);
    osc.frequency.linearRampToValueAtTime(70, now + 0.62);

    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 26;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 18;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + 0.68);
    lfo.stop(now + 0.68);
  }

  playWolfBite(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.16);

    const oGain = this.ctx.createGain();
    oGain.gain.setValueAtTime(0.28, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(oGain);
    oGain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.19);

    const snap = this.ctx.createBufferSource();
    snap.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 900;
    const sGain = this.ctx.createGain();
    sGain.gain.setValueAtTime(0.35, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    snap.connect(filter);
    filter.connect(sGain);
    sGain.connect(this.sfxGain);
    snap.start(now);
    snap.stop(now + 0.11);
  }

  playPlayerDamage(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.22);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 500;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.26, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  playEnemyDamage(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.15);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.17);

    const burst = this.ctx.createBufferSource();
    burst.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1100;
    const bGain = this.ctx.createGain();
    bGain.gain.setValueAtTime(0.22, now);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    burst.connect(bp);
    bp.connect(bGain);
    bGain.connect(this.sfxGain);
    burst.start(now);
    burst.stop(now + 0.13);
  }

  playFireballLaunch(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(1600, now + 0.12);
    filter.frequency.exponentialRampToValueAtTime(360, now + 0.42);
    filter.Q.value = 1.1;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.42, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + 0.46);

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.35);
    const oGain = this.ctx.createGain();
    oGain.gain.setValueAtTime(0.16, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(oGain);
    oGain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.37);
  }

  playFireballImpact(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Sub-bass explosion thump
    const boom = this.ctx.createOscillator();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(145, now);
    boom.frequency.exponentialRampToValueAtTime(34, now + 0.45);
    const bGain = this.ctx.createGain();
    bGain.gain.setValueAtTime(0.45, now);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    boom.connect(bGain);
    bGain.connect(this.sfxGain);
    boom.start(now);
    boom.stop(now + 0.5);

    // Fiery burst crackle
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1800, now);
    lp.frequency.exponentialRampToValueAtTime(240, now + 0.52);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.46, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.54);
    noise.connect(lp);
    lp.connect(nGain);
    nGain.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + 0.56);
  }

  playAbilityUnlock(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const notes = [392.0, 493.88, 587.33, 783.99, 987.77]; // G major ascending chime
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + idx * 0.095;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.22, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.72);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.76);
    });
  }

  playVictory(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const progression = [
      { freq: 261.63, delay: 0, dur: 0.35 },
      { freq: 329.63, delay: 0.14, dur: 0.35 },
      { freq: 392.0, delay: 0.28, dur: 0.4 },
      { freq: 523.25, delay: 0.44, dur: 1.2 },
      { freq: 659.25, delay: 0.44, dur: 1.2 },
      { freq: 783.99, delay: 0.44, dur: 1.25 },
    ];
    progression.forEach((n) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + n.delay;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n.freq, t);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.18, t + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, t + n.dur);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + n.dur + 0.05);
    });
  }

  playUIClick(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.055);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  playSerpentHiss(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(2400, now);
    hp.frequency.exponentialRampToValueAtTime(1100, now + 0.72);
    hp.Q.value = 2.2;

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(0.32, now + 0.08);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.76);

    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + 0.78);

    const rumble = this.ctx.createOscillator();
    rumble.type = 'sawtooth';
    rumble.frequency.setValueAtTime(92, now);
    rumble.frequency.linearRampToValueAtTime(58, now + 0.65);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    const rGain = this.ctx.createGain();
    rGain.gain.setValueAtTime(0.18, now);
    rGain.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
    rumble.connect(lp);
    lp.connect(rGain);
    rGain.connect(this.sfxGain);
    rumble.start(now);
    rumble.stop(now + 0.7);
  }

  playPoisonSpit(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(135, now + 0.24);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.27);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1250, now);
    bp.frequency.exponentialRampToValueAtTime(480, now + 0.22);
    bp.Q.value = 1.8;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.26, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + 0.25);
  }

  playPoisonImpact(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1900, now);
    bp.frequency.exponentialRampToValueAtTime(620, now + 0.36);
    bp.Q.value = 1.4;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.36, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + 0.4);

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(72, now + 0.26);
    const oGain = this.ctx.createGain();
    oGain.gain.setValueAtTime(0.24, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(oGain);
    oGain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  playPoisonCloud(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(680, now);
    bp.frequency.linearRampToValueAtTime(360, now + 0.9);
    bp.Q.value = 1.0;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(0.32, now + 0.14);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + 0.98);
  }

  playBodySlam(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const boom = this.ctx.createOscillator();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(115, now);
    boom.frequency.exponentialRampToValueAtTime(28, now + 0.52);
    const bGain = this.ctx.createGain();
    bGain.gain.setValueAtTime(0.55, now);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.56);
    boom.connect(bGain);
    bGain.connect(this.sfxGain);
    boom.start(now);
    boom.stop(now + 0.58);

    const crunch = this.ctx.createBufferSource();
    crunch.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(950, now);
    lp.frequency.exponentialRampToValueAtTime(180, now + 0.44);
    const cGain = this.ctx.createGain();
    cGain.gain.setValueAtTime(0.42, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
    crunch.connect(lp);
    lp.connect(cGain);
    cGain.connect(this.sfxGain);
    crunch.start(now);
    crunch.stop(now + 0.48);
  }

  playPoisonTick(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.09);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playSpiderScreech(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.exponentialRampToValueAtTime(1280, now + 0.12);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.54);

    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 38;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 95;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1150;
    bp.Q.value = 1.6;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.56);

    osc.connect(bp);
    bp.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + 0.58);
    lfo.stop(now + 0.58);
  }

  playSpiderBite(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const click = this.ctx.createOscillator();
    click.type = 'square';
    click.frequency.setValueAtTime(420, now);
    click.frequency.exponentialRampToValueAtTime(88, now + 0.14);
    const cGain = this.ctx.createGain();
    cGain.gain.setValueAtTime(0.24, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    click.connect(cGain);
    cGain.connect(this.sfxGain);
    click.start(now);
    click.stop(now + 0.16);

    const snap = this.ctx.createBufferSource();
    snap.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1400;
    const sGain = this.ctx.createGain();
    sGain.gain.setValueAtTime(0.32, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    snap.connect(hp);
    hp.connect(sGain);
    sGain.connect(this.sfxGain);
    snap.start(now);
    snap.stop(now + 0.12);
  }

  playWebShoot(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Silken whip-snap whoosh
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1950, now);
    bp.frequency.exponentialRampToValueAtTime(640, now + 0.22);
    bp.Q.value = 2.0;

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.01, now);
    nGain.gain.linearRampToValueAtTime(0.34, now + 0.03);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + 0.25);

    const twang = this.ctx.createOscillator();
    twang.type = 'triangle';
    twang.frequency.setValueAtTime(620, now);
    twang.frequency.exponentialRampToValueAtTime(240, now + 0.16);
    const tGain = this.ctx.createGain();
    tGain.gain.setValueAtTime(0.18, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    twang.connect(tGain);
    tGain.connect(this.sfxGain);
    twang.start(now);
    twang.stop(now + 0.18);
  }

  playWebImpact(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1100, now);
    bp.frequency.exponentialRampToValueAtTime(340, now + 0.28);
    bp.Q.value = 1.2;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.32, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + 0.31);

    const thud = this.ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(240, now);
    thud.frequency.exponentialRampToValueAtTime(85, now + 0.22);
    const oGain = this.ctx.createGain();
    oGain.gain.setValueAtTime(0.24, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    thud.connect(oGain);
    oGain.connect(this.sfxGain);
    thud.start(now);
    thud.stop(now + 0.25);
  }

  playOrcFootstep(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const thud = this.ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(78 + Math.random() * 14, now);
    thud.frequency.exponentialRampToValueAtTime(30, now + 0.14);
    const tGain = this.ctx.createGain();
    tGain.gain.setValueAtTime(0.24, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    thud.connect(tGain);
    tGain.connect(this.sfxGain);
    thud.start(now);
    thud.stop(now + 0.16);

    const grit = this.ctx.createBufferSource();
    grit.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 340;
    const gGain = this.ctx.createGain();
    gGain.gain.setValueAtTime(0.14, now);
    gGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    grit.connect(lp);
    lp.connect(gGain);
    gGain.connect(this.sfxGain);
    grit.start(now);
    grit.stop(now + 0.13);
  }

  playOrcRoar(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(98, now);
    osc.frequency.linearRampToValueAtTime(126, now + 0.16);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.78);

    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 22;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 16;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(560, now);
    lp.frequency.exponentialRampToValueAtTime(220, now + 0.78);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.36, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.82);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + 0.85);
    lfo.stop(now + 0.85);

    const breath = this.ctx.createBufferSource();
    breath.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 540;
    bp.Q.value = 1.1;
    const bGain = this.ctx.createGain();
    bGain.gain.setValueAtTime(0.001, now);
    bGain.gain.linearRampToValueAtTime(0.24, now + 0.1);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    breath.connect(bp);
    bp.connect(bGain);
    bGain.connect(this.sfxGain);
    breath.start(now);
    breath.stop(now + 0.75);
  }

  playOrcAxeSwing(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const whoosh = this.ctx.createBufferSource();
    whoosh.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(920, now);
    bp.frequency.exponentialRampToValueAtTime(190, now + 0.3);
    bp.Q.value = 1.25;
    const wGain = this.ctx.createGain();
    wGain.gain.setValueAtTime(0.01, now);
    wGain.gain.linearRampToValueAtTime(0.42, now + 0.06);
    wGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    whoosh.connect(bp);
    bp.connect(wGain);
    wGain.connect(this.sfxGain);
    whoosh.start(now);
    whoosh.stop(now + 0.34);

    // Heavy iron blade ring
    const clang = this.ctx.createOscillator();
    clang.type = 'triangle';
    clang.frequency.setValueAtTime(280, now);
    clang.frequency.exponentialRampToValueAtTime(86, now + 0.24);
    const cGain = this.ctx.createGain();
    cGain.gain.setValueAtTime(0.24, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    clang.connect(cGain);
    cGain.connect(this.sfxGain);
    clang.start(now);
    clang.stop(now + 0.28);
  }

  playOrcGroundSlam(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const boom = this.ctx.createOscillator();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(125, now);
    boom.frequency.exponentialRampToValueAtTime(24, now + 0.62);
    const bGain = this.ctx.createGain();
    bGain.gain.setValueAtTime(0.62, now);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.66);
    boom.connect(bGain);
    bGain.connect(this.sfxGain);
    boom.start(now);
    boom.stop(now + 0.68);

    const crack = this.ctx.createBufferSource();
    crack.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1400, now);
    lp.frequency.exponentialRampToValueAtTime(140, now + 0.56);
    const cGain = this.ctx.createGain();
    cGain.gain.setValueAtTime(0.52, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    crack.connect(lp);
    lp.connect(cGain);
    cGain.connect(this.sfxGain);
    crack.start(now);
    crack.stop(now + 0.6);
  }

  playOrcCharge(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const horn = this.ctx.createOscillator();
    horn.type = 'sawtooth';
    horn.frequency.setValueAtTime(84, now);
    horn.frequency.exponentialRampToValueAtTime(152, now + 0.28);
    horn.frequency.exponentialRampToValueAtTime(62, now + 0.52);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 480;
    const hGain = this.ctx.createGain();
    hGain.gain.setValueAtTime(0.001, now);
    hGain.gain.linearRampToValueAtTime(0.32, now + 0.06);
    hGain.gain.exponentialRampToValueAtTime(0.001, now + 0.54);
    horn.connect(lp);
    lp.connect(hGain);
    hGain.connect(this.sfxGain);
    horn.start(now);
    horn.stop(now + 0.56);

    const rush = this.ctx.createBufferSource();
    rush.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(420, now);
    bp.frequency.exponentialRampToValueAtTime(880, now + 0.35);
    const rGain = this.ctx.createGain();
    rGain.gain.setValueAtTime(0.28, now);
    rGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    rush.connect(bp);
    bp.connect(rGain);
    rGain.connect(this.sfxGain);
    rush.start(now);
    rush.stop(now + 0.47);
  }

  playShieldActivate(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const freqs = [330, 495, 660, 990];
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + idx * 0.03;
      const osc = this.ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f * 0.85, t);
      osc.frequency.exponentialRampToValueAtTime(f * 1.12, t + 0.26);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.16, t + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  playShieldImpact(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    const chime = this.ctx.createOscillator();
    chime.type = 'triangle';
    chime.frequency.setValueAtTime(860, now);
    chime.frequency.exponentialRampToValueAtTime(420, now + 0.24);
    const cGain = this.ctx.createGain();
    cGain.gain.setValueAtTime(0.28, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    chime.connect(cGain);
    cGain.connect(this.sfxGain);
    chime.start(now);
    chime.stop(now + 0.28);

    const pulse = this.ctx.createOscillator();
    pulse.type = 'sine';
    pulse.frequency.setValueAtTime(220, now);
    pulse.frequency.exponentialRampToValueAtTime(110, now + 0.18);
    const pGain = this.ctx.createGain();
    pGain.gain.setValueAtTime(0.26, now);
    pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    pulse.connect(pGain);
    pGain.connect(this.sfxGain);
    pulse.start(now);
    pulse.stop(now + 0.21);
  }

  playShieldDeactivate(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(540, now);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.28);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  playDragonRoar(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Deep resonant sub-bass dragon bellows + brassy harmonic roar
    const sub = this.ctx.createOscillator();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(76, now);
    sub.frequency.linearRampToValueAtTime(118, now + 0.22);
    sub.frequency.exponentialRampToValueAtTime(38, now + 1.25);

    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 28;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 18;
    lfo.connect(lfoGain);
    lfoGain.connect(sub.frequency);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(720, now);
    lp.frequency.exponentialRampToValueAtTime(210, now + 1.25);

    const sGain = this.ctx.createGain();
    sGain.gain.setValueAtTime(0.001, now);
    sGain.gain.linearRampToValueAtTime(0.42, now + 0.12);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 1.3);

    sub.connect(lp);
    lp.connect(sGain);
    sGain.connect(this.sfxGain);
    sub.start(now);
    lfo.start(now);
    sub.stop(now + 1.32);
    lfo.stop(now + 1.32);

    // Crackling thunder breath overlay
    const breath = this.ctx.createBufferSource();
    breath.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(920, now);
    bp.frequency.exponentialRampToValueAtTime(340, now + 1.1);
    bp.Q.value = 1.2;
    const bGain = this.ctx.createGain();
    bGain.gain.setValueAtTime(0.001, now);
    bGain.gain.linearRampToValueAtTime(0.32, now + 0.14);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
    breath.connect(bp);
    bp.connect(bGain);
    bGain.connect(this.sfxGain);
    breath.start(now);
    breath.stop(now + 1.18);
  }

  playLightningCharge(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(960, now + 0.58);

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(520, now);
    bp.frequency.exponentialRampToValueAtTime(1800, now + 0.58);
    bp.Q.value = 2.4;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.45);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.62);

    osc.connect(bp);
    bp.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.65);
  }

  playLightningBreath(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const crack = this.ctx.createBufferSource();
    crack.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2200, now);
    bp.frequency.exponentialRampToValueAtTime(520, now + 0.85);
    bp.Q.value = 1.1;
    const cGain = this.ctx.createGain();
    cGain.gain.setValueAtTime(0.01, now);
    cGain.gain.linearRampToValueAtTime(0.46, now + 0.06);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    crack.connect(bp);
    bp.connect(cGain);
    cGain.connect(this.sfxGain);
    crack.start(now);
    crack.stop(now + 0.92);

    const buzz = this.ctx.createOscillator();
    buzz.type = 'sawtooth';
    buzz.frequency.setValueAtTime(140, now);
    buzz.frequency.linearRampToValueAtTime(92, now + 0.8);
    const bGain = this.ctx.createGain();
    bGain.gain.setValueAtTime(0.26, now);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.82);
    buzz.connect(bGain);
    bGain.connect(this.sfxGain);
    buzz.start(now);
    buzz.stop(now + 0.85);
  }

  playThunderStrike(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Sharp electric snap
    const snap = this.ctx.createBufferSource();
    snap.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1400;
    const sGain = this.ctx.createGain();
    sGain.gain.setValueAtTime(0.55, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    snap.connect(hp);
    hp.connect(sGain);
    sGain.connect(this.sfxGain);
    snap.start(now);
    snap.stop(now + 0.2);

    // Rolling thunderclap boom
    const boom = this.ctx.createOscillator();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(125, now);
    boom.frequency.exponentialRampToValueAtTime(26, now + 0.65);
    const bGain = this.ctx.createGain();
    bGain.gain.setValueAtTime(0.58, now);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
    boom.connect(bGain);
    bGain.connect(this.sfxGain);
    boom.start(now);
    boom.stop(now + 0.7);
  }

  playLightningBolt(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.16);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  playWingSlam(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Massive gust + ground shockwave thump
    const gust = this.ctx.createBufferSource();
    gust.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1100, now);
    lp.frequency.exponentialRampToValueAtTime(160, now + 0.62);
    const gGain = this.ctx.createGain();
    gGain.gain.setValueAtTime(0.52, now);
    gGain.gain.exponentialRampToValueAtTime(0.001, now + 0.66);
    gust.connect(lp);
    lp.connect(gGain);
    gGain.connect(this.sfxGain);
    gust.start(now);
    gust.stop(now + 0.68);

    const boom = this.ctx.createOscillator();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(105, now);
    boom.frequency.exponentialRampToValueAtTime(24, now + 0.56);
    const bGain = this.ctx.createGain();
    bGain.gain.setValueAtTime(0.6, now);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    boom.connect(bGain);
    bGain.connect(this.sfxGain);
    boom.start(now);
    boom.stop(now + 0.62);
  }

  playStormApocalypse(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const rumble = this.ctx.createOscillator();
    rumble.type = 'sawtooth';
    rumble.frequency.setValueAtTime(64, now);
    rumble.frequency.exponentialRampToValueAtTime(22, now + 1.45);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(480, now);
    lp.frequency.exponentialRampToValueAtTime(110, now + 1.45);
    const rGain = this.ctx.createGain();
    rGain.gain.setValueAtTime(0.62, now);
    rGain.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
    rumble.connect(lp);
    lp.connect(rGain);
    rGain.connect(this.sfxGain);
    rumble.start(now);
    rumble.stop(now + 1.52);

    const crackle = this.ctx.createBufferSource();
    crackle.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1850, now);
    bp.frequency.exponentialRampToValueAtTime(280, now + 1.35);
    bp.Q.value = 0.85;
    const cGain = this.ctx.createGain();
    cGain.gain.setValueAtTime(0.55, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
    crackle.connect(bp);
    bp.connect(cGain);
    cGain.connect(this.sfxGain);
    crackle.start(now);
    crackle.stop(now + 1.42);
  }

  playDoorSealUnlock(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    // Resonant arcane lock chimes
    const notes = [293.66, 440.0, 587.33, 880.0, 1174.66];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + idx * 0.14;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.24, t + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 1.05);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 1.1);
    });
  }

  playAncientDoorOpen(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Heavy stone grinding rumble across the 3-second opening animation
    const grind = this.ctx.createBufferSource();
    grind.buffer = this.noiseBuffer;
    grind.loop = true;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(220, now);
    lp.frequency.linearRampToValueAtTime(340, now + 1.4);
    lp.frequency.linearRampToValueAtTime(140, now + 3.1);

    const gGain = this.ctx.createGain();
    gGain.gain.setValueAtTime(0.001, now);
    gGain.gain.linearRampToValueAtTime(0.38, now + 0.35);
    gGain.gain.setValueAtTime(0.34, now + 2.4);
    gGain.gain.exponentialRampToValueAtTime(0.001, now + 3.25);

    grind.connect(lp);
    lp.connect(gGain);
    gGain.connect(this.sfxGain);
    grind.start(now);
    grind.stop(now + 3.3);

    // Radiant golden-blue harmonic chord swelling as portal light emerges
    const chord = [261.63, 392.0, 523.25, 659.25, 783.99];
    chord.forEach((freq) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + 0.8);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now + 0.8);
      gain.gain.linearRampToValueAtTime(0.11, now + 2.2);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 4.1);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now + 0.8);
      osc.stop(now + 4.15);
    });
  }

  playFinalVictoryFanfare(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const fanfare = [
      { freq: 261.63, delay: 0.0, dur: 0.38 },
      { freq: 329.63, delay: 0.14, dur: 0.38 },
      { freq: 392.0, delay: 0.28, dur: 0.42 },
      { freq: 523.25, delay: 0.45, dur: 0.5 },
      { freq: 659.25, delay: 0.62, dur: 1.6 },
      { freq: 783.99, delay: 0.62, dur: 1.6 },
      { freq: 1046.5, delay: 0.62, dur: 1.7 },
    ];
    fanfare.forEach((n) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + n.delay;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n.freq, t);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.2, t + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, t + n.dur);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + n.dur + 0.06);
    });
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.caveAmbienceStarted = false;
  }
}

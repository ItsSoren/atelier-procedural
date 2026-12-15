const AUDIO_OUTPUT_BOOST = 7.5;

class DimensionalAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private masterVolume = 1.0;
  private sfxVolume = 1.0;
  private lastHitAt = 0;
  private lastPickupAt = 0;
  private lastCritAt = 0;
  private lastArcAt = 0;
  private lastLaserAt = 0;
  private lastWhipAt = 0;
  private lastPulseAt = 0;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        const savedMaster = localStorage.getItem('mg_master_volume');
        if (savedMaster !== null && Number.isFinite(Number(savedMaster))) {
          this.masterVolume = Math.max(0, Math.min(1, Number(savedMaster) / 100));
        }
        const savedSfx = localStorage.getItem('mg_sfx_volume');
        if (savedSfx !== null && Number.isFinite(Number(savedSfx))) {
          this.sfxVolume = Math.max(0, Math.min(1, Number(savedSfx) / 100));
        }
      } catch {
        // Ignore storage read errors in restricted contexts
      }
    }
  }

  private computeGainValue(): number {
    if (this.muted) return 0;
    const masterCurve = Math.pow(this.masterVolume, 1.15);
    const sfxCurve = Math.pow(this.sfxVolume, 1.15);
    return masterCurve * sfxCurve * AUDIO_OUTPUT_BOOST;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.computeGainValue(), this.ctx.currentTime);

      // Broadcast peak limiter prevents clipping when boosted voices overlap
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-6, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(6, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(12, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.002, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.12, this.ctx.currentTime);

      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  getDest(ctx: AudioContext): AudioNode {
    return this.masterGain ?? ctx.destination;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 0.45);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.computeGainValue(), this.ctx.currentTime, 0.012);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMasterVolume(vol: number): void {
    this.masterVolume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.computeGainValue(), this.ctx.currentTime, 0.012);
    }
  }

  setSfxVolume(vol: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.computeGainValue(), this.ctx.currentTime, 0.012);
    }
  }

  getMasterVolume(): number {
    return this.masterVolume;
  }

  getSfxVolume(): number {
    return this.sfxVolume;
  }

  unlock(): void {
    this.ensureContext();
  }

  // ---------------------------------------------------------------------------
  // UI & Menu Sounds
  // ---------------------------------------------------------------------------

  /** Crisp mechanical micro-tick for buttons, tabs, and toggles */
  playUiClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(980, t);
    osc.frequency.exponentialRampToValueAtTime(360, t + 0.032);
    gain.gain.setValueAtTime(0.055, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.036);
    osc.connect(gain);
    gain.connect(this.getDest(ctx));
    osc.start(t);
    osc.stop(t + 0.04);
  }

  /** Confident geometric dual-tone chime for selecting cards, starters, or arenas */
  playUiSelect(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    [523.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = t + idx * 0.038;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.055, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.13);
      osc.connect(gain);
      gain.connect(this.getDest(ctx));
      osc.start(start);
      osc.stop(start + 0.14);
    });
  }

  /** Architectural panel open/close sweep */
  playUiModal(open = true): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(open ? 280 : 540, t);
    osc.frequency.exponentialRampToValueAtTime(open ? 620 : 240, t + 0.09);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1800, t);

    gain.gain.setValueAtTime(0.048, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.getDest(ctx));
    osc.start(t);
    osc.stop(t + 0.11);
  }

  /** Shimmering cascading pentatonic scramble for evolution rerolls */
  playReroll(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = [587.33, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = t + i * 0.032;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.045, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.085);
      osc.connect(gain);
      gain.connect(this.getDest(ctx));
      osc.start(start);
      osc.stop(start + 0.09);
    });
  }

  /** Resonant metallic-crystal strike for forging or socketing Merit orbs */
  playForge(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    // Metallic body strike
    const strike = ctx.createOscillator();
    const strikeGain = ctx.createGain();
    strike.type = 'triangle';
    strike.frequency.setValueAtTime(310, t);
    strike.frequency.exponentialRampToValueAtTime(115, t + 0.14);
    strikeGain.gain.setValueAtTime(0.09, t);
    strikeGain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    strike.connect(strikeGain);
    strikeGain.connect(this.getDest(ctx));
    strike.start(t);
    strike.stop(t + 0.17);

    // Prismatic harmonic shimmer
    [880, 1318.5].forEach((freq, idx) => {
      const bell = ctx.createOscillator();
      const bellGain = ctx.createGain();
      const start = t + 0.02 + idx * 0.04;
      bell.type = 'sine';
      bell.frequency.setValueAtTime(freq, start);
      bellGain.gain.setValueAtTime(0.045, start);
      bellGain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
      bell.connect(bellGain);
      bellGain.connect(this.getDest(ctx));
      bell.start(start);
      bell.stop(start + 0.3);
    });
  }

  // ---------------------------------------------------------------------------
  // Gameplay & Weapon Sounds
  // ---------------------------------------------------------------------------

  playPickup(combo = 0): void {
    const nowMs = performance.now();
    if (nowMs - this.lastPickupAt < 38) return;
    this.lastPickupAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const pitch = Math.min(1320, 540 + combo * 24);

    osc.type = 'sine';
    osc.frequency.setValueAtTime(pitch, t);
    osc.frequency.exponentialRampToValueAtTime(pitch * 1.35, t + 0.06);

    gain.gain.setValueAtTime(0.055, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);

    osc.connect(gain);
    gain.connect(this.getDest(ctx));
    osc.start(t);
    osc.stop(t + 0.08);
  }

  playHit(heavy = false): void {
    const nowMs = performance.now();
    if (nowMs - this.lastHitAt < 45) return;
    this.lastHitAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = heavy ? 'triangle' : 'square';
    osc.frequency.setValueAtTime(heavy ? 150 : 240, t);
    osc.frequency.exponentialRampToValueAtTime(heavy ? 58 : 95, t + 0.065);

    gain.gain.setValueAtTime(heavy ? 0.085 : 0.045, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);

    osc.connect(gain);
    gain.connect(this.getDest(ctx));
    osc.start(t);
    osc.stop(t + 0.075);
  }

  /** Sharp crystalline diamond ping for critical strikes */
  playCrit(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastCritAt < 75) return;
    this.lastCritAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1480, t);
    osc.frequency.exponentialRampToValueAtTime(2240, t + 0.05);
    gain.gain.setValueAtTime(0.048, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    osc.connect(gain);
    gain.connect(this.getDest(ctx));
    osc.start(t);
    osc.stop(t + 0.12);
  }

  /** Collimated Ray / Laser beam discharge */
  playLaser(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastLaserAt < 110) return;
    this.lastLaserAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(640, t);
    osc.frequency.exponentialRampToValueAtTime(210, t + 0.13);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, t);
    filter.Q.setValueAtTime(3.2, t);

    gain.gain.setValueAtTime(0.052, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.getDest(ctx));
    osc.start(t);
    osc.stop(t + 0.15);
  }

  /** Geodesic Arc high-voltage electric crackle */
  playArc(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastArcAt < 90) return;
    this.lastArcAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    // Bandpass noise zap
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2600, t);
    filter.Q.setValueAtTime(2.4, t);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.06, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.getDest(ctx));
    noise.start(t);
    noise.stop(t + 0.085);

    // High chirp
    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1180, t);
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.06);
    oGain.gain.setValueAtTime(0.022, t);
    oGain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
    osc.connect(oGain);
    oGain.connect(this.getDest(ctx));
    osc.start(t);
    osc.stop(t + 0.07);
  }

  /** Catenary Lash supersonic whip crack */
  playWhip(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastWhipAt < 110) return;
    this.lastWhipAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(900, t);
    filter.frequency.exponentialRampToValueAtTime(3400, t + 0.065);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.005, t);
    gain.gain.linearRampToValueAtTime(0.085, t + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.095);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.getDest(ctx));
    noise.start(t);
    noise.stop(t + 0.1);
  }

  /** Concentric Pulse / Mortar / Mine deep geometric shockwave */
  playPulse(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastPulseAt < 95) return;
    this.lastPulseAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(195, t);
    osc.frequency.exponentialRampToValueAtTime(46, t + 0.16);
    gain.gain.setValueAtTime(0.095, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(gain);
    gain.connect(this.getDest(ctx));
    osc.start(t);
    osc.stop(t + 0.19);
  }

  /** Prismatic deflector gong when Reactive Aegis absorbs a hit */
  playShieldBlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    [392, 587.33, 987.77].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.96, t + 0.24);
      gain.gain.setValueAtTime(i === 0 ? 0.075 : 0.038, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      osc.connect(gain);
      gain.connect(this.getDest(ctx));
      osc.start(t);
      osc.stop(t + 0.27);
    });
  }

  /** Crisp high-voltage neon ignition chime when Reactive Aegis finishes reload */
  playShieldReady(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    [523.25, 659.25, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * 0.85, t);
      osc.frequency.exponentialRampToValueAtTime(freq, t + 0.12);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.045 / (i + 1), t + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      osc.connect(gain);
      gain.connect(this.getDest(ctx));
      osc.start(t);
      osc.stop(t + 0.40);
    });
  }

  /** Ethereal 4D hyper-chord when collecting a mini-Tesseract relic */
  playRelic(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1174.66];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = t + idx * 0.04;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.055, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.34);
      osc.connect(gain);
      gain.connect(this.getDest(ctx));
      osc.start(start);
      osc.stop(start + 0.36);
    });
  }

  /** Triumphant harmonic triad for Ultimate Awakenings & Synergies */
  playUltimate(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(160, t);
    sub.frequency.exponentialRampToValueAtTime(55, t + 0.28);
    subGain.gain.setValueAtTime(0.09, t);
    subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    sub.connect(subGain);
    subGain.connect(this.getDest(ctx));
    sub.start(t);
    sub.stop(t + 0.32);

    [440, 554.37, 659.25, 880, 1108.73].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = t + idx * 0.045;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.058, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.38);
      osc.connect(gain);
      gain.connect(this.getDest(ctx));
      osc.start(start);
      osc.stop(start + 0.4);
    });
  }

  playPlayerDamage(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(170, t);
    osc.frequency.exponentialRampToValueAtTime(52, t + 0.16);

    gain.gain.setValueAtTime(0.09, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);

    osc.connect(gain);
    gain.connect(this.getDest(ctx));
    osc.start(t);
    osc.stop(t + 0.19);
  }

  playLevelUp(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const notes = [440, 554.37, 659.25, 880];
    const baseTime = ctx.currentTime;

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = baseTime + idx * 0.055;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.065, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);
      osc.connect(gain);
      gain.connect(this.getDest(ctx));
      osc.start(start);
      osc.stop(start + 0.25);
    });
  }

  playBossSpawn(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.linearRampToValueAtTime(74, t + 0.45);
    gain.gain.setValueAtTime(0.08, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    osc.connect(gain);
    gain.connect(this.getDest(ctx));
    osc.start(t);
    osc.stop(t + 0.52);
  }

  playDeathFreeze(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.6);
    gain.gain.setValueAtTime(0.09, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
    osc.connect(gain);
    gain.connect(this.getDest(ctx));
    osc.start(t);
    osc.stop(t + 0.68);
  }

  playDeathSpasm(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(90, t);
    osc.frequency.exponentialRampToValueAtTime(640, t + 0.78);
    gain.gain.setValueAtTime(0.04, t);
    gain.gain.linearRampToValueAtTime(0.1, t + 0.72);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.82);
    osc.connect(gain);
    gain.connect(this.getDest(ctx));
    osc.start(t);
    osc.stop(t + 0.84);
  }

  playDeathDetonation(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(140, t);
    sub.frequency.exponentialRampToValueAtTime(28, t + 0.85);
    subGain.gain.setValueAtTime(0.14, t);
    subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    sub.connect(subGain);
    subGain.connect(this.getDest(ctx));
    sub.start(t);
    sub.stop(t + 0.92);

    const chime = ctx.createOscillator();
    const chimeGain = ctx.createGain();
    chime.type = 'sine';
    chime.frequency.setValueAtTime(880, t);
    chime.frequency.exponentialRampToValueAtTime(260, t + 0.75);
    chimeGain.gain.setValueAtTime(0.07, t);
    chimeGain.gain.exponentialRampToValueAtTime(0.001, t + 0.8);
    chime.connect(chimeGain);
    chimeGain.connect(this.getDest(ctx));
    chime.start(t);
    chime.stop(t + 0.82);
  }

  // ---------------------------------------------------------------------------
  // 28-Second Opening Cinematic Procedural Score
  // ---------------------------------------------------------------------------

  /** 01–05s: Very light 4D void sub-rumble & harmonic shimmer */
  playIntroSubRumble(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subFilter = ctx.createBiquadFilter();
    const subGain = ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(48, t);
    sub.frequency.linearRampToValueAtTime(38, t + 3.6);
    subFilter.type = 'lowpass';
    subFilter.frequency.setValueAtTime(140, t);

    subGain.gain.setValueAtTime(0.001, t);
    subGain.gain.linearRampToValueAtTime(0.058, t + 0.9);
    subGain.gain.setValueAtTime(0.052, t + 2.8);
    subGain.gain.exponentialRampToValueAtTime(0.001, t + 3.9);

    sub.connect(subFilter);
    subFilter.connect(subGain);
    subGain.connect(this.getDest(ctx));
    sub.start(t);
    sub.stop(t + 4.0);

    // Faint 4D crystalline overtone
    const air = ctx.createOscillator();
    const airGain = ctx.createGain();
    air.type = 'sine';
    air.frequency.setValueAtTime(220, t);
    air.frequency.linearRampToValueAtTime(246.94, t + 3.6);
    airGain.gain.setValueAtTime(0.001, t);
    airGain.gain.linearRampToValueAtTime(0.028, t + 1.2);
    airGain.gain.exponentialRampToValueAtTime(0.001, t + 3.8);
    air.connect(airGain);
    airGain.connect(this.getDest(ctx));
    air.start(t);
    air.stop(t + 3.9);
  }

  /** 05s: Sudden vacuum silence drop followed by brief screen jolt */
  playIntroFreezeDrop(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(180, t);
    osc.frequency.exponentialRampToValueAtTime(36, t + 0.16);
    gain.gain.setValueAtTime(0.035, t);
    gain.gain.exponentialRampToValueAtTime(0.0005, t + 0.18);
    osc.connect(gain);
    gain.connect(this.getDest(ctx));
    osc.start(t);
    osc.stop(t + 0.2);
  }

  /** 05.55s: Brief spatial jolt thud */
  playIntroJolt(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    const sub = ctx.createOscillator();
    const gain = ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(125, t);
    sub.frequency.exponentialRampToValueAtTime(32, t + 0.22);
    gain.gain.setValueAtTime(0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    sub.connect(gain);
    gain.connect(this.getDest(ctx));
    sub.start(t);
    sub.stop(t + 0.26);
  }

  /** 06–07s: Thin lightning bolt tear & projection edge split glitch */
  playIntroLightningGlitch(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(3600, t);
    bp.frequency.exponentialRampToValueAtTime(1200, t + 0.24);
    bp.Q.setValueAtTime(3.0, t);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.095, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.getDest(ctx));
    noise.start(t);
    noise.stop(t + 0.3);

    // Split glitch dual tones
    [740, 785, 1490].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const oGain = ctx.createGain();
      const start = t + i * 0.09;
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.setValueAtTime(freq * 0.62, start + 0.04);
      oGain.gain.setValueAtTime(0.025, start);
      oGain.gain.exponentialRampToValueAtTime(0.001, start + 0.08);
      osc.connect(oGain);
      oGain.connect(this.getDest(ctx));
      osc.start(start);
      osc.stop(start + 0.09);
    });
  }

  /** 07–08s: Tense rising pulse as Tesseract panics */
  playIntroPanicPulse(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(92, t);
    osc.frequency.exponentialRampToValueAtTime(196, t + 0.85);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(280, t);
    filter.frequency.exponentialRampToValueAtTime(1100, t + 0.85);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.055, t + 0.65);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.getDest(ctx));
    osc.start(t);
    osc.stop(t + 0.92);
  }

  /** 08–09s: Wide glass-pane fracture + cascading crystal shards */
  playIntroGlassShatter(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    // Sharp transient crack
    const crack = ctx.createBufferSource();
    crack.buffer = this.getNoiseBuffer(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(1800, t);
    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(0.12, t);
    cGain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    crack.connect(hp);
    hp.connect(cGain);
    cGain.connect(this.getDest(ctx));
    crack.start(t);
    crack.stop(t + 0.36);

    // Sub fracture thump
    const sub = ctx.createOscillator();
    const sGain = ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(135, t);
    sub.frequency.exponentialRampToValueAtTime(38, t + 0.28);
    sGain.gain.setValueAtTime(0.095, t);
    sGain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    sub.connect(sGain);
    sGain.connect(this.getDest(ctx));
    sub.start(t);
    sub.stop(t + 0.32);

    // Cascading crystalline shard pings
    const shardFreqs = [1760, 2349, 2960, 1975, 2637, 3520, 2093];
    shardFreqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = t + 0.03 + idx * 0.055;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      osc.frequency.exponentialRampToValueAtTime(f * 0.92, start + 0.16);
      gain.gain.setValueAtTime(0.034, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
      osc.connect(gain);
      gain.connect(this.getDest(ctx));
      osc.start(start);
      osc.stop(start + 0.19);
    });
  }

  /** 09–10s: Low crimson menace swell as shapes turn hostile */
  playIntroCrimsonRise(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    [65.41, 98.0].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(190, t);
      filter.frequency.linearRampToValueAtTime(520, t + 1.4);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(idx === 0 ? 0.055 : 0.032, t + 0.7);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 1.7);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.getDest(ctx));
      osc.start(t);
      osc.stop(t + 1.75);
    });
  }

  /** 10–15s: Wide luminous blade slash + clean geometric cleave */
  playIntroLuminousSlash(comboIdx = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    const pitchScale = 1 + (comboIdx % 4) * 0.09;

    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(900 * pitchScale, t);
    bp.frequency.exponentialRampToValueAtTime(3400 * pitchScale, t + 0.08);
    bp.Q.setValueAtTime(2.2, t);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.085, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.getDest(ctx));
    noise.start(t);
    noise.stop(t + 0.16);

    const blade = ctx.createOscillator();
    const bGain = ctx.createGain();
    blade.type = 'triangle';
    blade.frequency.setValueAtTime(840 * pitchScale, t);
    blade.frequency.exponentialRampToValueAtTime(260 * pitchScale, t + 0.13);
    bGain.gain.setValueAtTime(0.06, t);
    bGain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    blade.connect(bGain);
    bGain.connect(this.getDest(ctx));
    blade.start(t);
    blade.stop(t + 0.16);
  }

  /** 16–18s: Muffled swarm burial + spinning overdrive core inside pile */
  playIntroSwarmMuffle(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    // Muffled lowpass pressure rumble
    const sub = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(72, t);
    sub.frequency.exponentialRampToValueAtTime(140, t + 1.85);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(160, t);
    filter.frequency.exponentialRampToValueAtTime(820, t + 1.85);
    gain.gain.setValueAtTime(0.025, t);
    gain.gain.linearRampToValueAtTime(0.09, t + 1.65);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 2.0);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(this.getDest(ctx));
    sub.start(t);
    sub.stop(t + 2.05);

    // High-RPM core whine building at 17–18s
    const spin = ctx.createOscillator();
    const sGain = ctx.createGain();
    spin.type = 'sine';
    spin.frequency.setValueAtTime(180, t + 0.7);
    spin.frequency.exponentialRampToValueAtTime(980, t + 1.9);
    sGain.gain.setValueAtTime(0.001, t + 0.7);
    sGain.gain.linearRampToValueAtTime(0.065, t + 1.78);
    sGain.gain.exponentialRampToValueAtTime(0.001, t + 1.95);
    spin.connect(sGain);
    sGain.connect(this.getDest(ctx));
    spin.start(t + 0.7);
    spin.stop(t + 1.98);
  }

  /** 18–20s: Massive core explosion blasting swarm & prismatic diffraction bloom */
  playIntroCoreDetonation(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(165, t);
    sub.frequency.exponentialRampToValueAtTime(26, t + 1.15);
    subGain.gain.setValueAtTime(0.16, t);
    subGain.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
    sub.connect(subGain);
    subGain.connect(this.getDest(ctx));
    sub.start(t);
    sub.stop(t + 1.25);

    const blast = ctx.createBufferSource();
    blast.buffer = this.getNoiseBuffer(ctx);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3400, t);
    lp.frequency.exponentialRampToValueAtTime(220, t + 0.9);
    const bGain = ctx.createGain();
    bGain.gain.setValueAtTime(0.11, t);
    bGain.gain.exponentialRampToValueAtTime(0.001, t + 0.95);
    blast.connect(lp);
    lp.connect(bGain);
    bGain.connect(this.getDest(ctx));
    blast.start(t);
    blast.stop(t + 0.98);

    // Prismatic harmonic bloom
    [523.25, 783.99, 1046.5, 1567.98].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + i * 0.02);
      gain.gain.setValueAtTime(0.045 / (i * 0.5 + 1), t + i * 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 1.4);
      osc.connect(gain);
      gain.connect(this.getDest(ctx));
      osc.start(t + i * 0.02);
      osc.stop(t + 1.45);
    });
  }

  /** 21–23s: Muffled first heartbeat, then sharper second heartbeat */
  playIntroHeartbeat(secondBeat: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    const peaks = secondBeat ? [0, 0.16] : [0, 0.19];
    const amp = secondBeat ? 0.13 : 0.08;
    const cutoff = secondBeat ? 260 : 120;

    peaks.forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      const start = t + offset;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(idx === 0 ? 74 : 62, start);
      osc.frequency.exponentialRampToValueAtTime(34, start + 0.14);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(cutoff, start);
      gain.gain.setValueAtTime(idx === 0 ? amp : amp * 0.72, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.17);
      osc.connect(lp);
      lp.connect(gain);
      gain.connect(this.getDest(ctx));
      osc.start(start);
      osc.stop(start + 0.19);
    });
  }

  /** 22.4–24s: Subtle seized metallic scrape fading as rotation smoothes out */
  playIntroMechanicalScrape(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    [0, 0.28, 0.54].forEach((offset, idx) => {
      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(620 + idx * 140, t + offset);
      bp.Q.setValueAtTime(5.5, t + offset);
      const gain = ctx.createGain();
      const amp = 0.055 * (1 - idx * 0.25);
      gain.gain.setValueAtTime(amp, t + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.2);
      noise.connect(bp);
      bp.connect(gain);
      gain.connect(this.getDest(ctx));
      noise.start(t + offset);
      noise.stop(t + offset + 0.22);
    });
  }

  /** 24.0s: Multi-bolt omnidirectional reanimation lightning surge */
  playIntroReanimationLightning(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    // Electric crack + thunder punch
    const sub = ctx.createOscillator();
    const sGain = ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(190, t);
    sub.frequency.exponentialRampToValueAtTime(36, t + 0.45);
    sGain.gain.setValueAtTime(0.15, t);
    sGain.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
    sub.connect(sGain);
    sGain.connect(this.getDest(ctx));
    sub.start(t);
    sub.stop(t + 0.5);

    // Rapid multi-directional arc snaps across 0.7s
    [0, 0.08, 0.17, 0.29, 0.44].forEach((offset, i) => {
      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(3200 - i * 320, t + offset);
      bp.frequency.exponentialRampToValueAtTime(950, t + offset + 0.18);
      bp.Q.setValueAtTime(2.6, t + offset);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.11 * (1 - i * 0.14), t + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.22);
      noise.connect(bp);
      bp.connect(gain);
      gain.connect(this.getDest(ctx));
      noise.start(t + offset);
      noise.stop(t + offset + 0.24);
    });

    // High-voltage harmonic discharge shimmer
    [880, 1318.5, 1760].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t + idx * 0.03);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.55, t + 0.52);
      gain.gain.setValueAtTime(0.024, t + idx * 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      osc.connect(gain);
      gain.connect(this.getDest(ctx));
      osc.start(t + idx * 0.03);
      osc.stop(t + 0.58);
    });
  }

  /** 25–27s: Clean geometric hover & Lance activation lock chime */
  playIntroAwakeningLock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    [440, 659.25, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = t + idx * 0.055;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.042, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
      osc.connect(gain);
      gain.connect(this.getDest(ctx));
      osc.start(start);
      osc.stop(start + 0.48);
    });
  }

  private lastPendulumAt = 0;
  private lastDiapasonAt = 0;
  private lastGuillotineAt = 0;
  private lastMinkowskiAt = 0;

  /** Foucault Pendulum: low Doppler air sweep + metallic counterweight impact */
  playPendulumWhoosh(heavy = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = performance.now();
    if (now - this.lastPendulumAt < 180) return;
    this.lastPendulumAt = now;
    const t = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(heavy ? 240 : 320, t);
    bp.frequency.exponentialRampToValueAtTime(heavy ? 680 : 880, t + 0.08);
    bp.frequency.exponentialRampToValueAtTime(160, t + 0.24);
    bp.Q.setValueAtTime(2.2, t);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(heavy ? 0.095 : 0.065, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.getDest(ctx));
    noise.start(t);
    noise.stop(t + 0.27);

    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(heavy ? 145 : 180, t);
    osc.frequency.exponentialRampToValueAtTime(heavy ? 52 : 76, t + 0.22);
    oGain.gain.setValueAtTime(heavy ? 0.11 : 0.06, t);
    oGain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(oGain);
    oGain.connect(this.getDest(ctx));
    osc.start(t);
    osc.stop(t + 0.26);
  }

  /** Fractal Diapason: crystalline tuning-fork harmonic fifth climbing with stacks */
  playDiapasonChime(stacks = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = performance.now();
    if (now - this.lastDiapasonAt < 85) return;
    this.lastDiapasonAt = now;
    const t = ctx.currentTime;

    const semitoneMult = Math.pow(2, Math.min(8, stacks * 2) / 12);
    const base = 523.25 * semitoneMult;
    [base, base * 1.498].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(idx === 0 ? 0.055 : 0.032, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + (idx === 0 ? 0.34 : 0.24));
      osc.connect(gain);
      gain.connect(this.getDest(ctx));
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  /** Orthogonal Guillotine: crisp frame lock click */
  playGuillotineLock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1420, t);
    osc.frequency.exponentialRampToValueAtTime(760, t + 0.055);
    gain.gain.setValueAtTime(0.032, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    osc.connect(gain);
    gain.connect(this.getDest(ctx));
    osc.start(t);
    osc.stop(t + 0.065);
  }

  /** Orthogonal Guillotine: surgical twin-blade snap + sub cut */
  playGuillotineSnap(heavy = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = performance.now();
    if (now - this.lastGuillotineAt < 90) return;
    this.lastGuillotineAt = now;
    const t = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(1650, t);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(heavy ? 0.12 : 0.085, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(this.getDest(ctx));
    noise.start(t);
    noise.stop(t + 0.16);

    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(heavy ? 290 : 340, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.16);
    oGain.gain.setValueAtTime(heavy ? 0.1 : 0.07, t);
    oGain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(oGain);
    oGain.connect(this.getDest(ctx));
    osc.start(t);
    osc.stop(t + 0.2);
  }

  /** Minkowski Mirror: glassy temporal phase shimmer or convergence pulse */
  playMinkowskiPhase(converge = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = performance.now();
    if (now - this.lastMinkowskiAt < 120) return;
    this.lastMinkowskiAt = now;
    const t = ctx.currentTime;

    const freqs = converge ? [392, 587.33, 783.99] : [659.25, 987.77];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const start = t + idx * 0.025;
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(converge ? freq * 1.25 : freq * 0.88, start + 0.18);
      gain.gain.setValueAtTime(converge ? 0.045 : 0.028, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.2);
      osc.connect(gain);
      gain.connect(this.getDest(ctx));
      osc.start(start);
      osc.stop(start + 0.22);
    });
  }
}

export const gameAudio = new DimensionalAudio();

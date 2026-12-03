import type { BirdType, BlockMaterial } from '../game/types';

/**
 * Procedural Web Audio synthesizer with seeded pitch variance and hitstop ducking.
 */
export class AudioSystem {
  private context: AudioContext | null = null;
  private muted = false;
  private duckGain = 1;
  private lastStretchTime = 0;

  constructor(private readonly rng: () => number) {}

  unlock(): void {
    if (this.context) {
      if (this.context.state === 'suspended') {
        void this.context.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      this.context = new AudioCtx();
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  setDuck(value: number): void {
    this.duckGain = value;
  }

  playSlingshotStretch(pullRatio: number): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastStretchTime < 0.09) return;
    this.lastStretchTime = now;

    this.playTone(ctx, 130 + pullRatio * 120, 155 + pullRatio * 145, 0.07, 'triangle', 0.08);
  }

  playLaunch(birdType: BirdType): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    // Elastic rubber twang
    this.playTone(ctx, 140, 320, 0.14, 'sawtooth', 0.14);
    // Bird launch chirp
    const baseFreq = birdType === 'blues' ? 760 : birdType === 'chuck' ? 620 : birdType === 'bomb' ? 240 : 480;
    this.playTone(ctx, baseFreq, baseFreq * 1.45, 0.18, 'sine', 0.18);
  }

  playAbility(birdType: BirdType): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    if (birdType === 'chuck') {
      this.playTone(ctx, 320, 1180, 0.24, 'sawtooth', 0.2);
    } else if (birdType === 'blues') {
      this.playTone(ctx, 720, 1080, 0.09, 'sine', 0.16);
      this.playTone(ctx, 880, 1320, 0.12, 'sine', 0.14, 0.05);
    } else if (birdType === 'red') {
      this.playTone(ctx, 420, 190, 0.22, 'square', 0.16);
    } else {
      // Bomb fuse anticipation whistle
      this.playTone(ctx, 440, 960, 0.17, 'triangle', 0.18);
    }
  }

  playMaterialHit(material: BlockMaterial, strength: number): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const vol = Math.min(0.24, 0.06 + strength * 0.02);
    if (material === 'glass') {
      this.playTone(ctx, 1480, 2200, 0.09, 'sine', vol);
      this.playNoise(ctx, 0.08, 3200, vol * 0.8);
    } else if (material === 'wood') {
      this.playTone(ctx, 210, 115, 0.1, 'triangle', vol);
      this.playNoise(ctx, 0.07, 900, vol * 0.7);
    } else if (material === 'stone') {
      this.playTone(ctx, 110, 58, 0.14, 'sine', vol * 1.2);
      this.playNoise(ctx, 0.1, 450, vol * 0.6);
    } else {
      this.playTone(ctx, 320, 180, 0.12, 'square', vol);
    }
  }

  playPigPop(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    this.playTone(ctx, 290, 620, 0.11, 'sine', 0.22);
    this.playTone(ctx, 580, 220, 0.09, 'triangle', 0.18, 0.07);
  }

  playExplosion(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    this.playTone(ctx, 125, 32, 0.48, 'sawtooth', 0.34);
    this.playNoise(ctx, 0.52, 420, 0.32);
  }

  playVictory(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      this.playTone(ctx, freq, freq * 1.01, 0.22, 'triangle', 0.18, idx * 0.1);
    });
  }

  playDefeat(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    this.playTone(ctx, 360, 260, 0.22, 'triangle', 0.18, 0);
    this.playTone(ctx, 260, 180, 0.32, 'sawtooth', 0.14, 0.18);
  }

  dispose(): void {
    if (this.context) {
      void this.context.close();
      this.context = null;
    }
  }

  private readyContext(): AudioContext | null {
    if (this.muted || !this.context || this.context.state !== 'running') return null;
    return this.context;
  }

  private playTone(
    ctx: AudioContext,
    startFreq: number,
    endFreq: number,
    durationSec: number,
    type: OscillatorType,
    baseGain: number,
    delaySec = 0,
  ): void {
    const pitchJitter = 1 + (this.rng() - 0.5) * 0.1;
    const start = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq * pitchJitter, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq * pitchJitter), start + durationSec);

    gain.gain.setValueAtTime(baseGain * this.duckGain, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + durationSec);

    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + durationSec + 0.02);
  }

  private playNoise(ctx: AudioContext, durationSec: number, filterHz: number, baseGain: number): void {
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i += 1) {
      data[i] = (this.rng() * 2 - 1) * (1 - i / sampleCount);
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterHz;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(baseGain * this.duckGain, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationSec);

    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start();
  }
}

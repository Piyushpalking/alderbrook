import type { WeatherKind } from '../sim/types';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private musicTimer: number | null = null;
  private started = false;
  private masterVol = 0.75;
  private musicVol = 0.35;
  private sfxVol = 0.8;

  unlock(): void {
    if (this.started) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.rainGain = this.ctx.createGain();
      this.engineGain = this.ctx.createGain();

      this.masterGain.gain.value = this.masterVol;
      this.musicGain.gain.value = this.musicVol * 0.16;
      this.sfxGain.gain.value = this.sfxVol * 0.45;
      this.rainGain.gain.value = 0;
      this.engineGain.gain.value = 0;

      this.musicGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.rainGain.connect(this.sfxGain);
      this.engineGain.connect(this.sfxGain);
      this.masterGain.connect(this.ctx.destination);

      // Ambient pink-ish rain bed
      const bufSize = this.ctx.sampleRate * 2;
      const noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let b0 = 0;
      for (let i = 0; i < bufSize; i += 1) {
        const white = Math.random() * 2 - 1;
        b0 = 0.96 * b0 + white * 0.04;
        data[i] = b0 * 3.0;
      }
      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = noiseBuf;
      rainSrc.loop = true;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'bandpass';
      lp.frequency.value = 1100;
      rainSrc.connect(lp);
      lp.connect(this.rainGain);
      rainSrc.start();

      // Car engine harmonic oscillator
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 55;
      const engLp = this.ctx.createBiquadFilter();
      engLp.type = 'lowpass';
      engLp.frequency.value = 260;
      this.engineOsc.connect(engLp);
      engLp.connect(this.engineGain);
      this.engineOsc.start();

      // Gentle ambient piano-pad chords
      const chords = [
        [220, 261.63, 329.63, 392.0],
        [174.61, 220, 261.63, 349.23],
        [196.0, 246.94, 293.66, 392.0],
        [164.81, 196.0, 246.94, 329.63],
      ];
      let idx = 0;
      const playChord = () => {
        if (!this.ctx || !this.musicGain || this.ctx.state !== 'running') return;
        const freqs = chords[idx % chords.length];
        idx += 1;
        const now = this.ctx.currentTime;
        freqs.forEach((f) => {
          const osc = this.ctx!.createOscillator();
          const g = this.ctx!.createGain();
          osc.type = 'sine';
          osc.frequency.value = f;
          g.gain.setValueAtTime(0.0001, now);
          g.gain.exponentialRampToValueAtTime(0.18, now + 1.2);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 6.5);
          osc.connect(g);
          g.connect(this.musicGain!);
          osc.start(now);
          osc.stop(now + 6.6);
        });
      };
      playChord();
      this.musicTimer = window.setInterval(playChord, 6800);
      this.started = true;
    } catch {
      // Web Audio blocked or unavailable
    }
  }

  setVolumes(master: number, music: number, sfx: number): void {
    this.masterVol = master;
    this.musicVol = music;
    this.sfxVol = sfx;
    if (this.masterGain) this.masterGain.gain.value = master;
    if (this.musicGain) this.musicGain.gain.value = music * 0.16;
    if (this.sfxGain) this.sfxGain.gain.value = sfx * 0.45;
  }

  updateAmbience(weather: WeatherKind, intensity: number, indoors: boolean): void {
    if (!this.rainGain || !this.ctx) return;
    const targetRain = (weather === 'rain' || weather === 'storm') ? intensity * (indoors ? 0.16 : 0.65) : 0;
    this.rainGain.gain.setTargetAtTime(targetRain, this.ctx.currentTime, 0.25);
  }

  updateEngine(ratio: number): void {
    if (!this.engineGain || !this.engineOsc || !this.ctx) return;
    this.engineGain.gain.setTargetAtTime(ratio > 0.01 ? 0.06 + ratio * 0.12 : 0, this.ctx.currentTime, 0.08);
    this.engineOsc.frequency.setTargetAtTime(52 + ratio * 110, this.ctx.currentTime, 0.08);
  }

  playFootstep(surface: 'grass' | 'road' | 'wood' | 'water'): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = surface === 'water' ? 'sine' : 'triangle';
    const f = surface === 'water' ? 280 : surface === 'wood' ? 120 : surface === 'road' ? 155 : 95;
    osc.frequency.setValueAtTime(f + Math.random() * 25, now);
    osc.frequency.exponentialRampToValueAtTime(45, now + 0.08);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playImpact(strength = 0.7): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.18);
    g.gain.setValueAtTime(0.32 * strength, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  playThunder(): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(68, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 1.6);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.36, now + 0.18);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.9);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 180;
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 2.0);
  }

  playHorn(): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    [340, 425].forEach((f) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'square';
      osc.frequency.value = f;
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      const lp = this.ctx!.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 900;
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.sfxGain!);
      osc.start(now);
      osc.stop(now + 0.34);
    });
  }

  playDoor(): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.setValueAtTime(660, now + 0.08);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  dispose(): void {
    if (this.musicTimer) window.clearInterval(this.musicTimer);
    void this.ctx?.close();
  }
}

import { CORE_SFX_URLS, getCachedAssetUrl, getCachedUrlSync } from '../engine/assetCache';

export type BgmState = 'none' | 'lobby' | 'explore' | 'battle' | 'boss';

type SfxKind =
  | 'slash1'
  | 'slash2'
  | 'slash3'
  | 'heavy'
  | 'ultimate'
  | 'magic_cast'
  | 'thunder'
  | 'jump'
  | 'dash'
  | 'hit'
  | 'damage'
  | 'enemy_explode'
  | 'tag'
  | 'gate'
  | 'boss'
  | 'victory'
  | 'pause'
  | 'click'
  | 'siren'
  | 'crystal'
  | 'shatter'
  | 'trigger';

type RealSfxKey = keyof typeof CORE_SFX_URLS;

const SFX_TO_REAL_FILE: Partial<Record<SfxKind, { key: RealSfxKey; gain: number; pitchJitter?: number }>> = {
  slash1: { key: 'slash1', gain: 0.72, pitchJitter: 0.06 },
  slash2: { key: 'slash2', gain: 0.76, pitchJitter: 0.06 },
  slash3: { key: 'slash3', gain: 0.84, pitchJitter: 0.05 },
  heavy: { key: 'heavy', gain: 0.85, pitchJitter: 0.04 },
  hit: { key: 'impact', gain: 0.75, pitchJitter: 0.08 },
  damage: { key: 'damage', gain: 0.82, pitchJitter: 0.05 },
  ultimate: { key: 'ultimate', gain: 0.92 },
  magic_cast: { key: 'magic_cast', gain: 0.78, pitchJitter: 0.07 },
  thunder: { key: 'thunder', gain: 0.88, pitchJitter: 0.05 },
  dash: { key: 'dash', gain: 0.68, pitchJitter: 0.06 },
  jump: { key: 'jump', gain: 0.62, pitchJitter: 0.05 },
  shatter: { key: 'wood_break', gain: 0.82, pitchJitter: 0.07 },
  crystal: { key: 'crystal_pickup', gain: 0.68, pitchJitter: 0.09 },
  enemy_explode: { key: 'enemy_explode', gain: 0.86, pitchJitter: 0.06 },
  click: { key: 'ui_hover', gain: 0.45 },
  pause: { key: 'ui_hover', gain: 0.5 },
  tag: { key: 'ui_confirm', gain: 0.74 },
  gate: { key: 'ui_confirm', gain: 0.78 },
  trigger: { key: 'ui_confirm', gain: 0.7 },
};

const BGM_URLS: Record<Exclude<BgmState, 'none'>, string> = {
  lobby: './assets/audio/bgm_lobby.mp3',
  explore: './assets/audio/bgm_explore.ogg',
  battle: './assets/audio/bgm_battle.ogg',
  boss: './assets/audio/bgm_boss.mp3',
};

const CROSSFADE_MS = 1200;

class RebellionAudioEngine {
  private ctx: AudioContext | null = null;
  public muted = false;
  public sfxVolume = 0.82;
  public bgmVolume = 0.65;

  private activeTrack: BgmState = 'none';
  private desiredTrack: BgmState = 'lobby';
  private decks = new Map<Exclude<BgmState, 'none'>, HTMLAudioElement>();
  private deckVolumes = new Map<Exclude<BgmState, 'none'>, number>();
  private sfxBuffers = new Map<RealSfxKey, AudioBuffer>();
  private sfxLoading = new Set<RealSfxKey>();
  private sfxPreloadPromise: Promise<void> | null = null;
  private fadeTimer: number | null = null;
  private lastFadeTick = 0;
  private unlocked = false;

  constructor() {
    if (typeof window !== 'undefined') {
      const unlock = () => {
        this.unlocked = true;
        this.ensureCtx();
        if (this.desiredTrack !== 'none' && this.activeTrack !== this.desiredTrack) {
          this.setBgmState(this.desiredTrack);
        } else if (this.activeTrack !== 'none') {
          const deck = this.decks.get(this.activeTrack);
          if (deck && deck.paused && !this.muted && this.bgmVolume > 0.001) {
            void deck.play().catch(() => {});
          }
        }
      };
      window.addEventListener('pointerdown', unlock, { passive: true });
      window.addEventListener('keydown', unlock, { passive: true });
    }
  }

  private ensureCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      try {
        this.ctx = new AC();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getOrCreateDeck(kind: Exclude<BgmState, 'none'>): HTMLAudioElement | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    let el = this.decks.get(kind);
    if (!el) {
      const rawUrl = BGM_URLS[kind];
      const cachedUrl = getCachedUrlSync(rawUrl);
      el = new Audio(cachedUrl);
      el.loop = true;
      el.preload = 'auto';
      el.volume = 0;
      this.decks.set(kind, el);
      this.deckVolumes.set(kind, 0);
      // Warm cache in background if not yet cached
      if (cachedUrl === rawUrl) {
        void getCachedAssetUrl(rawUrl);
      }
    }
    return el;
  }

  public getCurrentBgmState(): BgmState {
    return this.activeTrack;
  }

  public getLoadedSfxCount(): number {
    return this.sfxBuffers.size;
  }

  /**
   * Decodes all 16 real action/fantasy .ogg SFX from Browser Cache API into zero-latency
   * WebAudio AudioBuffers (gracefully skips if AudioContext is suspended until first gesture).
   */
  public preloadSfxBuffers(): Promise<void> {
    if (this.sfxPreloadPromise) return this.sfxPreloadPromise;
    const ctx = this.ensureCtx();
    if (!ctx) return Promise.resolve();

    const entries = Object.entries(CORE_SFX_URLS) as Array<[RealSfxKey, string]>;
    this.sfxPreloadPromise = Promise.all(
      entries.map(async ([key, url]) => {
        if (this.sfxBuffers.has(key) || this.sfxLoading.has(key)) return;
        this.sfxLoading.add(key);
        try {
          const { objectUrl } = await getCachedAssetUrl(url);
          const resp = await fetch(objectUrl);
          if (!resp.ok) return;
          const arr = await resp.arrayBuffer();
          const buf = await ctx.decodeAudioData(arr.slice(0));
          this.sfxBuffers.set(key, buf);
        } catch {
          // Graceful fallback to procedural WebAudio synth
        } finally {
          this.sfxLoading.delete(key);
        }
      }),
    ).then(() => {});
    return this.sfxPreloadPromise;
  }

  private playRealBufferIfReady(kind: SfxKind, ctx: AudioContext): boolean {
    const spec = SFX_TO_REAL_FILE[kind];
    if (!spec) return false;
    const buf = this.sfxBuffers.get(spec.key);
    if (!buf) {
      // Trigger lazy decode for next time
      if (!this.sfxLoading.has(spec.key)) {
        const url = CORE_SFX_URLS[spec.key];
        this.sfxLoading.add(spec.key);
        void getCachedAssetUrl(url)
          .then(({ objectUrl }) => fetch(objectUrl))
          .then((r) => r.arrayBuffer())
          .then((arr) => ctx.decodeAudioData(arr.slice(0)))
          .then((decoded) => this.sfxBuffers.set(spec.key, decoded))
          .catch(() => {})
          .finally(() => this.sfxLoading.delete(spec.key));
      }
      return false;
    }
    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      if (spec.pitchJitter) {
        src.playbackRate.value = 1 + (Math.random() * 2 - 1) * spec.pitchJitter;
      }
      const g = ctx.createGain();
      g.gain.value = Math.max(0, Math.min(1, spec.gain * this.sfxVolume));
      src.connect(g);
      g.connect(ctx.destination);
      src.start();
      return true;
    } catch {
      return false;
    }
  }

  public setVolumes(bgm: number, sfx: number): void {
    this.bgmVolume = Math.max(0, Math.min(1, bgm));
    this.sfxVolume = Math.max(0, Math.min(1, sfx));
    if (this.bgmVolume <= 0.001 || this.muted) {
      for (const [k, deck] of this.decks.entries()) {
        deck.volume = 0;
        this.deckVolumes.set(k, 0);
      }
    } else {
      this.applyScaledVolumes();
    }
  }

  private applyScaledVolumes(): void {
    const master = this.muted ? 0 : this.bgmVolume * 0.55;
    for (const [k, deck] of this.decks.entries()) {
      const norm = this.deckVolumes.get(k) ?? 0;
      deck.volume = Math.max(0, Math.min(1, norm * master));
    }
  }

  /**
   * Smooth 1.2s Crossfade between Lobby / Explore / Battle / Boss real Lyria 3.5 BGM tracks!
   * Zero synthesized low-frequency hum/drone.
   */
  public setBgmState(next: BgmState): void {
    this.desiredTrack = next;
    if (next === this.activeTrack && next !== 'none') {
      const deck = this.decks.get(next);
      if (deck && deck.paused && this.unlocked && !this.muted && this.bgmVolume > 0.001) {
        void deck.play().catch(() => {});
      }
      return;
    }
    this.activeTrack = next;

    if (next !== 'none' && !this.muted && this.bgmVolume > 0.001) {
      const targetDeck = this.getOrCreateDeck(next);
      if (targetDeck && targetDeck.paused) {
        void targetDeck.play().catch(() => {});
      }
    }
    this.startCrossfadeLoop();
  }

  /** Backwards-compatible helper used by App launch triggers */
  public ensureAmbientBgm(): void {
    if (this.activeTrack === 'none') {
      this.setBgmState(this.desiredTrack === 'none' ? 'lobby' : this.desiredTrack);
    }
  }

  public stopBgm(): void {
    this.setBgmState('none');
  }

  /**
   * Instantly mutes & pauses every BGM deck (zero fade tail) and prevents gesture unlock
   * from restarting music until another mode explicitly requests a track.
   */
  public muteImmediateBgm(): void {
    this.desiredTrack = 'none';
    this.activeTrack = 'none';
    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
    for (const [kind, deck] of this.decks.entries()) {
      this.deckVolumes.set(kind, 0);
      deck.volume = 0;
      if (!deck.paused) {
        deck.pause();
      }
    }
  }

  private startCrossfadeLoop(): void {
    if (typeof window === 'undefined' || this.fadeTimer !== null) return;
    this.lastFadeTick = performance.now();
    this.fadeTimer = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(120, Math.max(8, now - this.lastFadeTick));
      this.lastFadeTick = now;
      const step = dt / CROSSFADE_MS;
      let anyChanging = false;

      for (const [kind, deck] of this.decks.entries()) {
        const cur = this.deckVolumes.get(kind) ?? 0;
        const target = kind === this.activeTrack && !this.muted && this.bgmVolume > 0.001 ? 1 : 0;
        let next = cur;
        if (Math.abs(target - cur) <= step) {
          next = target;
        } else {
          next = cur + (target > cur ? step : -step);
          anyChanging = true;
        }
        this.deckVolumes.set(kind, next);
        if (next <= 0.001 && target === 0 && !deck.paused) {
          deck.pause();
        } else if (next > 0.001 && target === 1 && deck.paused && this.unlocked) {
          void deck.play().catch(() => {});
        }
      }
      this.applyScaledVolumes();

      if (!anyChanging && this.fadeTimer !== null) {
        window.clearInterval(this.fadeTimer);
        this.fadeTimer = null;
      }
    }, 33);
  }

  public play(kind: SfxKind): void {
    if (this.sfxVolume <= 0.001 || this.muted) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;

    // Prefer studio-recorded real OGG SFX (zero-latency polyphonic AudioBuffer with organic pitch jitter!)
    if (this.playRealBufferIfReady(kind, ctx)) {
      return;
    }

    const now = ctx.currentTime;
    const vol = this.sfxVolume;

    if (kind === 'siren') {
      // Dramatic dual-oscillator containment red-alert warning siren (2 klaxon sweeps)
      for (let pulse = 0; pulse < 2; pulse++) {
        const t0 = now + pulse * 0.72;
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc1.type = 'sawtooth';
        osc2.type = 'triangle';
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(920, t0);
        filter.Q.setValueAtTime(2.6, t0);

        osc1.frequency.setValueAtTime(480, t0);
        osc1.frequency.linearRampToValueAtTime(860, t0 + 0.34);
        osc1.frequency.linearRampToValueAtTime(460, t0 + 0.66);

        osc2.frequency.setValueAtTime(486, t0);
        osc2.frequency.linearRampToValueAtTime(872, t0 + 0.34);
        osc2.frequency.linearRampToValueAtTime(466, t0 + 0.66);

        g.gain.setValueAtTime(0.001, t0);
        g.gain.linearRampToValueAtTime(0.16 * vol, t0 + 0.06);
        g.gain.setValueAtTime(0.15 * vol, t0 + 0.52);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.68);

        osc1.connect(filter);
        osc2.connect(filter);
        filter.connect(g);
        g.connect(ctx.destination);
        osc1.start(t0);
        osc2.start(t0);
        osc1.stop(t0 + 0.7);
        osc2.stop(t0 + 0.7);
      }
      return;
    }

    if (kind === 'ultimate') {
      // Cinematic sub-impact + radiant celestial chord burst for [L] Ultimate!
      const sub = ctx.createOscillator();
      const subG = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(140, now);
      sub.frequency.exponentialRampToValueAtTime(42, now + 0.45);
      subG.gain.setValueAtTime(0.24 * vol, now);
      subG.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
      sub.connect(subG);
      subG.connect(ctx.destination);
      sub.start(now);
      sub.stop(now + 0.52);

      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      notes.forEach((freq, i) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'triangle';
        const t = now + i * 0.045;
        o.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.09 * vol, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(t);
        o.stop(t + 0.5);
      });
      return;
    }

    if (kind === 'crystal') {
      // DMC3-style sparkling crystalline orb pickup chime
      const freqs = [1174.66, 1567.98];
      freqs.forEach((f, idx) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        const t = now + idx * 0.04;
        o.frequency.setValueAtTime(f, t);
        g.gain.setValueAtTime(0.08 * vol, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(t);
        o.stop(t + 0.15);
      });
      return;
    }

    if (kind === 'shatter') {
      // Crisp noise burst + low wood/core thump
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.18), ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (data.length * 0.35));
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.16 * vol, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      src.connect(g);
      g.connect(ctx.destination);
      src.start(now);
      return;
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    switch (kind) {
      case 'slash1':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(160, now + 0.11);
        gain.gain.setValueAtTime(0.1 * vol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.start(now);
        osc.stop(now + 0.12);
        break;
      case 'slash2':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(660, now);
        osc.frequency.exponentialRampToValueAtTime(210, now + 0.12);
        gain.gain.setValueAtTime(0.11 * vol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        osc.start(now);
        osc.stop(now + 0.13);
        break;
      case 'slash3':
        osc.type = 'square';
        osc.frequency.setValueAtTime(840, now);
        osc.frequency.exponentialRampToValueAtTime(140, now + 0.19);
        gain.gain.setValueAtTime(0.12 * vol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
        osc.start(now);
        osc.stop(now + 0.2);
        break;
      case 'heavy':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(240, now);
        osc.frequency.exponentialRampToValueAtTime(720, now + 0.18);
        gain.gain.setValueAtTime(0.13 * vol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc.start(now);
        osc.stop(now + 0.22);
        break;
      case 'jump':
        osc.type = 'sine';
        osc.frequency.setValueAtTime(280, now);
        osc.frequency.exponentialRampToValueAtTime(560, now + 0.11);
        gain.gain.setValueAtTime(0.08 * vol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.start(now);
        osc.stop(now + 0.12);
        break;
      case 'dash':
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(780, now);
        osc.frequency.exponentialRampToValueAtTime(190, now + 0.13);
        gain.gain.setValueAtTime(0.1 * vol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.start(now);
        osc.stop(now + 0.14);
        break;
      case 'hit':
        osc.type = 'square';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(85, now + 0.08);
        gain.gain.setValueAtTime(0.11 * vol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.start(now);
        osc.stop(now + 0.09);
        break;
      case 'damage':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(150, now);
        osc.frequency.exponentialRampToValueAtTime(55, now + 0.18);
        gain.gain.setValueAtTime(0.14 * vol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
        osc.start(now);
        osc.stop(now + 0.19);
        break;
      case 'tag':
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(380, now);
        osc.frequency.exponentialRampToValueAtTime(940, now + 0.18);
        gain.gain.setValueAtTime(0.12 * vol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
        osc.start(now);
        osc.stop(now + 0.2);
        break;
      case 'gate':
        osc.type = 'sine';
        osc.frequency.setValueAtTime(330, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.35);
        gain.gain.setValueAtTime(0.13 * vol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
        osc.start(now);
        osc.stop(now + 0.38);
        break;
      case 'trigger':
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(620, now);
        osc.frequency.setValueAtTime(880, now + 0.08);
        gain.gain.setValueAtTime(0.11 * vol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
        osc.start(now);
        osc.stop(now + 0.22);
        break;
      case 'boss':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(125, now);
        osc.frequency.linearRampToValueAtTime(92, now + 0.48);
        gain.gain.setValueAtTime(0.15 * vol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
        osc.start(now);
        osc.stop(now + 0.52);
        break;
      case 'victory':
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(523.25, now);
        osc.frequency.setValueAtTime(659.25, now + 0.11);
        osc.frequency.setValueAtTime(783.99, now + 0.22);
        osc.frequency.setValueAtTime(1046.5, now + 0.34);
        gain.gain.setValueAtTime(0.13 * vol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
        osc.start(now);
        osc.stop(now + 0.64);
        break;
      case 'pause':
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.exponentialRampToValueAtTime(290, now + 0.09);
        gain.gain.setValueAtTime(0.09 * vol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        osc.start(now);
        osc.stop(now + 0.1);
        break;
      case 'click':
      default:
        osc.type = 'sine';
        osc.frequency.setValueAtTime(720, now);
        osc.frequency.exponentialRampToValueAtTime(520, now + 0.05);
        gain.gain.setValueAtTime(0.07 * vol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
        osc.start(now);
        osc.stop(now + 0.06);
        break;
    }
  }
}

export const rebellionAudio = new RebellionAudioEngine();

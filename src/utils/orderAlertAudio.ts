/**
 * Admin New Confirmed Order Audio Alert Controller
 * - Uses Web Audio API (no external MP3 asset dependency)
 * - Plays a clean, pleasant ~20-second chime cadence for genuinely new confirmed orders
 * - Prevents overlapping sound streams and cleans up after ~20 seconds
 * - Handles browser autoplay restrictions transparently without faking playback state
 */

const ALERT_DURATION_MS = 20000;
const CHIME_INTERVAL_MS = 2400;

class OrderAlertSoundManager {
  private audioCtx: AudioContext | null = null;
  private isPlaying = false;
  private pulseIntervalId: number | null = null;
  private stopTimeoutId: number | null = null;
  private onBlockedCallbacks = new Set<() => void>();
  private lastBlockedAt: string | null = null;
  private lastPlayedAt: string | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioCtx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.audioCtx = new Ctx();
    }
    return this.audioCtx;
  }

  public isAudioUnlocked(): boolean {
    const ctx = this.audioCtx;
    return Boolean(ctx && ctx.state === 'running');
  }

  public getDiagnostics() {
    return {
      contextState: this.audioCtx ? this.audioCtx.state : 'uninitialized',
      unlocked: this.isAudioUnlocked(),
      isPlaying: this.isPlaying,
      lastBlockedAt: this.lastBlockedAt,
      lastPlayedAt: this.lastPlayedAt,
    };
  }

  public async unlockAudio(): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch (err) {
        console.warn('[AdminAudioAlert] Failed to unlock Web AudioContext:', err);
        return false;
      }
    }
    return ctx.state === 'running';
  }

  public onBlocked(cb: () => void): () => void {
    this.onBlockedCallbacks.add(cb);
    return () => {
      this.onBlockedCallbacks.delete(cb);
    };
  }

  private playChimePhrase(ctx: AudioContext) {
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime;

    // Clear, pleasant 3-note store bell cadence (C5 -> E5 -> G5)
    const notes = [
      { freq: 523.25, offset: 0, dur: 0.24, gain: 0.2 },
      { freq: 659.25, offset: 0.18, dur: 0.24, gain: 0.22 },
      { freq: 783.99, offset: 0.36, dur: 0.55, gain: 0.24 },
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, now + note.offset);

      gainNode.gain.setValueAtTime(0.0001, now + note.offset);
      gainNode.gain.exponentialRampToValueAtTime(note.gain, now + note.offset + 0.03);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + note.offset + note.dur);

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);

      osc.start(now + note.offset);
      osc.stop(now + note.offset + note.dur + 0.04);
    }
  }

  public stop() {
    if (this.pulseIntervalId !== null) {
      window.clearInterval(this.pulseIntervalId);
      this.pulseIntervalId = null;
    }
    if (this.stopTimeoutId !== null) {
      window.clearTimeout(this.stopTimeoutId);
      this.stopTimeoutId = null;
    }
    this.isPlaying = false;
  }

  public async playNewOrderAlert(durationMs: number = ALERT_DURATION_MS): Promise<{
    played: boolean;
    reason?: 'unsupported' | 'autoplay_blocked';
  }> {
    const ctx = this.ensureContext();
    if (!ctx) {
      console.warn('[AdminAudioAlert] Web Audio API is unsupported in this browser.');
      return { played: false, reason: 'unsupported' };
    }

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Blocked until legitimate user gesture
      }
    }

    if (ctx.state !== 'running') {
      this.lastBlockedAt = new Date().toISOString();
      console.warn(
        '[AdminAudioAlert] Sound playback blocked by browser autoplay policy (AudioContext state:',
        ctx.state,
        '). Sound will play after Admin interacts with the page.'
      );
      this.onBlockedCallbacks.forEach((cb) => {
        try {
          cb();
        } catch {
          // ignore listener errors
        }
      });
      return { played: false, reason: 'autoplay_blocked' };
    }

    // Prevent overlapping streams: reset active timer cleanly if another alert arrives
    this.stop();
    this.isPlaying = true;
    this.lastPlayedAt = new Date().toISOString();
    this.playChimePhrase(ctx);

    this.pulseIntervalId = window.setInterval(() => {
      if (!this.isPlaying || !this.audioCtx || this.audioCtx.state !== 'running') {
        this.stop();
        return;
      }
      this.playChimePhrase(this.audioCtx);
    }, CHIME_INTERVAL_MS);

    this.stopTimeoutId = window.setTimeout(() => {
      this.stop();
    }, durationMs);

    return { played: true };
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }
}

export const orderAlertAudio = new OrderAlertSoundManager();

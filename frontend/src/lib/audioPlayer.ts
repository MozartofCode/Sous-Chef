import { PLAYBACK_RATE, decodeModelAudio } from "./pcm";

/** Plays the coach's voice: 24 kHz PCM chunks scheduled back to back. */
export class AudioPlayer {
  private readonly gain: GainNode;
  private readonly sources = new Set<AudioBufferSourceNode>();
  private nextStart = 0;
  private muted = false;

  constructor(private readonly ctx: AudioContext) {
    this.gain = ctx.createGain();
    this.gain.connect(ctx.destination);
  }

  enqueue(base64Pcm: string): void {
    const samples = decodeModelAudio(base64Pcm);
    if (samples.length === 0) return;
    const buffer = this.ctx.createBuffer(1, samples.length, PLAYBACK_RATE);
    buffer.getChannelData(0).set(samples);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.gain);
    const startAt = Math.max(this.ctx.currentTime + 0.03, this.nextStart);
    source.start(startAt);
    this.nextStart = startAt + buffer.duration;
    this.sources.add(source);
    source.onended = () => this.sources.delete(source);
  }

  /** Stop everything now. This is what makes the coach stop when the user speaks. */
  flush(): void {
    for (const source of this.sources) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        /* never started */
      }
    }
    this.sources.clear();
    this.nextStart = 0;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.gain.gain.value = muted ? 0 : 1;
  }

  isMuted(): boolean {
    return this.muted;
  }

  /** iPhone suspends audio when the tab is hidden; call this when it returns. */
  resume(): void {
    if (this.ctx.state !== "running") void this.ctx.resume().catch(() => {});
  }

  close(): void {
    this.flush();
    this.gain.disconnect();
    void this.ctx.close().catch(() => {});
  }
}

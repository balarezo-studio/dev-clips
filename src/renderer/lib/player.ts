/** Plays a project: skips deleted parts and holds the picture at each note, as the exported video will. */
import type { Note, Project } from '@core/model';
import { clipLength, clipTimeOf, locate, notesInPiece, snapToFrame, stepFrames } from '@core/timeline';
import { Store } from './store';

export interface PlayerState { time: number; playing: boolean; holding: string | null }

export class Player extends Store<PlayerState> {
  private video: HTMLVideoElement | null = null;
  private mic: HTMLAudioElement | null = null;
  private index = 0;
  private last = 0;
  private frame = 0;
  private holdTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly project: () => Project) { super({ time: 0, playing: false, holding: null }); }

  attach(video: HTMLVideoElement | null, mic: HTMLAudioElement | null): void {
    this.video = video; this.mic = mic;
    if (video) this.seek(this.get().time); else this.pause();
  }

  seek(time: number): void {
    const project = this.project();
    const frame = 1 / project.source.fps;
    const clamped = Math.min(Math.max(0, time), Math.max(0, clipLength(project) - frame / 2));
    const { index, source: exact } = locate(project, clamped);
    const source = Math.max(project.pieces[index]!.start, snapToFrame(project, exact));
    clearTimeout(this.holdTimer);
    this.index = index;
    this.last = source;
    this.show(source);
    this.set({ time: clipTimeOf(project, { index, source }), holding: null });
    if (this.get().playing) this.resume();
  }

  step(frames: number): void { this.pause(); this.seek(stepFrames(this.project(), this.get().time, frames)); }

  toggle(): void { if (this.get().playing) this.pause(); else this.play(); }

  play(): void {
    const project = this.project();
    if (this.get().time >= clipLength(project) - 1.5 / project.source.fps) this.seek(0);
    this.set({ playing: true });
    const here = this.noteBetween(this.last - 1e-4, this.last + 1e-4);
    if (here) this.hold(here); else this.resume();
  }

  pause(): void {
    clearTimeout(this.holdTimer);
    cancelAnimationFrame(this.frame);
    this.video?.pause(); this.mic?.pause();
    if (this.get().playing || this.get().holding) this.set({ playing: false, holding: null });
  }

  /** Call after an edit: the moment on screen may be gone. */
  refresh(): void { this.pause(); this.seek(this.get().time); }

  private show(source: number): void {
    // Just past the start of the frame, or the browser may show the one before.
    if (this.video) this.video.currentTime = source + 0.001;
    if (this.mic) this.mic.currentTime = source;
  }

  private resume(): void {
    cancelAnimationFrame(this.frame);
    void this.video?.play().catch(() => this.pause());
    void this.mic?.play().catch(() => undefined);
    this.frame = requestAnimationFrame(this.tick);
  }

  private noteBetween(from: number, to: number): Note | undefined {
    const piece = this.project().pieces[this.index];
    return piece && notesInPiece(this.project(), piece).find((n) => n.time > from && n.time <= to);
  }

  private hold(note: Note): void {
    cancelAnimationFrame(this.frame);
    this.video?.pause(); this.mic?.pause();
    this.last = note.time;
    this.show(note.time);
    this.set({ holding: note.id, time: clipTimeOf(this.project(), { index: this.index, source: note.time }) });
    this.holdTimer = setTimeout(() => { this.set({ holding: null }); this.resume(); }, note.hold * 1000);
  }

  private tick = (): void => {
    const { video, mic } = this;
    const project = this.project();
    const piece = project.pieces[this.index];
    if (!video || !piece || !this.get().playing) return;
    const now = video.seeking ? this.last : Math.max(this.last, video.currentTime);
    const note = this.noteBetween(this.last + 1e-3, Math.min(now, piece.end));
    if (note) return this.hold(note);
    if (now >= piece.end - 0.5 / project.source.fps || video.ended) {
      const next = project.pieces[this.index + 1];
      if (!next) {
        const end = clipLength(project) - 0.5 / project.source.fps;
        this.pause();
        return this.set({ time: end });
      }
      this.index += 1;
      this.last = next.start;
      if (Math.abs(next.start - now) > 0.06 || video.ended) this.show(next.start);
      if (video.paused) void video.play();
      const first = this.noteBetween(next.start - 1e-3, next.start + 1e-3);
      if (first) return this.hold(first);
    } else this.last = now;
    if (mic && !mic.seeking && !video.seeking && Math.abs(mic.currentTime - video.currentTime) > 0.12) mic.currentTime = video.currentTime;
    this.set({ time: clipTimeOf(project, { index: this.index, source: this.last }) });
    this.frame = requestAnimationFrame(this.tick);
  };
}

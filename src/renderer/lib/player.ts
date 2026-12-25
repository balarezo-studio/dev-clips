/** Plays a project: skips deleted parts and holds the picture at each note, as the exported video will. */
import type { Note, Project } from '@core/model';
import { FADE_SECONDS } from '@core/music';
import { clipLength, clipTimeOf, locate, holdLength, notesInPiece, playedTime, snapToFrame, stepFrames } from '@core/timeline';
import { coverAt, placeTransitions } from '@core/transitions';
import { Store } from './store';

export interface PlayerState { time: number; playing: boolean; holding: string | null }

export class Player extends Store<PlayerState> {
  private video: HTMLVideoElement | null = null;
  private mic: HTMLAudioElement | null = null;
  private readonly music = new Audio();
  private index = 0;
  private last = 0;
  private frame = 0;
  /** Where a short look at one part ends. */
  private stopAt = Infinity;
  private holdTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly project: () => Project) { super({ time: 0, playing: false, holding: null }); this.music.loop = true; }

  /** The song under the clip, or null for none. */
  setMusic(url: string | null): void {
    if ((this.music.getAttribute('src') ?? null) === url) return;
    this.music.pause();
    if (url) this.music.src = url; else this.music.removeAttribute('src');
    if (this.get().playing) this.playMusic();
  }

  /** From the moment on screen. It is not stopped by notes, as in the exported video. */
  private playMusic(): void {
    const { music } = this.project();
    if (!music || !this.music.src) return;
    this.music.currentTime = playedTime(this.project(), this.get().time) % music.seconds;
    this.levelMusic();
    void this.music.play().catch(() => undefined);
  }

  private levelMusic(): void {
    const project = this.project();
    const left = clipLength(project) + holdLength(project) - playedTime(project, this.get().time);
    if (project.music) this.music.volume = project.music.volume * Math.min(1, Math.max(0, left / FADE_SECONDS));
  }

  attach(video: HTMLVideoElement | null, mic: HTMLAudioElement | null): void {
    this.video = video; this.mic = mic;
    if (!video) return this.pause();
    this.seek(this.get().time);
    // A place asked for before the file is read can be lost, which leaves the picture black.
    video.addEventListener('loadeddata', () => { if (this.video === video && !this.get().playing) this.show(this.last); }, { once: true });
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
    if (this.get().playing) { this.resume(); this.playMusic(); }
  }

  step(frames: number): void { this.pause(); this.seek(stepFrames(this.project(), this.get().time, frames)); }

  toggle(): void { if (this.get().playing) this.pause(); else this.play(); }

  play(): void {
    const project = this.project();
    if (this.get().time >= clipLength(project) - 1.5 / project.source.fps) this.seek(0);
    this.set({ playing: true });
    this.playMusic();
    const here = this.noteBetween(this.last - 1e-4, this.last + 1e-4);
    if (here) this.hold(here); else this.resume();
  }

  playBetween(from: number, to: number): void {
    this.pause();
    this.seek(from);
    this.play();
    this.stopAt = to;
  }

  /** Silent pieces, the sound that goes down with the black, and slow or fast pieces. */
  private levelSound(): void {
    const { pieces } = this.project();
    const cover = coverAt(placeTransitions(this.project()), this.get().time)?.cover;
    const volume = pieces[this.index]?.muted ? 0 : cover?.kind === 'black' ? Math.min(1, Math.max(0, 1 - cover.opacity)) : 1;
    const speed = pieces[this.index]?.speed ?? 1;
    for (const media of [this.video, this.mic]) if (media) { media.volume = volume; if (media.playbackRate !== speed) media.playbackRate = speed; }
  }

  pause(): void {
    this.stopAt = Infinity;
    clearTimeout(this.holdTimer);
    cancelAnimationFrame(this.frame);
    this.video?.pause(); this.mic?.pause(); this.music.pause();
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
    this.levelSound();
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
    const note = this.noteBetween(this.last, Math.min(now, piece.end));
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
    if (mic && !mic.seeking && !video.seeking && Math.abs(mic.currentTime - video.currentTime) > 0.12 * Math.max(1, video.playbackRate)) mic.currentTime = video.currentTime;
    this.set({ time: clipTimeOf(project, { index: this.index, source: this.last }) });
    this.levelMusic();
    this.levelSound();
    if (this.get().time >= this.stopAt) return this.pause();
    this.frame = requestAnimationFrame(this.tick);
  };
}

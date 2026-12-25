/** One open clip: its history, what is selected, and saving. Views read this and send commands. */
import * as edit from '@core/commands';
import { buildGraph, COVER_SECONDS, type ExportSound } from '@core/exportPlan';
import { commit, createHistory, endGesture, mapHistory, redo, undo, type History } from '@core/history';
import { framingRect, type Graphic, type Note, type Piece, type Project, type Shape, type Transition } from '@core/model';
import { planEncoding, type LevelId } from '@core/quality';
import { clipLength, clipTimeOf, clipTimeOfSource, graphicsAt, holdLength, locate, notesInPiece, snapToFrame, spanOf } from '@core/timeline';
import { placeTransitions } from '@core/transitions';
import type { AddedVideo, OpenedClip } from '@shared/api';
import { call, messageOf } from '../lib/bridge';
import { coverPicture, notePicture } from '../lib/drawNote';
import { Player } from '../lib/player';
import { Store } from '../lib/store';

export type Mode = 'cut' | 'frame' | 'graphic' | 'note' | 'transition' | 'music';
export type Tool = 'arrow' | 'ellipse' | 'pencil' | 'text';

interface EditorState { history: History<Project>; mode: Mode; tool: Tool; pieceId: string | null; graphicId: string | null; /** The piece after the selected cut. */ cutId: string | null; /** The cut a transition is being dragged onto. Empty when it is over none. */ dropId: string | null; /** Clip time the frame counter starts from. */ countFrom: number | null }

const SAVE_DELAY = 600;

export class EditorSession extends Store<EditorState> {
  media: OpenedClip['media'];
  readonly player: Player;
  private lastCut: number | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private saved: Project;

  constructor(clip: OpenedClip, private readonly onProblem: (message: string) => void) {
    super({ history: createHistory(clip.project), mode: 'cut', tool: 'arrow', pieceId: null, graphicId: null, cutId: null, dropId: null, countFrom: null });
    this.media = clip.media;
    this.saved = clip.project;
    this.player = new Player(() => this.project);
    this.player.setMusic(this.musicUrl());
  }

  get project(): Project { return this.get().history.present; }

  private musicUrl = () => { const { id, music } = this.project; return music && `clip://${music.own ? id : 'music'}/${music.file}`; };

  apply(command: edit.Command, gesture: string | null = null): boolean {
    const before = this.project;
    this.replace(commit(this.get().history, command(before), gesture));
    return this.project !== before;
  }

  endGesture = () => this.set({ history: endGesture(this.get().history) });
  undo = () => this.replace(undo(this.get().history));
  redo = () => this.replace(redo(this.get().history));

  private replace(history: History<Project>): void {
    const piecesChanged = history.present.pieces !== this.project.pieces;
    this.set({ history });
    if (!history.present.pieces.some((p) => p.id === this.get().pieceId)) this.set({ pieceId: null });
    if (!history.present.pieces.some((p, i) => i > 0 && p.id === this.get().cutId)) this.set({ cutId: null });
    if (!this.graphic()) this.set({ graphicId: null });
    this.player.setMusic(this.musicUrl());
    if (piecesChanged && !history.gesture) this.player.refresh();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush().catch((error) => this.onProblem(messageOf(error))), SAVE_DELAY);
  }

  async flush(): Promise<void> {
    clearTimeout(this.timer);
    const { project } = this;
    if (project === this.saved) return;
    await call('clips:save', project);
    this.saved = project;
  }

  setMode(mode: Mode): void {
    this.player.pause();
    this.set({ mode });
    if (mode !== 'cut') this.selectAt(this.player.get().time);
  }

  /** Where the playhead is. */
  here(): { index: number; source: number; piece: Piece } {
    const position = locate(this.project, this.player.get().time);
    return { ...position, piece: this.project.pieces[position.index]! };
  }

  /** The note on the picture right now. */
  noteHere(): Note | null {
    const { source, piece } = this.here();
    return notesInPiece(this.project, piece).find((n) => Math.abs(n.time - source) < 0.75 / this.project.source.fps) ?? null;
  }

  /** Everything drawn on the picture right now, in drawing order. */
  graphicsHere = (): Graphic[] => graphicsAt(this.project, this.here().source);

  /** The selected graphic. */
  graphic = (): Graphic | null => this.project.graphics.find((g) => g.id === this.get().graphicId) ?? null;

  selectGraphic(id: string | null): void {
    this.set({ graphicId: id });
    const span = this.graphic() && spanOf(this.project, this.graphic()!);
    const { time } = this.player.get();
    if (span && (time < span.from - 1e-3 || time >= span.to - 1e-3)) { this.player.pause(); this.player.seek(span.from); }
  }

  selectAt(time: number): void { this.set({ pieceId: this.project.pieces[locate(this.project, time).index]?.id ?? null }); }

  selectPiece(id: string): void {
    this.set({ pieceId: id });
    if (this.here().piece.id === id) return;
    const index = this.project.pieces.findIndex((p) => p.id === id);
    this.player.seek(clipTimeOf(this.project, { index, source: this.project.pieces[index]!.start }));
  }

  /** The selected cut, or the nearest one. */
  cutId(): string {
    const { pieces } = this.project;
    const { cutId } = this.get();
    if (cutId) return cutId;
    const { time } = this.player.get();
    const cuts = pieces.map((p, index) => ({ id: p.id, away: Math.abs(clipTimeOf(this.project, { index, source: p.start }) - time) })).slice(1);
    return cuts.reduce((a, b) => (b.away < a.away ? b : a)).id;
  }

  selectCut(id: string): void {
    this.player.pause();
    this.set({ cutId: id });
    const index = this.project.pieces.findIndex((p) => p.id === id);
    this.player.seek(clipTimeOf(this.project, { index, source: this.project.pieces[index]!.start }));
  }

  /** Puts it there and plays it, so nobody has to imagine it. */
  useTransition(id: string, into: Transition): void {
    this.apply(edit.setTransition(id, into));
    this.set({ cutId: id });
    const placed = placeTransitions(this.project).find((t) => this.project.pieces[t.index]?.id === id);
    if (placed) this.player.playBetween(placed.cut - placed.before - 0.7, placed.cut + placed.after + 0.5);
    else this.selectCut(id);
  }

  /** The same picture stays on screen. */
  setSpeed(id: string, speed: number): void {
    const { source } = this.here();
    this.player.pause();
    if (this.apply(edit.setSpeed(id, speed))) this.player.seek(clipTimeOfSource(this.project, source) ?? 0);
  }

  /** Null asks for a file. */
  async addVideo(dropped: string | null): Promise<void> {
    this.player.pause();
    await this.flush();
    const added = await call('clips:append', this.project.id, dropped);
    if (added) this.useVideo(added);
  }

  /** The new file holds everything the old one had, so every step of undo can use it. */
  private useVideo({ source, media, start }: AddedVideo): void {
    this.media = media;
    this.set({ history: mapHistory(this.get().history, (p) => ({ ...p, source })) });
    this.apply(edit.addPiece(start, source.duration));
    this.setMode('cut');
    this.selectPiece(this.project.pieces.at(-1)!.id);
  }

  goToSource(source: number): void {
    const time = clipTimeOfSource(this.project, source);
    if (time === null) return;
    this.player.pause();
    this.player.seek(time);
    if (this.get().mode !== 'cut') this.selectAt(time);
  }

  /** The second cut selects the part between the two, which is usually the one to delete. */
  cut(time: number): void {
    const source = snapToFrame(this.project, locate(this.project, time).source);
    if (!this.apply(edit.cutAt(time))) return;
    const { pieces } = this.project;
    const between = pieces.find((p) => (p.start === source && p.end === this.lastCut) || (p.end === source && p.start === this.lastCut));
    this.lastCut = source;
    this.set({ pieceId: between?.id ?? null });
    this.player.seek(time);
  }

  deleteSelected(): void {
    const { mode, pieceId, graphicId } = this.get();
    const note = mode === 'note' ? this.noteHere() : null;
    if (note) this.apply(edit.deleteNote(note.id));
    else if (mode === 'graphic' && graphicId) this.apply(edit.deleteGraphic(graphicId));
    else if (mode === 'transition' && this.get().cutId) this.apply(edit.setTransition(this.get().cutId!, null));
    else if (mode === 'cut' && pieceId) this.apply(edit.deletePiece(pieceId));
  }

  /** Changes the note on the picture, creating it when there is none. */
  editNote(change: (id: string, size: number) => edit.Command, gesture: string | null = null): void {
    this.player.pause();
    const { source, piece } = this.here();
    const note = this.noteHere();
    const id = note?.id ?? edit.nextId('n', this.project.notes);
    const command = change(id, framingRect(piece.framing).w);
    this.apply(note ? command : edit.sequence(edit.addNote(id, source), command), gesture && `${gesture}:${id}`);
  }

  /** Changes the selected graphic. Without one, or when a new one is wanted, it starts at the playhead. */
  editGraphic(change: (id: string, size: number) => edit.Command, gesture: string | null = null, fresh = false): void {
    this.player.pause();
    const current = fresh ? null : this.graphic();
    const id = current?.id ?? edit.nextId('g', this.project.graphics);
    const command = change(id, framingRect(this.here().piece.framing).w);
    this.apply(current ? command : edit.sequence(edit.addGraphic(id, this.player.get().time), command), gesture && `${gesture}:${id}`);
    this.set({ graphicId: id });
  }

  /** Every drawing is a graphic of its own, so each one can have its own time. A note collects them. */
  addShape(shape: Shape): void {
    if (this.get().mode === 'graphic') this.editGraphic((id) => edit.addShape(id, shape), null, true);
    else this.editNote((id) => edit.addShape(id, shape));
  }

  /** Null asks for a file. */
  async importMusic(dropped: string | null): Promise<void> {
    this.player.pause();
    const music = await call('music:import', this.project.id, dropped);
    if (music) { this.apply(edit.setMusic(music)); this.setMode('music'); }
  }

  seconds = (withNotes: boolean, withCover = false) => clipLength(this.project) + (withNotes ? holdLength(this.project) : 0) + (withCover ? COVER_SECONDS : 0);

  /** Each note over its own frame of the video, for the note list. */
  async noteImages(): Promise<ArrayBuffer[]> {
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous'; video.muted = true; video.preload = 'auto'; video.src = this.media.video;
    const wait = (name: string) => new Promise<void>((resolve, reject) => { video.addEventListener(name, () => resolve(), { once: true }); video.addEventListener('error', () => reject(new Error('The video could not be read.')), { once: true }); });
    await wait('loadeddata');
    const images: ArrayBuffer[] = [];
    for (const piece of this.project.pieces) {
      const view = framingRect(piece.framing);
      const width = 1280, height = Math.round((width * view.h * video.videoHeight) / (view.w * video.videoWidth));
      for (const note of notesInPiece(this.project, piece)) {
        const ready = wait('seeked');
        video.currentTime = note.time + 0.001;
        await ready;
        images.push(await notePicture([...graphicsAt(this.project, note.time), note], view, width, height, video, 'image/jpeg'));
      }
    }
    video.removeAttribute('src'); video.load();
    return images;
  }

  /** The cover and one picture per moment with graphics or a note, at the size of the exported video. */
  async overlays(level: LevelId, sound: ExportSound, withNotes: boolean, withCover: boolean, appName: string): Promise<ArrayBuffer[]> {
    const { project } = this;
    const encoding = planEncoding(level, project.source, this.seconds(withNotes, withCover));
    if (!encoding) return [];
    const { width, height, fps } = encoding;
    const { overlays } = buildGraph({ project, width, height, fps, sound, withNotes, withCover });
    return Promise.all(overlays.map((o) => o.kind === 'cover' ? coverPicture(project, appName, width, height) : notePicture([...project.graphics.filter((g) => o.graphicIds.includes(g.id)), ...project.notes.filter((n) => n.id === o.noteId)], framingRect(o.framing), width, height)));
  }
}

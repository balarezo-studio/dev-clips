/** Turns a project into an FFmpeg filter graph. Text in, text out: nothing here runs FFmpeg. */
import { framingRect, type Framing, type Project } from './model';
import { FADE_SECONDS } from './music';
import { notesInPiece } from './timeline';

/** Title card at the start, with the clip info. */
export const COVER_SECONDS = 2;

export interface ExportSound { computer: boolean; voice: boolean; music: boolean }

export type Segment =
  | { kind: 'play'; from: number; to: number; framing: Framing; graphicIds: string[] }
  | { kind: 'cover'; frames: number }
  | { kind: 'hold'; frame: number; frames: number; framing: Framing; graphicIds: string[]; noteId: string };

/** The clip as whole frames, so cuts and sound never drift apart. */
export function segments(project: Project, fps: number, withNotes: boolean, withCover = false): Segment[] {
  const out: Segment[] = withCover ? [{ kind: 'cover', frames: COVER_SECONDS * fps }] : [];
  const last = Math.max(1, Math.round(project.source.duration * fps));
  const graphics = withNotes ? project.graphics.map((g) => ({ id: g.id, from: Math.round(g.start * fps), to: Math.round(g.end * fps) })) : [];
  const idsAt = (frame: number) => graphics.filter((g) => g.from <= frame && frame < g.to).map((g) => g.id);
  /** A new segment wherever a graphic comes or goes. */
  const play = (from: number, to: number, framing: Framing) => {
    const stops = [...new Set(graphics.flatMap((g) => [g.from, g.to]))].filter((f) => f > from && f < to).sort((a, b) => a - b);
    [...stops, to].reduce((start, stop) => { out.push({ kind: 'play', from: start, to: stop, framing, graphicIds: idsAt(start) }); return stop; }, from);
  };
  for (const piece of project.pieces) {
    let from = Math.round(piece.start * fps);
    const end = Math.min(last, Math.round(piece.end * fps));
    for (const note of withNotes ? notesInPiece(project, piece) : []) {
      const frame = Math.min(Math.max(from, Math.floor(note.time * fps + 1e-3)), last - 1);
      if (frame > from) play(from, frame, piece.framing);
      out.push({ kind: 'hold', frame, frames: Math.round(note.hold * fps), framing: piece.framing, graphicIds: idsAt(frame), noteId: note.id });
      from = frame;
    }
    if (end > from) play(from, end, piece.framing);
  }
  return out;
}

export const segmentFrames = (s: Segment) => (s.kind === 'play' ? s.to - s.from : s.frames);

export interface GraphInput {
  project: Project;
  width: number;
  height: number;
  fps: number;
  sound: ExportSound;
  withNotes: boolean;
  withCover?: boolean;
}

export interface Graph {
  filter: string;
  hasSound: boolean;
  seconds: number;
  /** Pictures in input order. The caller adds one per entry after the video, the voice and the music, when those are used. */
  overlays: ({ kind: 'cover' } | { kind: 'drawing'; graphicIds: string[]; noteId: string | null; framing: Framing })[];
}

const RATE = 48_000;

export function buildGraph({ project, width, height, fps, sound, withNotes, withCover = false }: GraphInput): Graph {
  const { source } = project;
  const list = segments(project, fps, withNotes, withCover);
  // The cover is a picture of its own, the rest is read from the video.
  const fromVideo = list.flatMap((s, i) => (s.kind === 'cover' ? [] : [`[s${i}]`]));
  const useComputer = sound.computer && source.hasSound;
  const useVoice = sound.voice && source.mic !== null;
  const useMusic = sound.music && project.music !== null;
  const clipSound = useComputer || useVoice;
  const musicInput = useVoice ? 2 : 1;
  const firstOverlay = musicInput + (useMusic ? 1 : 0);
  const seconds = list.reduce((sum, s) => sum + segmentFrames(s), 0) / fps;
  const lines: string[] = [];
  const overlays: Graph['overlays'] = [];
  const names = (prefix: string) => list.map((_, i) => `[${prefix}${i}]`).join('');

  // Screen recordings have no frames while nothing moves. A constant rate gives every cut and note an exact frame.
  lines.push(`[0:v]fps=${fps}:start_time=0,tpad=stop_mode=clone:stop_duration=${source.duration.toFixed(3)},split=${fromVideo.length}${fromVideo.join('')}`);

  list.forEach((segment, i) => {
    if (segment.kind === 'cover') {
      lines.push(`[${firstOverlay + overlays.length}:v]fps=${fps},scale=${width}:${height},setsar=1,format=yuv420p,trim=end_frame=1,tpad=stop_mode=clone:stop=${segment.frames - 1},setpts=N/${fps}/TB[v${i}]`);
      overlays.push({ kind: 'cover' });
      return;
    }
    const r = framingRect(segment.framing);
    const crop = `crop=iw*${r.w.toFixed(6)}:ih*${r.h.toFixed(6)}:iw*${r.x.toFixed(6)}:ih*${r.y.toFixed(6)}`;
    const look = `${segment.framing.zoom > 1 ? `${crop},` : ''}scale=${width}:${height}:flags=lanczos,setsar=1`;
    const held = segment.kind === 'hold';
    const [from, to] = held ? [segment.frame, segment.frame + 1] : [segment.from, segment.to];
    const trim = `[s${i}]trim=start_frame=${from}:end_frame=${to},setpts=PTS-STARTPTS,${look}`;
    if (!held && !segment.graphicIds.length) {
      lines.push(`${trim},format=yuv420p[v${i}]`);
      return;
    }
    const input = firstOverlay + overlays.length;
    overlays.push({ kind: 'drawing', graphicIds: segment.graphicIds, noteId: held ? segment.noteId : null, framing: segment.framing });
    // The picture has one frame; overlay repeats it until the video ends.
    lines.push(`${trim}[h${i}]`, `[h${i}][${input}:v]overlay=format=auto,format=yuv420p${held ? `,tpad=stop_mode=clone:stop=${segment.frames - 1}` : ''}[v${i}]`);
  });

  if (useMusic) {
    // The input repeats for ever; it is cut here.
    const fade = Math.min(FADE_SECONDS, seconds / 2);
    lines.push(`[${musicInput}:a]aresample=${RATE},aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=end=${seconds.toFixed(6)},asetpts=PTS-STARTPTS,volume=${project.music!.volume.toFixed(3)},afade=t=out:st=${(seconds - fade).toFixed(3)}:d=${fade.toFixed(3)}${clipSound ? '[music]' : '[a]'}`);
  }
  if (clipSound) {
    const tidy = `aresample=${RATE}:async=1:first_pts=0,aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur=${(source.duration + 1).toFixed(3)}`;
    if (useComputer) lines.push(`[0:a]${tidy}[computer]`);
    if (useVoice) lines.push(`[1:a]${tidy}[voice]`);
    const plays = list.flatMap((s, i) => (s.kind === 'play' ? [i] : []));
    const mixed = useComputer && useVoice ? '[computer][voice]amix=inputs=2:normalize=0:duration=longest,alimiter=limit=0.95:level=0' : `[${useComputer ? 'computer' : 'voice'}]anull`;
    if (plays.length) lines.push(`${mixed},asplit=${plays.length}${plays.map((i) => `[m${i}]`).join('')}`);
    else lines.push(`${mixed},anullsink`);
    list.forEach((segment, i) => {
      lines.push(segment.kind === 'play'
        ? `[m${i}]atrim=start=${(segment.from / fps).toFixed(6)}:end=${(segment.to / fps).toFixed(6)},asetpts=PTS-STARTPTS[a${i}]`
        : `anullsrc=r=${RATE}:cl=stereo:d=${(segment.frames / fps).toFixed(6)},aformat=sample_fmts=fltp[a${i}]`);
    });
    lines.push(`${list.map((_, i) => `[v${i}][a${i}]`).join('')}concat=n=${list.length}:v=1:a=1[v]${useMusic ? '[clip]' : '[a]'}`);
    if (useMusic) lines.push('[clip][music]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.95:level=0[a]');
  } else {
    lines.push(`${names('v')}concat=n=${list.length}:v=1:a=0[v]`);
  }

  return { filter: lines.join(';\n'), hasSound: clipSound || useMusic, seconds, overlays };
}

/** Turns a project into an FFmpeg filter graph. Text in, text out: nothing here runs FFmpeg. */
import { framingRect, type Framing, type Project } from './model';
import { notesInPiece } from './timeline';

/** Title card at the start, with the clip info. */
export const COVER_SECONDS = 2;

export interface ExportSound { computer: boolean; voice: boolean }

export type Segment =
  | { kind: 'play'; from: number; to: number; framing: Framing }
  | { kind: 'cover'; frames: number }
  | { kind: 'hold'; frame: number; frames: number; framing: Framing; noteId: string };

/** The clip as whole frames, so cuts and sound never drift apart. */
export function segments(project: Project, fps: number, withNotes: boolean, withCover = false): Segment[] {
  const out: Segment[] = withCover ? [{ kind: 'cover', frames: COVER_SECONDS * fps }] : [];
  const last = Math.max(1, Math.round(project.source.duration * fps));
  for (const piece of project.pieces) {
    let from = Math.round(piece.start * fps);
    const end = Math.min(last, Math.round(piece.end * fps));
    for (const note of withNotes ? notesInPiece(project, piece) : []) {
      const frame = Math.min(Math.max(from, Math.floor(note.time * fps + 1e-3)), last - 1);
      if (frame > from) out.push({ kind: 'play', from, to: frame, framing: piece.framing });
      out.push({ kind: 'hold', frame, frames: note.hold * fps, framing: piece.framing, noteId: note.id });
      from = frame;
    }
    if (end > from) out.push({ kind: 'play', from, to: end, framing: piece.framing });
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
  /** Pictures in input order. The caller adds one per entry after the video (and the voice, when used). */
  overlays: ({ kind: 'cover' } | { kind: 'note'; noteId: string; framing: Framing })[];
}

const RATE = 48_000;

export function buildGraph({ project, width, height, fps, sound, withNotes, withCover = false }: GraphInput): Graph {
  const { source } = project;
  const list = segments(project, fps, withNotes, withCover);
  // The cover is a picture of its own, the rest is read from the video.
  const fromVideo = list.flatMap((s, i) => (s.kind === 'cover' ? [] : [`[s${i}]`]));
  const useComputer = sound.computer && source.hasSound;
  const useVoice = sound.voice && source.mic !== null;
  const hasSound = useComputer || useVoice;
  const firstOverlay = useVoice ? 2 : 1;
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
    if (segment.kind === 'play') {
      lines.push(`[s${i}]trim=start_frame=${segment.from}:end_frame=${segment.to},setpts=PTS-STARTPTS,${look},format=yuv420p[v${i}]`);
    } else {
      const input = firstOverlay + overlays.length;
      overlays.push({ kind: 'note', noteId: segment.noteId, framing: segment.framing });
      lines.push(`[s${i}]trim=start_frame=${segment.frame}:end_frame=${segment.frame + 1},setpts=PTS-STARTPTS,${look}[h${i}]`);
      lines.push(`[h${i}][${input}:v]overlay=format=auto,format=yuv420p,tpad=stop_mode=clone:stop=${segment.frames - 1}[v${i}]`);
    }
  });

  if (hasSound) {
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
    lines.push(`${list.map((_, i) => `[v${i}][a${i}]`).join('')}concat=n=${list.length}:v=1:a=1[v][a]`);
  } else {
    lines.push(`${names('v')}concat=n=${list.length}:v=1:a=0[v]`);
  }

  return { filter: lines.join(';\n'), hasSound, seconds: list.reduce((sum, s) => sum + segmentFrames(s), 0) / fps, overlays };
}

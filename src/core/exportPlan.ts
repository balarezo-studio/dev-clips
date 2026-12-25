/** Turns a project into an FFmpeg filter graph. Text in, text out: nothing here runs FFmpeg. */
import { framingRect, type Framing, type Project } from './model';
import { FADE_SECONDS } from './music';
import { notesInPiece } from './timeline';
import { placeTransitions } from './transitions';

/** Title card at the start, with the clip info. */
export const COVER_SECONDS = 2;

export interface ExportSound { computer: boolean; voice: boolean; music: boolean }

/** A part of a transition. `offset` of its `total` written frames went by in the segments before. */
export type Effect = { offset: number; total: number } & (
  | { kind: 'black'; way: 'in' | 'out' }
  | { kind: 'fade' | 'slide'; still: { frame: number; framing: Framing; graphicIds: string[] } });

export type Segment =
  | { kind: 'play'; /** Frames read from the video. */ from: number; to: number; /** Frames written. */ frames: number; speed: number; framing: Framing; graphicIds: string[]; muted: boolean; effect: Effect | null }
  | { kind: 'cover'; frames: number }
  | { kind: 'hold'; frame: number; frames: number; framing: Framing; graphicIds: string[]; noteId: string };

/** The clip as whole frames, so cuts and sound never drift apart. */
export function segments(project: Project, fps: number, withNotes: boolean, withCover = false): Segment[] {
  const out: Segment[] = withCover ? [{ kind: 'cover', frames: COVER_SECONDS * fps }] : [];
  const last = Math.max(1, Math.round(project.source.duration * fps));
  const graphics = withNotes ? project.graphics.map((g) => ({ id: g.id, from: Math.round(g.start * fps), to: Math.round(g.end * fps) })) : [];
  const idsAt = (frame: number) => graphics.filter((g) => g.from <= frame && frame < g.to).map((g) => g.id);
  const transitions = placeTransitions(project);
  for (const [index, piece] of project.pieces.entries()) {
    let from = Math.round(piece.start * fps);
    const end = Math.min(last, Math.round(piece.end * fps));
    const begin = from, { framing, muted, speed } = piece;
    /** Written frames from the start of the piece. Always counted from there, so rounding never adds up. */
    const written = (frame: number) => Math.max(frame === end ? 1 : 0, Math.round((frame - begin) / speed));
    const first = transitions.find((t) => t.index === index), final = transitions.find((t) => t.index === index + 1);
    const opened = begin + Math.round((first?.after ?? 0) * speed * fps), closing = end - Math.round((final?.before ?? 0) * speed * fps);
    const effectAt = (frame: number): Effect | null => {
      if (first && frame < opened) {
        const range = { offset: written(frame), total: written(opened) };
        if (first.kind === 'black') return { ...range, kind: 'black', way: 'in' };
        const before = project.pieces[index - 1]!, still = Math.min(last, Math.round(before.end * fps)) - 1;
        return { ...range, kind: first.kind, still: { frame: still, framing: before.framing, graphicIds: idsAt(still) } };
      }
      return final && frame >= closing ? { kind: 'black', way: 'out', offset: written(frame) - written(closing), total: written(end) - written(closing) } : null;
    };
    /** A new segment wherever a graphic comes or goes, or a transition begins or ends. */
    const play = (start: number, to: number) => {
      const stops = [...new Set([opened, closing, ...graphics.flatMap((g) => [g.from, g.to])])].filter((f) => f > start && f < to).sort((a, b) => a - b);
      [...stops, to].reduce((a, b) => { const frames = written(b) - written(a); if (frames) out.push({ kind: 'play', from: a, to: b, frames, speed, framing, graphicIds: idsAt(a), muted, effect: effectAt(a) }); return b; }, start);
    };
    for (const note of withNotes ? notesInPiece(project, piece) : []) {
      const frame = Math.min(Math.max(from, Math.floor(note.time * fps + 1e-3)), last - 1);
      if (frame > from) play(from, frame);
      out.push({ kind: 'hold', frame, frames: Math.round(note.hold * fps), framing: piece.framing, graphicIds: idsAt(frame), noteId: note.id });
      from = frame;
    }
    if (end > from) play(from, end);
  }
  return out;
}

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

/** Faster or slower with the same pitch. One step of the filter takes 0.5 to 2. */
const tempo = (speed: number): string => (speed < 0.5 ? `atempo=0.5,${tempo(speed / 0.5)}` : speed > 2 ? `atempo=2,${tempo(speed / 2)}` : `atempo=${speed}`);

export function buildGraph({ project, width, height, fps, sound, withNotes, withCover = false }: GraphInput): Graph {
  const { source } = project;
  const list = segments(project, fps, withNotes, withCover);
  // The cover is a picture of its own, the rest is read from the video.
  const fromVideo = list.flatMap((s, i) => (s.kind === 'cover' ? [] : s.kind === 'play' && s.effect && s.effect.kind !== 'black' ? [`[t${i}]`, `[s${i}]`] : [`[s${i}]`]));
  const useComputer = sound.computer && source.hasSound;
  const useVoice = sound.voice && source.mic !== null;
  const useMusic = sound.music && project.music !== null;
  const clipSound = useComputer || useVoice;
  const musicInput = useVoice ? 2 : 1;
  const firstOverlay = musicInput + (useMusic ? 1 : 0);
  const seconds = list.reduce((sum, s) => sum + s.frames, 0) / fps;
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
    /** Frames of the video as they are seen: their part of the picture, with what is drawn on it. */
    const show = (input: string, from: number, to: number, framing: Framing, graphicIds: string[], noteId: string | null, rest: string, pace = '') => {
      const r = framingRect(framing);
      const crop = framing.zoom > 1 ? `crop=iw*${r.w.toFixed(6)}:ih*${r.h.toFixed(6)}:iw*${r.x.toFixed(6)}:ih*${r.y.toFixed(6)},` : '';
      const trim = `[${input}${i}]trim=start_frame=${from}:end_frame=${to},setpts=PTS-STARTPTS,${pace}${crop}scale=${width}:${height}:flags=lanczos,setsar=1`;
      if (!graphicIds.length && !noteId) { lines.push(`${trim},${rest}`); return; }
      const picture = firstOverlay + overlays.length;
      overlays.push({ kind: 'drawing', graphicIds, noteId, framing });
      // The picture has one frame; overlay repeats it until the video ends.
      lines.push(`${trim}[${input}h${i}]`, `[${input}h${i}][${picture}:v]overlay=format=auto,${rest}`);
    };
    if (segment.kind === 'hold') {
      show('s', segment.frame, segment.frame + 1, segment.framing, segment.graphicIds, segment.noteId, `format=yuv420p,tpad=stop_mode=clone:stop=${segment.frames - 1}[v${i}]`);
      return;
    }
    const { from, to, frames, speed, framing, graphicIds, effect } = segment;
    /** Repeats or skips frames, and gives exactly the ones that were planned. */
    const pace = speed === 1 ? '' : `setpts=PTS/${speed},fps=${fps}:start_time=0,tpad=stop_mode=clone:stop=${Math.ceil(1 / speed) + 1},trim=end_frame=${frames},`;
    if (!effect) { show('s', from, to, framing, graphicIds, null, `format=yuv420p[v${i}]`, pace); return; }
    /** A fade that began in the segment before goes on: the clock is moved, and put back. */
    const fade = (way: 'in' | 'out', alpha = '') => `setpts=(N+${effect.offset})/${fps}/TB,fade=t=${way}:st=0:d=${(effect.total / fps).toFixed(6)}${alpha},setpts=N/${fps}/TB`;
    if (effect.kind === 'black') { show('s', from, to, framing, graphicIds, null, `format=yuv420p,${fade(effect.way)}[v${i}]`, pace); return; }
    const { still } = effect;
    const done = `(n+${effect.offset})/${effect.total}`;
    show('t', still.frame, still.frame + 1, still.framing, still.graphicIds, null, `format=yuva420p,tpad=stop_mode=clone:stop=${frames - 1},${effect.kind === 'fade' ? fade('out', ':alpha=1') : `setpts=N/${fps}/TB`}[o${i}]`);
    show('s', from, to, framing, graphicIds, null, `setpts=N/${fps}/TB[b${i}]`, pace);
    lines.push(`[b${i}][o${i}]overlay=${effect.kind === 'slide' ? `x='-W*pow(${done},2)*(3-2*${done})':` : ''}format=auto,format=yuv420p[v${i}]`);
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
    const plays = list.flatMap((s, i) => (s.kind === 'play' && !s.muted ? [i] : []));
    const mixed = useComputer && useVoice ? '[computer][voice]amix=inputs=2:normalize=0:duration=longest,alimiter=limit=0.95:level=0' : `[${useComputer ? 'computer' : 'voice'}]anull`;
    if (plays.length) lines.push(`${mixed},asplit=${plays.length}${plays.map((i) => `[m${i}]`).join('')}`);
    else lines.push(`${mixed},anullsink`);
    list.forEach((segment, i) => {
      if (segment.kind !== 'play' || segment.muted) { lines.push(`anullsrc=r=${RATE}:cl=stereo:d=${(segment.frames / fps).toFixed(6)},aformat=sample_fmts=fltp[a${i}]`); return; }
      const { effect } = segment;
      // The sound goes down and up with the black.
      const fade = effect?.kind === 'black' ? `,asetpts=N/SR/TB+${(effect.offset / fps).toFixed(6)}/TB,afade=t=${effect.way}:st=0:d=${(effect.total / fps).toFixed(6)},asetpts=N/SR/TB` : '';
      lines.push(`[m${i}]atrim=start=${(segment.from / fps).toFixed(6)}:end=${(segment.to / fps).toFixed(6)},asetpts=PTS-STARTPTS${segment.speed === 1 ? '' : `,${tempo(segment.speed)},apad=whole_dur=${(segment.frames / fps).toFixed(6)},atrim=end=${(segment.frames / fps).toFixed(6)}`}${fade}[a${i}]`);
    });
    lines.push(`${list.map((_, i) => `[v${i}][a${i}]`).join('')}concat=n=${list.length}:v=1:a=1[v]${useMusic ? '[clip]' : '[a]'}`);
    if (useMusic) lines.push('[clip][music]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.95:level=0[a]');
  } else {
    lines.push(`${names('v')}concat=n=${list.length}:v=1:a=0[v]`);
  }

  return { filter: lines.join(';\n'), hasSound: clipSound || useMusic, seconds, overlays };
}

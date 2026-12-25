import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as cmd from '@core/commands';
import { buildGraph, segments } from '@core/exportPlan';
import { clock, preciseClock, safeFileName, uniqueName } from '@core/format';
import { commit, createHistory, endGesture, mapHistory, redo, undo } from '@core/history';
import { lastSegments } from '../../src/main/services/replay';
import { clampFraming, createProject, framingRect, SPEEDS, tagLabel, upgrade, type Project, type Source } from '@core/model';
import { musicOf, SONGS } from '@core/music';
import { lowerBitrate, planEncoding, planLevels } from '@core/quality';
import { reportHtml } from '@core/report';
import { coverAt, placeTransitions } from '@core/transitions';
import { clipLength, clipTimeOfSource, frameOf, holdLength, locate, stepFrames, visibleNotes, lanes, playedTime, spanOf } from '@core/timeline';

const source: Source = { video: 'v.mp4', mic: 'm.webm', duration: 32, width: 2560, height: 1440, fps: 60, hasSound: true };
const make = (over: Partial<Source> = {}): Project => createProject({ id: 'x', name: 'Test clip', createdAt: '2026-12-25T00:00:00Z', source: { ...source, ...over } });
const run = (p: Project, ...c: cmd.Command[]) => cmd.sequence(...c)(p);

describe('cutting', () => {
  const three = run(make(), cmd.cutAt(12), cmd.cutAt(18));
  it('makes pieces that cover the whole video', () => {
    expect(three.pieces.map((p) => [p.start, p.end])).toEqual([[0, 12], [12, 18], [18, 32]]);
    expect(new Set(three.pieces.map((p) => p.id)).size).toBe(3);
  });
  it('closes the gap when the middle piece is deleted', () => {
    const p = cmd.deletePiece(three.pieces[1]!.id)(three);
    expect(clipLength(p)).toBe(26);
    expect(locate(p, 12)).toEqual({ index: 1, source: 18 });
    expect(clipTimeOfSource(p, 20)).toBe(14);
    expect(clipTimeOfSource(p, 15)).toBeNull();
  });
  it('gives unique ids after a delete and a new cut', () => {
    const p = run(three, cmd.deletePiece(three.pieces[1]!.id), cmd.cutAt(5), cmd.cutAt(20));
    expect(new Set(p.pieces.map((x) => x.id)).size).toBe(p.pieces.length);
  });
  it('refuses cuts at the edges and deleting the only piece', () => {
    const p = make();
    expect(cmd.cutAt(0)(p)).toBe(p);
    expect(cmd.cutAt(32)(p)).toBe(p);
    expect(cmd.deletePiece('p1')(p)).toBe(p);
    expect(cmd.cutAt(12)(three)).toBe(three);
  });
  it('steps frames across a deleted piece', () => {
    const p = cmd.deletePiece(three.pieces[1]!.id)(three);
    expect(locate(p, stepFrames(p, 12 - 1 / 60, 1)).source).toBeCloseTo(18);
    expect(stepFrames(p, 0, -1)).toBe(0);
    expect(stepFrames(p, 26, 5)).toBeCloseTo(26 - 1 / 60);
  });
});

describe('framing', () => {
  it('stays inside the picture', () => {
    expect(clampFraming({ zoom: 2, cx: 0, cy: 1 })).toEqual({ zoom: 2, cx: 0.25, cy: 0.75 });
    expect(framingRect({ zoom: 9, cx: 0.5, cy: 0.5 }).w).toBe(0.25);
  });
  it('belongs to one piece until it is used on all', () => {
    const cut = cmd.cutAt(10)(make());
    const framed = cmd.setFraming(cut.pieces[1]!.id, { zoom: 2, cx: 0.5, cy: 0.5 })(cut);
    expect(framed.pieces.map((p) => p.framing.zoom)).toEqual([1, 2]);
    expect(cmd.framingToAll(framed.pieces[1]!.id)(framed).pieces.map((p) => p.framing.zoom)).toEqual([2, 2]);
  });
});

describe('notes', () => {
  const noted = run(make(), cmd.addNote('n1', 20), cmd.setText('n1', 'Hand is too stiff', 1), cmd.cutAt(12), cmd.cutAt(18));
  it('hold the picture for 2 s or more', () => {
    expect(noted.notes[0]!.hold).toBe(2);
    expect(cmd.setHold('n1', 0)(noted).notes[0]!.hold).toBe(2); expect(cmd.setHold('n1', 7.5)(noted).notes[0]!.hold).toBe(7.5);
  });
  it('leave the clip with their piece and come back with undo', () => {
    let h = commit(createHistory(noted), cmd.deletePiece(noted.pieces[2]!.id)(noted));
    expect(visibleNotes(h.present)).toHaveLength(0);
    expect(holdLength(h.present)).toBe(0);
    h = undo(h);
    expect(holdLength(h.present)).toBe(2);
  });
});

describe('graphics', () => {
  const p = run(make(), cmd.cutAt(12), cmd.cutAt(18), cmd.addGraphic('g1', 10), cmd.addShape('g1', { kind: 'arrow', from: { x: 0, y: 0 }, to: { x: 1, y: 1 }, size: 1 }));
  const joined = cmd.deletePiece(p.pieces[1]!.id)(p);
  const where = (x: Project) => [x.graphics[0]!.start, x.graphics[0]!.end];
  it('start at the playhead and stay a few seconds', () => { expect(where(p)).toEqual([10, 13]); expect(p.graphics[0]!.shapes).toHaveLength(1); });
  it('stretch over a deleted piece', () => {
    expect(spanOf(joined, joined.graphics[0]!)).toEqual({ from: 10, to: 12 });
    const wide = cmd.setGraphicSpan('g1', { from: 10, to: 15 })(joined);
    expect(where(wide)).toEqual([10, 21]); expect(spanOf(wide, wide.graphics[0]!)).toEqual({ from: 10, to: 15 });
    expect(where(cmd.setGraphicSpan('g1', { from: 10, to: 12 })(joined))).toEqual([10, 12]);
  });
  it('leave the clip with their piece', () => { const x = cmd.setGraphicSpan('g1', { from: 13, to: 15 })(p); expect(spanOf(x, x.graphics[0]!)).not.toBeNull(); expect(spanOf(cmd.deletePiece(p.pieces[1]!.id)(x), x.graphics[0]!)).toBeNull(); });
  it('never get shorter than a flash or leave the clip', () => {
    expect(where(cmd.setGraphicSpan('g1', { from: 5, to: 5 })(p))).toEqual([5, 5.5]);
    expect(where(cmd.setGraphicSpan('g1', { from: 40, to: 50 })(p))).toEqual([31.5, 32]);
    expect(where(cmd.addGraphic('g2', 32)({ ...p, graphics: [] }))).toEqual([31.5, 32]);
  });
  it('that share a moment take different rows', () => expect(lanes([{ from: 4, to: 6 }, { from: 0, to: 5 }, { from: 6, to: 8 }])).toEqual([1, 0, 0]));
  it('are drawn while the video plays, and stay under a note', () => {
    const x = run(make(), cmd.addGraphic('g1', 10), cmd.addNote('n1', 11));
    const s = segments(x, 60, true);
    expect(s.map((y) => [y.kind, y.frames / 60, y.kind === 'cover' ? 0 : y.graphicIds.length])).toEqual([['play', 10, 0], ['play', 1, 1], ['hold', 2, 1], ['play', 2, 1], ['play', 19, 0]]);
    const g = buildGraph({ project: x, width: 1920, height: 1080, fps: 60, withNotes: true, sound: { computer: true, voice: false, music: false } });
    expect(g.seconds).toBe(34); expect(g.overlays).toHaveLength(3);
    expect(segments(x, 60, false)).toHaveLength(1);
  });
});

describe('music', () => {
  const p = run(make(), cmd.addNote('n1', 10), cmd.setMusic({ ...musicOf(SONGS[0]!), volume: 0.5 }));
  const graph = (sound: { computer: boolean; voice: boolean; music: boolean }) => buildGraph({ project: p, width: 1920, height: 1080, fps: 60, withNotes: true, sound });
  it('goes under the clip, after the voice and before the pictures', () => {
    const { filter } = graph({ computer: true, voice: true, music: true });
    expect(filter).toContain('[2:a]'); expect(filter).toContain('atrim=end=34.000000'); expect(filter).toContain('volume=0.500'); expect(filter).toContain('[3:v]overlay'); expect(filter).toContain('[clip][music]amix');
  });
  it('can be the only sound, or be left out', () => {
    const alone = graph({ computer: false, voice: false, music: true });
    expect(alone.hasSound).toBe(true); expect(alone.filter).toContain('[1:a]'); expect(alone.filter).not.toContain('amix');
    expect(graph({ computer: false, voice: false, music: false }).hasSound).toBe(false);
  });
  it('goes on while a note stops the video', () => { expect(playedTime(p, 9)).toBe(9); expect(playedTime(p, 12)).toBe(14); });
  it('has every song on disk, with its source written down', () => {
    const credits = readFileSync('music/README.md', 'utf8');
    for (const { id, title, author } of SONGS) { expect(existsSync(`music/${id}.ogg`)).toBe(true); expect(credits).toContain(`| \`${id}.ogg\` | ${title} | ${author} | https://`); }
  });
});

describe('history', () => {
  it('joins one gesture into one step', () => {
    let h = createHistory(0);
    h = commit(h, 1, 'drag'); h = commit(h, 2, 'drag'); h = endGesture(h); h = commit(h, 3, 'drag');
    expect(h.past).toEqual([0, 2]);
    expect(undo(undo(h)).present).toBe(0);
    expect(redo(undo(h)).present).toBe(3);
    expect(commit(h, 3)).toBe(h);
  });
});

describe('export levels', () => {
  it('match the approved screen for a 28 s clip', () => {
    const mb = planLevels(source, 28).map((l) => Math.round(l.encoding!.estimatedBytes / 1e6));
    expect(mb).toEqual([8, 19, 35, 70, 140]);
  });
  it('never enlarge the recording', () => {
    const small = { ...source, width: 1920, height: 1080, fps: 30 };
    expect(planEncoding('high', small, 28)).toMatchObject({ width: 1920, height: 1080, fps: 30 });
  });
  it('use a smaller picture for a long clip, and give up when nothing would look right', () => {
    expect(planEncoding('light', source, 240)!.height).toBeLessThan(1080);
    expect(planEncoding('light', source, 240)!.estimatedBytes).toBeLessThan(20e6);
    expect(planEncoding('extra-light', source, 3600)).toBeNull();
  });
  it('always lower the bitrate on a retry', () => {
    expect(lowerBitrate(5000, 21e6, 20e6)).toBeLessThan(5000 * 20 / 21);
    expect(lowerBitrate(5000, 20.01e6, 20e6)).toBeLessThan(4700);
  });
  it('keep even sizes for odd windows', () => {
    const e = planEncoding('light', { ...source, width: 1283, height: 721 }, 10)!;
    expect(e.width % 2 + e.height % 2).toBe(0);
  });
});

describe('export graph', () => {
  const p = run(make(), cmd.addNote('n1', 20), cmd.cutAt(12), cmd.cutAt(18));
  const cut = cmd.deletePiece(p.pieces[1]!.id)(p);
  it('plays, holds the note and plays on', () => {
    const s = segments(cut, 60, true);
    expect(s.map((x) => x.kind)).toEqual(['play', 'play', 'hold', 'play']);
    expect(s.reduce((n, x) => n + x.frames, 0)).toBe(28 * 60);
    expect(segments(cut, 60, false)).toHaveLength(2);
  });
  it('numbers the note pictures after the sound inputs', () => {
    const base = { project: cut, width: 1920, height: 1080, fps: 60, withNotes: true };
    expect(buildGraph({ ...base, sound: { computer: true, voice: true, music: false } }).filter).toContain('[2:v]overlay');
    expect(buildGraph({ ...base, sound: { computer: true, voice: false, music: false } }).filter).toContain('[1:v]overlay');
    expect(buildGraph({ ...base, sound: { computer: false, voice: false, music: false } }).hasSound).toBe(false);
  });
  it('puts the cover first, with its own picture', () => {
    const g = buildGraph({ project: cut, width: 1920, height: 1080, fps: 60, withNotes: true, withCover: true, sound: { computer: true, voice: true, music: false } });
    expect(g.overlays.map((o) => o.kind)).toEqual(['cover', 'drawing']);
    expect(g.filter).toContain('[2:v]fps'); expect(g.filter).toContain('[3:v]overlay'); expect(g.filter).toContain('split=4[s1][s2][s3][s4]');
    expect(g.seconds).toBe(30);
  });
  it('handles a note on the first and on the last frame', () => {
    const edge = run(make(), cmd.addNote('n1', 0), cmd.addNote('n2', 31.9999));
    const s = segments(edge, 60, true);
    expect(s[0]!.kind).toBe('hold');
    expect(s.every((x) => x.frames > 0)).toBe(true);
  });
});

describe('tags, clip info and note list', () => {
  const p = run(make(), cmd.addNote('n1', 3), cmd.setText('n1', '<script>x</script>', 1), cmd.setTag('n1', 'bug'), cmd.setInfo({ project: 'My "Game"', build: '0.4.2' }));
  it('toggles a tag', () => { expect(p.notes[0]!.tag).toBe('bug'); expect(tagLabel(cmd.setSeverity('n1', 'high')(p).notes[0]!)).toBe('Bug (high)'); expect(cmd.setTag('n1', 'bug')(p).notes[0]!.tag).toBeNull(); });
  it('escapes every text', () => {
    const html = reportHtml(p, [{ note: p.notes[0]!, seconds: 3, image: 'data:,' }], 'x');
    expect(html).not.toContain('<script>'); expect(html).toContain('My &#34;Game&#34;'); expect(html).toContain('1. Bug (medium)'); expect(html).not.toContain('Recorded by');
  });
  it('opens clips saved before these fields existed', () => {
    const { info: _, graphics: _g, music: _m, ...rest } = p;
    const old = { ...rest, pieces: rest.pieces.map(({ muted: _u, into: _i, ...piece }) => piece) };
    const opened = upgrade({ ...old, notes: old.notes.map(({ tag: __, ...n }) => ({ ...n, hold: 1 })) } as unknown as Project);
    expect(opened.info.build).toBe(''); expect(opened.notes[0]!.tag).toBeNull(); expect(opened.graphics).toEqual([]); expect(opened.music).toBeNull(); expect(opened.notes[0]!.hold).toBe(2);
  });
});

describe('replay', () => {
  const csv = Array.from({ length: 40 }, (_, i) => `seg-${String(i).padStart(6, '0')}.mkv,${i * 2}.000000,${i * 2 + 2}.000000`).join('\n');
  it('keeps the files of the last seconds', () => {
    expect(lastSegments(csv, 30)).toMatchObject({ start: 50 }); expect(lastSegments(csv, 30).files).toHaveLength(15);
    expect(lastSegments(csv, 300).files).toHaveLength(40); expect(lastSegments('', 30).files).toHaveLength(0);
  });
});

describe('text', () => {
  it('formats times', () => {
    expect(clock(27)).toBe('0:27'); expect(clock(3729)).toBe('1:02:09');
    expect(preciseClock(15.05)).toBe('0:15.05'); expect(preciseClock(59.999)).toBe('1:00.00');
  });
  it('makes names Windows accepts', () => {
    expect(safeFileName('a/b:c? ')).toBe('a b c'); expect(safeFileName('CON')).toBe('Clip CON'); expect(safeFileName('...')).toBe('Clip');
    expect(uniqueName('Clip', (n) => n === 'Clip')).toBe('Clip (2)');
  });
});

describe('transitions and muted pieces', () => {
  const cut = run(make(), cmd.cutAt(12), cmd.cutAt(18), cmd.deletePiece('p2'));
  const into = (kind: 'fade' | 'black' | 'slide', seconds = 1) => run(cut, cmd.setTransition('p3', { kind, seconds }));
  const sound = { computer: true, voice: false, music: false };
  const graph = (project: Project) => buildGraph({ project, width: 1920, height: 1080, fps: 60, withNotes: true, sound });
  it('keeps the length of the clip', () => {
    for (const kind of ['fade', 'black', 'slide'] as const) { expect(graph(into(kind)).seconds).toBe(26); expect(segments(into(kind), 60, true).reduce((n, s) => n + s.frames, 0)).toBe(26 * 60); }
  });
  it('uses the last picture that stayed, never a deleted one', () => {
    const [, over] = segments(into('fade'), 60, true);
    expect(over).toMatchObject({ from: 18 * 60, to: 19 * 60, effect: { kind: 'fade', offset: 0, total: 60, still: { frame: 12 * 60 - 1 } } });
  });
  it('goes on over a graphic that begins in the middle', () => {
    const p = run(into('slide'), cmd.addGraphic('g1', 12.5));
    expect(segments(p, 60, true).filter((s) => s.kind === 'play' && s.effect).map((s) => (s.kind === 'play' ? s.effect!.offset : -1))).toEqual([0, 30]);
  });
  it('stops at a note and takes at most half of a piece', () => {
    expect(placeTransitions(run(into('fade'), cmd.addNote('n1', 18.4)))[0]!.after).toBeCloseTo(0.4);
    expect(placeTransitions(run(into('fade', 1.5), cmd.addNote('n1', 18)))).toEqual([]);
    expect(placeTransitions(run(into('fade', 1.5), cmd.cutAt(13)))[0]!.after).toBeCloseTo(0.5);
  });
  it('goes dark before the cut and comes back after it', () => {
    const placed = placeTransitions(into('black'));
    expect(coverAt(placed, 11.4)).toBeNull();
    expect(coverAt(placed, 11.75)!.cover).toEqual({ kind: 'black', opacity: 0.5 });
    expect(coverAt(placed, 12)!.cover).toEqual({ kind: 'black', opacity: 1 });
    expect(coverAt(placed, 12.25)!.cover).toEqual({ kind: 'black', opacity: 0.5 });
  });
  it('is left out for the first piece, and a new cut has none', () => {
    expect(cmd.setTransition('p1', { kind: 'fade', seconds: 1 })(cut)).toBe(cut);
    expect(run(into('fade'), cmd.cutAt(20)).pieces.map((p) => p.into?.kind ?? null)).toEqual([null, 'fade', null]);
  });
  it('silences one piece and keeps the others', () => {
    const { filter } = graph(run(cut, cmd.setMuted('p3', true)));
    expect(filter).toContain('asplit=1'); expect(filter).toContain('anullsrc=r=48000:cl=stereo:d=14.000000');
    expect(run(run(cut, cmd.setMuted('p3', true)), cmd.cutAt(20)).pieces.map((p) => p.muted)).toEqual([false, true, true]);
  });
});

describe('speed and more than one video', () => {
  const cut = run(make(), cmd.cutAt(10));
  const slow = run(cut, cmd.setSpeed('p1', 0.5));
  const total = clipLength(cut);
  it('moves the rest of the clip and goes both ways', () => {
    expect(clipLength(slow)).toBeCloseTo(total + 10);
    expect(locate(slow, 6)).toMatchObject({ index: 0, source: 3 });
    expect(clipTimeOfSource(slow, 12)).toBeCloseTo(22);
    expect(clipLength(run(cut, cmd.setSpeed('p1', 4)))).toBeCloseTo(total - 7.5);
  });
  it('counts and steps the frames that were recorded', () => {
    expect(frameOf(slow, 6)).toBe(180); expect(stepFrames(slow, 6, 1)).toBeCloseTo(6 + 1 / 30); expect(frameOf(slow, stepFrames(slow, 20 - 1 / 30, 2))).toBe(601);
  });
  it('keeps a graphic on the same part of the video', () => {
    const p = run(slow, cmd.addGraphic('g1', 4));
    expect(p.graphics[0]).toMatchObject({ start: 2, end: 3.5 }); expect(spanOf(p, p.graphics[0]!)).toMatchObject({ from: 4, to: 7 });
  });
  it('writes the planned frames, whatever is on top', () => {
    for (const speed of SPEEDS) for (const fps of [30, 60]) {
      const p = run(cut, cmd.setSpeed('p2', speed), cmd.addGraphic('g1', 10.3), cmd.addNote('n1', 12.35), cmd.setTransition('p2', { kind: 'black', seconds: 0.8 }));
      const frames = segments(p, fps, true).reduce((n, s) => n + s.frames, 0);
      expect(Math.abs(frames - (clipLength(p) + 2) * fps)).toBeLessThanOrEqual(1);
    }
  });
  it('joins two pieces only when nothing is missing between them', () => {
    expect(run(slow, cmd.joinNext('p1')).pieces).toMatchObject([{ id: 'p1', start: 0, speed: 0.5 }]);
    const holed = run(cut, cmd.cutAt(12), cmd.deletePiece('p2'));
    expect(cmd.joinNext('p1')(holed)).toBe(holed);
  });
  it('adds a video at the end, and undo takes only the piece back', () => {
    const longer = { ...cut.source, duration: cut.source.duration + 5 };
    const history = commit(mapHistory(commit(createHistory(make()), cut), (p) => ({ ...p, source: longer })), run({ ...cut, source: longer }, cmd.addPiece(cut.source.duration, longer.duration)));
    expect(clipLength(history.present)).toBeCloseTo(total + 5);
    expect(undo(history).present).toMatchObject({ source: longer, pieces: cut.pieces });
  });
});

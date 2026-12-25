import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import * as edit from '@core/commands';
import { framingRect, type TransitionKind } from '@core/model';
import { graphicsAt } from '@core/timeline';
import { coverAt, DEFAULT_SECONDS, ease, LENGTHS, placeTransitions, TRANSITIONS } from '@core/transitions';
import { Button, Segmented } from '../../components/ui';
import { drag } from '../../lib/hooks';
import { useStore } from '../../lib/store';
import type { EditorSession } from '../../state/editor';
import { Drawings } from './Drawings';

/** The cut under the pointer, or null. Cuts on the video strip carry the piece they lead into. */
const cutUnder = ({ clientX, clientY }: PointerEvent) =>
  (document.elementsFromPoint(clientX, clientY).map((e) => (e as HTMLElement).dataset['cut']).find(Boolean)) ?? null;

/** A small moving picture of what the transition does. */
const Sample = ({ kind }: { kind: TransitionKind }) => <span className={`sample ${kind}`} aria-hidden="true"><i className="next">2</i><i className="old">1</i></span>;

export function TransitionPanel({ session }: { session: EditorSession }) {
  const { cutId } = useStore(session);
  const { pieces } = session.project;
  const [held, setHeld] = useState<{ kind: TransitionKind; x: number; y: number } | null>(null);
  const index = pieces.findIndex((p) => p.id === cutId);
  const into = index > 0 ? pieces[index]!.into : null;
  const seconds = into?.seconds ?? DEFAULT_SECONDS;

  if (pieces.length < 2) {
    return (
      <>
        <h2>Transitions</h2>
        <small className="tight">A transition goes between two pieces. This video is still in one piece.</small>
        <Button icon="cut" className="tall" onClick={() => session.setMode('cut')}>Cut the video first</Button>
      </>
    );
  }

  const press = (kind: TransitionKind) => (event: ReactPointerEvent) => {
    if (event.button !== 0) return;
    const { clientX, clientY } = event;
    let moved = false;
    drag((e) => {
      moved ||= Math.hypot(e.clientX - clientX, e.clientY - clientY) > 5;
      if (!moved) return;
      setHeld({ kind, x: e.clientX, y: e.clientY });
      session.set({ dropId: cutUnder(e) ?? '' });
    }, (e) => {
      setHeld(null);
      session.set({ dropId: null });
      const id = moved ? cutUnder(e) : null;
      if (id) session.useTransition(id, { kind, seconds });
    });
  };

  return (
    <>
      <h2>{index > 0 ? `Between ${index} and ${index + 1}` : 'Transitions'}</h2>
      <small className="tight">Drag one onto a + in the video strip. Or click a +, then click one here.</small>
      <div className="transitions" role="group" aria-label="Transition">
        {TRANSITIONS.map(({ kind, name, detail }) => (
          <button key={kind} type="button" className="transition-card" aria-pressed={into?.kind === kind} onPointerDown={press(kind)}
            onClick={() => session.useTransition(session.cutId(), { kind, seconds })}>
            <Sample kind={kind} /><span className="grow"><b>{name}</b><small>{detail}</small></span>
          </button>))}
      </div>
      {into && <>
        <b>How long</b>
        <Segmented<number> className="lengths" label="How long" value={into.seconds} options={LENGTHS.map((l) => ({ value: l.seconds, text: l.name }))} onChange={(s) => session.useTransition(cutId!, { ...into, seconds: s })} />
        {pieces.length > 2 && <Button onClick={() => session.apply(edit.transitionToAll(into))}>Use it on every cut</Button>}
        <Button icon="trash" danger onClick={() => session.apply(edit.setTransition(cutId!, null))}>Remove transition</Button></>}
      {held && createPortal(<div className="held" style={{ left: held.x, top: held.y }}><Sample kind={held.kind} /></div>, document.body)}
    </>
  );
}

/** Lies over the picture while a transition goes by, as it will in the exported video. */
export function TransitionCover({ session, width, height }: { session: EditorSession; width: number; height: number }) {
  const { time } = useStore(session.player);
  const { project } = session;
  const video = useRef<HTMLVideoElement>(null);
  const placed = placeTransitions(project);
  const now = coverAt(placed, time);
  // The next one is made ready before it is needed: finding a picture takes a moment.
  const next = now?.transition ?? placed.find((t) => t.cut >= time);
  const before = next && next.kind !== 'black' ? project.pieces[next.index - 1]! : null;
  const still = before ? before.end - 1 / project.source.fps : null;
  useEffect(() => { if (video.current && still !== null) video.current.currentTime = still + 0.001; }, [still]);

  const view = before && framingRect(before.framing);
  const cover = now?.cover;
  const style: CSSProperties = !cover || cover.kind === 'black' ? { visibility: 'hidden' } : cover.kind === 'fade' ? { opacity: 1 - cover.progress } : { transform: `translateX(${-ease(cover.progress) * 100}%)` };
  return (
    <>
      {view && (
        <div className="cover" data-testid="cover" style={style}>
          <div className="picture" style={{ transform: `scale(${1 / view.w}) translate(${-view.x * 100}%, ${-view.y * 100}%)` }}><video ref={video} src={session.media.video} muted preload="auto" disablePictureInPicture onLoadedMetadata={(e) => { if (still !== null) e.currentTarget.currentTime = still + 0.001; }} /></div>
          {width > 0 && <Drawings drawings={graphicsAt(project, still!)} view={view} width={width} height={height} />}
        </div>)}
      {cover?.kind === 'black' && <div className="cover black" data-testid="cover" style={{ opacity: cover.opacity }} />}
    </>
  );
}

/** Captures the picture, the computer sound and the voice. Main owns the files, the shortcuts and the bar. */
import type { CaptureSource, Settings, Track } from '@shared/api';
import { call, on, signal } from './bridge';
import { watchLevel } from './level';

const VIDEO_TYPES = ['video/x-matroska;codecs=avc1.640034,opus', 'video/x-matroska;codecs=avc1,opus', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus'];

interface Take { recorder: MediaRecorder; startedAt: Promise<number>; done: Promise<void> }

function take(part: number, track: Track, stream: MediaStream, options: MediaRecorderOptions, fail: (error: unknown) => void): Take {
  const recorder = new MediaRecorder(stream, options);
  const startedAt = new Promise<number>((resolve) => recorder.addEventListener('start', () => resolve(performance.now()), { once: true }));
  let writes = Promise.resolve();
  recorder.addEventListener('dataavailable', (event) => {
    if (event.data.size) writes = writes.then(async () => call('recording:chunk', part, track, await event.data.arrayBuffer())).catch(fail);
  });
  recorder.addEventListener('error', fail);
  const done = new Promise<void>((resolve) => recorder.addEventListener('stop', () => void writes.then(resolve), { once: true }));
  recorder.start(1000);
  return { recorder, startedAt, done };
}

/** Resolves when the recording ends, to the id of the last saved clip, or null when a replay saved nothing. */
export async function record(source: CaptureSource, settings: Settings, onStarted: () => void): Promise<string | null> {
  await call('recording:prepare', { sourceId: source.id, computerSound: settings.computerSound, replay: settings.replay });
  const streams: MediaStream[] = [];
  const cleanUp: (() => void)[] = [() => streams.forEach((s) => s.getTracks().forEach((t) => t.stop()))];
  try {
    const screen = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: settings.fps, max: settings.fps }, width: { max: 2560 }, height: { max: 1440 } },
      audio: settings.computerSound ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false } : false,
    }).catch((error) => { throw new Error(`The recording could not start (${(error as Error).name}). Choose the window again.`); });
    streams.push(screen);
    let voice: MediaStream | null = null;
    if (settings.microphone) {
      voice = await openMicrophone(settings.micDeviceId);
      streams.push(voice);
      cleanUp.push(watchLevel(voice, (level) => signal('recording:level', level)));
    }

    let failure: unknown = null;
    const fail = (error: unknown) => { failure ??= error; void call('recording:stop'); };
    const [picture] = screen.getVideoTracks();
    const shape = picture!.getSettings();
    const pixels = (shape.width ?? 1920) * (shape.height ?? 1080);
    const startPart = async (part: number) => {
      const video = take(part, 'video', screen, {
        mimeType: VIDEO_TYPES.find((t) => MediaRecorder.isTypeSupported(t)),
        videoBitsPerSecond: Math.round(Math.min(40e6, Math.max(6e6, pixels * settings.fps * 0.16))), audioBitsPerSecond: 192_000,
        // One key frame per second makes seeking fast in the editor.
        videoKeyFrameIntervalDuration: 1000,
      } as MediaRecorderOptions, fail);
      const mic = voice && take(part, 'mic', voice, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 128_000 }, fail);
      const start = await video.startedAt;
      return { part, takes: mic ? [video, mic] : [video], micOffset: mic ? ((await mic.startedAt) - start) / 1000 : 0 };
    };
    const stopPart = async ({ takes }: Awaited<ReturnType<typeof startPart>>) => {
      takes.forEach((t) => { if (t.recorder.state !== 'inactive') t.recorder.stop(); });
      await Promise.all(takes.map((t) => t.done));
    };
    const savePart = ({ part, micOffset }: Awaited<ReturnType<typeof startPart>>) => call('recording:save', part, {
      width: shape.width ?? 0, height: shape.height ?? 0, fps: Math.round(Math.min(settings.fps, shape.frameRate || settings.fps)), micOffset, hasSound: screen.getAudioTracks().length > 0,
    });

    let current = await startPart(0);
    let lastSaved: Promise<string> | null = null;
    // Saves wait for each other, so two quick presses never mix.
    let queue = Promise.resolve();
    const saveReplay = () => {
      queue = queue.then(async () => {
        const old = current;
        // The next part starts first: nothing is lost between two saves.
        current = await startPart(old.part + 1);
        await stopPart(old);
        lastSaved = savePart(old);
        await lastSaved;
      }).catch(fail);
    };

    await call('recording:started', { mic: voice !== null });
    onStarted();
    await new Promise<void>((resolve) => {
      cleanUp.push(on('recording:command', (command) => {
        if (command === 'stop') resolve();
        else if (command === 'save') saveReplay();
        else voice?.getAudioTracks().forEach((t) => { t.enabled = command === 'unmute'; });
      }));
      // The recorded window was closed.
      picture!.addEventListener('ended', () => void call('recording:stop'));
    });
    await queue;
    await stopPart(current);
    if (failure) console.warn('Recording stopped early', failure);
    const id = settings.replay ? await lastSaved : await savePart(current);
    await call('recording:end');
    return id;
  } catch (error) {
    await call('recording:end').catch(() => undefined);
    throw error;
  } finally {
    cleanUp.forEach((run) => run());
  }
}

export async function openMicrophone(deviceId: string | null): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: { ...(deviceId ? { deviceId: { ideal: deviceId } } : {}), echoCancellation: false } });
  } catch (error) {
    throw new Error((error as Error).name === 'NotAllowedError'
      ? 'Windows is blocking the microphone. Allow it in Windows Settings, Privacy & security, Microphone.'
      : 'No microphone was found. Connect one or turn off Microphone.');
  }
}

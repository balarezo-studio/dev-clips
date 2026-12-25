/** Export levels and the numbers behind them. Sizes are decimal megabytes, the stricter reading of "MB". */
import type { Source } from './model';

export type LevelId = 'extra-light' | 'light' | 'medium' | 'high' | 'extra-high';

interface Level {
  id: LevelId;
  title: string;
  description: string;
  height: number;
  fps: number;
  /** Total bitrate when there is no size limit, or the most a short clip will use. */
  kbps: number;
  /** Hard limit in bytes, and the size aimed at. */
  limit?: { max: number; aim: number };
}

const MB = 1_000_000;
const AUDIO_KBPS = 128;

export const LEVELS: readonly Level[] = [
  { id: 'extra-light', title: 'Extra light', description: 'Always under 10 MB', height: 720, fps: 30, kbps: 4_000, limit: { max: 10 * MB, aim: 8 * MB } },
  { id: 'light', title: 'Light', description: 'Always under 20 MB', height: 1080, fps: 60, kbps: 9_000, limit: { max: 20 * MB, aim: 19 * MB } },
  { id: 'medium', title: 'Medium', description: 'Clear, still easy to send', height: 1080, fps: 60, kbps: 10_000 },
  { id: 'high', title: 'High', description: 'For a portfolio or a trailer', height: 1440, fps: 60, kbps: 20_000 },
  { id: 'extra-high', title: 'Extra high', description: 'For editing it again later', height: 1440, fps: 60, kbps: 40_000 },
];

/** Smaller pictures used when a long clip has to fit a size limit. */
const STEPS = [{ height: 1080, fps: 60 }, { height: 1080, fps: 30 }, { height: 720, fps: 30 }, { height: 540, fps: 30 }, { height: 360, fps: 24 }];
/** Below this many bits per pixel, a smaller picture looks better than a bigger one. */
const MIN_BITS_PER_PIXEL = 0.035;

export interface Encoding { width: number; height: number; fps: number; videoKbps: number; audioKbps: number; maxBytes: number | null; estimatedBytes: number }

export interface LevelPlan { id: LevelId; title: string; description: string; encoding: Encoding | null }

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** Never enlarges: a 1080p recording stays 1080p at every level. */
function picture(source: Source, height: number, fps: number) {
  const h = Math.min(height, source.height);
  return { width: even((source.width * h) / source.height), height: even(h), fps: Math.min(fps, Math.round(source.fps)) };
}

export function planEncoding(id: LevelId, source: Source, seconds: number): Encoding | null {
  const level = LEVELS.find((l) => l.id === id)!;
  const size = (kbps: number) => Math.round((kbps * 1000 * seconds) / 8);
  if (!level.limit) {
    return { ...picture(source, level.height, level.fps), videoKbps: level.kbps - AUDIO_KBPS, audioKbps: AUDIO_KBPS, maxBytes: null, estimatedBytes: size(level.kbps) };
  }
  const { max, aim } = level.limit;
  const total = Math.min(level.kbps, (aim * 8) / 1000 / seconds);
  const audioKbps = total < 700 ? 64 : AUDIO_KBPS;
  const videoKbps = Math.floor(total - audioKbps);
  const choices = [{ height: level.height, fps: level.fps }, ...STEPS.filter((s) => s.height < level.height || (s.height === level.height && s.fps < level.fps))];
  const fits = choices.map((c) => picture(source, c.height, c.fps))
    .find((p) => (videoKbps * 1000) / (p.width * p.height * p.fps) >= MIN_BITS_PER_PIXEL);
  return fits ? { ...fits, videoKbps, audioKbps, maxBytes: max, estimatedBytes: size(total) } : null;
}

export const planLevels = (source: Source, seconds: number): LevelPlan[] =>
  LEVELS.map(({ id, title, description }) => ({ id, title, description, encoding: planEncoding(id, source, seconds) }));

/** Bitrate for the next try when an encoder went over the limit. */
export const lowerBitrate = (videoKbps: number, bytes: number, maxBytes: number) =>
  Math.max(60, Math.floor(videoKbps * Math.min(0.92, (maxBytes / bytes) * 0.93)));

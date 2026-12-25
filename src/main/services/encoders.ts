/** H.264 encoders, best first. The graphics card does the work when it can; OpenH264 always works. */
import type { Ffmpeg } from './ffmpeg';
import { log } from './log';

export interface Encoder { name: string; args: (kbps: number, fps: number) => string[] }

const rate = (kbps: number) => ['-b:v', `${kbps}k`, '-maxrate', `${Math.round(kbps * 1.4)}k`, '-bufsize', `${kbps * 2}k`];

const ENCODERS: (Encoder & { windowsOnly: boolean })[] = [
  { name: 'h264_nvenc', windowsOnly: true, args: (k) => ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-multipass', 'fullres', ...rate(k)] },
  { name: 'h264_amf', windowsOnly: true, args: (k) => ['-c:v', 'h264_amf', '-quality', 'quality', '-rc', 'vbr_peak', ...rate(k)] },
  { name: 'h264_qsv', windowsOnly: true, args: (k) => ['-c:v', 'h264_qsv', '-preset', 'slow', ...rate(k)] },
  { name: 'h264_mf', windowsOnly: true, args: (k) => ['-c:v', 'h264_mf', '-rate_control', 'u_vbr', '-b:v', `${k}k`] },
  { name: 'libopenh264', windowsOnly: false, args: (k) => ['-c:v', 'libopenh264', '-rc_mode', 'bitrate', '-allow_skip_frames', '0', '-b:v', `${k}k`, '-maxrate', `${Math.round(k * 1.4)}k`] },
];

export class EncoderList {
  private working: Promise<Encoder[]> | null = null;

  constructor(private readonly ffmpeg: Ffmpeg, private readonly platform: NodeJS.Platform) {}

  /** Tries each one with a few frames, once per run of the app. Most computers lack some of them. */
  available(): Promise<Encoder[]> {
    this.working ??= (async () => {
      const candidates = ENCODERS.filter((e) => this.platform === 'win32' || !e.windowsOnly);
      const checks = await Promise.all(candidates.map((e) =>
        this.ffmpeg.run(['-f', 'lavfi', '-i', 'color=c=gray:s=640x360:r=30:d=0.2', '-pix_fmt', 'yuv420p', ...e.args(1000, 30), '-f', 'null', '-'], { trial: true }).then(() => true, () => false)));
      const found = candidates.filter((_, i) => checks[i]);
      log('info', `Video encoders: ${found.map((e) => e.name).join(', ')}`);
      return found;
    })();
    return this.working;
  }
}

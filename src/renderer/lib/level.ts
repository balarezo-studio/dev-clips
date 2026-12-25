/** Loudness of a microphone, 0..1, ten times per second. */
export function watchLevel(stream: MediaStream, listener: (level: number) => void): () => void {
  const context = new AudioContext();
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  context.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    const rms = Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length);
    // -60 dB is silence, 0 dB is the maximum.
    listener(Math.min(1, Math.max(0, (20 * Math.log10(rms + 1e-6) + 60) / 60)));
  }, 100);
  return () => { clearInterval(timer); void context.close(); };
}

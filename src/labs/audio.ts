import type { Report } from "../captures.ts";
export async function start(report: Report, signal: AbortSignal) {
  const context = new AudioContext();
  signal.addEventListener("abort", () => void context.close(), { once: true });
  await context.resume();
  if (signal.aborted) return;
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const release = () => {
    for (const track of stream.getTracks()) track.stop();
  };
  if (signal.aborted) return release();
  signal.addEventListener("abort", release, { once: true });
  for (const track of stream.getTracks())
    track.addEventListener(
      "ended",
      () => {
        if (!signal.aborted) report("Microphone interrupted", null);
      },
      { once: true },
    );
  const analyser = context.createAnalyser();
  context.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  const timer = setInterval(() => {
    if (!stream.active) {
      clearInterval(timer);
      return;
    }
    analyser.getFloatTimeDomainData(samples);
    const rms = Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length);
    const dBFS = 20 * Math.log10(Math.max(1e-8, rms));
    report(`${dBFS.toFixed(1)} dBFS`, { dBFS });
  }, 150);
  signal.addEventListener("abort", () => clearInterval(timer), { once: true });
}

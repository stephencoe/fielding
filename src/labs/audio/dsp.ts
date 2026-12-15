// Adapted from stephencoe/audio-lab 5a7eb04, js/dsp.js.
export const fftSize = 4096;
export function dominant(bins: Float32Array, rate: number, fft: number) {
  let index = 0,
    max = -Infinity;
  for (let i = Math.max(1, Math.ceil((20 * fft) / rate)); i < bins.length; i++) {
    if (bins[i] > max) {
      max = bins[i];
      index = i;
    }
  }
  return max > -85 ? (index * rate) / fft : null;
}
export function rms(samples: Float32Array) {
  let sum = 0;
  for (const v of samples) sum += v * v;
  return 20 * Math.log10(Math.max(1e-8, Math.sqrt(sum / samples.length)));
}
export function level(p: Record<string, unknown>) {
  return typeof p.dBFS === "number" && Number.isFinite(p.dBFS) && p.dBFS >= -160;
}
export function validAnalysis(p: Record<string, unknown>) {
  const { sampleRateHz: rate, dominantHz: peak } = p;
  return (
    Object.keys(p).length === 4 &&
    level(p) &&
    p.fftSize === fftSize &&
    typeof rate === "number" &&
    Number.isFinite(rate) &&
    rate > 0 &&
    (peak === null || (typeof peak === "number" && peak >= 20 && peak < rate / 2))
  );
}

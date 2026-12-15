// Canvas instruments adapted from Audio Lab 0.1.
export function charts(panel: HTMLElement, rate: number) {
  function canvas(id: string) {
    const node = panel.querySelector<HTMLCanvasElement>(`#${id}`);
    const ctx = node?.getContext("2d");
    if (!node || !ctx) throw Error("Canvas unavailable");
    return ctx;
  }
  const spectrum = canvas("spectrum"),
    water = canvas("waterfall"),
    wave = canvas("wave");
  const range = panel.querySelector("#band") as HTMLSelectElement;
  const label = panel.querySelector("#axis") as HTMLElement;
  const clear = () => water.clearRect(0, 0, water.canvas.width, water.canvas.height);
  range.onchange = clear;
  let last = -Infinity;
  const strength = (v: number) => Math.max(0, Math.min(1, (v + 100) / 80));
  function draw(bins: Float32Array, samples: Float32Array, now: number) {
    const max = Math.min(Number(range.value), rate / 2);
    const count = Math.min(bins.length, Math.ceil((max * samples.length) / rate));
    const { width: w, height: h } = spectrum.canvas;
    spectrum.clearRect(0, 0, w, h);
    spectrum.fillStyle = "#79e2c4";
    for (let i = 0; i < count; i++) {
      const height = h * strength(bins[i]);
      spectrum.fillRect((i * w) / count, h - height, Math.max(1, w / count), height);
    }
    const axis = `0 – ${Math.round(max)} Hz · ${rate} Hz sample rate`;
    if (label.textContent !== axis) label.textContent = axis;
    if (now - last >= 45) {
      last = now;
      const { width, height } = water.canvas;
      water.drawImage(water.canvas, -2, 0);
      for (let y = 0; y < height; y++) {
        const start = Math.floor(((height - y - 1) * count) / height);
        const end = Math.ceil(((height - y) * count) / height);
        let loudest = -Infinity;
        for (let bin = start; bin < end; bin++) loudest = Math.max(loudest, bins[bin]);
        const v = strength(loudest);
        water.fillStyle = `hsl(${240 - 240 * v} 90% ${v * 55}%)`;
        water.fillRect(width - 2, y, 2, 1);
      }
    }
    const mid = wave.canvas.height / 2;
    wave.clearRect(0, 0, w, 2 * mid);
    wave.fillStyle = "#385354";
    wave.fillRect(0, mid, w, 1);
    wave.lineWidth = 2;
    wave.strokeStyle = "#beb4ff";
    wave.beginPath();
    for (let i = 0; i < samples.length; i++)
      wave.lineTo((i * w) / (samples.length - 1), mid * (1 - samples[i]));
    wave.stroke();
  }
  function reset() {
    range.onchange = null;
    label.textContent = "";
    for (const ctx of [spectrum, wave, water])
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }
  return { draw, reset };
}

import type { Report } from "../captures.ts";
import { charts } from "./audio/charts.ts";
import { dominant, fftSize, rms } from "./audio/dsp.ts";
import { tone } from "./audio/tone.ts";

export function mount(panel: HTMLElement, setActive: (active: boolean) => void) {
  panel.classList.add("instruments");
  panel.querySelector("svg")?.remove();
  panel.querySelector("p")?.remove();
  const [begin, end] = panel.querySelectorAll("button");
  begin.setAttribute("aria-label", "Start microphone");
  end.textContent = "Stop all";
  panel.insertAdjacentHTML(
    "beforeend",
    `
 <div class="plots" hidden>
 <label>Frequency range<select id="band"><option value="2000">0–2 kHz</option><option value="8000" selected>0–8 kHz</option><option value="Infinity">Full band</option></select></label>
 <h2>Spectrum</h2><canvas id="spectrum" width="720" height="200" aria-label="Frequency spectrum, low to high"></canvas>
 <small id="axis"></small>
 <h2>Spectrogram</h2><canvas id="waterfall" width="720" height="200" aria-label="Frequency history"></canvas>
 <p>Newest sound on the right. Low frequencies at the bottom. Brighter colours show stronger signals.</p>
 <h2>Oscilloscope</h2><canvas id="wave" width="720" height="168" aria-label="Microphone waveform"></canvas>
 <p>The strongest frequency bin can differ from musical pitch. The selected range affects the spectrum and history only.</p>
 </div>
 <details class="generator"><summary>Tone generator</summary>
 <p>Keep your device volume low. Avoid headphones. Playback works without microphone access.</p>
 <label>Frequency (Hz)<input id="hz" type="number" min="20" max="20000" step="any" required value="440"></label>
 <label>Waveform<select id="shape"><option>sine</option><option>triangle</option><option>square</option><option>sawtooth</option></select></label>
 <label>Gain<input id="gain" type="range" min="0" max="0.1" step="0.005" value="0.02"></label>
 <button type="button" id="play">Play tone</button></details>
 <p id="tone-status" role="status"></p>`,
  );
  const halt = tone(panel, setActive);
  const generator = panel.querySelector("details") as HTMLDetailsElement;
  generator.ontoggle = () => {
    if (!generator.open) halt();
  };
  return halt;
}

export async function start(report: Report, signal: AbortSignal, panel: HTMLElement) {
  const context = new AudioContext();
  signal.addEventListener(
    "abort",
    () => {
      if (context.state !== "closed") void context.close();
    },
    { once: true },
  );
  await context.resume();
  if (signal.aborted) return;
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const release = () => {
    for (const track of stream.getTracks()) track.stop();
  };
  if (signal.aborted) return release();
  signal.addEventListener("abort", release, { once: true });
  const interrupt = () => {
    if (!signal.aborted) report("Microphone interrupted", null);
  };
  for (const track of stream.getTracks()) {
    track.addEventListener("ended", interrupt, { signal });
    track.addEventListener("mute", interrupt, { signal });
  }
  context.addEventListener(
    "statechange",
    () => {
      if (context.state !== "running") interrupt();
    },
    { signal },
  );
  const analyser = context.createAnalyser();
  analyser.fftSize = fftSize;
  analyser.smoothingTimeConstant = 0.65;
  const source = context.createMediaStreamSource(stream);
  source.connect(analyser);
  const plots = panel.querySelector(".plots") as HTMLElement;
  const graph = charts(plots, context.sampleRate);
  plots.hidden = false;
  const bins = new Float32Array(analyser.frequencyBinCount);
  const samples = new Float32Array(fftSize);
  let frame = 0,
    lastReading = -Infinity,
    lastPlot = -Infinity;
  signal.addEventListener(
    "abort",
    () => {
      cancelAnimationFrame(frame);
      source.disconnect();
      analyser.disconnect();
      plots.hidden = true;
      graph.reset();
    },
    { once: true },
  );
  function draw(now: number) {
    if (signal.aborted) return;
    if (!stream.active) return interrupt();
    if (now - lastPlot >= 32) {
      lastPlot = now;
      analyser.getFloatFrequencyData(bins);
      analyser.getFloatTimeDomainData(samples);
      graph.draw(bins, samples, now);
      if (now - lastReading >= 150) {
        lastReading = now;
        const dominantHz = dominant(bins, context.sampleRate, fftSize);
        const dBFS = rms(samples);
        const peak = dominantHz === null ? "No clear peak" : `${Math.round(dominantHz)} Hz`;
        report(`${dBFS.toFixed(1)} dBFS · ${peak}`, {
          dBFS,
          dominantHz,
          sampleRateHz: context.sampleRate,
          fftSize,
        });
      }
    }
    frame = requestAnimationFrame(draw);
  }
  frame = requestAnimationFrame(draw);
}

export function tone(panel: HTMLElement, setActive: (active: boolean) => void) {
  const play = panel.querySelector("#play") as HTMLButtonElement;
  const hz = panel.querySelector("#hz") as HTMLInputElement;
  const shape = panel.querySelector("#shape") as HTMLSelectElement;
  const gain = panel.querySelector("#gain") as HTMLInputElement;
  const status = panel.querySelector("#tone-status") as HTMLElement;
  let context: AudioContext | undefined;
  let oscillator: OscillatorNode | undefined;
  let volume: GainNode | undefined;
  function settings() {
    if (!context || !oscillator || !volume) return;
    const frequency = Math.min(
      20000,
      context.sampleRate / 2,
      Math.max(20, hz.valueAsNumber || 440),
    );
    oscillator.frequency.setTargetAtTime(frequency, context.currentTime, 0.02);
    oscillator.type = shape.value as OscillatorType;
    volume.gain.setTargetAtTime(
      Math.min(0.1, Math.max(0, gain.valueAsNumber)),
      context.currentTime,
      0.02,
    );
    status.textContent = `Playing · ${frequency} Hz · ${shape.value} · gain ${gain.value}`;
  }
  function stop() {
    if (oscillator) {
      oscillator.stop();
      oscillator.disconnect();
    }
    volume?.disconnect();
    oscillator = undefined;
    volume = undefined;
    const old = context;
    context = undefined;
    setActive(false);
    if (old && old.state !== "closed") void old.close();
    play.textContent = "Play tone";
    status.textContent = "";
  }
  hz.oninput = gain.oninput = shape.onchange = settings;
  play.disabled = typeof AudioContext === "undefined";
  play.onclick = async () => {
    if (context) return stop();
    if (!hz.reportValidity()) return;
    let current: AudioContext | undefined;
    try {
      current = new AudioContext();
      context = current;
      setActive(true);
      play.textContent = "Stop tone";
      status.textContent = "Starting tone…";
      await current.resume();
      if (context !== current) return;
      const source = current.createOscillator();
      volume = current.createGain();
      volume.gain.value = 0;
      source.connect(volume).connect(current.destination);
      source.start();
      oscillator = source;
      settings();
      current.onstatechange = () => {
        if (current && context === current && current.state !== "running") stop();
      };
    } catch {
      if (context !== current) return;
      stop();
      status.textContent = "Tone playback unavailable.";
    }
  };
  return stop;
}

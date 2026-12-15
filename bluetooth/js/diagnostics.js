export const strength = (v) => Math.max(0, Math.min(1, (v + 100) / 65));
export function compare(before, after) {
  return [...new Set([...before.keys(), ...after.keys()])].flatMap((id) => {
    const a = before.get(id),
      b = after.get(id);
    if (!a || !b)
      return [{ name: (a || b).name, status: a ? "Not observed again" : "New observation" }];
    const changed =
      JSON.stringify([a.manufacturerData, a.serviceData]) !==
      JSON.stringify([b.manufacturerData, b.serviceData]);
    return changed ? [{ name: b.name, status: "Payload changed" }] : [];
  });
}
export class Diagnostics {
  constructor() {
    this.target = document.getElementById("target");
    this.other = document.getElementById("other");
    this.info = document.getElementById("finder-info");
    this.meter = document.getElementById("meter");
    this.audio = null;
    this.enabled = false;
    this.last = 0;
    this.ids = new Set();
    document.getElementById("sound").onclick = async () => {
      if (this.enabled) return this.silence();
      try {
        this.audio ??= new AudioContext();
        const pending = this.audio;
        await pending.resume();
        if (document.hidden || pending !== this.audio) return;
        this.enabled = true;
        document.getElementById("sound").textContent = "Mute finder";
      } catch (e) {
        this.info.textContent = e.message;
      }
    };
  }
  silence() {
    this.enabled = false;
    this.audio?.close().catch(() => {});
    this.audio = null;
    document.getElementById("sound").textContent = "Enable finder sound";
  }
  render(records, active) {
    const now = Date.now();
    for (const [id, r] of records) {
      if (this.ids.has(id)) continue;
      this.ids.add(id);
      for (const s of [this.target, this.other])
        s.add(new Option(`${r.name} #${this.ids.size}`, id));
    }
    const r = records.get(this.target.value),
      a = r?.signal.slice(-5) ?? [],
      v = a.length ? a.reduce((s, x) => s + x, 0) / a.length : null,
      fresh = active && r && v !== null && now - r.lastSeen < 5000;
    this.meter.value = fresh ? strength(v) : 0;
    this.info.textContent = r
      ? fresh
        ? `${Math.round(v)} dBm · smoothed RSSI`
        : "No fresh signal"
      : "Choose your device";
    const canvas = document.getElementById("comparison"),
      ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const [i, id] of [this.target.value, this.other.value].entries()) {
      const data = records.get(id)?.timedSignal ?? [];
      ctx.strokeStyle = i ? "#60a5fa" : "#5eead4";
      ctx.beginPath();
      let started = false;
      for (const p of data) {
        if (now - p.t > 60000) continue;
        const x = canvas.width * (1 - (now - p.t) / 60000),
          y = canvas.height * (1 - Math.max(0, Math.min(1, (p.v + 110) / 80)));
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    if (
      this.enabled &&
      fresh &&
      this.audio?.state === "running" &&
      now - this.last >= 1200 - 1000 * strength(v)
    ) {
      this.last = now;
      const o = this.audio.createOscillator(),
        g = this.audio.createGain(),
        t = this.audio.currentTime;
      o.frequency.value = 440 + 440 * strength(v);
      g.gain.setValueAtTime(0.035, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      o.connect(g).connect(this.audio.destination);
      o.start(t);
      o.stop(t + 0.1);
    }
  }
  reset() {
    this.ids.clear();
    for (const s of [this.target, this.other]) s.replaceChildren(new Option("Choose a device", ""));
    this.silence();
  }
}

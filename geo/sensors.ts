import { circular, type Fix, finite, heading } from "./math.ts";

type Reading = Record<string, unknown>;
type Status = {
  name: string;
  supported: boolean;
  permission: string;
  state: string;
  last: number;
  times: number[];
};
const geo = "Geolocation",
  abs = "Absolute orientation",
  rel = "Relative orientation",
  alt = "Altitude",
  motion = "Device motion",
  screenName = "Screen orientation";
const generic = ["Accelerometer", "Gyroscope", "Magnetometer"];
export const sensors: Record<string, Status> = {};
function add(name: string, supported: boolean, permission = "Unknown") {
  sensors[name] = {
    name,
    supported,
    permission,
    state: supported ? "Idle" : "Unsupported",
    last: 0,
    times: [],
  };
}
add(geo, !!navigator.geolocation);
add(abs, "ondeviceorientationabsolute" in window || "DeviceOrientationEvent" in window);
add(rel, "DeviceOrientationEvent" in window);
for (const name of generic) add(name, name in window);
add(motion, "DeviceMotionEvent" in window);
add(alt, !!navigator.geolocation);
add(screenName, !!screen.orientation, "None needed");
for (const name of [geo, ...generic]) {
  navigator.permissions
    ?.query({ name: name.toLowerCase() as PermissionName })
    .then((p) => {
      const sync = () => {
        sensors[name].permission = p.state;
        if (name === geo) sensors[alt].permission = p.state;
      };
      sync();
      p.onchange = sync;
    })
    .catch(() => {});
}
export const state = {
  watch: null as number | null,
  active: false,
  paused: false,
  end: 0,
  fixes: [] as Fix[],
  latest: null as (Fix & Omit<GeolocationCoordinates, "toJSON">) | null,
  samples: [] as Reading[],
  angles: [] as { t: number; v: number }[],
  orientation: {} as Reading,
  source: "",
  reference: "Unknown",
  angle: null as number | null,
};
const s = state;
export function record(name: string, data: Reading, eventTime: number | null, ok: boolean) {
  const now = Date.now(),
    sensor = sensors[name];
  sensor.state = ok ? "Receiving" : "No values";
  sensor.last = now;
  if (s.paused) return;
  sensor.times.push(now);
  if (sensor.times.length > 100) sensor.times.shift();
  s.samples.push({ source: name, timestamp: now, eventTime, ...data });
  if (s.samples.length > 3000) s.samples.shift();
}
function screenChange() {
  if (document.hidden) return;
  if (screen.orientation)
    record(
      screenName,
      { angle: screen.orientation.angle, type: screen.orientation.type },
      performance.now(),
      true,
    );
  s.angles = [];
  s.angle = null;
}
screen.orientation?.addEventListener("change", screenChange);
screenChange();
let generation = 0;
export function stopGPS() {
  generation++;
  if (s.watch !== null) navigator.geolocation.clearWatch(s.watch);
  s.watch = null;
  s.end = 0;
  for (const key of [geo, alt]) if (sensors[key].supported) sensors[key].state = "Idle";
}
export function locate(seconds = 0) {
  if (!navigator.geolocation) return;
  if (s.watch !== null && !seconds) return;
  stopGPS();
  const token = generation;
  s.fixes = [];
  s.latest = null;
  if (seconds) s.end = Date.now() + seconds * 1000;
  sensors[geo].state = sensors[alt].state = "Waiting";
  s.watch = navigator.geolocation.watchPosition(
    (p) => {
      if (token !== generation || document.hidden) return;
      if (s.end && Date.now() >= s.end) {
        stopGPS();
        return;
      }
      const { latitude, longitude, accuracy, altitude, altitudeAccuracy, speed, heading } =
        p.coords;
      s.latest = {
        latitude,
        longitude,
        accuracy,
        altitude,
        altitudeAccuracy,
        speed,
        heading,
        timestamp: p.timestamp,
      };
      s.fixes.push(s.latest);
      if (s.fixes.length > 2000) s.fixes.shift();
      record(geo, { ...s.latest }, null, true);
      sensors[alt].state = finite(altitude) ? "Receiving" : "No values";
      sensors[alt].last = Date.now();
      sensors[geo].permission = sensors[alt].permission = "granted";
    },
    (e) => {
      if (token !== generation) return;
      if (e.code === 1) {
        stopGPS();
        sensors[geo].permission = sensors[alt].permission = "denied";
      }
      sensors[geo].state = sensors[alt].state = ["Error", "Denied", "Unavailable", "Timeout"][
        e.code
      ];
    },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
  );
}
type Orientation = DeviceOrientationEvent & {
  webkitCompassHeading?: number;
  webkitCompassAccuracy?: number;
};
export function orientation(e: Orientation) {
  const { alpha, beta, gamma, absolute, webkitCompassHeading, webkitCompassAccuracy } = e;
  const apple = finite(webkitCompassHeading) && webkitCompassHeading >= 0;
  const name = absolute || apple ? abs : rel;
  const data = {
    alpha,
    beta,
    gamma,
    absolute,
    webkitCompassHeading: webkitCompassHeading ?? null,
    webkitCompassAccuracy: webkitCompassAccuracy ?? null,
    angle: screen.orientation?.angle ?? window.orientation ?? 0,
  };
  const v = heading(alpha, data.angle, webkitCompassHeading);
  record(name, { ...data, event: e.type }, e.timeStamp, v !== null);
  if (
    name === rel &&
    s.source === abs &&
    sensors[abs].state === "Receiving" &&
    Date.now() - sensors[abs].last < 1500
  )
    return;
  const ref = apple ? "Magnetic north" : "Unknown";
  if (s.source !== name || s.reference !== ref || v === null) s.angles = [];
  s.orientation = data;
  s.source = name;
  s.reference = ref;
  s.angle = v;
  if (v !== null) {
    s.angles.push({ t: Date.now(), v });
    if (s.angles.length > 500) s.angles.shift();
  }
}
export function recent() {
  s.angles = s.angles.filter((x) => Date.now() - x.t < 3000);
  if (!s.angles.length) s.angle = null;
  const stats = circular(s.angles.map((x) => x.v));
  const { beta, gamma } = s.orientation;
  const warning = !s.angles.length
    ? "No recent heading"
    : !finite(beta) || !finite(gamma)
      ? "Tilt unknown"
      : Math.abs(beta) > 30 || Math.abs(gamma) > 30
        ? "Tilt too high"
        : s.angles.length < 5
          ? "Limited samples"
          : stats.dispersion === null || stats.dispersion > 10
            ? "Unstable"
            : "Stable";
  return { ...stats, warning };
}
function movement(e: DeviceMotionEvent) {
  const xyz = (a: DeviceMotionEventAcceleration | null) => (a ? { x: a.x, y: a.y, z: a.z } : null);
  const r = e.rotationRate;
  const data = {
    acceleration: xyz(e.acceleration),
    accelerationIncludingGravity: xyz(e.accelerationIncludingGravity),
    rotationRate: r ? { alpha: r.alpha, beta: r.beta, gamma: r.gamma } : null,
    interval: e.interval,
  };
  record(
    motion,
    data,
    e.timeStamp,
    [data.acceleration, data.accelerationIncludingGravity, data.rotationRate].some(
      (a) => a && Object.values(a).some(finite),
    ),
  );
}
type Sensor = EventTarget & {
  start(): void;
  stop(): void;
  x: number | null;
  y: number | null;
  z: number | null;
  timestamp: number | null;
};
let controller: AbortController | null = null;
const running: Sensor[] = [];
export function orient() {
  if (s.active) return;
  s.active = true;
  controller = new AbortController();
  const { signal } = controller;
  for (const name of [abs, rel, motion, ...generic])
    if (sensors[name].supported) sensors[name].state = "Waiting";
  async function request(
    api: { requestPermission?: () => Promise<string> } | undefined,
    names: string[],
  ) {
    if (!api?.requestPermission) return true;
    const permission = await api.requestPermission().catch(() => "denied");
    if (signal.aborted) return false;
    for (const key of names) {
      sensors[key].permission = permission;
      if (permission !== "granted") sensors[key].state = "Denied";
    }
    return permission === "granted";
  }
  request(window.DeviceOrientationEvent as unknown as Parameters<typeof request>[0], [
    abs,
    rel,
  ]).then((ok) => {
    if (ok) {
      window.addEventListener("deviceorientation", orientation, { signal });
      window.addEventListener("deviceorientationabsolute", orientation as EventListener, {
        signal,
      });
    }
  });
  request(window.DeviceMotionEvent as unknown as Parameters<typeof request>[0], [motion]).then(
    (ok) => {
      if (ok) window.addEventListener("devicemotion", movement, { signal });
    },
  );
  for (const name of generic) {
    const status = sensors[name];
    if (!status.supported) continue;
    const fail = (e: DOMException) => {
      status.state =
        e.name === "NotReadableError"
          ? "Hardware unavailable"
          : e.name === "NotAllowedError"
            ? "Denied"
            : e.name;
      if (status.state === "Denied") status.permission = "denied";
    };
    try {
      const Constructor = (
        window as unknown as Record<string, new (options: { frequency: number }) => Sensor>
      )[name];
      const device = new Constructor({ frequency: 15 });
      device.addEventListener(
        "reading",
        () => {
          const { x, y, z, timestamp } = device;
          record(name, { x, y, z }, timestamp, [x, y, z].some(finite));
        },
        { signal },
      );
      device.addEventListener("error", (e) => fail((e as Event & { error: DOMException }).error), {
        signal,
      });
      running.push(device);
      device.start();
    } catch (e) {
      fail(e as DOMException);
    }
  }
}
export function stop() {
  stopGPS();
  controller?.abort();
  for (const device of running.splice(0)) device.stop();
  s.active = false;
  s.angles = [];
  s.angle = null;
  s.orientation = {};
  s.source = "";
  s.reference = "Unknown";
  for (const key of [abs, rel, motion, ...generic])
    if (sensors[key].supported) sensors[key].state = "Idle";
}

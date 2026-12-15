const rad = Math.PI / 180,
  R = 6371000;
export const wrap = (a: number) => ((a % 360) + 360) % 360;
export const finite = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
export function circular(a: number[]) {
  const x = a.reduce((s, v) => s + Math.cos(v * rad), 0),
    y = a.reduce((s, v) => s + Math.sin(v * rad), 0);
  const r = Math.min(1, Math.hypot(x, y) / a.length);
  return {
    mean: r > 1e-9 ? wrap(Math.atan2(y, x) / rad) : null,
    dispersion: r > 1e-9 ? Math.sqrt(-2 * Math.log(r)) / rad : null,
  };
}
export function heading(a: number | null, angle: number, webkit?: number) {
  return finite(webkit) && webkit >= 0 ? wrap(webkit + angle) : finite(a) ? wrap(angle - a) : null;
}
export type Point = { latitude: number; longitude: number };
export type Fix = Point & { accuracy: number; timestamp: number };
export function destination(p: Point, b: number, d: number) {
  const a = p.latitude * rad,
    t = d / R;
  const lat = Math.asin(Math.sin(a) * Math.cos(t) + Math.cos(a) * Math.sin(t) * Math.cos(b * rad));
  return {
    latitude: lat / rad,
    longitude:
      wrap(
        p.longitude +
          180 +
          Math.atan2(
            Math.sin(b * rad) * Math.sin(t) * Math.cos(a),
            Math.cos(t) - Math.sin(a) * Math.sin(lat),
          ) /
            rad,
      ) - 180,
  };
}
export function aggregate(f: Fix[]) {
  if (!f.length) return null;
  let x = 0,
    y = 0,
    z = 0,
    best = f[0];
  for (const p of f) {
    const w = 1 / Math.max(1, p.accuracy) ** 2,
      a = p.latitude * rad,
      b = p.longitude * rad;
    x += w * Math.cos(a) * Math.cos(b);
    y += w * Math.cos(a) * Math.sin(b);
    z += w * Math.sin(a);
    if (p.accuracy < best.accuracy) best = p;
  }
  const lat = Math.atan2(z, Math.hypot(x, y)),
    lon = Math.atan2(y, x);
  const spread = Math.sqrt(
    f.reduce(
      (s, p) =>
        s +
        4 *
          R ** 2 *
          Math.asin(
            Math.min(
              1,
              Math.sqrt(
                Math.sin((lat - p.latitude * rad) / 2) ** 2 +
                  Math.cos(lat) *
                    Math.cos(p.latitude * rad) *
                    Math.sin((lon - p.longitude * rad) / 2) ** 2,
              ),
            ),
          ) **
            2,
      0,
    ) / f.length,
  );
  return { latitude: lat / rad, longitude: lon / rad, spread, best };
}
// SunCalc / Astronomy Answers low precision solar coordinates
export function sun(p: Point, time: number) {
  const d = time / 86400000 - 10957.5,
    M = rad * (357.5291 + 0.98560028 * d);
  const l =
    M +
    rad *
      (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M) + 102.9372 + 180);
  const e = 23.4397 * rad,
    dec = Math.asin(Math.sin(e) * Math.sin(l));
  const h =
    rad * (280.16 + 360.9856235 * d + p.longitude) -
    Math.atan2(Math.sin(l) * Math.cos(e), Math.cos(l));
  const a = p.latitude * rad;
  return {
    azimuth: wrap(
      180 + Math.atan2(Math.sin(h), Math.cos(h) * Math.sin(a) - Math.tan(dec) * Math.cos(a)) / rad,
    ),
    elevation:
      Math.asin(Math.sin(a) * Math.sin(dec) + Math.cos(a) * Math.cos(dec) * Math.cos(h)) / rad,
  };
}
export function incidence(s: ReturnType<typeof sun>, bearing: number) {
  return Math.acos(Math.cos(s.elevation * rad) * Math.cos((s.azimuth - bearing) * rad)) / rad;
}
export type Capture = {
  name: string;
  notes: string;
  bearing: number;
  dispersion: number | null;
  count: number;
  position: Fix | null;
  timestamp: number;
  source: string;
  reference: string;
  confidence: string;
};
export const units = {
  latitude: "°",
  longitude: "°",
  accuracy: "m",
  altitude: "m",
  altitudeAccuracy: "m",
  speed: "m/s",
  heading: "°",
  alpha: "°",
  beta: "°",
  gamma: "°",
  bearing: "°",
  dispersion: "°",
  timestamp: "Unix ms",
  eventTime: "ms since time origin",
  Magnetometer: "µT",
  Accelerometer: "m/s²",
  Gyroscope: "rad/s",
  acceleration: "m/s²",
  accelerationIncludingGravity: "m/s²",
  rotationRate: "°/s",
  interval: "ms",
  angle: "°",
  webkitCompassHeading: "°",
  webkitCompassAccuracy: "°",
};
export const bundle = (surveys: Capture[], samples: unknown[] = []) => ({
  schema: "geo-lab/v1",
  units,
  positionSource: "Geolocation API",
  surveys,
  samples,
});
export function parse(data: string): Capture[] {
  const v = JSON.parse(data);
  if (
    v?.schema !== "geo-lab/v1" ||
    !Array.isArray(v.surveys) ||
    !v.surveys.every((s: Capture) => {
      const p = s?.position;
      return (
        s &&
        [s.name, s.notes, s.source, s.reference, s.confidence].every(
          (x) => typeof x === "string" && x.length <= 1000,
        ) &&
        finite(s.timestamp) &&
        finite(new Date(s.timestamp).getTime()) &&
        finite(s.bearing) &&
        s.bearing >= 0 &&
        s.bearing < 360 &&
        Number.isSafeInteger(s.count) &&
        s.count > 0 &&
        (s.dispersion === null || (finite(s.dispersion) && s.dispersion >= 0)) &&
        (p === null ||
          (p &&
            [p.latitude, p.longitude, p.accuracy, p.timestamp].every(finite) &&
            Math.abs(p.latitude) <= 90 &&
            Math.abs(p.longitude) <= 180 &&
            p.accuracy >= 0))
      );
    })
  )
    throw Error("Invalid Geo Lab survey file");
  return v.surveys;
}

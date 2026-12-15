import type { Report } from "../captures.ts";
export async function start(report: Report, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const id = navigator.geolocation.watchPosition(
      ({ coords: c }) => {
        report(
          `${c.latitude.toFixed(6)}, ${c.longitude.toFixed(6)} · ±${Math.round(c.accuracy)} m · Altitude ${c.altitude === null ? "unknown" : `${c.altitude.toFixed(1)} m`}`,
          {
            latitude: c.latitude,
            longitude: c.longitude,
            accuracyM: c.accuracy,
            altitudeM: c.altitude,
          },
        );
      },
      reject,
      { enableHighAccuracy: true },
    );
    signal.addEventListener(
      "abort",
      () => {
        navigator.geolocation.clearWatch(id);
        resolve();
      },
      { once: true },
    );
  });
}

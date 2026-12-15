export async function start(report: (v: string) => void, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const id = navigator.geolocation.watchPosition(
      ({ coords: c }) => {
        report(
          `${c.latitude.toFixed(6)}, ${c.longitude.toFixed(6)} · ±${Math.round(c.accuracy)} m · Altitude ${c.altitude === null ? "unknown" : `${c.altitude.toFixed(1)} m`}`,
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

import type { Report } from "../captures.ts";
export async function start(report: Report, signal: AbortSignal) {
  const { bluetooth } = navigator as Navigator & {
    bluetooth: {
      requestDevice: (options: { acceptAllDevices: true }) => Promise<{ name?: string }>;
    };
  };
  const device = await bluetooth.requestDevice({ acceptAllDevices: true });
  if (!signal.aborted) report(device.name || "Unnamed device", { name: device.name ?? "" });
}

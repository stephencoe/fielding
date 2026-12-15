export async function start(report: (v: string) => void, signal: AbortSignal) {
  const { bluetooth } = navigator as Navigator & {
    bluetooth: {
      requestDevice: (options: { acceptAllDevices: true }) => Promise<{ name?: string }>;
    };
  };
  const device = await bluetooth.requestDevice({ acceptAllDevices: true });
  if (!signal.aborted) report(device.name || "Unnamed device");
}

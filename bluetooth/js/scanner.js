export function capabilities(bt = navigator.bluetooth, device) {
  const g = globalThis;
  const methods = (obj, names) =>
    Object.fromEntries(names.split(" ").map((n) => [n, typeof obj?.[n] === "function"]));
  return {
    secureContext: g.isSecureContext,
    webBluetooth: !!bt,
    ...methods(bt, "requestLEScan requestDevice getDevices getAvailability"),
    ...methods(device ?? g.BluetoothDevice?.prototype, "watchAdvertisements"),
    ...methods(
      device?.gatt ?? g.BluetoothRemoteGATTServer?.prototype,
      "connect disconnect getPrimaryServices",
    ),
    ...methods(g.BluetoothRemoteGATTService?.prototype, "getCharacteristics"),
    ...methods(
      g.BluetoothRemoteGATTCharacteristic?.prototype,
      "readValue getDescriptors startNotifications stopNotifications",
    ),
    descriptorRead: typeof g.BluetoothRemoteGATTDescriptor?.prototype.readValue === "function",
  };
}
export function failure(e) {
  const type =
    {
      NotAllowedError: "Permission denied",
      SecurityError: "Permission or policy denied",
      NotSupportedError: "Unsupported",
      NotFoundError: "Cancelled or unavailable",
      Absent: "API absent",
      AbortError: "Cancelled",
    }[e.name] ?? "Operation failed";
  return `${type} — ${e.message}`;
}
export function call(target, key, ...args) {
  if (typeof target?.[key] !== "function") throw Object.assign(Error(key), { name: "Absent" });
  return target[key](...args);
}
export class Scanner {
  constructor(listener, bt = navigator.bluetooth) {
    this.listener = listener;
    this.bt = bt;
  }
  async start() {
    const token = {};
    this.token = token;
    this.bt?.addEventListener("advertisementreceived", this.listener);
    try {
      const scan = await call(this.bt, "requestLEScan", {
        acceptAllAdvertisements: true,
        keepRepeatedDevices: true,
      });
      if (token !== this.token) {
        scan.stop();
        return false;
      }
      this.scan = scan;
      return true;
    } catch (e) {
      if (token !== this.token) return false;
      this.stop();
      throw e;
    }
  }
  stop() {
    this.token = null;
    this.scan?.stop();
    this.scan = null;
    this.bt?.removeEventListener("advertisementreceived", this.listener);
  }
}
export class Link {
  constructor(device, closed, timeout = 10000) {
    this.device = device;
    this.timeout = timeout;
    this.closed = closed;
    this.subs = new Map();
    this.abort = new AbortController();
    device.addEventListener(
      "gattserverdisconnected",
      () => {
        if (!this.recovering) this.close();
      },
      {
        signal: this.abort.signal,
      },
    );
  }
  async watch(listener) {
    this.unwatch();
    const controller = new AbortController();
    this.watchController = controller;
    const signal = controller.signal;
    this.device.addEventListener("advertisementreceived", listener, { signal });
    try {
      await call(this.device, "watchAdvertisements", { signal });
      signal.throwIfAborted();
      this.watching = true;
    } catch (e) {
      this.device.removeEventListener("advertisementreceived", listener);
      throw e;
    }
  }
  unwatch() {
    this.watchController?.abort();
    this.watching = false;
  }
  async run(target, key) {
    const { signal } = this.abort;
    signal.throwIfAborted();
    if (this.busy) throw Error("GATT busy");
    this.busy = true;
    let timer, cancel;
    try {
      const pending = Promise.resolve(call(target, key));
      pending.then(
        (value) => {
          if (signal.aborted && key === "connect") value.disconnect();
        },
        () => {},
      );
      return await Promise.race([
        pending,
        new Promise((_, reject) => {
          cancel = () => reject(signal.reason);
          signal.addEventListener("abort", cancel);
          timer = setTimeout(() => {
            reject(Error(`${key} timed out`));
            this.close();
          }, this.timeout);
        }),
      ]);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      this.busy = false;
    }
  }
  async toggle(c, listener) {
    if (this.subs.has(c)) {
      await this.run(c, "stopNotifications");
      c.removeEventListener("characteristicvaluechanged", this.subs.get(c));
      this.subs.delete(c);
    } else {
      await this.run(c, "startNotifications");
      this.abort.signal.throwIfAborted();
      c.addEventListener("characteristicvaluechanged", listener);
      this.subs.set(c, listener);
    }
  }
  disconnectForRecovery() {
    this.recovering = true;
    this.device.gatt.disconnect();
  }
  close() {
    if (this.abort.signal.aborted) return;
    this.abort.abort();
    this.unwatch();
    for (const [c, fn] of this.subs) {
      c.removeEventListener("characteristicvaluechanged", fn);
      try {
        Promise.resolve(c.stopNotifications()).catch(() => {});
      } catch {}
    }
    this.subs.clear();
    if (this.device.gatt?.connected) this.device.gatt.disconnect();
    this.closed();
  }
}

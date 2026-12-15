export const features = {
  "Web Bluetooth": "bluetooth",
  "Web Audio": "AudioContext",
  Microphone: "mediaDevices",
  Geolocation: "geolocation",
  "Device orientation": "DeviceOrientationEvent",
  Magnetometer: "Magnetometer",
  Accelerometer: "Accelerometer",
  Gyroscope: "Gyroscope",
  "Device motion": "DeviceMotionEvent",
  "Web NFC": "NDEFReader",
  "Web USB": "usb",
  "Web Serial": "serial",
};
export type Feature = keyof typeof features;
export function available(key: Feature) {
  if (key === "Microphone") return !!navigator.mediaDevices?.getUserMedia;
  return features[key] in navigator || features[key] in window;
}
export type Lab = {
  id: string;
  title: string;
  description: string;
  required: Feature[];
  optional: Feature[];
  permission: string;
  schema: string;
  guidance: string;
  selection?: boolean;
  load: () => Promise<{
    start: (
      report: (value: string, interrupted?: boolean) => void,
      signal: AbortSignal,
    ) => Promise<void>;
  }>;
};
export const labs: Lab[] = [
  {
    id: "bluetooth",
    title: "Bluetooth",
    description: "Identify a nearby device using the browser chooser.",
    required: ["Web Bluetooth"],
    optional: [],
    permission: "Device selection",
    selection: true,
    guidance: "Selection only. No connection or GATT verification.",
    schema: "device/1",
    load: () => import("./labs/bluetooth.ts"),
  },
  {
    id: "audio",
    title: "Audio",
    description: "Measure relative microphone level in dBFS.",
    required: ["Web Audio", "Microphone"],
    optional: [],
    permission: "Microphone",
    guidance: "Relative level only. No recording or calibrated sound pressure.",
    schema: "level/1",
    load: () => import("./labs/audio.ts"),
  },
  {
    id: "geo",
    title: "Geo",
    description: "Track position, horizontal accuracy and altitude.",
    required: ["Geolocation"],
    optional: ["Device orientation", "Magnetometer"],
    permission: "Location",
    guidance: "Coordinates stay on this device.",
    schema: "fix/1",
    load: () => import("./labs/geo.ts"),
  },
];

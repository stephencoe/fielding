import type { Report } from "./captures.ts";
import { level, validAnalysis } from "./labs/audio/dsp.ts";
import { validObservation } from "./labs/observation-schema.ts";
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
  source: string;
  validate: (data: Record<string, unknown>) => boolean;
  guidance: string;
  selection?: boolean;
  workbench?: string;
  additionalCaptures?: {
    schema: string;
    source: string;
    validate: Lab["validate"];
    jsonField?: string;
  }[];
  load: () => Promise<{
    mount?: (panel: HTMLElement, setActive: (active: boolean) => void) => () => void;
    start: (report: Report, signal: AbortSignal, panel: HTMLElement) => Promise<void>;
  }>;
};
export const labs: Lab[] = [
  {
    id: "bluetooth",
    title: "Bluetooth",
    description: "Explore nearby signals, saved devices and GATT services.",
    workbench: "./bluetooth/",
    additionalCaptures: [
      {
        schema: "bluetooth-evidence/1",
        source: "Bluetooth workbench",
        validate: validObservation,
        jsonField: "evidence",
      },
    ],
    required: ["Web Bluetooth"],
    optional: [],
    permission: "Device selection",
    selection: true,
    guidance:
      "Start opens the chooser for a quick identification. Use the workbench for scanning and connections.",
    schema: "device/1",
    source: "Bluetooth chooser",
    validate: (p) =>
      Object.keys(p).length === 1 && typeof p.name === "string" && p.name.length <= 512,
    load: () => import("./labs/bluetooth.ts"),
  },
  {
    id: "audio",
    title: "Audio",
    description: "See waveforms, explore frequencies and generate test tones.",
    required: ["Web Audio", "Microphone"],
    optional: [],
    permission: "Microphone for live analysis",
    guidance:
      "Start listens locally. Levels are relative dBFS, not calibrated sound pressure. No audio is saved.",
    schema: "analysis/1",
    source: "Web Audio analyser",
    validate: validAnalysis,
    additionalCaptures: [
      {
        schema: "level/1",
        source: "Web Audio RMS",
        validate: (p) => Object.keys(p).length === 1 && level(p),
      },
    ],
    load: () => import("./labs/audio.ts"),
  },
  {
    id: "geo",
    title: "Geo",
    description: "Explore position, compass, surveys, terrain and sunlight.",
    workbench: "./geo/",
    required: ["Geolocation"],
    optional: ["Device orientation", "Magnetometer"],
    permission: "Location",
    guidance: "Coordinates stay on this device.",
    schema: "fix/1",
    source: "Browser geolocation",
    validate: (p) =>
      Object.keys(p).length === 4 &&
      typeof p.latitude === "number" &&
      Math.abs(p.latitude) <= 90 &&
      typeof p.longitude === "number" &&
      Math.abs(p.longitude) <= 180 &&
      typeof p.accuracyM === "number" &&
      Number.isFinite(p.accuracyM) &&
      p.accuracyM >= 0 &&
      (p.altitudeM === null || Number.isFinite(p.altitudeM)),
    load: () => import("./labs/geo.ts"),
  },
];

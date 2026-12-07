export const EQ_FREQUENCIES = [
  32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000,
] as const;

export const EQ_LABELS = [
  "32",
  "64",
  "125",
  "250",
  "500",
  "1K",
  "2K",
  "4K",
  "8K",
  "16K",
] as const;

export type EqPresetId =
  | "flat"
  | "bass_boost"
  | "vocal_presence"
  | "spatial_air"
  | "electronic"
  | "late_night"
  | "acoustic"
  | "custom";

export interface EqPreset {
  id: Exclude<EqPresetId, "custom">;
  name: string;
  gains: number[];
}

export const EQ_PRESETS: EqPreset[] = [
  {
    id: "flat",
    name: "Flat",
    gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  {
    id: "bass_boost",
    name: "Bass Boost",
    gains: [6, 5, 4, 2, 0, 0, 0, 1, 2, 2],
  },
  {
    id: "vocal_presence",
    name: "Vocal Clarity",
    gains: [-2, -1, 0, 1, 3, 4, 4, 3, 1, 0],
  },
  {
    id: "spatial_air",
    name: "Spatial Air",
    gains: [2, 1, 0, -1, 0, 1, 3, 4, 5, 6],
  },
  {
    id: "electronic",
    name: "Electronic",
    gains: [5, 4, 2, 0, -2, 0, 2, 4, 5, 5],
  },
  {
    id: "late_night",
    name: "Late Night",
    gains: [3, 2, 1, 1, 2, 1, 0, -1, -2, -3],
  },
  {
    id: "acoustic",
    name: "Acoustic",
    gains: [2, 2, 1, 0, 1, 2, 3, 3, 2, 2],
  },
];

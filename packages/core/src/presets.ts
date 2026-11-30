import type { ChladniParams, DeepPartial } from "./params";

export interface Preset {
  label: string;
  description: string;
  params: DeepPartial<ChladniParams>;
}

/** Our own starter scenes, in the spirit of Figura's but original. */
export const PRESETS: Record<string, Preset> = {
  voice: {
    label: "Voice",
    description: "Spokes and petals for speech.",
    params: {
      plate: {
        shape: "circle",
        drive: "exciter",
        size: 40,
        exciterAmount: 0.9,
        exciterX: 0.35,
        exciterY: 0.2,
      },
      studio: { thickness: 0.4, tension: 300 },
    },
  },
  "classic-square-pivot": {
    label: "Classic square pivot",
    description: "The classic centre-clamped square.",
    params: {
      plate: { shape: "square", drive: "pivot" },
      look: { look: "classic" },
    },
  },
  "ink-square": {
    label: "Ink square",
    description: "Nodal lines in ink on a square plate.",
    params: {
      plate: { shape: "square" },
      look: { look: "ink" },
      ink: { width: 0.35, intensity: 1.2, glow: 0.4 },
    },
  },
  drumhead: {
    label: "Drumhead",
    description: "A pure stretched membrane.",
    params: {
      plate: { shape: "circle", size: 25 },
      studio: { elasticity: 0, tension: 8000 },
    },
  },
  "lab-aluminium": {
    label: "Lab aluminium",
    description: "A free aluminium disc.",
    params: {
      plate: { shape: "circle", model: "lab" },
      lab: { elasticity: 69, poisson: 0.33, thickness: 2, loss: 0.01 },
    },
  },
};

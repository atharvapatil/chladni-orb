#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { format, resolveConfig } from "prettier";
import { DEFAULT_PARAMS, PARAM_SCHEMA, PRESETS } from "../packages/core/dist/index.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const fromRoot = (path) => join(root, path);

const reactPkg = JSON.parse(readFileSync(fromRoot("packages/react/package.json"), "utf8"));
const corePkg = JSON.parse(readFileSync(fromRoot("packages/core/package.json"), "utf8"));

function valueAtPath(object, path) {
  return path.split(".").reduce((value, part) => value?.[part], object);
}

function paramTable() {
  const rows = ["| Key | Type / range | Default | Meaning |", "| --- | --- | --- | --- |"];
  for (const [key, entry] of Object.entries(PARAM_SCHEMA)) {
    const def = valueAtPath(DEFAULT_PARAMS, key);
    let type;
    if (entry.kind === "enum") type = entry.options.map((x) => `"${x}"`).join(" \\| ");
    else if (entry.kind === "boolean") type = "boolean";
    else if (entry.kind === "color") type = "CSS color string";
    else type = `number ${entry.min}..${entry.max}${entry.unit ? ` ${entry.unit}` : ""}`;
    rows.push(`| \`${key}\` | ${type} | \`${JSON.stringify(def)}\` | ${entry.help} |`);
  }
  return `${rows.join("\n")}\n`;
}

function presetTable() {
  const rows = ["| Key | Use |", "| --- | --- |"];
  for (const [key, preset] of Object.entries(PRESETS)) {
    rows.push(`| \`${key}\` | ${preset.description} |`);
  }
  return `${rows.join("\n")}\n`;
}

const table = paramTable();
const presetsTable = presetTable();
const template = readFileSync(fromRoot("apps/docs/agent-docs/llms-full.template.md"), "utf8");
const prettierConfig = await resolveConfig(fromRoot("package.json"));
if (!template.includes("<!-- PARAM_TABLE -->") || !template.includes("<!-- PRESET_TABLE -->")) {
  throw new Error("llms-full template is missing a generated table placeholder");
}
writeFileSync(
  fromRoot("apps/docs/public/llms-full.txt"),
  template
    .replace("<!-- PARAM_TABLE -->\n", table)
    .replace("<!-- PRESET_TABLE -->\n", presetsTable),
);

const presets = Object.fromEntries(
  Object.entries(PRESETS).map(([key, preset]) => [
    key,
    { label: preset.label, description: preset.description, params: preset.params },
  ]),
);

const agent = {
  name: "chladni-orb",
  version: reactPkg.version,
  summary:
    "Voice-reactive Chladni plate for web interfaces, intended as visual presence for AI voice agents.",
  documentation: {
    llms: "https://atharvapatil.github.io/chladni-orb/llms.txt",
    llmsFull: "https://atharvapatil.github.io/chladni-orb/llms-full.txt",
    interactiveDocs: "https://atharvapatil.github.io/chladni-orb/#/docs",
    integrationGuide: "https://atharvapatil.github.io/chladni-orb/#/agents",
    repository: "https://github.com/atharvapatil/chladni-orb",
  },
  packages: {
    react: {
      name: reactPkg.name,
      version: reactPkg.version,
      install: "npm install chladni-orb",
      useWhen: "The host project uses React 18 or newer.",
      primaryExport: "ChladniPlate",
    },
    core: {
      name: corePkg.name,
      version: corePkg.version,
      install: "npm install chladni-orb-core",
      useWhen: "The host project does not use React, or owns the canvas imperatively.",
      primaryExport: "createChladniPlate",
    },
  },
  requirements: {
    browser: "WebGL2; microphone input additionally requires HTTPS or localhost and a user gesture",
    react: ">=18 for chladni-orb only",
    audio:
      "Web Audio AnalyserNode-compatible spectrum source; fftSize 8192 and smoothingTimeConstant about 0.5 recommended",
  },
  componentContract: {
    props: {
      analyser: "SpectrumSource | AnalyserNode | null; swap at runtime",
      state: '"idle" | "connecting" | "listening" | "talking"',
      frozen: "boolean; holds the current figure",
      params: "DeepPartial<ChladniParams>; authoritative in React, merged over DEFAULT_PARAMS",
      pixelRatio: "number, fixed at mount",
      fieldResolution: "number, fixed at mount",
      particleTexSize: "number, fixed at mount",
      onReady: "(plate: ChladniPlateHandle) => void",
    },
    importantBehavior: [
      "In React, params is authoritative: removing a key resets that key to its default.",
      "The quiet states idle, connecting, and listening do not require disconnecting audio.",
      "plate.supported === false means WebGL2 or float render targets are unavailable; render a fallback.",
      "Stop microphone tracks and close AudioContexts when the host no longer needs them.",
    ],
  },
  states: {
    idle: "Before a call; sand rests spread over the plate.",
    connecting: "While dialing or connecting; pulses move outward.",
    listening: "While the user speaks; pulses draw inward.",
    talking: "While the agent speaks; the plate renders the connected voice.",
  },
  preferredWorkflow: [
    "Choose chladni-orb for React or chladni-orb-core otherwise.",
    "Render with SimulatedVoice first so no media permission is needed.",
    "Wire the host voice-agent lifecycle to the state prop.",
    "Connect real audio through an AnalyserNode or a helper.",
    "Run typecheck, tests, and production build.",
  ],
  audioHelpers: {
    createMicAnalyser: "async microphone helper returning { analyser, context, stop }",
    createElementAnalyser: "tap an HTMLAudioElement or HTMLVideoElement and route it to output",
    SimulatedVoice:
      "self-clocked synthetic voice implementing SpectrumSource; useful for demos and tests",
  },
  presetKeys: Object.keys(PRESETS),
  presets,
  defaultParams: DEFAULT_PARAMS,
  paramSchema: PARAM_SCHEMA,
  verification: {
    typecheck: "run the host project's TypeScript check",
    tests: "run the host project's tests",
    build: "run the host project's production build",
    manual: [
      "plate renders at stable size",
      "SimulatedVoice animates without permissions",
      "state transitions do not reset the sand unexpectedly",
      "unsupported WebGL2 path shows fallback",
    ],
  },
};

writeFileSync(
  fromRoot("apps/docs/public/agent.json"),
  await format(`${JSON.stringify(agent, null, 2)}\n`, { ...prettierConfig, parser: "json" }),
);
console.log("generated apps/docs/public/llms-full.txt and apps/docs/public/agent.json");

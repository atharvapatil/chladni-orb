export const AGENT_SETUP_PROMPT = `Set up chladni-orb in this project.

Goal: add a voice-reactive Chladni plate that can act as the visual presence of an AI voice agent.

Requirements:
- Use chladni-orb for React 18+ projects. Use chladni-orb-core directly for non-React projects.
- The browser must support WebGL2. Microphone audio requires HTTPS or localhost and a user gesture.
- Do not invent APIs. Read node_modules/chladni-orb/README.md after installation and follow the exported types.

Implementation steps:
1. Install chladni-orb with this project's package manager; it re-exports the core engine types and helpers needed by React apps.
2. Render <ChladniPlate /> with a stable size, for example style={{ width: 320, height: 320 }}.
3. Connect audio through the analyser prop. Prefer createMicAnalyser() for microphone input, createElementAnalyser(audioElement) for TTS or media playback, or any existing Web Audio AnalyserNode. Use new SimulatedVoice() for local development without microphone permission.
4. Drive the interface with state: "idle" before a call, "connecting" while connecting, "listening" while the user speaks, and "talking" while the agent speaks.
5. Use params={{ listening: { idle: "relax" } }} so the sand returns to a calm resting state when audio stops.
6. Handle unsupported browsers through the onReady handle's supported flag and provide a simple static fallback.
7. Verify with the project's typecheck, tests, and build. Do not leave unused audio contexts or microphone streams running.

Useful references:
- Human quick start: https://atharvapatil.github.io/chladni-orb/#/docs/guide/quick-start
- Agent documentation: https://atharvapatil.github.io/chladni-orb/llms-full.txt
- Interactive docs: https://atharvapatil.github.io/chladni-orb/#/docs

Acceptance criteria:
- The plate renders at a stable size.
- A simulated voice works without user media permissions.
- Real audio can be connected by swapping the analyser prop.
- State transitions are wired to the host application's call or agent lifecycle.
- Typecheck and build pass.`;

export const AGENT_VERIFY_PROMPT = `Review the chladni-orb integration in this project.

Check:
1. The correct package is used: chladni-orb for React, chladni-orb-core for non-React.
2. The analyser lifecycle is correct: microphone streams and AudioContexts are stopped or closed when no longer needed.
3. state is one of "idle", "connecting", "listening", or "talking" and follows the host agent lifecycle.
4. params is treated as authoritative in React; removed keys return to defaults.
5. WebGL2 unsupported browsers have a fallback path using plate.supported from onReady.
6. Typecheck, tests, and build pass.

If anything fails, fix the smallest possible surface and explain the change.`;

export const AGENT_FACTS = [
  "React 18+ or framework-free TypeScript",
  "WebGL2 canvas with graceful unsupported fallback",
  "Web Audio AnalyserNode-compatible input",
  "Four explicit voice-agent states",
  "Typed params schema and preset scenes",
  "llms.txt and llms-full.txt for coding agents",
];

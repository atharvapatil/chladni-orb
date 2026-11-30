# Chladni Orb — full agent integration manual

This document is written for coding agents. It is intentionally explicit about package choice, audio lifecycle, state transitions, verification, and common mistakes. Do not invent APIs beyond the exports listed here. When the package is installed, `node_modules/chladni-orb/README.md` is also authoritative.

## 1. What the library is

A Chladni plate is a physical plate sprinkled with sand. When the plate vibrates, sand jumps away from moving regions and gathers along still lines called nodal lines. Different pitches produce different figures.

Chladni Orb reproduces that behavior in a browser canvas. Audio becomes a frequency spectrum; strong peaks in the spectrum drive resonant plate modes; the vibration field moves thousands of sand grains. The result is a living, non-waveform visualization that works well as the visual presence of an AI voice agent.

Use it when a product needs a visual voice presence that is:

- physical rather than a waveform or transcript,
- clearly connected to real audio,
- capable of idle, connecting, listening, and talking states,
- small enough to embed in a web interface,
- framework-friendly but not React-dependent.

## 2. Package choice

### React 18 or newer

```sh
npm install chladni-orb
```

Use:

```tsx
import { ChladniPlate } from "chladni-orb";
```

`chladni-orb` depends on and re-exports `chladni-orb-core`, so React applications normally need only `chladni-orb` as a direct dependency.

### Vanilla TypeScript, another framework, or imperative canvas ownership

```sh
npm install chladni-orb-core
```

Use:

```ts
import { createChladniPlate } from "chladni-orb-core";
```

## 3. Runtime requirements

- WebGL2 is required for the full simulation.
- If WebGL2 or required float render targets are unavailable, the component paints a fallback plate color and the handle reports `supported: false`.
- Microphone input requires a secure context (`https` or `localhost`) and normally a user gesture before the audio context can start.
- The library itself does not require network access after installation.

## 4. Fastest correct React integration

```tsx
import { ChladniPlate, SimulatedVoice } from "chladni-orb";

const demoVoice = new SimulatedVoice();

export function VoicePresence() {
  return (
    <ChladniPlate
      analyser={demoVoice}
      state="talking"
      params={{ listening: { idle: "relax" } }}
      style={{ width: 320, height: 320 }}
    />
  );
}
```

This is the preferred first integration because `SimulatedVoice` needs no microphone permission and no audible output. After layout and state transitions work, replace the analyser with real audio.

## 5. Fastest correct vanilla integration

```ts
import { createChladniPlate, SimulatedVoice } from "chladni-orb-core";

const canvas = document.querySelector("canvas");
if (!canvas) throw new Error("missing canvas");

const plate = createChladniPlate(canvas, {
  params: { listening: { idle: "relax" } },
});
plate.setAnalyser(new SimulatedVoice());
plate.setState("talking");
plate.start();
```

Call `plate.destroy()` when the host view is permanently removed.

## 6. Audio input contract

The `analyser` input can be:

- a Web Audio `AnalyserNode`,
- a `SpectrumSource` implementation such as `SimulatedVoice`,
- or `null` for silence.

Recommended analyser settings:

```ts
analyser.fftSize = 8192;
analyser.smoothingTimeConstant = 0.5;
```

### Microphone

```ts
import { createMicAnalyser } from "chladni-orb";

const mic = await createMicAnalyser();
// use mic.analyser

// later, when the input is no longer needed:
mic.stop();
await mic.context.close();
```

Microphone creation must be initiated after a user gesture in typical browser policies. Handle denial gracefully.

### Audio or video element, including TTS playback

```ts
import { createElementAnalyser } from "chladni-orb";

const tapped = createElementAnalyser(audioElement);
// use tapped.analyser

// later:
tapped.stop();
await tapped.context.close();
```

The helper routes the element onward to the speakers while exposing an analyser.

### Existing voice-agent audio pipeline

If the host application already has a Web Audio graph, connect or create an `AnalyserNode` at the point representing the agent's output voice and pass that node to the plate. Do not duplicate audio playback merely to visualize it.

### Simulated voice

```ts
import { SimulatedVoice } from "chladni-orb";

const voice = new SimulatedVoice();
```

`SimulatedVoice` is a self-clocked synthetic voice implementing the same spectrum-source contract. It is shareable between plates and useful for screenshots, tests, demos, and initial integration.

## 7. Voice-agent states

Use one explicit state at a time:

| State        | Meaning                        | Visual behavior                                     |
| ------------ | ------------------------------ | --------------------------------------------------- |
| `idle`       | No active call                 | Sand rests spread over the plate with gentle motion |
| `connecting` | Dialing or establishing a call | Pulses move outward from the center                 |
| `listening`  | User or caller is speaking     | Pulses draw inward from the rim                     |
| `talking`    | Agent is speaking              | Plate analyzes audio and forms live sand figures    |

React:

```tsx
<ChladniPlate analyser={agentAudio} state={state} />
```

Core:

```ts
plate.setState("connecting");
```

Typical lifecycle mapping:

```ts
call.on("dialing", () => setState("connecting"));
call.on("connected", () => setState("listening"));
call.on("agent-speaking", () => setState("talking"));
call.on("agent-done", () => setState("listening"));
call.on("ended", () => setState("idle"));
```

The quiet states do not require disconnecting the analyser. The same grains carry across transitions, which avoids hard resets.

## 8. React component props

| Prop              | Type                                                 | Default                    | Notes                                                       |
| ----------------- | ---------------------------------------------------- | -------------------------- | ----------------------------------------------------------- |
| `params`          | `DeepPartial<ChladniParams>`                         | `DEFAULT_PARAMS`           | Authoritative diff over defaults. Removing a key resets it. |
| `analyser`        | `SpectrumSource \| AnalyserNode \| null`             | `null`                     | Audio input; may be swapped at runtime.                     |
| `state`           | `"idle" \| "connecting" \| "listening" \| "talking"` | `"talking"`                | Voice-agent presence state.                                 |
| `frozen`          | `boolean`                                            | `false`                    | Hold the current figure and stop listening.                 |
| `pixelRatio`      | `number`                                             | `min(devicePixelRatio, 2)` | Render resolution cap; fixed at mount.                      |
| `fieldResolution` | `number`                                             | `256`                      | Vibration field texture size; fixed at mount.               |
| `particleTexSize` | `number`                                             | `256`                      | Particle texture size; fixed at mount.                      |
| `onReady`         | `(plate: ChladniPlateHandle) => void`                | —                          | Access the imperative handle, including `supported`.        |
| canvas props      | standard canvas attributes                           | —                          | The component renders a canvas.                             |

Important React behavior: `params` is not merely a patch that accumulates forever. It is authoritative relative to `DEFAULT_PARAMS`. If a key is removed, the default returns. A fresh object literal each render is acceptable because changes are deep-compared.

## 9. Core handle

`createChladniPlate(canvas, options)` returns a handle. React users can access the same handle through `ref` or `onReady`.

Important methods and properties:

| Member                           | Purpose                                                 |
| -------------------------------- | ------------------------------------------------------- |
| `setParams(patch)`               | Merge a partial parameter patch into current core state |
| `getParams()`                    | Read current parameters                                 |
| `setAnalyser(source)`            | Connect a `SpectrumSource`, `AnalyserNode`, or `null`   |
| `setState(state)` / `getState()` | Set or read voice-agent state                           |
| `freeze(on)`                     | Hold or release the current figure                      |
| `reset()`                        | Restore factory params and fresh sand                   |
| `resetSand()`                    | Fresh sand only; parameters untouched                   |
| `start()` / `stop()`             | Control the render loop                                 |
| `destroy()`                      | Release GL resources and observers                      |
| `partials`                       | Latest tracked frequency peaks, strongest first         |
| `level`                          | Live energy, tremor, and solving status                 |
| `supported`                      | `false` when WebGL2/float targets are unavailable       |

## 10. Parameter model

`ChladniParams` is grouped. Write only the keys you want to change.

Common starting point:

```ts
const params = {
  listening: { idle: "relax" },
  plate: { shape: "circle" },
  look: { look: "textured" },
};
```

Important parameters for voice interfaces:

- `listening.partials`: more partials create richer, denser figures.
- `listening.decay`: longer values make figures linger through pauses.
- `listening.floor`: higher values ignore quiet room noise; lower values pick up breath and ambience.
- `listening.idle`: `hold` preserves the last figure; `relax` returns to a calm resting spread.
- `plate.shape`: circle produces rings/petals; square produces grids/crosses; diamond is a rotated clipped square.
- `plate.drive`: `exciter` is point-driven; `pivot` is center-clamped like a classical Chladni bench.
- `look.look`: `textured`, `classic`, or `ink`.

Full generated parameter table:

<!-- PARAM_TABLE -->

## 11. Presets

`PRESETS` contains ready-made `params` objects:

<!-- PRESET_TABLE -->

React:

```tsx
import { ChladniPlate, PRESETS } from "chladni-orb";

<ChladniPlate analyser={analyser} params={PRESETS["voice"].params} />;
```

Start from a preset and override sparingly:

```tsx
<ChladniPlate
  analyser={analyser}
  params={{
    ...PRESETS["voice"].params,
    listening: { ...PRESETS["voice"].params.listening, idle: "relax" },
  }}
/>
```

## 12. Recommended implementation workflow for coding agents

1. Inspect the host project framework and package manager.
2. Install `chladni-orb` for React or `chladni-orb-core` otherwise.
3. Create the smallest possible presence component.
4. Use `SimulatedVoice` first; do not request microphone permission merely to test layout.
5. Add explicit state mapping from the host voice-agent lifecycle.
6. Connect real audio using an existing analyser if one exists; otherwise use the helper appropriate to the source.
7. Add cleanup for tracks, sources, audio contexts, and plate destruction where applicable.
8. Add fallback UI when `plate.supported === false`.
9. Run typecheck, tests, and production build.
10. Review the final diff for lifecycle leaks and invented API usage.

## 13. Common mistakes to avoid

- Do not use waveform-oriented assumptions; this is a resonant plate, not a spectrum bar chart.
- Do not require microphone permission for the first render; use `SimulatedVoice` in development or demos.
- Do not create a new `AudioContext` on every render.
- Do not forget to stop microphone tracks or close audio contexts.
- Do not mutate shared preset objects. Spread or copy them before overriding.
- Do not treat React `params` as side-effectful incremental state; it is authoritative over defaults.
- Do not assume `state="listening"` means analyze the user's microphone through the plate. The quiet states are symbolic presence states; the `analyser` represents the sound the plate should visualize when talking.
- Do not hide unsupported-browser failures silently. Use `supported` to choose fallback content.

## 14. Minimal acceptance criteria

An integration is acceptable when:

- the plate renders at a stable size in the host layout,
- `SimulatedVoice` animates it without user media permission,
- real audio can be connected by swapping only the analyser input,
- state transitions match the host call or agent lifecycle,
- microphone and audio context lifecycles are cleaned up,
- unsupported WebGL2 browsers receive a graceful fallback,
- typecheck, tests, and production build pass.

## 15. Canonical machine-readable resources

- `llms.txt`: short index and critical facts
- `llms-full.txt`: this manual
- `agent.json`: structured metadata including schema, defaults, presets, workflow, and contracts
- Interactive docs: https://atharvapatil.github.io/chladni-orb/#/docs
- Agent integration guide: https://atharvapatil.github.io/chladni-orb/#/agents

License: MIT

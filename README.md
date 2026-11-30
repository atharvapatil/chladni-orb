# Chladni Orb

A living sand figure for AI voice interfaces. Sound in, sand figures out:
Chladni Orb is a WebGL2 simulation of a vibrating plate where live audio
drives resonant modes and thousands of grains gather into the resulting
nodal-line patterns.

It is built for voice agents and for the coding agents integrating them:
explicit lifecycle states, typed parameters, copyable integration prompts,
and machine-readable documentation are part of the product surface.

- [Website and quick start](https://atharvapatil.github.io/chladni-orb/)
- [Interactive docs](https://atharvapatil.github.io/chladni-orb/#/docs)
- [Live 3D demo](https://atharvapatil.github.io/chladni-orb/#/demo)
- [Coding-agent integration guide](https://atharvapatil.github.io/chladni-orb/#/agents)
- [llms-full.txt](https://atharvapatil.github.io/chladni-orb/llms-full.txt)

## Packages

| Package                             | Use                                                          |
| ----------------------------------- | ------------------------------------------------------------ |
| [`chladni-orb`](packages/react)     | React 18+ component: `<ChladniPlate />`                      |
| [`chladni-orb-core`](packages/core) | Framework-free engine: audio analysis, plate physics, WebGL2 |
| `docs` (private, `apps/docs`)       | Website, live playground, interactive reference, and 3D demo |

## Quick start

React:

```sh
npm i chladni-orb
```

```tsx
import { ChladniPlate, SimulatedVoice } from "chladni-orb";

const demoVoice = new SimulatedVoice();

<ChladniPlate
  analyser={demoVoice}
  state="talking" // idle | connecting | listening | talking
  params={{ listening: { idle: "relax" } }}
  style={{ width: 320, height: 320 }}
/>;
```

Without React:

```sh
npm i chladni-orb-core
```

```ts
import { createChladniPlate, SimulatedVoice } from "chladni-orb-core";

const plate = createChladniPlate(document.querySelector("canvas")!);
plate.setAnalyser(new SimulatedVoice());
plate.setState("talking");
```

`SimulatedVoice` is the recommended first input because it needs no
microphone permission. Real input can be any Web Audio `AnalyserNode`; use
`createMicAnalyser()` for a microphone or `createElementAnalyser(el)` for
media/TTS playback.

## For coding agents

The canonical agent surface is deliberately plain and fetchable:

- [Agent integration guide](https://atharvapatil.github.io/chladni-orb/#/agents) —
  copyable setup and review prompts
- [llms.txt](https://atharvapatil.github.io/chladni-orb/llms.txt) — short
  index and critical facts
- [llms-full.txt](https://atharvapatil.github.io/chladni-orb/llms-full.txt) —
  complete integration manual
- [agent.json](https://atharvapatil.github.io/chladni-orb/agent.json) —
  structured schema, defaults, presets, contracts, and workflow

The intended workflow is: choose React or core, render with
`SimulatedVoice`, wire host lifecycle events to the four explicit states,
connect real audio, handle unsupported WebGL2 browsers, then run typecheck,
tests, and build.

## Documentation

Package READMEs:

- [`chladni-orb`](packages/react/README.md)
- [`chladni-orb-core`](packages/core/README.md)

The interactive docs explain every prop and parameter in plain language and
pair each one with a live plate and copyable code.

## Development

```sh
pnpm install          # install all workspaces
pnpm -r build         # build packages and docs
pnpm -r test          # run vitest
pnpm -r typecheck     # tsc --noEmit everywhere
pnpm lint             # oxlint
pnpm format           # prettier --write
pnpm format:check     # prettier --check
pnpm dev              # run the docs playground
```

See [RELEASING.md](RELEASING.md) for the release process.

## License

MIT

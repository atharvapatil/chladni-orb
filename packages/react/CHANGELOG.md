# chladni-orb

## 0.2.0

### Minor Changes

- 1d25597: Refresh the packages for the agent-first public launch.

  - Expand the package READMEs with React and vanilla quick starts, explicit voice-agent state guidance, browser requirements, and complete prop/handle references.
  - Add coding-agent integration guidance and links to the canonical machine-readable documentation.
  - Refresh package descriptions, keywords, repository metadata, and preset documentation.

  This is a minor 0.x release: the exported API names are unchanged, but minor versions do not yet promise API stability.

### Patch Changes

- Updated dependencies [1d25597]
  - chladni-orb-core@0.2.0

## 0.1.0

### Minor Changes

- a361f7c: First public release.

  - WebGL2 Chladni plate engine: audio partials, plate physics (Studio and Lab models), sand simulation.
  - `<ChladniPlate />` React component and `createChladniPlate()` for everything else.
  - Voice-agent states: `state` prop / `setState()` with `idle`, `connecting`, `listening`, `talking`.
  - `listening.idle: "relax"` lets the sand spread back over the plate in silence.
  - `look.halo: "none"`.
  - `frozen` stays frozen across `params` changes.

### Patch Changes

- Updated dependencies [a361f7c]
  - chladni-orb-core@0.1.0

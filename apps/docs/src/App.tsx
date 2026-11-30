import {
  ChladniPlate,
  DEFAULT_PARAMS,
  PARAM_SCHEMA,
  PRESETS,
  createMicAnalyser,
  mergeParams,
  type ChladniParams,
  type ChladniPlateHandle,
  type DeepPartial,
  type SpectrumSource,
} from "chladni-orb";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { AGENT_SETUP_PROMPT } from "./agent";
import { copyToClipboard } from "./clipboard";
import { Button } from "./components/Button";
import { SegmentedControl } from "./components/SegmentedControl";
import { SiteHeader } from "./components/SiteHeader";
import { renderSampleBuffer } from "./sample";
import { SITE_PARAMS, THEME_LOOK, initialTheme, simVoice, useTheme } from "./site";
import { IsoChladni } from "./IsoChladni";

const PlateScene = lazy(() => import("./demo/PlateScene").then((m) => ({ default: m.PlateScene })));
import { ALL_ENTRIES } from "./docs/content";
import { loadSpeech } from "./speech";
import "./styles.css";

/** The nine knobs worth touching first; the props and the rest live in the docs. */
const PARAM_INDEX = (
  [
    "listening.partials",
    "listening.decay",
    "listening.idle",
    "plate.shape",
    "plate.drive",
    "plate.size",
    "look.look",
    "look.color",
    "look.plateColor",
  ] as const
).map((path) => ({ name: path, desc: PARAM_SCHEMA[path]!.help }));

// the Questions section is parked for now; flip this to bring it back
const SHOW_FAQ = false;

const FAQ = [
  {
    q: "What does the plate need from the browser?",
    a: "WebGL2 with EXT_color_buffer_float (or the half-float fallback). Without it the component paints a flat plate colour and reports supported: false on its handle. Microphone input additionally needs a secure context (https or localhost) and a user gesture to start the AudioContext.",
  },
  {
    q: "How do I drive it from a real call?",
    a: "Give the analyser prop any Web Audio AnalyserNode. Use createMicAnalyser() for the caller, createElementAnalyser(audioEl) for playback, or your own node on the agent's output stream. An fftSize of 8192 and smoothing of about 0.5 work well. Swap the analyser (or pass null) as the call changes state. The plate fades between sources instead of cutting.",
  },
  {
    q: "Which parameters matter most for speech?",
    a: "listening.partials (how many peaks reach the plate), listening.decay (how long a figure lingers after a syllable), listening.floor (silence threshold) and plate.exciterAmount / exciterX / exciterY (which modes a voice can reach). The Voice preset is a good starting point.",
  },
  {
    q: "Why does the figure sometimes shake instead of forming lines?",
    a: "That is tremor: the dominant partial sits far from every resonance of the plate, so the whole plate shakes rather than a mode standing up. It is physical and intentional; turn it off with look.tremor: false, or change plate size/material so resonances land nearer the voice.",
  },
  {
    q: "Studio or Lab model?",
    a: "Studio is a simple, fast model: a stretched skin with some stiffness. It is forgiving and good for interfaces. Lab is a real plate in real units. It takes a moment to recalculate when its settings change, and is there for people who want aluminium to behave like aluminium.",
  },
  {
    q: "Can several plates share one voice?",
    a: "Yes. SimulatedVoice and AnalyserNodes can be passed to any number of plates; each keeps its own sand. The demos on this page all share one simulated voice.",
  },
];
function diffParams(base: ChladniParams, cur: ChladniParams): DeepPartial<ChladniParams> {
  const diff: Record<string, Record<string, unknown>> = {};
  for (const g of Object.keys(base) as (keyof ChladniParams)[]) {
    for (const k of Object.keys(base[g]) as string[]) {
      const b = (base[g] as Record<string, unknown>)[k];
      const c = (cur[g] as Record<string, unknown>)[k];
      if (JSON.stringify(b) !== JSON.stringify(c)) (diff[g] ??= {})[k] = c;
    }
  }
  return diff;
}

// voice-agent states: one prop on the same plate
const PLATE_STATES = [
  { id: "idle", name: "Idle" },
  { id: "connecting", name: "Connecting" },
  { id: "listening", name: "Listening" },
  { id: "talking", name: "Talking" },
] as const;

type DemoTuning = "voice" | "music";

/** Stage demo tunings: speech gets articulated petals, drums get a resonant free plate. */
const DEMOS: Record<DemoTuning, { params: DeepPartial<ChladniParams> }> = {
  voice: {
    // thin, slow plate driven off centre — spokes and petals for speech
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
  music: {
    // off-centre free plate with a fast decay — lively across the band
    params: {
      plate: {
        shape: "circle",
        drive: "exciter",
        size: 40,
        exciterAmount: 0.9,
        exciterX: 0.35,
        exciterY: 0.2,
        model: "lab",
      },
      listening: { idle: "relax", partials: 12, decay: 200, floor: -60 },
    },
  },
};

const STAGE_INPUT_OPTIONS = [
  { value: "speech", label: "Speech" },
  { value: "sample", label: "Drums" },
  { value: "microphone", label: "Microphone" },
] as const;

type StageInput = (typeof STAGE_INPUT_OPTIONS)[number]["value"];

const SHAPE_OPTIONS = [
  {
    value: "circle",
    label: (
      <>
        <span className="shape-glyph shape-circle" aria-hidden="true" />
        Circle
      </>
    ),
  },
  {
    value: "square",
    label: (
      <>
        <span className="shape-glyph shape-square" aria-hidden="true" />
        Square
      </>
    ),
  },
  {
    value: "diamond",
    label: (
      <>
        <span className="shape-glyph shape-diamond" aria-hidden="true" />
        Diamond
      </>
    ),
  },
] as const;

const COLOR_SWATCHES = [
  { name: "Instrument", plateColor: "#151b1e", color: "#e9eee9" },
  { name: "Enamel", plateColor: "#e5e9e2", color: "#263235" },
  { name: "Blueprint", plateColor: "#102a3c", color: "#a8d8f0" },
  { name: "Ember", plateColor: "#1a1210", color: "#e56b4d" },
] as const;

/** One plate's audio input: which source is chosen, which is live, play/stop. */
function usePlateSource<T extends string>(initialSel: T) {
  const [analyser, setAnalyser] = useState<SpectrumSource | AnalyserNode | null>(null);
  const [sel, setSel] = useState<T>(initialSel);
  const [active, setActive] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);
  const [inputError, setInputError] = useState<string | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const genRef = useRef(0);

  const stop = useCallback(() => {
    genRef.current++;
    stopRef.current?.();
    stopRef.current = null;
    setAnalyser(null);
    setActive(null);
    setLoading(false);
  }, []);

  const start = useCallback(
    async (v: T) => {
      stop();
      setInputError(null);
      setLoading(true);
      const gen = genRef.current;
      try {
        if (v === "microphone") {
          const h = await createMicAnalyser();
          if (genRef.current !== gen) {
            h.stop();
            void h.context.close();
            return;
          }
          setAnalyser(h.analyser);
          setActive(v);
          stopRef.current = () => {
            h.stop();
            void h.context.close();
          };
          return;
        }
        const ctx = new AudioContext();
        const buffer = v === "sample" ? await renderSampleBuffer() : await loadSpeech(ctx);
        if (genRef.current !== gen) {
          void ctx.close();
          return;
        }
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        const a = ctx.createAnalyser();
        a.fftSize = 8192;
        a.smoothingTimeConstant = 0.5;
        src.connect(a);
        a.connect(ctx.destination);
        src.start();
        setAnalyser(a);
        setActive(v);
        stopRef.current = () => {
          src.stop();
          void ctx.close();
        };
      } catch {
        if (genRef.current === gen) {
          setInputError(
            v === "microphone"
              ? "Microphone unavailable — check browser permission."
              : "This sound could not be started.",
          );
        }
      } finally {
        if (genRef.current === gen) setLoading(false);
      }
    },
    [stop],
  );

  const select = useCallback(
    (v: T) => {
      const restartWhileLoading = loading && active === null && v !== sel;
      setSel(v);
      setInputError(null);
      if ((active !== null && active !== v) || restartWhileLoading) void start(v);
    },
    [active, loading, sel, start],
  );

  const toggle = useCallback(() => {
    if (loading) return;
    if (active !== null) stop();
    else void start(sel);
  }, [active, loading, sel, start, stop]);

  return {
    analyser,
    active,
    inputError,
    loading,
    playing: active !== null,
    shown: active ?? sel,
    start,
    select,
    stop,
    toggle,
  };
}

export function App() {
  const [theme, toggleTheme] = useTheme();
  const initial = useMemo(() => {
    const q = new URLSearchParams(location.search);
    const preset = q.get("preset");
    const base = mergeParams(DEFAULT_PARAMS, SITE_PARAMS);
    const scene = mergeParams(
      base,
      preset && PRESETS[preset] ? PRESETS[preset].params : DEMOS.voice.params,
    );
    const themed = mergeParams(scene, THEME_LOOK[initialTheme()]);
    return q.get("model") === "lab" ? mergeParams(themed, { plate: { model: "lab" } }) : themed;
  }, []);
  const [params, setParams] = useState<ChladniParams>(initial);
  const [patch, setPatch] = useState<DeepPartial<ChladniParams>>(() =>
    diffParams(DEFAULT_PARAMS, initial),
  );
  const [musicPatch, setMusicPatch] = useState<DeepPartial<ChladniParams>>(DEMOS.music.params);
  const inputSrc = usePlateSource<StageInput>("speech");
  const [frozen, setFrozen] = useState(false);
  const [shaking, setShaking] = useState(false);
  const [shapePulse, setShapePulse] = useState(false);
  const plateSize = 360;
  const plateRadius = 6;
  const [copied, setCopied] = useState<string | null>(null);
  const stagePlateRef = useRef<ChladniPlateHandle | null>(null);

  const activePatch = inputSrc.shown === "sample" ? musicPatch : patch;
  const inputNoun = inputSrc.shown === "sample" ? "drums" : inputSrc.shown.toLowerCase();
  const playLabel = inputSrc.loading
    ? "… Starting"
    : inputSrc.playing
      ? "■ Stop"
      : inputSrc.shown === "microphone"
        ? "▶ Use microphone"
        : `▶ Play ${inputNoun}`;
  const applyPatch = useCallback((p: DeepPartial<ChladniParams>) => {
    setPatch((prev) => {
      const next = { ...prev };
      for (const [g, kv] of Object.entries(p)) {
        (next as Record<string, Record<string, unknown>>)[g] = {
          ...(next as Record<string, Record<string, unknown>>)[g],
          ...kv,
        };
      }
      return next;
    });
    setParams((prev) => mergeParams(prev, p));
    // colour/look changes hit both input modes; shape is shared by the single stage plate
    if (p.look) setMusicPatch((prev) => ({ ...prev, look: { ...prev.look, ...p.look } }));
    if (p.plate?.shape) {
      const shape = p.plate.shape;
      setMusicPatch((prev) => ({ ...prev, plate: { ...prev.plate, shape } }));
    }
  }, []);

  const selectShape = useCallback(
    (shape: (typeof SHAPE_OPTIONS)[number]["value"]) => {
      if (shape === params.plate.shape) return;
      applyPatch({ plate: { shape } });
      setShapePulse(true);
      window.setTimeout(() => setShapePulse(false), 460);
    },
    [applyPatch, params.plate.shape],
  );

  // keep the plate in tune with the page theme (Tune panel still overrides)
  useEffect(() => {
    const look = THEME_LOOK[theme].look;
    if (look) applyPatch({ look });
  }, [theme, applyPatch]);

  // load a fresh param set (preset or factory defaults) under the page theme
  const loadParams = useCallback(
    (p: DeepPartial<ChladniParams>) => {
      const next = mergeParams(
        mergeParams(mergeParams(DEFAULT_PARAMS, SITE_PARAMS), THEME_LOOK[theme]),
        p,
      );
      setParams(next);
      setPatch(diffParams(DEFAULT_PARAMS, next));
      setMusicPatch((prev) => ({
        ...prev,
        plate: { ...prev.plate, shape: next.plate.shape },
      }));
    },
    [theme],
  );
  const applyPreset = useCallback(
    (key: string) => {
      const p = PRESETS[key];
      if (p) loadParams(p.params);
    },
    [loadParams],
  );

  // ?source=sim boots straight into a source (for screenshots)
  useEffect(() => {
    const s = new URLSearchParams(location.search).get("source");
    if (s === "sim") void inputSrc.start("speech");
  }, [inputSrc.start]);

  // hash links can arrive from another route; the target only exists
  // after the home page mounts, so the browser's first scroll attempt misses it
  useEffect(() => {
    if (!location.hash || location.hash.startsWith("#/")) return;
    document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, []);

  // what the stage controls set (shape, look and colours) follows down to
  // the demo and state plates so they stay instances of the same plate
  const stageLook = useMemo(
    () => ({
      ...SITE_PARAMS,
      plate: {
        shape: params.plate.shape,
        aspect: params.plate.aspect,
        rotation: params.plate.rotation,
      },
      look: {
        ...THEME_LOOK[theme].look,
        look: params.look.look,
        color: params.look.color,
        plateColor: params.look.plateColor,
      },
    }),
    [
      theme,
      params.plate.shape,
      params.plate.aspect,
      params.plate.rotation,
      params.look.look,
      params.look.color,
      params.look.plateColor,
    ],
  );
  const withStageLook = (p: DeepPartial<ChladniParams>): DeepPartial<ChladniParams> => ({
    ...stageLook,
    ...p,
    plate: { ...stageLook.plate, ...p.plate },
    look: { ...stageLook.look, ...p.look },
  });
  const plateRadiusStyle = {
    "--plate-radius": params.plate.shape === "circle" ? "9999px" : `${plateRadius}px`,
  } as CSSProperties;

  const shakeSand = useCallback(() => {
    stagePlateRef.current?.resetSand();
    setShaking(true);
    window.setTimeout(() => setShaking(false), 480);
  }, []);

  const copyText = useCallback(async (text: string, key: string) => {
    if (!(await copyToClipboard(text))) return;
    setCopied(key);
    setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500);
  }, []);

  const demos = [
    {
      title: "The field",
      p: { look: { look: "ink" } },
      cap: "The vibration pattern drawn in ink. This is what the sand feels.",
    },
    {
      title: "The sand",
      p: {},
      cap: "The same field with sand: grains hop off antinodes and settle on the nodes.",
    },
    {
      title: "No exciter",
      p: { plate: { exciterAmount: 0 } },
      cap: "Exciter at 0: the whole plate is pushed evenly, so only ring shapes appear.",
    },
    {
      title: "Morph",
      p: { look: { multiTone: "morph" } },
      cap: "Morph: the notes interfere, so the figure wanders instead of holding still.",
    },
  ] as const;

  return (
    <>
      <SiteHeader theme={theme} onToggleTheme={toggleTheme} active="home" />

      <main id="top">
        <section className="hero">
          <div className="hero-copy">
            <h1>A living sand figure for AI voice interfaces.</h1>
            <p className="tagline">
              Give your voice agent a visual presence. Connect a microphone, call, or text-to-speech
              stream and watch sound become sand. Your coding agent can install it for you.
            </p>
            <div className="hero-actions">
              <Button variant="primary" onClick={() => void copyText(AGENT_SETUP_PROMPT, "prompt")}>
                {copied === "prompt" ? "Copied" : "Copy agent prompt"}
              </Button>
              <a className="btn" href="#/docs/guide/quick-start">
                Quick start
              </a>
            </div>
          </div>
          <div className="hero-scene">
            <Suspense fallback={<div className="scene-fallback" aria-hidden="true" />}>
              <PlateScene
                variant="hero"
                analyser={simVoice}
                shape="square"
                sizeCm={30}
                material="aluminium"
                idleMotion
                theme={theme}
                params={{ listening: { idle: "relax" } }}
              />
            </Suspense>
          </div>
        </section>

        <div className="stage-intro">
          <h2>Sound in, sand figures out.</h2>
          <p>Tap the plate. Speech or drums shape the sand in real time — no microphone needed.</p>
        </div>
        <section
          className={`stage-card${shaking ? " is-shaking" : ""}${shapePulse ? " is-shape-changing" : ""}`}
          style={
            {
              "--plate-size": `${plateSize}px`,
              "--plate-radius": params.plate.shape === "circle" ? "9999px" : `${plateRadius}px`,
            } as CSSProperties
          }
        >
          <div className="stage-plates">
            <div className="plate-pane">
              <div className="pane-row stage-selectors">
                <SegmentedControl
                  ariaLabel="Sound input"
                  options={STAGE_INPUT_OPTIONS}
                  value={inputSrc.shown}
                  onChange={inputSrc.select}
                />
                <SegmentedControl
                  ariaLabel="Plate shape"
                  options={SHAPE_OPTIONS}
                  value={params.plate.shape}
                  onChange={selectShape}
                />
              </div>
              <button
                type="button"
                className="stage-orb-button"
                onClick={inputSrc.toggle}
                aria-label={inputSrc.playing ? "Stop sound" : `Play ${inputNoun}`}
              >
                <span className="stage">
                  <ChladniPlate
                    params={activePatch}
                    analyser={inputSrc.analyser}
                    frozen={frozen}
                    onReady={(p) => {
                      stagePlateRef.current = p;
                    }}
                  />
                </span>
              </button>
              <span className="sr-only" aria-live="polite">
                {inputSrc.inputError}
              </span>
              <Button
                variant="primary"
                className="stage-play"
                onClick={inputSrc.toggle}
                disabled={inputSrc.loading}
              >
                {playLabel}
              </Button>
            </div>
          </div>

          <div className="stage-row">
            <div className="segctl stage-colours">
              <span>Palette</span>
              <span className="swatches">
                {COLOR_SWATCHES.map((swatch) => {
                  const active =
                    params.look.plateColor === swatch.plateColor &&
                    params.look.color === swatch.color;
                  return (
                    <button
                      key={swatch.name}
                      type="button"
                      className={`colour-swatch${active ? " active" : ""}`}
                      title={`${swatch.name} palette`}
                      aria-label={`${swatch.name} palette`}
                      aria-pressed={active}
                      onClick={() =>
                        applyPatch({
                          look: { plateColor: swatch.plateColor, color: swatch.color },
                        })
                      }
                    >
                      <span style={{ background: swatch.plateColor }} />
                      <span style={{ background: swatch.color }} />
                    </button>
                  );
                })}
              </span>
              <span className="pickers custom-pickers">
                <label>
                  Plate
                  <input
                    type="color"
                    value={params.look.plateColor}
                    onChange={(e) => applyPatch({ look: { plateColor: e.target.value } })}
                  />
                </label>
                <label>
                  Sand
                  <input
                    type="color"
                    value={params.look.color}
                    onChange={(e) => applyPatch({ look: { color: e.target.value } })}
                  />
                </label>
              </span>
            </div>
            <span className="row-actions">
              <Button onClick={shakeSand}>Shake sand</Button>
              <Button variant={frozen ? "primary" : "default"} onClick={() => setFrozen((f) => !f)}>
                {frozen ? "Release figure" : "Hold figure"}
              </Button>
            </span>
          </div>
        </section>

        <h2 id="states" className="sec">
          One plate, four states
        </h2>
        <p className="sec-sub">
          Switch between idle, connecting, listening, and talking with one <code>state</code> prop.
        </p>
        <div className="how" style={plateRadiusStyle}>
          {PLATE_STATES.map((s) => (
            <figure key={s.id} className={`state-card state-${s.id}`}>
              <ChladniPlate
                params={withStageLook({})}
                analyser={simVoice}
                state={s.id}
                fieldResolution={128}
                particleTexSize={128}
              />
              <figcaption>
                <b>{s.name}</b>
              </figcaption>
            </figure>
          ))}
        </div>

        <h2 id="presets" className="sec">
          Start from a scene
        </h2>
        <p className="sec-sub">
          Click a scene to load it on the stage, or import it from <code>PRESETS</code>.
        </p>
        <div className="presets">
          {Object.entries(PRESETS).map(([key, p]) => (
            <button key={key} className="preset-card" onClick={() => applyPreset(key)}>
              <ChladniPlate
                params={
                  {
                    ...p.params,
                    look: { ...THEME_LOOK[theme].look, ...p.params.look },
                  } as DeepPartial<ChladniParams>
                }
                analyser={simVoice}
                fieldResolution={128}
                particleTexSize={128}
              />
              <b>{p.label}</b>
              <span>{p.description}</span>
            </button>
          ))}
        </div>

        <h2 id="how" className="sec">
          How does it work?
        </h2>
        <p className="sec-sub">Sound shakes the plate; sand settles where the plate stays still.</p>
        <div className="howit">
          <IsoChladni />
          <div className="howit-copy">
            <p>
              <b>Sound drives the plate.</b> A tone, or a voice, shakes a metal plate through a
              driver — a speaker coil, or Chladni's bow on the rim.
            </p>
            <p>
              <b>The plate only rings at its resonances.</b> Each one is a standing wave: regions
              that swing hard, called antinodes, separated by lines that stay perfectly still,
              called nodes.
            </p>
            <p>
              <b>Sand maps the standing wave.</b> Grains get thrown off the moving antinodes and
              come to rest on the still nodal lines — so the figure you see is a picture of which
              mode is ringing.
            </p>
            <p>
              <b>A voice works the same way.</b> Its strongest notes each wake a mode, and the
              figure is their blend. That blend is what this library draws.
            </p>
          </div>
        </div>

        <h2 id="tune" className="sec">
          Key parameters
        </h2>
        <p className="sec-sub">The main controls for listening, plate motion, and drawing.</p>
        <div className="param-index">
          <ul className="pi-grid">
            {PARAM_INDEX.map((it) => (
              <li className="pi" key={it.name}>
                <code>{it.name}</code>
                <p>{it.desc}</p>
              </li>
            ))}
          </ul>
          <p className="pi-foot">
            Plus {ALL_ENTRIES.length - PARAM_INDEX.length} more props and parameters — every one has
            a live playground and a copyable example <a href="#/docs">in the docs →</a>
          </p>
        </div>

        {SHOW_FAQ && (
          <>
            <h2 id="faq" className="sec">
              Questions
            </h2>
            <details className="faq" open>
              <summary>How is the plate built?</summary>
              <p className="sec-sub">Four views, each one live with the same simulated voice.</p>
              <div className="how" style={plateRadiusStyle}>
                {demos.map((d, i) => (
                  <figure key={i}>
                    <span className="stepnum">{i + 1}</span>
                    <ChladniPlate
                      params={withStageLook(d.p as DeepPartial<ChladniParams>)}
                      analyser={simVoice}
                    />
                    <figcaption>
                      <b>{d.title}</b>
                      {d.cap}
                    </figcaption>
                  </figure>
                ))}
              </div>
              <p className="pipeline">
                <b>Audio → FFT → partials → modes → resonance → sand.</b> An analyser node measures
                the spectrum; the strongest peaks become <b>partials</b>. Each partial shakes the
                plate's natural shapes. When a note matches one of those shapes the figure is clean,
                between two it blends, far from all it trembles. The driven displacement field is
                drawn as a standing wave; thousands of grains jitter in proportion to local
                vibration and drift down its gradient until only the nodal lines hold sand.
              </p>
            </details>
            {FAQ.map((f) => (
              <details key={f.q} className="faq">
                <summary>{f.q}</summary>
                <p className="pipeline">{f.a}</p>
              </details>
            ))}
          </>
        )}
      </main>
      <footer>
        <span>chladni orb · MIT</span>
        <span>
          <a href="#/docs/guide/quick-start">Quick start</a> · <a href="#/docs">Docs</a> ·{" "}
          <a href="#/demo">Demo</a> · <a href="#/agents">Agents</a> ·{" "}
          <a href="https://github.com/atharvapatil/chladni-orb">GitHub</a>
        </span>
      </footer>
    </>
  );
}

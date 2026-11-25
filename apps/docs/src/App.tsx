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
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Button } from "./components/Button";
import { SegmentedControl } from "./components/SegmentedControl";
import { Steps } from "./components/Steps";
import { PlateScene } from "./demo/PlateScene";
import { renderSampleBuffer } from "./sample";
import { SITE_PARAMS, THEME_LOOK, initialTheme, simVoice, useTheme } from "./site";
import { IsoChladni } from "./IsoChladni";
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

// copied by the hero's Copy Prompt button: paste into an agent and it sets up the library
const AGENT_PROMPT = `Set up chladni-orb in this project.

1. Install chladni-orb with the project's package manager. It needs React 18 or newer and WebGL2. For a non-React project install chladni-orb-core instead and use createChladniPlate(canvas).
2. Render <ChladniPlate /> and pass a Web Audio AnalyserNode to the analyser prop: a mic via createMicAnalyser(), a call's MediaStream, or a TTS/audio element via createElementAnalyser(el). For a demo without a real source use SimulatedVoice.
3. Drive the voice-agent states with the state prop: "idle" | "connecting" | "listening" | "talking". Set listening.idle to "relax" so the sand spreads back over the plate when it goes quiet.
4. Read node_modules/chladni-orb/README.md for the full params, presets and handle methods before writing more code.`;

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
/** JS object-literal source (unquoted keys) for a params patch. */
function toJs(v: unknown, indent: number, depth = 0): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  const entries = Object.entries(v as Record<string, unknown>);
  if (entries.length === 0) return "{}";
  const pad = " ".repeat(indent * (depth + 1));
  const end = " ".repeat(indent * depth);
  return `{\n${entries.map(([k, x]) => `${pad}${k}: ${toJs(x, indent, depth + 1)},`).join("\n")}\n${end}}`;
}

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
  {
    id: "idle",
    name: "Idle",
    cap: "No call yet. The sand rests, spread evenly over the plate, with a gentle shiver.",
  },
  {
    id: "connecting",
    name: "Connecting",
    cap: "Placing the call. Pulses roll out from the centre, so waiting looks like working.",
  },
  {
    id: "listening",
    name: "Listening",
    cap: "The caller is speaking. The same pulses, drawn in from the edge, like the plate is taking it in.",
  },
  {
    id: "talking",
    name: "Talking",
    cap: "Your agent is speaking. The plate listens to its voice and the figure forms live.",
  },
] as const;

type DemoMode = "voice" | "music";

/** Stage demo presets: plate tuned for the job, plus the inputs it offers. */
const DEMOS: Record<
  DemoMode,
  { label: string; sources: { value: string; label: string }[]; params: DeepPartial<ChladniParams> }
> = {
  voice: {
    label: "Voice",
    sources: [
      { value: "speech", label: "Speech" },
      { value: "microphone", label: "Microphone" },
    ],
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
    label: "Music",
    sources: [
      { value: "sample", label: "Drums" },
      { value: "microphone", label: "Microphone" },
    ],
    // pure membrane, more partials and a faster decay — lively across the band
    params: {
      plate: { shape: "circle", size: 25 },
      studio: { elasticity: 0, tension: 8000 },
      listening: { idle: "relax", partials: 24, decay: 200, floor: -60 },
    },
  },
};

/** One plate's audio input: which source is chosen, which is live, play/stop. */
function usePlateSource(initialSel: string) {
  const [analyser, setAnalyser] = useState<SpectrumSource | AnalyserNode | null>(null);
  const [sel, setSel] = useState(initialSel);
  const [active, setActive] = useState<string | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const genRef = useRef(0);

  const stop = useCallback(() => {
    genRef.current++;
    stopRef.current?.();
    stopRef.current = null;
    setAnalyser(null);
    setActive(null);
  }, []);

  const start = useCallback(
    async (v: string) => {
      stop();
      const gen = genRef.current;
      if (v === "microphone") {
        try {
          const h = await createMicAnalyser();
          if (genRef.current !== gen) {
            h.stop();
            void h.context.close();
            return;
          }
          setAnalyser(h.analyser);
          setActive("microphone");
          stopRef.current = () => {
            h.stop();
            void h.context.close();
          };
        } catch {
          // mic denied or unavailable — stay stopped
        }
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
    },
    [stop],
  );

  const select = useCallback(
    (v: string) => {
      setSel(v);
      if (active !== null && active !== v) void start(v);
    },
    [active, start],
  );

  const toggle = useCallback(() => {
    if (active !== null) stop();
    else void start(sel);
  }, [active, sel, start, stop]);

  return {
    analyser,
    active,
    playing: active !== null,
    shown: active ?? sel,
    start,
    select,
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
  const voiceSrc = usePlateSource("speech");
  const musicSrc = usePlateSource("sample");
  const [frozen, setFrozen] = useState(false);
  const plateSize = 320;
  const plateRadius = 6;
  const [copied, setCopied] = useState<string | null>(null);
  const [snippetLang, setSnippetLang] = useState<"react" | "vanilla">("react");
  const voicePlateRef = useRef<ChladniPlateHandle | null>(null);
  const musicPlateRef = useRef<ChladniPlateHandle | null>(null);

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
    // colour/look changes hit both plates
    if (p.look) setMusicPatch((prev) => ({ ...prev, look: { ...prev.look, ...p.look } }));
  }, []);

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
    if (s === "sim") void voiceSrc.start("speech");
  }, [voiceSrc.start]);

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

  const copyText = useCallback(async (text: string, key: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500);
  }, []);

  // the quick-start snippet follows the stage and presets: whatever differs
  // from the defaults (ignoring the page theme's palette) becomes `params`
  const tunedPatch = useMemo(
    () => diffParams(mergeParams(DEFAULT_PARAMS, THEME_LOOK[theme]), params),
    [params, theme],
  );
  const snippet = useMemo(() => {
    const p = toJs(tunedPatch, 2);
    const hasParams = p !== "{}";
    const live = voiceSrc.active ?? musicSrc.active;
    const kind = live === "sample" || live === "speech" ? live : "microphone";
    const [sourceLine, analyserExpr] = {
      microphone: [
        "const mic = await createMicAnalyser(); // or any AnalyserNode, see step 2",
        "mic.analyser",
      ],
      sample: [
        "const sample = createElementAnalyser(audioEl); // any <audio> / <video> element",
        "sample.analyser",
      ],
      speech: [
        "const speech = createElementAnalyser(audioEl); // any recording, e.g. the agent's TTS",
        "speech.analyser",
      ],
    }[kind];
    const helper = {
      microphone: "createMicAnalyser",
      sample: "createElementAnalyser",
      speech: "createElementAnalyser",
    }[kind];
    if (snippetLang === "react") {
      return `import { ChladniPlate, ${helper} } from "chladni-orb";

${sourceLine}

<ChladniPlate
  analyser={${analyserExpr}}${hasParams ? `\n  params={${p.replace(/\n/g, "\n  ")}}` : ""}
  style={{ width: ${plateSize}, height: ${plateSize} }}
/>`;
    }
    return `import { createChladniPlate, ${helper} } from "chladni-orb-core";

${sourceLine}
const plate = createChladniPlate(document.querySelector("canvas")${hasParams ? `, {\n  params: ${p.replace(/\n/g, "\n  ")},\n}` : ""});
plate.setAnalyser(${analyserExpr});`;
  }, [tunedPatch, snippetLang, voiceSrc.active, musicSrc.active, plateSize]);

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
      <header className="nav">
        <a className="brand" href="#top">
          chladni
        </a>
        <nav>
          <a href="#use">Quick start</a>
          <a href="#states">States</a>
          <a href="#presets">Presets</a>
          <a href="#tune">Params</a>
          <a href="#/docs">Docs</a>
          <a href="#/demo">Demo</a>
          {SHOW_FAQ && <a href="#faq">FAQ</a>}
        </nav>
        <div className="nav-right">
          <a href="https://github.com/atharvapatil/chladni-orb">GitHub</a>
          <Button
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            onClick={toggleTheme}
          >
            {theme === "dark" ? "☀ Light" : "☾ Dark"}
          </Button>
        </div>
      </header>

      <main id="top">
        <section className="hero">
          <div className="hero-copy">
            <p className="oss">
              <i />
              Open source · MIT · React + vanilla TS
            </p>
            <h1>A voice-reactive Chladni plate for the web.</h1>
            <p className="tagline">
              Sound in, sand figures out. Give <b>&lt;ChladniPlate /&gt;</b> any sound (a
              microphone, a call, a text-to-speech stream) and it draws the voice as the patterns
              sand makes on a vibrating plate. Built as a visual presence for <b>AI voice agents</b>
              : idle, connecting, listening, talking.
            </p>
            <div className="hero-actions">
              <a className="btn primary" href="#use">
                Quick start →
              </a>
              <Button onClick={() => void copyText(AGENT_PROMPT, "prompt")}>
                {copied === "prompt" ? "Copied" : "Copy Prompt"}
              </Button>
              <a className="btn" href="https://github.com/atharvapatil/chladni-orb">
                GitHub
              </a>
            </div>
          </div>
          <div className="hero-scene">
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
          </div>
        </section>

        <section
          className="stage-card"
          style={
            {
              "--plate-size": `${plateSize}px`,
              "--plate-radius": params.plate.shape === "circle" ? "9999px" : `${plateRadius}px`,
            } as CSSProperties
          }
        >
          <div className="stage-plates">
            <div className="plate-pane">
              <span className="plate-pane-title">Voice</span>
              <div className="stage">
                <ChladniPlate
                  params={patch}
                  analyser={voiceSrc.analyser}
                  frozen={frozen}
                  onReady={(p) => {
                    voicePlateRef.current = p;
                  }}
                />
              </div>
              <div className="pane-row">
                <SegmentedControl
                  ariaLabel="Voice input"
                  options={DEMOS.voice.sources}
                  value={voiceSrc.shown}
                  onChange={voiceSrc.select}
                />
                <Button
                  variant={voiceSrc.playing ? "primary" : "default"}
                  onClick={voiceSrc.toggle}
                >
                  {voiceSrc.playing ? "■ Stop" : "▶ Play"}
                </Button>
              </div>
            </div>
            <div className="plate-pane">
              <span className="plate-pane-title">Music</span>
              <div className="stage">
                <ChladniPlate
                  params={musicPatch}
                  analyser={musicSrc.analyser}
                  frozen={frozen}
                  onReady={(p) => {
                    musicPlateRef.current = p;
                  }}
                />
              </div>
              <div className="pane-row">
                <SegmentedControl
                  ariaLabel="Music input"
                  options={DEMOS.music.sources}
                  value={musicSrc.shown}
                  onChange={musicSrc.select}
                />
                <Button
                  variant={musicSrc.playing ? "primary" : "default"}
                  onClick={musicSrc.toggle}
                >
                  {musicSrc.playing ? "■ Stop" : "▶ Play"}
                </Button>
              </div>
            </div>
          </div>

          <div className="stage-row">
            <div className="segctl">
              <span>Colours</span>
              <span className="pickers">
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
              <Button
                onClick={() => {
                  voicePlateRef.current?.resetSand();
                  musicPlateRef.current?.resetSand();
                }}
              >
                Reset sand
              </Button>
              <Button variant={frozen ? "primary" : "default"} onClick={() => setFrozen((f) => !f)}>
                {frozen ? "Unfreeze" : "Freeze"}
              </Button>
            </span>
          </div>
        </section>

        <h2 id="use" className="sec">
          Quick start
        </h2>
        <p className="sec-sub">
          Three steps. The code in the last step is live: set up the plate on the stage above and
          the code updates to match. Copy it and you are done.
        </p>
        <Steps
          steps={[
            {
              title: "Install",
              summary: "One package for React, or the engine on its own.",
              action: (
                <Button
                  onClick={() => void copyText("npm i chladni-orb chladni-orb-core", "install2")}
                >
                  {copied === "install2" ? "Copied" : "Copy"}
                </Button>
              ),
              body: (
                <>
                  <p>
                    <code>chladni-orb</code> is the component; it re-exports everything from{" "}
                    <code>chladni-orb-core</code>, the framework-free engine.
                  </p>
                  <pre>
                    <code>{`npm i chladni-orb chladni-orb-core
# engine only, no React:
npm i chladni-orb-core`}</code>
                  </pre>
                </>
              ),
            },
            {
              title: "Give it a voice",
              summary: "Any Web Audio AnalyserNode: a mic, a call, playback, or the demo voice.",
              body: (
                <>
                  <p>
                    Anything that is, or behaves like, a Web Audio <code>AnalyserNode</code>. The
                    helpers set it up with the right FFT size.
                  </p>
                  <pre>
                    <code>{`import {
  createMicAnalyser, createElementAnalyser, SimulatedVoice,
} from "chladni-orb";

const mic = await createMicAnalyser();      // the caller
const tts = createElementAnalyser(audioEl); // the agent's playback
const demo = new SimulatedVoice();          // no audio at all

// or your own AnalyserNode on any stream:
node.fftSize = 8192;
node.smoothingTimeConstant = 0.5;`}</code>
                  </pre>
                </>
              ),
            },
            {
              title: "Render it",
              summary: "Live code: it follows the stage and presets. Copy and paste.",
              action: (
                <Button onClick={() => void copyText(snippet, "snippet")}>
                  {copied === "snippet" ? "Copied" : "Copy code"}
                </Button>
              ),
              body: (
                <>
                  <div className="snippet-tabs">
                    <SegmentedControl
                      ariaLabel="Snippet language"
                      size="small"
                      options={[
                        { value: "react", label: "React" },
                        { value: "vanilla", label: "Vanilla TS" },
                      ]}
                      value={snippetLang}
                      onChange={setSnippetLang}
                    />
                    <span className="live">
                      <i />
                      live, follows the stage and presets
                    </span>
                  </div>
                  <pre>
                    <code>{snippet}</code>
                  </pre>
                </>
              ),
            },
          ]}
        />

        <h2 id="states" className="sec">
          One plate, four states
        </h2>
        <p className="sec-sub">
          One prop, <code>state</code>, on the same plate. Keep the agent's sound connected and flip
          the state as the call goes along. The quiet states ignore the sound; the same grains carry
          over, so nothing resets between them. Shown here on the stage's shape and palette.
        </p>
        <div className="how" style={plateRadiusStyle}>
          {PLATE_STATES.map((s) => (
            <figure key={s.id} className={`state-${s.id}`}>
              <ChladniPlate
                params={withStageLook({})}
                analyser={simVoice}
                state={s.id}
                fieldResolution={128}
                particleTexSize={128}
              />
              <figcaption>
                <b>{s.name}</b>
                {s.cap}
              </figcaption>
            </figure>
          ))}
        </div>

        <h2 id="presets" className="sec">
          Start from a scene
        </h2>
        <p className="sec-sub">
          Click one to load it on the stage. The quick-start code updates to match. Each is a plain{" "}
          <code>params</code> object you can also import from <code>PRESETS</code>.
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
              />
              <b>{p.label}</b>
              <span>{p.description}</span>
            </button>
          ))}
        </div>

        <h2 id="how" className="sec">
          How does it work?
        </h2>
        <p className="sec-sub">
          A Chladni plate is the oldest way to see sound: Ernst Chladni was drawing figures with a
          violin bow and a handful of sand in the 1780s.
        </p>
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
        <p className="sec-sub">
          The nine knobs worth touching first, covering the three jobs: how the plate hears, how it
          moves, how it is drawn.
        </p>
        <div className="param-index">
          <ol className="pi-grid">
            {PARAM_INDEX.map((it, i) => (
              <li className="pi" key={it.name}>
                <span className="pi-num">{String(i + 1).padStart(2, "0")}</span>
                <code>{it.name}</code>
                <p>{it.desc}</p>
              </li>
            ))}
          </ol>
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
        <span>chladni · MIT</span>
        <span>
          <a href="#use">Quick start</a> · <a href="#/docs">Docs</a> · <a href="#/demo">Demo</a> ·{" "}
          <a href="https://github.com/atharvapatil/chladni-orb">GitHub</a>
        </span>
      </footer>
    </>
  );
}

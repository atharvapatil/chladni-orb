import {
  DEFAULT_PARAMS,
  createChladniPlate,
  createMicAnalyser,
  mergeParams,
  type ChladniParams,
  type ChladniPlateHandle,
  type DeepPartial,
} from "chladni-orb";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../components/Button";
import { SegmentedControl } from "../components/SegmentedControl";
import { Slider } from "../components/Slider";
import { renderSampleBuffer } from "../sample";
import { SITE_PARAMS, simVoice, useTheme } from "../site";
import { loadSpeech } from "../speech";
import { createDemoScene, type DemoScene } from "./scene";
import "./demo.css";

type SourceId = "voice" | "speech" | "sample" | "tone" | "microphone";
type ShapeId = "circle" | "square" | "diamond";
type MaterialId = "aluminium" | "steel" | "brass" | "glass";
type ModeId = "orb" | "realistic";

// orb: the library's default feel — in silence the grains spread back over
// the plate and keep shivering, and off-resonance tremor shakes the figure.
// realistic: sand behaves like sand — it holds its last figure, lies dead
// still until sound returns, and a figure lingers a little longer.
const MODES: Record<ModeId, { label: string; hint: string; params: DeepPartial<ChladniParams> }> = {
  orb: {
    label: "Orb",
    hint: "Sand drifts and shivers on its own, relaxing over the plate in silence.",
    params: { listening: { idle: "relax", decay: 350 }, look: { tremor: true } },
  },
  realistic: {
    label: "Realistic",
    hint: "Sand holds its figure and lies still until the driver moves it again.",
    params: { listening: { idle: "hold", decay: 600 }, look: { tremor: false } },
  },
};

const MATERIALS: Record<MaterialId, { label: string; density: number; elasticity: number }> = {
  aluminium: { label: "Aluminium", density: 2700, elasticity: 69 },
  steel: { label: "Steel", density: 7850, elasticity: 200 },
  brass: { label: "Brass", density: 8500, elasticity: 100 },
  glass: { label: "Glass", density: 2500, elasticity: 70 },
};

const DEMO_PARAMS: DeepPartial<ChladniParams> = {
  look: {
    look: "textured",
    color: "#efe6d2",
    plateAlpha: 0,
    halo: "none",
  },
  plate: { shape: "square", size: 30, exciterX: 0, exciterY: 0, exciterAmount: 0.9 },
  listening: { idle: "relax" },
};

export function DemoPage() {
  const [theme, toggleTheme] = useTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<ChladniPlateHandle | null>(null);
  const sceneRef = useRef<DemoScene | null>(null);
  const [supported, setSupported] = useState(true);

  const [source, setSource] = useState<SourceId>("voice");
  // the engine boots with simVoice, so it is already "playing"
  const [playing, setPlaying] = useState(false);
  const [toneHz, setToneHz] = useState(220);
  const [shape, setShape] = useState<ShapeId>("square");
  const [sizeCm, setSizeCm] = useState(30);
  const [material, setMaterial] = useState<MaterialId>("aluminium");
  const [mode, setMode] = useState<ModeId>("orb");
  const shapeRef = useRef<ShapeId>("square");
  const sizeRef = useRef(30);
  const materialRef = useRef<MaterialId>("aluminium");
  const [readout, setReadout] = useState<{ hz: number | null; energy: number }>({
    hz: null,
    energy: 0,
  });

  const stopRef = useRef<(() => void) | null>(null);
  const startRef = useRef<(v: SourceId) => void>(() => {});
  const genRef = useRef(0);
  const toneRef = useRef<{ ctx: AudioContext; osc: OscillatorNode } | null>(null);

  // ---------- engine + scene ----------
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 1024;
    canvas.style.cssText =
      "position:fixed;left:0;top:0;width:1024px;height:1024px;opacity:0;pointer-events:none";
    document.body.appendChild(canvas);
    const params = mergeParams(mergeParams(DEFAULT_PARAMS, SITE_PARAMS), DEMO_PARAMS);
    const handle = createChladniPlate(canvas, {
      params,
      analyser: null,
      state: "talking",
      pixelRatio: 1,
      particleTexSize: 512,
    });
    handleRef.current = handle;
    if (!handle.supported) {
      setSupported(false);
      return () => {
        handle.destroy();
        canvas.remove();
      };
    }
    setSupported(true);
    const scene = createDemoScene(container, {
      sandCanvas: canvas,
      getLevel: () => handle.level,
      onPlateClick: () => handle.resetSand(),
      onExciterDrag: (x, y) =>
        handle.setParams({ plate: { exciterX: x, exciterY: y, exciterAmount: 0.9 } }),
    });
    sceneRef.current = scene;
    scene.setMaterial(materialRef.current);
    // ~10 Hz readout of the dominant partial + energy
    const id = setInterval(() => {
      const p = handle.partials[0];
      const e = handle.level.energy;
      setReadout((r) =>
        r.hz === (p ? Math.round(p.freq) : null) && Math.abs(r.energy - e) < 0.005
          ? r
          : { hz: p ? Math.round(p.freq) : null, energy: e },
      );
    }, 100);
    return () => {
      clearInterval(id);
      scene.dispose();
      sceneRef.current = null;
      handle.destroy();
      handleRef.current = null;
      canvas.remove();
    };
  }, []);

  // ---------- plate params ----------
  const applyShape = useCallback((s: ShapeId) => {
    shapeRef.current = s;
    setShape(s);
    handleRef.current?.setParams({ plate: { shape: s } });
    sceneRef.current?.setShape(s, sizeRef.current);
  }, []);
  const applySize = useCallback((cm: number) => {
    sizeRef.current = cm;
    setSizeCm(cm);
    handleRef.current?.setParams({ plate: { size: cm } });
    sceneRef.current?.setShape(shapeRef.current, cm);
  }, []);
  const applyMode = useCallback((m: ModeId) => {
    setMode(m);
    handleRef.current?.setParams(MODES[m].params);
    sceneRef.current?.setIdleMotion(m === "orb");
  }, []);
  const applyMaterial = useCallback((m: MaterialId) => {
    materialRef.current = m;
    setMaterial(m);
    const { density, elasticity } = MATERIALS[m];
    handleRef.current?.setParams({ plate: { density }, studio: { elasticity } });
    sceneRef.current?.setMaterial(m);
  }, []);

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const sh = q.get("shape");
    if (sh === "square" || sh === "diamond" || sh === "circle") applyShape(sh);
    const md = q.get("mode");
    if (md === "orb" || md === "realistic") applyMode(md);
    const m = q.get("material");
    if (m === "steel" || m === "brass" || m === "glass" || m === "aluminium") applyMaterial(m);
    if (q.get("source") === "tone") {
      setToneHz(Number(q.get("hz")) || 220);
      setSource("tone");
      startRef.current("tone");
    }
  }, [supported, applyShape, applyMaterial, applyMode]);

  useEffect(() => {
    sceneRef.current?.setTheme(theme);
  }, [theme, supported]);

  // ---------- audio sources ----------
  const stop = useCallback(() => {
    genRef.current++;
    stopRef.current?.();
    stopRef.current = null;
    toneRef.current = null;
    handleRef.current?.setAnalyser(null);
    setPlaying(false);
  }, []);

  const start = useCallback(
    async (v: SourceId) => {
      stop();
      const gen = genRef.current;
      const handle = handleRef.current;
      if (!handle) return;
      if (v === "voice") {
        handle.setAnalyser(simVoice);
        setPlaying(true);
        stopRef.current = () => handle.setAnalyser(null);
        return;
      }
      if (v === "microphone") {
        try {
          const h = await createMicAnalyser();
          if (genRef.current !== gen) {
            h.stop();
            void h.context.close();
            return;
          }
          handle.setAnalyser(h.analyser);
          setPlaying(true);
          stopRef.current = () => {
            h.stop();
            void h.context.close();
          };
        } catch {
          // mic denied — stay stopped
        }
        return;
      }
      if (v === "tone") {
        const ctx = new AudioContext();
        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.value = toneHz;
        const gain = ctx.createGain();
        gain.gain.value = 0.15;
        const a = ctx.createAnalyser();
        a.fftSize = 8192;
        a.smoothingTimeConstant = 0.5;
        osc.connect(gain);
        gain.connect(a);
        a.connect(ctx.destination);
        osc.start();
        if (genRef.current !== gen) {
          osc.stop();
          void ctx.close();
          return;
        }
        toneRef.current = { ctx, osc };
        handle.setAnalyser(a);
        setPlaying(true);
        stopRef.current = () => {
          osc.stop();
          void ctx.close();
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
      handle.setAnalyser(a);
      setPlaying(true);
      stopRef.current = () => {
        src.stop();
        void ctx.close();
      };
    },
    [stop, toneHz],
  );

  useEffect(() => {
    startRef.current = (v) => void start(v);
  }, [start]);

  const selectSource = useCallback(
    (v: SourceId) => {
      setSource(v);
      if (playing) void start(v);
    },
    [playing, start],
  );
  const togglePlay = useCallback(() => {
    if (playing) stop();
    else void start(source);
  }, [playing, source, start, stop]);

  // live retune while the tone is playing
  useEffect(() => {
    const t = toneRef.current;
    if (t) t.osc.frequency.setTargetAtTime(toneHz, t.ctx.currentTime, 0.03);
  }, [toneHz]);

  return (
    <div className="demo">
      <header className="nav">
        <a className="brand" href="#top">
          chladni
        </a>
        <nav>
          <a href="#use">Quick start</a>
          <a href="#/docs">Docs</a>
          <a href="#/demo">Demo</a>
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

      <div ref={containerRef} className="demo-stage" />

      <div className="demo-hint">
        <p>
          Drag the camera. Click the plate for fresh sand. Drag the driver to move the drive point.
        </p>
        <p className="demo-readout">
          {readout.hz !== null ? `${readout.hz} Hz` : "— Hz"} · energy {readout.energy.toFixed(2)}
        </p>
      </div>

      {!supported && (
        <div className="demo-unsupported">WebGL 2 is not available in this browser.</div>
      )}

      <div className="demo-panel">
        <div className="demo-row">
          <SegmentedControl
            ariaLabel="Sand mode"
            size="small"
            options={(Object.keys(MODES) as ModeId[]).map((m) => ({
              value: m,
              label: MODES[m].label,
            }))}
            value={mode}
            onChange={applyMode}
          />
          <span className="demo-mode-hint">{MODES[mode].hint}</span>
        </div>
        <div className="demo-row">
          <SegmentedControl
            ariaLabel="Audio source"
            size="small"
            options={[
              { value: "voice", label: "Voice" },
              { value: "speech", label: "Speech" },
              { value: "sample", label: "Drums" },
              { value: "tone", label: "Tone" },
              { value: "microphone", label: "Mic" },
            ]}
            value={source}
            onChange={selectSource}
          />
          <Button onClick={togglePlay}>{playing ? "Stop" : "Play"}</Button>
        </div>
        {source === "tone" && (
          <div className="demo-row">
            <Slider
              ariaLabel="Tone frequency"
              min={80}
              max={2000}
              step={1}
              value={toneHz}
              onChange={setToneHz}
              width={180}
            />
            <span className="demo-readout">{toneHz} Hz</span>
          </div>
        )}
        <div className="demo-row">
          <SegmentedControl
            ariaLabel="Plate shape"
            size="small"
            options={["circle", "square", "diamond"]}
            value={shape}
            onChange={applyShape}
          />
          <Slider
            ariaLabel="Plate size"
            min={15}
            max={60}
            step={1}
            value={sizeCm}
            onChange={applySize}
            width={120}
          />
          <span className="demo-readout">{sizeCm} cm</span>
        </div>
        <div className="demo-row">
          <SegmentedControl
            ariaLabel="Plate material"
            size="small"
            options={(Object.keys(MATERIALS) as MaterialId[]).map((m) => ({
              value: m,
              label: MATERIALS[m].label,
            }))}
            value={material}
            onChange={applyMaterial}
          />
          <Button onClick={() => handleRef.current?.resetSand()}>Fresh sand</Button>
        </div>
      </div>
    </div>
  );
}

import {
  createMicAnalyser,
  type ChladniParams,
  type ChladniPlateHandle,
  type DeepPartial,
  type SpectrumSource,
} from "chladni-orb";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../components/Button";
import { SiteHeader } from "../components/SiteHeader";
import { SegmentedControl } from "../components/SegmentedControl";
import { Slider } from "../components/Slider";
import { renderSampleBuffer } from "../sample";
import { simVoice, useTheme } from "../site";
import { loadSpeech } from "../speech";
import { PlateScene } from "./PlateScene";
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
    label: "Ambient",
    hint: "Drifts and shimmers, even in silence.",
    params: { listening: { idle: "relax", decay: 350 }, look: { tremor: true } },
  },
  realistic: {
    label: "Physical",
    hint: "Holds its figure until sound moves it.",
    params: { listening: { idle: "hold", decay: 600 }, look: { tremor: false } },
  },
};

const MATERIALS: { value: MaterialId; label: string }[] = [
  { value: "aluminium", label: "Aluminium" },
  { value: "steel", label: "Steel" },
  { value: "brass", label: "Brass" },
  { value: "glass", label: "Glass" },
];

function ChevronDown({ className }: { className: string }) {
  return (
    <svg
      className={className}
      width="12"
      height="12"
      viewBox="0 0 12 12"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M2.5 4.25 6 7.75l3.5-3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function DemoPage() {
  const [theme, toggleTheme] = useTheme();
  const handleRef = useRef<ChladniPlateHandle | null>(null);
  const [supported, setSupported] = useState(true);

  const [analyser, setAnalyser] = useState<SpectrumSource | AnalyserNode | null>(null);
  const [source, setSource] = useState<SourceId>("voice");
  const [playing, setPlaying] = useState(false);
  const [toneHz, setToneHz] = useState(220);
  const [shape, setShape] = useState<ShapeId>("square");
  const [sizeCm, setSizeCm] = useState(30);
  const [material, setMaterial] = useState<MaterialId>("aluminium");
  const [mode, setMode] = useState<ModeId>("orb");
  const [panelOpen, setPanelOpen] = useState(() => window.innerWidth > 760);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [readout, setReadout] = useState<{ hz: number | null; energy: number }>({
    hz: null,
    energy: 0,
  });

  const stopRef = useRef<(() => void) | null>(null);
  const startRef = useRef<(v: SourceId) => void>(() => {});
  const genRef = useRef(0);
  const toneRef = useRef<{ ctx: AudioContext; osc: OscillatorNode } | null>(null);

  // ~10 Hz readout of the dominant partial + energy
  useEffect(() => {
    const id = setInterval(() => {
      const handle = handleRef.current;
      if (!handle) return;
      const p = handle.partials[0];
      const e = handle.level.energy;
      setReadout((r) =>
        r.hz === (p ? Math.round(p.freq) : null) && Math.abs(r.energy - e) < 0.005
          ? r
          : { hz: p ? Math.round(p.freq) : null, energy: e },
      );
    }, 100);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const sh = q.get("shape");
    if (sh === "square" || sh === "diamond" || sh === "circle") setShape(sh);
    const md = q.get("mode");
    if (md === "orb" || md === "realistic") setMode(md);
    const m = q.get("material");
    if (m === "steel" || m === "brass" || m === "glass" || m === "aluminium") setMaterial(m);
    if (q.get("source") === "tone") {
      setToneHz(Number(q.get("hz")) || 220);
      setSource("tone");
      startRef.current("tone");
    }
  }, [supported]);

  // ---------- audio sources ----------
  const stop = useCallback(() => {
    genRef.current++;
    stopRef.current?.();
    stopRef.current = null;
    toneRef.current = null;
    setAnalyser(null);
    setPlaying(false);
  }, []);

  const start = useCallback(
    async (v: SourceId) => {
      stop();
      const gen = genRef.current;
      if (v === "voice") {
        setAnalyser(simVoice);
        setPlaying(true);
        stopRef.current = () => setAnalyser(null);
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
          setAnalyser(h.analyser);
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
        setAnalyser(a);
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
      setAnalyser(a);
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
      <SiteHeader theme={theme} onToggleTheme={toggleTheme} active="demo" />

      <div className="demo-stage">
        <PlateScene
          analyser={analyser}
          params={MODES[mode].params}
          shape={shape}
          sizeCm={sizeCm}
          material={material}
          idleMotion={mode === "orb"}
          theme={theme}
          onReady={(h) => {
            handleRef.current = h;
          }}
          onUnsupported={() => setSupported(false)}
        />
      </div>

      <div className="demo-hint">
        <b>A plate that listens.</b>
        <p>
          Sound shakes the plate. Sand leaves the moving parts and gathers on the still lines. Press
          play, then drag the camera, click the plate for fresh sand, or drag the metal driver.
        </p>
        <p className="demo-readout">
          strongest note {readout.hz !== null ? `${readout.hz} Hz` : "—"} · energy{" "}
          {readout.energy.toFixed(2)}
        </p>
      </div>

      {!supported && (
        <div className="demo-unsupported">WebGL 2 is not available in this browser.</div>
      )}

      <div className={`demo-panel${panelOpen ? "" : " is-collapsed"}`}>
        <button
          type="button"
          className="demo-panel-toggle"
          aria-expanded={panelOpen}
          aria-controls={panelOpen ? "demo-controls" : undefined}
          onClick={() => setPanelOpen((open) => !open)}
        >
          <span>Controls</span>
          <ChevronDown className="demo-panel-chevron" />
        </button>
        {panelOpen && (
          <div className="demo-panel-body" id="demo-controls">
            <div className="demo-row">
              <span className="demo-label">Behavior</span>
              <SegmentedControl
                ariaLabel="Sand mode"
                size="small"
                options={(Object.keys(MODES) as ModeId[]).map((m) => ({
                  value: m,
                  label: MODES[m].label,
                }))}
                value={mode}
                onChange={setMode}
              />
              <span className="demo-mode-hint">{MODES[mode].hint}</span>
            </div>
            <div className="demo-row">
              <span className="demo-label">Sound</span>
              <div className="demo-select">
                <select
                  aria-label="Audio source"
                  value={source}
                  onChange={(e) => selectSource(e.target.value as SourceId)}
                >
                  <option value="voice">Voice demo</option>
                  <option value="speech">Spoken voice</option>
                  <option value="sample">Drum loop</option>
                  <option value="tone">Pure tone</option>
                  <option value="microphone">Microphone</option>
                </select>
              </div>
            </div>
            <div className="demo-row demo-row-inline demo-play-row">
              <Button variant="primary" onClick={togglePlay}>
                {playing ? "Stop" : "Play"}
              </Button>
              <Button onClick={() => handleRef.current?.resetSand()}>Fresh sand</Button>
            </div>
            {source === "microphone" && (
              <span className="demo-mode-hint demo-permission">
                Microphone permission required.
              </span>
            )}
            {source === "tone" && (
              <div className="demo-row">
                <span className="demo-label">Tone</span>
                <div className="demo-inline">
                  <Slider
                    ariaLabel="Tone frequency"
                    min={80}
                    max={2000}
                    step={1}
                    value={toneHz}
                    onChange={setToneHz}
                    width={210}
                  />
                  <span className="demo-readout">{toneHz} Hz</span>
                </div>
              </div>
            )}
            <div className={`demo-accordion${showAdvanced ? " is-open" : ""}`}>
              <button
                type="button"
                className="demo-accordion-toggle"
                aria-expanded={showAdvanced}
                aria-controls={showAdvanced ? "demo-plate-tuning" : undefined}
                onClick={() => setShowAdvanced((v) => !v)}
              >
                <span>Plate tuning</span>
                <ChevronDown className="demo-accordion-chevron" />
              </button>
              {showAdvanced && (
                <div className="demo-advanced" id="demo-plate-tuning">
                  <div className="demo-row">
                    <span className="demo-label">Shape</span>
                    <SegmentedControl
                      ariaLabel="Plate shape"
                      size="small"
                      options={["circle", "square", "diamond"]}
                      value={shape}
                      onChange={setShape}
                    />
                  </div>
                  <div className="demo-row">
                    <span className="demo-label">Size</span>
                    <div className="demo-inline demo-slider-row">
                      <Slider
                        ariaLabel="Plate size"
                        min={15}
                        max={60}
                        step={1}
                        value={sizeCm}
                        onChange={setSizeCm}
                        width={210}
                      />
                      <span className="demo-readout">{sizeCm} cm</span>
                    </div>
                  </div>
                  <div className="demo-row">
                    <span className="demo-label">Material</span>
                    <SegmentedControl
                      ariaLabel="Plate material"
                      size="small"
                      options={MATERIALS}
                      value={material}
                      onChange={setMaterial}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

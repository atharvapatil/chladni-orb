import {
  DEFAULT_PARAMS,
  createChladniPlate,
  mergeParams,
  type ChladniParams,
  type ChladniPlateHandle,
  type DeepPartial,
  type SpectrumSource,
} from "chladni-orb";
import { useEffect, useRef } from "react";
import { SITE_PARAMS } from "../site";
import {
  createDemoScene,
  type DemoScene,
  type PlateMaterialName,
  type PlateShapeName,
} from "./scene";

// the look the 3D scenes share: grains only (plateAlpha 0 draws the metal in
// three.js instead), square plate, driven off-centre
export const DEMO_PARAMS: DeepPartial<ChladniParams> = {
  look: {
    look: "textured",
    color: "#efe6d2",
    plateAlpha: 0,
    halo: "none",
  },
  plate: { shape: "square", size: 30, exciterX: 0, exciterY: 0, exciterAmount: 0.9 },
  listening: { idle: "relax" },
};

// what a material choice means for the engine's physics (kg/m³ and GPa)
export const MATERIAL_PHYSICS: Record<PlateMaterialName, { density: number; elasticity: number }> =
  {
    aluminium: { density: 2700, elasticity: 69 },
    steel: { density: 7850, elasticity: 200 },
    brass: { density: 8500, elasticity: 100 },
    glass: { density: 2500, elasticity: 70 },
  };

export interface PlateSceneProps {
  analyser: SpectrumSource | AnalyserNode | null;
  /** merged over DEFAULT_PARAMS + SITE_PARAMS + DEMO_PARAMS */
  params?: DeepPartial<ChladniParams>;
  variant?: "full" | "hero";
  shape: PlateShapeName;
  sizeCm: number;
  material: PlateMaterialName;
  /** orb mode = constant shimmer even in silence */
  idleMotion: boolean;
  theme: "dark" | "light";
  className?: string;
  onReady?(handle: ChladniPlateHandle): void;
  onUnsupported?(): void;
}

export function PlateScene({
  analyser,
  params,
  variant = "full",
  shape,
  sizeCm,
  material,
  idleMotion,
  theme,
  className,
  onReady,
  onUnsupported,
}: PlateSceneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<ChladniPlateHandle | null>(null);
  const sceneRef = useRef<DemoScene | null>(null);
  const cbRef = useRef({ onReady, onUnsupported });
  cbRef.current = { onReady, onUnsupported };
  const paramsJson = params ? JSON.stringify(params) : "";

  // mount: engine canvas + handle + scene (once)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 1024;
    canvas.style.cssText =
      "position:fixed;left:0;top:0;width:1024px;height:1024px;opacity:0;pointer-events:none";
    document.body.appendChild(canvas);
    const merged = mergeParams(mergeParams(DEFAULT_PARAMS, SITE_PARAMS), DEMO_PARAMS);
    const handle = createChladniPlate(canvas, {
      params: merged,
      analyser: null,
      state: "talking",
      pixelRatio: 1,
      particleTexSize: 512,
    });
    handleRef.current = handle;
    if (!handle.supported) {
      cbRef.current.onUnsupported?.();
      return () => {
        handle.destroy();
        canvas.remove();
      };
    }
    const scene = createDemoScene(container, {
      variant,
      sandCanvas: canvas,
      getLevel: () => handle.level,
      onPlateClick: () => handle.resetSand(),
      onExciterDrag: (x, y) =>
        handle.setParams({ plate: { exciterX: x, exciterY: y, exciterAmount: 0.9 } }),
    });
    sceneRef.current = scene;
    cbRef.current.onReady?.(handle);
    return () => {
      scene.dispose();
      sceneRef.current = null;
      handle.destroy();
      handleRef.current = null;
      canvas.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // prop → handle/scene effects (run after mount, so refs are set)
  useEffect(() => {
    handleRef.current?.setAnalyser(analyser);
  }, [analyser]);

  useEffect(() => {
    handleRef.current?.setParams({ plate: { shape, size: sizeCm } });
    sceneRef.current?.setShape(shape, sizeCm);
  }, [shape, sizeCm]);

  useEffect(() => {
    const { density, elasticity } = MATERIAL_PHYSICS[material];
    handleRef.current?.setParams({ plate: { density }, studio: { elasticity } });
    sceneRef.current?.setMaterial(material);
  }, [material]);

  useEffect(() => {
    sceneRef.current?.setIdleMotion(idleMotion);
  }, [idleMotion]);

  useEffect(() => {
    sceneRef.current?.setTheme(theme);
  }, [theme]);

  const lastParams = useRef("");
  useEffect(() => {
    if (!params || paramsJson === lastParams.current) return;
    lastParams.current = paramsJson;
    handleRef.current?.setParams(params);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramsJson]);

  return <div ref={containerRef} className={className} style={{ width: "100%", height: "100%" }} />;
}

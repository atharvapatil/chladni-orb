import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export type PlateShapeName = "circle" | "square" | "diamond";
export type PlateMaterialName = "aluminium" | "steel" | "brass" | "glass";
export type SceneTheme = "dark" | "light";

export interface DemoSceneOptions {
  /** "full" = table, floor, wall; "hero" = floating plate + driver on transparency */
  variant?: "full" | "hero";
  /** the 2D canvas the engine draws sand into, used as the plate texture */
  sandCanvas: HTMLCanvasElement;
  /** current engine level, read once per frame */
  getLevel(): { energy: number; tremor: number; solving: boolean };
  /** pointer released on the plate without a drag */
  onPlateClick(): void;
  /** driver dragged to a new normalised plate position (-1..1, +y is canvas up) */
  onExciterDrag(x: number, y: number): void;
}

export interface DemoScene {
  setShape(shape: PlateShapeName, sizeCm: number): void;
  setExciter(x: number, y: number): void;
  /** orb mode: a faint constant shimmer even in silence; off = sand-at-rest realism */
  setIdleMotion(on: boolean): void;
  setMaterial(kind: PlateMaterialName): void;
  setTheme(theme: SceneTheme): void;
  dispose(): void;
}

const TABLE_TOP_Y = 0.72;
const PLATE_THICKNESS = 0.002;
const DRIVER_BODY_H = 0.065;
const DRIVER_R = 0.08;
const ROD_LEN = 0.04;
const SAND_GAP = 0.0012;
// the engine draws the diamond rotated 45° inside the square canvas, scaled so
// its vertices (~1.35×) stay in frame — the metal box is therefore a 45°-turned
// square of side plane/1.35 (see FIELD_FRAG shape==5 in core shaders.ts)
const DIAMOND_SCALE = 1 / 1.35;

const THEME_BG: Record<SceneTheme, number> = { dark: 0x101416, light: 0xeef0ea };
const THEME_WALL: Record<SceneTheme, number> = { dark: 0x171d20, light: 0xd8e0db };
const THEME_FLOOR: Record<SceneTheme, number> = { dark: 0x0b0f11, light: 0xbec8c3 };

// plate centre height: table top + driver body + rod + half the plate
const PLATE_Y = TABLE_TOP_Y + DRIVER_BODY_H + ROD_LEN + PLATE_THICKNESS / 2;

/** cheap 256² streaky roughness map for a brushed-metal feel */
function brushedRoughness(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#6e6e6e";
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const y = Math.random() * 256;
    const a = 0.04 + Math.random() * 0.1;
    g.strokeStyle = Math.random() < 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
    g.lineWidth = Math.random() < 0.9 ? 1 : 2;
    const x = Math.random() * 256;
    const len = 30 + Math.random() * 226;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + len, y + (Math.random() - 0.5) * 1.5);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** 512×256 procedural machined bench metal: straight brushed streaks over a
 *  graphite base, plus a matching grayscale roughness map */
function benchTextures(): { map: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#252b2e";
  g.fillRect(0, 0, 512, 256);
  const r = document.createElement("canvas");
  r.width = 512;
  r.height = 256;
  const rg = r.getContext("2d")!;
  rg.fillStyle = "#999";
  rg.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 160; i++) {
    const y = Math.random() * 256;
    const amp = 0.2 + Math.random() * 1.2;
    const per = 60 + Math.random() * 200;
    const ph = Math.random() * Math.PI * 2;
    const dark = Math.random() < 0.65;
    const a = 0.05 + Math.random() * 0.12;
    const lum = dark ? 9 + Math.random() * 8 : 32 + Math.random() * 15;
    g.strokeStyle = `hsla(190, 8%, ${lum}%, ${a})`;
    rg.strokeStyle = dark ? `rgba(60,60,60,${a})` : `rgba(200,200,200,${a})`;
    const lw = 0.5 + Math.random() * 1.6;
    g.lineWidth = lw;
    rg.lineWidth = lw;
    g.beginPath();
    rg.beginPath();
    for (let x = 0; x <= 512; x += 8) {
      const yy = y + amp * Math.sin((x / per) * Math.PI * 2 + ph);
      if (x === 0) {
        g.moveTo(x, yy);
        rg.moveTo(x, yy);
      } else {
        g.lineTo(x, yy);
        rg.lineTo(x, yy);
      }
    }
    g.stroke();
    rg.stroke();
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(6, 3);
  const rough = new THREE.CanvasTexture(r);
  rough.wrapS = rough.wrapT = THREE.RepeatWrapping;
  rough.repeat.set(6, 3);
  return { map, rough };
}

/** 512×256 dark anodised/knurled driver basket: fine vertical ridges with
 *  machining noise — colour, roughness and bump maps from the same strokes */
function driverBodyTextures(): {
  map: THREE.CanvasTexture;
  rough: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const W = 1024;
  const H = 256;
  const mk = (fill: string) => {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d")!;
    g.fillStyle = fill;
    g.fillRect(0, 0, W, H);
    return { c, g };
  };
  const col = mk("#2b2b30");
  const rgh = mk("#b0b0b0");
  const bmp = mk("#808080");
  // vertical ridges every ~3px with random depth
  for (let x = 0; x < W; x += 3) {
    const d = 0.25 + Math.random() * 0.5;
    col.g.fillStyle = `rgba(0,0,0,${0.35 * d})`;
    col.g.fillRect(x, 0, 1, H);
    col.g.fillStyle = `rgba(255,255,255,${0.08 * d})`;
    col.g.fillRect(x + 1, 0, 1, H);
    bmp.g.fillStyle = `rgba(0,0,0,${0.5 * d})`;
    bmp.g.fillRect(x, 0, 1, H);
    bmp.g.fillStyle = `rgba(255,255,255,${0.4 * d})`;
    bmp.g.fillRect(x + 1, 0, 1, H);
    rgh.g.fillStyle = `rgba(255,255,255,${0.2 * d})`;
    rgh.g.fillRect(x, 0, 1, H);
  }
  // specks, scuffs and a couple of horizontal machining bands
  for (let i = 0; i < 2600; i++) {
    const x = Math.random() * W;
    const y = Math.random() * H;
    const a = 0.03 + Math.random() * 0.12;
    const light = Math.random() < 0.4;
    col.g.fillStyle = light ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
    col.g.fillRect(x, y, 1 + Math.random() * 2, 1);
    rgh.g.fillStyle = light ? `rgba(60,60,60,${a})` : `rgba(255,255,255,${a})`;
    rgh.g.fillRect(x, y, 1 + Math.random() * 2, 1);
  }
  for (const y of [0.18, 0.5, 0.82]) {
    const yy = y * H;
    col.g.fillStyle = "rgba(0,0,0,0.35)";
    col.g.fillRect(0, yy, W, 2);
    col.g.fillStyle = "rgba(255,255,255,0.08)";
    col.g.fillRect(0, yy + 2, W, 1);
    bmp.g.fillStyle = "rgba(0,0,0,0.8)";
    bmp.g.fillRect(0, yy, W, 2);
    rgh.g.fillStyle = "rgba(40,40,40,0.5)";
    rgh.g.fillRect(0, yy, W, 3);
  }
  const tex = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  };
  return { map: tex(col.c, true), rough: tex(rgh.c, false), bump: tex(bmp.c, false) };
}

/** 512² paper/fibre speaker cone: radial ridges plus pulp noise, as colour
 *  and bump maps — the cone's UVs run around (u) and down (v) so ridges are
 *  vertical stripes in texture space */
function coneTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const W = 1024;
  const H = 128;
  const mk = (fill: string) => {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d")!;
    g.fillStyle = fill;
    g.fillRect(0, 0, W, H);
    return { c, g };
  };
  const col = mk("#1f1f22");
  const bmp = mk("#808080");
  for (let x = 0; x < W; x += 2) {
    const d = Math.random();
    col.g.fillStyle = d < 0.5 ? `rgba(0,0,0,${0.25 * d})` : `rgba(255,255,255,${0.06 * d})`;
    col.g.fillRect(x, 0, 1, H);
    bmp.g.fillStyle = d < 0.5 ? `rgba(0,0,0,${0.6 * d})` : `rgba(255,255,255,${0.6 * d})`;
    bmp.g.fillRect(x, 0, 1, H);
  }
  for (let i = 0; i < 6000; i++) {
    const a = 0.04 + Math.random() * 0.1;
    col.g.fillStyle = Math.random() < 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
    col.g.fillRect(Math.random() * W, Math.random() * H, 1, 1);
  }
  const tex = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };
  return { map: tex(col.c, true), bump: tex(bmp.c, false) };
}

export function createDemoScene(container: HTMLElement, opts: DemoSceneOptions): DemoScene {
  const { sandCanvas, getLevel, onPlateClick, onExciterDrag } = opts;
  const hero = opts.variant === "hero";

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: hero });
  if (hero) renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const bg = new THREE.Color(THEME_BG.dark);
  scene.background = hero ? null : bg;
  if (!hero) scene.fog = new THREE.Fog(bg, 1.6, 4.5);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.3;

  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 20);
  if (hero) camera.position.set(0.38, 1.22, 0.46);
  else camera.position.set(0.25, 1.45, 0.38);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.target.set(0, PLATE_Y, 0);
  controls.minDistance = 0.2;
  controls.maxDistance = 2.5;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.enablePan = false;
  if (hero) controls.enableZoom = false;

  // ---------- lights ----------
  const keyTarget = new THREE.Object3D();
  keyTarget.position.set(0, PLATE_Y, 0);
  scene.add(keyTarget);
  if (hero) {
    // hero: flat, even studio light — no spotlight pool, just a soft
    // shadow-casting directional to ground the objects on the page
    scene.environmentIntensity = 0.7;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3a44, 0.9));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(0.6, 2.0, 0.8);
    sun.target = keyTarget;
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = sun.shadow.camera.bottom = -0.5;
    sun.shadow.camera.right = sun.shadow.camera.top = 0.5;
    sun.shadow.camera.near = 0.5;
    sun.shadow.camera.far = 4;
    sun.shadow.bias = -0.0005;
    scene.add(sun);
  } else {
    scene.add(new THREE.HemisphereLight(0xffffff, 0x1a1a22, 0.12));
    // one tight cool key pooled on the plate, like a laboratory inspection lamp
    const key = new THREE.SpotLight(0xe9f5ff, 22, 6, Math.PI / 11, 0.7, 1.8);
    key.position.set(0.35, 2.1, 0.55);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0005;
    key.target = keyTarget;
    scene.add(key);
    const fill = new THREE.DirectionalLight(0x8fc3d2, 0.16);
    fill.position.set(-1.5, 1.2, -0.8);
    scene.add(fill);
    // restrained signal-red rim from behind to pick out the plate edge
    const rim = new THREE.SpotLight(0xd95536, 1.4, 5, Math.PI / 10, 0.8, 1.8);
    rim.position.set(-0.9, 1.4, -1.1);
    rim.target = keyTarget;
    scene.add(rim);
  }

  // ---------- floor / wall / table (full variant) ----------
  const floorMat = hero
    ? null
    : new THREE.MeshStandardMaterial({
        color: THEME_FLOOR.dark,
        roughness: 0.95,
        metalness: 0,
      });
  const wallMat = hero
    ? null
    : new THREE.MeshStandardMaterial({
        color: THEME_WALL.dark,
        roughness: 1,
        metalness: 0,
      });
  let benchTex: { map: THREE.CanvasTexture; rough: THREE.CanvasTexture } | null = null;
  if (hero) {
    // invisible catcher so the driver/plate still grounds itself with a shadow
    const catcher = new THREE.Mesh(
      new THREE.PlaneGeometry(1.2, 1.2),
      new THREE.ShadowMaterial({ opacity: 0.35 }),
    );
    catcher.rotation.x = -Math.PI / 2;
    catcher.position.y = TABLE_TOP_Y;
    catcher.receiveShadow = true;
    scene.add(catcher);
  } else {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), floorMat!);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const wall = new THREE.Mesh(new THREE.PlaneGeometry(8, 4), wallMat!);
    wall.position.set(0, 2, -2.2);
    wall.receiveShadow = true;
    scene.add(wall);

    benchTex = benchTextures();
    const bench = new THREE.MeshStandardMaterial({
      map: benchTex.map,
      roughnessMap: benchTex.rough,
      color: 0xffffff,
      roughness: 0.48,
      metalness: 0.55,
    });
    const top = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.04, 2.7), bench);
    top.position.y = TABLE_TOP_Y - 0.02;
    top.castShadow = top.receiveShadow = true;
    scene.add(top);
    const legGeo = new THREE.BoxGeometry(0.05, TABLE_TOP_Y - 0.04, 0.05);
    const legPositions: [number, number][] = [
      [-1.95, -1.2],
      [1.95, -1.2],
      [-1.95, 1.2],
      [1.95, 1.2],
    ];
    for (const [lx, lz] of legPositions) {
      const leg = new THREE.Mesh(legGeo, bench);
      leg.position.set(lx, (TABLE_TOP_Y - 0.04) / 2, lz);
      leg.castShadow = leg.receiveShadow = true;
      scene.add(leg);
    }
  }

  // ---------- driver group (body + rod + tip + cone) ----------
  const driverGroup = new THREE.Group();
  const bodyTex = driverBodyTextures();
  const darkMatte = new THREE.MeshStandardMaterial({
    color: 0x2a2a2e,
    map: bodyTex.map,
    roughnessMap: bodyTex.rough,
    bumpMap: bodyTex.bump,
    bumpScale: 0.0012,
    roughness: 0.75,
    metalness: 0.55,
  });
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(DRIVER_R, DRIVER_R * 1.05, DRIVER_BODY_H, 96),
    darkMatte,
  );
  body.position.y = DRIVER_BODY_H / 2;
  body.castShadow = body.receiveShadow = true;
  driverGroup.add(body);
  // rubber surround ring on top of the basket
  const surround = new THREE.Mesh(
    new THREE.TorusGeometry(0.06, 0.006, 16, 48),
    new THREE.MeshStandardMaterial({ color: 0x0d0d0f, roughness: 0.9, metalness: 0 }),
  );
  surround.rotation.x = Math.PI / 2;
  surround.position.y = DRIVER_BODY_H;
  surround.castShadow = true;
  driverGroup.add(surround);
  // moving assembly: cone + dust cap + rod + tip vibrate with energy
  const coneGroup = new THREE.Group();
  driverGroup.add(coneGroup);
  const coneTex = coneTextures();
  const cone = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.058, 0.014, 96, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0x1a1a1c,
      map: coneTex.map,
      bumpMap: coneTex.bump,
      bumpScale: 0.0006,
      roughness: 0.9,
      metalness: 0,
      side: THREE.DoubleSide,
    }),
  );
  cone.position.y = DRIVER_BODY_H - 0.004;
  cone.castShadow = true;
  coneGroup.add(cone);
  const steel = new THREE.MeshStandardMaterial({
    color: 0xb9bcc2,
    roughness: 0.3,
    metalness: 0.95,
  });
  const dustCap = new THREE.Mesh(new THREE.SphereGeometry(0.012, 24, 16), steel);
  dustCap.position.y = DRIVER_BODY_H + 0.002;
  dustCap.castShadow = true;
  coneGroup.add(dustCap);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, ROD_LEN, 16), steel);
  rod.position.y = DRIVER_BODY_H + ROD_LEN / 2;
  rod.castShadow = true;
  coneGroup.add(rod);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.008, 24, 16), steel);
  tip.position.y = DRIVER_BODY_H + ROD_LEN;
  tip.castShadow = true;
  coneGroup.add(tip);
  // drag affordance: a faint white x-ray silhouette of the driver, drawn on
  // top of everything (no depth test) so it shows through the plate. A
  // fresnel term lights the edges of its real shape, and a bright band flows
  // up the body; visible on hover, brighter while dragging
  const auraMat = new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 } },
    vertexShader: `
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying float vY;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        vY = position.y;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying float vY;
      void main() {
        float fres = pow(1.0 - abs(dot(normalize(vNormalW), normalize(vViewDir))), 2.5);
        float band = pow(0.5 + 0.5 * sin(vY * 90.0 - uTime * 3.0), 8.0);
        float a = uOpacity * (fres * 0.9 + 0.08 + 0.35 * band * fres);
        gl_FragColor = vec4(vec3(1.0), a);
      }`,
  });
  // the silhouette reuses the driver's own geometry, so it is its exact shape
  const auraParts: THREE.Mesh[] = [body, surround, cone].map((m) => {
    const ghost = new THREE.Mesh(m.geometry, auraMat);
    ghost.position.copy(m.position);
    ghost.rotation.copy(m.rotation);
    ghost.renderOrder = 10;
    driverGroup.add(ghost);
    return ghost;
  });
  let hoverDriver = false;
  driverGroup.position.y = TABLE_TOP_Y;
  scene.add(driverGroup);

  // ---------- plate + sand decal ----------
  const rough = brushedRoughness();
  const plateMats = {
    aluminium: new THREE.MeshStandardMaterial({
      color: 0x141416,
      metalness: 0.85,
      roughness: 0.42,
      roughnessMap: rough,
      envMapIntensity: 1,
    }),
    steel: new THREE.MeshStandardMaterial({
      color: 0x0e0e11,
      metalness: 0.95,
      roughness: 0.28,
      roughnessMap: rough,
      envMapIntensity: 1,
    }),
    brass: new THREE.MeshStandardMaterial({
      color: 0x1c1710,
      metalness: 0.9,
      roughness: 0.46,
      roughnessMap: rough,
      envMapIntensity: 1,
    }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x0b0b0d,
      metalness: 0,
      roughness: 0.05,
      transmission: 0.35,
      thickness: 0.004,
      ior: 1.5,
      transparent: true,
      envMapIntensity: 1.2,
    }),
  };
  let plateMat: THREE.Material = plateMats.aluminium;
  const plateGroup = new THREE.Group();
  scene.add(plateGroup);
  let plateMesh: THREE.Mesh | null = null;
  let sandMesh: THREE.Mesh | null = null;
  let halfSize = 0.15;

  // the engine canvas is painted with drawImage from a WebGL canvas each
  // frame and can be resized by the engine; canvas elements that change size
  // break Chrome's GPU texture-upload path, so blit it into a fixed-size
  // private canvas that only we draw to
  const TEX_SIZE = 1024;
  const texCanvas = document.createElement("canvas");
  texCanvas.width = TEX_SIZE;
  texCanvas.height = TEX_SIZE;
  const texCtx = texCanvas.getContext("2d")!;
  const sandTex = new THREE.CanvasTexture(texCanvas);
  sandTex.colorSpace = THREE.SRGBColorSpace;
  sandTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  sandTex.minFilter = THREE.LinearMipmapLinearFilter;
  sandTex.magFilter = THREE.LinearFilter;
  const syncSandTexture = () => {
    if (sandCanvas.width === 0 || sandCanvas.height === 0) return;
    texCtx.globalCompositeOperation = "copy";
    texCtx.drawImage(sandCanvas, 0, 0, TEX_SIZE, TEX_SIZE);
    sandTex.needsUpdate = true;
  };
  const sandMat = new THREE.MeshStandardMaterial({
    map: sandTex,
    transparent: true,
    alphaTest: 0.02,
    depthWrite: false,
    roughness: 0.9,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const sandGeo = new THREE.PlaneGeometry(1, 1);

  const disposePlate = () => {
    if (plateMesh) {
      plateGroup.remove(plateMesh);
      plateMesh.geometry.dispose();
      plateMesh = null;
    }
    if (sandMesh) {
      plateGroup.remove(sandMesh);
      sandMesh = null; // geometry + material shared, kept
    }
  };

  let shape: PlateShapeName = "square";
  let sizeM = 0.3;
  const rebuild = () => {
    disposePlate();
    halfSize = sizeM / 2;
    if (shape === "circle") {
      plateMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(halfSize, halfSize, PLATE_THICKNESS, 96),
        plateMat,
      );
    } else {
      const s = shape === "diamond" ? sizeM * DIAMOND_SCALE : sizeM;
      plateMesh = new THREE.Mesh(new THREE.BoxGeometry(s, PLATE_THICKNESS, s), plateMat);
      if (shape === "diamond") plateMesh.rotation.y = Math.PI / 4;
    }
    plateMesh.castShadow = plateMesh.receiveShadow = true;
    plateGroup.add(plateMesh);
    sandMesh = new THREE.Mesh(sandGeo, sandMat);
    sandMesh.scale.set(sizeM, sizeM, 1);
    sandMesh.rotation.x = -Math.PI / 2;
    sandMesh.position.y = PLATE_THICKNESS / 2 + SAND_GAP;
    plateGroup.add(sandMesh);
    plateGroup.position.y = PLATE_Y;
    controls.target.y = PLATE_Y;
    clampDriver();
  };
  // ---------- exciter normalisation ----------
  // engine plate coords: +x right, +y canvas up; canvas top maps to world -z
  // (plane local +y → world -z after the -π/2 X rotation)
  const toExciter = (wx: number, wz: number): [number, number] => {
    let x = wx / halfSize;
    let y = -wz / halfSize;
    if (shape === "circle" || shape === "diamond") {
      const r = Math.hypot(x, y);
      if (r > 0.85) {
        x *= 0.85 / r;
        y *= 0.85 / r;
      }
    } else {
      x = Math.max(-0.85, Math.min(0.85, x));
      y = Math.max(-0.85, Math.min(0.85, y));
    }
    return [x, y];
  };

  function clampDriver() {
    const [x, y] = toExciter(driverGroup.position.x, driverGroup.position.z);
    driverGroup.position.x = x * halfSize;
    driverGroup.position.z = -y * halfSize;
  }

  const applyExciter = (x: number, y: number) => {
    driverGroup.position.x = x * halfSize;
    driverGroup.position.z = -y * halfSize;
  };

  rebuild();
  let plateBaseY = plateGroup.position.y;

  // ---------- interaction ----------
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -plateBaseY);
  const hit = new THREE.Vector3();
  let dragging = false;
  let downAt: [number, number] | null = null;
  let lastSent: [number, number] = [Infinity, Infinity];

  const pickNdc = (e: PointerEvent) => {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  };
  const pickTargets = () => {
    ray.setFromCamera(ndc, camera);
    // the hero embed is look-only for the driver: no drag, no hover outline
    const driverHits = hero
      ? []
      : ray.intersectObjects(
          driverGroup.children.filter((o) => !(auraParts as THREE.Object3D[]).includes(o)),
          false,
        );
    const plateHits = plateMesh ? ray.intersectObject(plateMesh, false) : [];
    return { driverHits, plateHits };
  };

  const onDown = (e: PointerEvent) => {
    pickNdc(e);
    const { driverHits, plateHits } = pickTargets();
    if (driverHits.length > 0) {
      dragging = true;
      controls.enabled = false;
      renderer.domElement.setPointerCapture(e.pointerId);
      dragPlane.constant = -plateBaseY;
    } else if (plateHits.length > 0) {
      downAt = [e.clientX, e.clientY];
    }
  };
  const onMove = (e: PointerEvent) => {
    pickNdc(e);
    if (dragging) {
      ray.setFromCamera(ndc, camera);
      if (ray.ray.intersectPlane(dragPlane, hit)) {
        const [x, y] = toExciter(hit.x, hit.z);
        applyExciter(x, y);
        if (Math.abs(x - lastSent[0]) > 0.01 || Math.abs(y - lastSent[1]) > 0.01) {
          lastSent = [x, y];
          onExciterDrag(x, y);
        }
      }
      return;
    }
    const { driverHits, plateHits } = pickTargets();
    hoverDriver = driverHits.length > 0;
    renderer.domElement.style.cursor = hoverDriver ? "grab" : plateHits.length > 0 ? "pointer" : "";
  };
  const onUp = (e: PointerEvent) => {
    if (dragging) {
      dragging = false;
      controls.enabled = true;
      if (renderer.domElement.hasPointerCapture(e.pointerId)) {
        renderer.domElement.releasePointerCapture(e.pointerId);
      }
      return;
    }
    if (downAt) {
      const dx = e.clientX - downAt[0];
      const dy = e.clientY - downAt[1];
      if (dx * dx + dy * dy < 25) {
        pickNdc(e);
        if (pickTargets().plateHits.length > 0) onPlateClick();
      }
      downAt = null;
    }
  };
  renderer.domElement.addEventListener("pointerdown", onDown);
  renderer.domElement.addEventListener("pointermove", onMove);
  renderer.domElement.addEventListener("pointerup", onUp);

  // ---------- resize ----------
  const resize = () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (w === 0 || h === 0) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    // narrow screens crop a square plate at the desktop distance. Pull back
    // along the current view direction so the whole instrument stays visible.
    const baseDistance = hero ? 0.78 : 0.86;
    const fit = Math.min(1, camera.aspect / 0.75);
    const distance = baseDistance / fit;
    const direction = camera.position.clone().sub(controls.target).normalize();
    camera.position.copy(controls.target).addScaledVector(direction, distance);
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  // ---------- frame loop ----------
  let raf = 0;
  let energy = 0;
  let tremor = 0;
  let idleMotion = true;
  const clock = new THREE.Clock();
  const tick = () => {
    const t = clock.getElapsedTime();
    const lv = getLevel();
    energy += (lv.energy - energy) * 0.25;
    // orb mode keeps a whisper of tremor so the plate shivers with the sand
    tremor += ((idleMotion ? Math.max(lv.tremor, 0.08) : lv.tremor) - tremor) * 0.25;
    plateGroup.position.y =
      plateBaseY + energy * 0.0015 * Math.sin(t * 180) + tremor * 0.001 * Math.sin(t * 97);
    plateGroup.rotation.x = tremor * 0.004 * Math.sin(t * 83);
    plateGroup.rotation.z = tremor * 0.004 * Math.sin(t * 71);
    coneGroup.position.y = energy * 0.003 * Math.sin(t * 180);
    const auraTarget = dragging ? 0.9 : hoverDriver ? 0.65 : 0;
    auraMat.uniforms.uOpacity!.value += (auraTarget - auraMat.uniforms.uOpacity!.value) * 0.15;
    auraMat.uniforms.uTime!.value = t;
    syncSandTexture();
    controls.update();
    renderer.render(scene, camera);
  };
  const loop = () => {
    if (document.hidden) {
      raf = 0;
      return;
    }
    tick();
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  const onVis = () => {
    if (!document.hidden && raf === 0) raf = requestAnimationFrame(loop);
  };
  document.addEventListener("visibilitychange", onVis);

  return {
    setShape(s, sizeCm) {
      shape = s;
      sizeM = Math.max(0.05, sizeCm / 100);
      rebuild();
      plateBaseY = plateGroup.position.y;
      dragPlane.constant = -plateBaseY;
    },
    setExciter(x, y) {
      applyExciter(x, y);
    },
    setTheme(theme) {
      if (hero) return;
      bg.setHex(THEME_BG[theme]);
      (scene.fog as THREE.Fog).color.copy(bg);
      wallMat!.color.setHex(THEME_WALL[theme]);
      floorMat!.color.setHex(THEME_FLOOR[theme]);
    },
    setIdleMotion(on) {
      idleMotion = on;
    },
    setMaterial(kind) {
      plateMat = plateMats[kind];
      if (plateMesh) plateMesh.material = plateMat;
    },
    dispose() {
      cancelAnimationFrame(raf);
      raf = -1;
      document.removeEventListener("visibilitychange", onVis);
      ro.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointermove", onMove);
      renderer.domElement.removeEventListener("pointerup", onUp);
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          const m = o.material;
          for (const mm of Array.isArray(m) ? m : [m]) mm.dispose();
        }
      });
      rough.dispose();
      for (const t of [bodyTex.map, bodyTex.rough, bodyTex.bump, coneTex.map, coneTex.bump]) {
        t.dispose();
      }
      benchTex?.map.dispose();
      benchTex?.rough.dispose();
      for (const m of Object.values(plateMats)) m.dispose();
      sandTex.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

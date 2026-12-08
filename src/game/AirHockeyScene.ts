import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  AiDifficulty,
  CameraAngle,
  GameMode,
  GraphicsQuality,
  HockeyCustomization,
  HockeySettings,
  MalletStyleId,
  MatchLiveHud,
} from '../types/hockey';
import { ARENA_BACKDROPS, TABLE_THEMES } from '../data/hockeyThemes';
import {
  CORNER_RADIUS,
  GOAL_DEPTH,
  GOAL_HALF_Z,
  MALLET_RADIUS,
  PUCK_HEIGHT,
  PUCK_RADIUS,
  PhysicsState,
  TABLE_HALF_X,
  TABLE_HALF_Z,
  clampMalletPosition,
  createInitialPhysicsState,
  stepHockeyPhysics,
} from './physics';
import { AiControllerState, computeAiMalletTarget, createAiState } from './ai';
import { AirHockeyAudio } from './AirHockeyAudio';

export interface SceneCallbacks {
  onHudUpdate: (hud: MatchLiveHud) => void;
  onGoal: (scorer: 1 | 2, scoreP1: number, scoreP2: number) => void;
  onMatchFinish: (winner: 1 | 2 | 'draw', scoreP1: number, scoreP2: number) => void;
  onOnlineInput?: (x: number, z: number) => void;
  onContextLost?: () => void;
}

interface SparkParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _hitPoint = new THREE.Vector3();
const _tablePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.05);
const _camGoalPos = new THREE.Vector3();
const _camLook = new THREE.Vector3();

function createRoundedRectShape(halfW: number, halfH: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-halfW + r, -halfH);
  s.lineTo(halfW - r, -halfH);
  s.absarc(halfW - r, -halfH + r, r, -Math.PI / 2, 0, false);
  s.lineTo(halfW, halfH - r);
  s.absarc(halfW - r, halfH - r, r, 0, Math.PI / 2, false);
  s.lineTo(-halfW + r, halfH);
  s.absarc(-halfW + r, halfH - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-halfW, -halfH + r);
  s.absarc(-halfW + r, -halfH + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

function createHalfRailShape(sideSign: 1 | -1): THREE.Shape {
  // Creates top (sideSign = +1) or bottom (sideSign = -1) U-shaped rail leaving goal opening clear!
  const outerX = TABLE_HALF_X + 0.58;
  const outerZ = TABLE_HALF_Z + 0.58;
  const outerR = CORNER_RADIUS + 0.58;

  const inX = TABLE_HALF_X;
  const inZ = TABLE_HALF_Z;
  const inR = CORNER_RADIUS;
  const gz = GOAL_HALF_Z;

  const s = new THREE.Shape();
  if (sideSign > 0) {
    // Bottom in 2D shape => +Z in 3D when rotated -PI/2 around X
    s.moveTo(-outerX, gz);
    s.lineTo(-inX, gz);
    s.lineTo(-inX, inZ - inR);
    s.absarc(-inX + inR, inZ - inR, inR, Math.PI, Math.PI / 2, true);
    s.lineTo(inX - inR, inZ);
    s.absarc(inX - inR, inZ - inR, inR, Math.PI / 2, 0, true);
    s.lineTo(inX, gz);
    s.lineTo(outerX, gz);
    s.lineTo(outerX, outerZ - outerR);
    s.absarc(outerX - outerR, outerZ - outerR, outerR, 0, Math.PI / 2, false);
    s.lineTo(-outerX + outerR, outerZ);
    s.absarc(-outerX + outerR, outerZ - outerR, outerR, Math.PI / 2, Math.PI, false);
    s.closePath();
  } else {
    s.moveTo(-outerX, -gz);
    s.lineTo(-outerX, -outerZ + outerR);
    s.absarc(-outerX + outerR, -outerZ + outerR, outerR, Math.PI, Math.PI * 1.5, false);
    s.lineTo(outerX - outerR, -outerZ);
    s.absarc(outerX - outerR, -outerZ + outerR, outerR, -Math.PI / 2, 0, false);
    s.lineTo(outerX, -gz);
    s.lineTo(inX, -gz);
    s.lineTo(inX, -inZ + inR);
    s.absarc(inX - inR, -inZ + inR, inR, 0, -Math.PI / 2, true);
    s.lineTo(-inX + inR, -inZ);
    s.absarc(-inX + inR, -inZ + inR, inR, -Math.PI / 2, -Math.PI, true);
    s.closePath();
  }
  return s;
}

function buildRinkTexture(themeId: HockeyCustomization['tableTheme']): THREE.CanvasTexture {
  const theme = TABLE_THEMES.find((t) => t.id === themeId) ?? TABLE_THEMES[0];
  const w = 2048;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Glossy dark electric blue radial gradient
  const grad = ctx.createRadialGradient(w / 2, h / 2, 90, w / 2, h / 2, w * 0.56);
  grad.addColorStop(0, theme.surfaceCenter);
  grad.addColorStop(1, theme.surfaceEdge);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle futuristic grid lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.lineWidth = 2;
  const step = 64;
  for (let x = 0; x <= w; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y <= h; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Micro air-jet holes pattern
  ctx.fillStyle = 'rgba(186, 230, 253, 0.09)';
  for (let x = 36; x < w; x += 36) {
    for (let y = 36; y < h; y += 36) {
      ctx.beginPath();
      ctx.arc(x, y, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Side accent lines
  ctx.strokeStyle = theme.railNeon;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 8;
  ctx.strokeRect(24, 24, w - 48, h - 48);
  ctx.globalAlpha = 1.0;

  // Center glowing divider line
  ctx.save();
  ctx.shadowColor = theme.lineColor;
  ctx.shadowBlur = 18;
  ctx.strokeStyle = theme.lineColor;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(w / 2, 26);
  ctx.lineTo(w / 2, h - 26);
  ctx.stroke();

  // Center Face-off Circle & Inner Ring
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 168, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = theme.railNeon;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 128, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = theme.lineColor;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Left Goal Crease (Cyan)
  ctx.save();
  ctx.shadowColor = '#00f0ff';
  ctx.shadowBlur = 22;
  ctx.strokeStyle = '#00f0ff';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(0, h / 2, 210, -Math.PI / 2, Math.PI / 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(0, 240, 255, 0.1)';
  ctx.fill();
  ctx.restore();

  // Right Goal Crease (Magenta)
  ctx.save();
  ctx.shadowColor = '#ff2bd6';
  ctx.shadowBlur = 22;
  ctx.strokeStyle = '#ff2bd6';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(w, h / 2, 210, Math.PI / 2, Math.PI * 1.5);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 43, 214, 0.1)';
  ctx.fill();
  ctx.restore();

  // Face-off side dots
  const dots: Array<[number, number, string]> = [
    [w * 0.25, h * 0.28, '#00f0ff'],
    [w * 0.25, h * 0.72, '#00f0ff'],
    [w * 0.75, h * 0.28, '#ff2bd6'],
    [w * 0.75, h * 0.72, '#ff2bd6'],
  ];
  for (const [dx, dy, col] of dots) {
    ctx.strokeStyle = col;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(dx, dy, 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(dx, dy, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 12, 64, 64, 62);
  g.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
  g.addColorStop(0.65, 'rgba(0, 0, 0, 0.22)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

export class AirHockeyScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private isMobileDevice: boolean;
  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;

  private audio: AirHockeyAudio;
  private callbacks: SceneCallbacks;
  private settings: HockeySettings;
  private customization: HockeyCustomization;
  private lastHudSignature = '';

  // Scene Elements
  private surfaceMat!: THREE.MeshPhysicalMaterial;
  private surfaceTex: THREE.CanvasTexture | null = null;
  private frameMat!: THREE.MeshStandardMaterial;
  private railNeonMat!: THREE.MeshStandardMaterial;
  private arenaRingMat!: THREE.MeshStandardMaterial;
  private floorGrid!: THREE.GridHelper;
  private leftGoalNeonMat!: THREE.MeshStandardMaterial;
  private rightGoalNeonMat!: THREE.MeshStandardMaterial;

  private puckGroup!: THREE.Group;
  private puckNeonMat!: THREE.MeshStandardMaterial;
  private puckLight: THREE.PointLight | null = null;
  private trailMeshes: THREE.Mesh[] = [];
  private trailHistory: Array<{ x: number; z: number; alpha: number }> = [];

  private mallet1Group!: THREE.Group;
  private mallet2Group!: THREE.Group;
  private mallet1Light: THREE.PointLight | null = null;
  private mallet2Light: THREE.PointLight | null = null;

  private keyLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private particles: SparkParticle[] = [];
  private shadowTex: THREE.CanvasTexture;

  // Gameplay State
  private isShowcase = true;
  private mode: GameMode = 'vs_ai';
  private aiDifficulty: AiDifficulty = 'medium';
  private onlineRole: 1 | 2 = 1;
  private isPaused = false;
  private countdownTimer = 0;
  private scoreP1 = 0;
  private scoreP2 = 0;
  private remainingSeconds: number | null = null;
  private matchWinner: 1 | 2 | 'draw' | null = null;
  private goalBanner: { scorer: 1 | 2; scoreP1: number; scoreP2: number } | null = null;
  private lastGoalScorer: 1 | 2 | 0 = 0;
  private cameraShake = 0;
  private goalFlashP1 = 0;
  private goalFlashP2 = 0;

  private physics: PhysicsState = createInitialPhysicsState(0);
  private aiMain: AiControllerState = createAiState();
  private aiShowcaseLeft: AiControllerState = createAiState();

  // Input State
  private activePointers = new Map<number, { player: 1 | 2; x: number; z: number }>();
  private p1Target = { x: -6.2, z: 0 };
  private p2Target = { x: 6.2, z: 0 };
  private keys = new Set<string>();
  private lastOnlineSendMs = 0;
  private uiSyncAccum = 0;

  // Online interpolation targets
  private onlinePuckTarget = { x: 0, z: 0, vx: 0, vz: 0 };
  private onlineM1Target = { x: -6.2, z: 0 };
  private onlineM2Target = { x: 6.2, z: 0 };

  constructor(
    container: HTMLElement,
    settings: HockeySettings,
    customization: HockeyCustomization,
    audio: AirHockeyAudio,
    callbacks: SceneCallbacks
  ) {
    this.container = container;
    this.settings = settings;
    this.customization = customization;
    this.audio = audio;
    this.callbacks = callbacks;

    this.isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.isMobileDevice =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches ||
        Math.min(window.innerWidth, window.innerHeight) < 768);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && settings.graphicsQuality !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && settings.graphicsQuality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.style.userSelect = 'none';

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.applyQualityPixelRatio();
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(44, w / Math.max(1, h), 0.5, 180);
    this.computeFramedCameraPose(settings.cameraAngle, _camGoalPos, _camLook);
    this.camera.position.copy(_camGoalPos);
    this.camera.lookAt(_camLook);

    this.shadowTex = createContactShadowTexture();

    this.setupEnvironment();
    this.setupLights();
    this.buildArenaAndTable();
    this.buildPuck();
    this.rebuildMallets(customization.malletStyle);
    this.buildParticlePool();
    this.setupPostProcessing(w, h);
    this.applyCustomization(customization);
    this.applySettings(settings);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.attachEvents();
    this.startLoop();
  }

  private async setupEnvironment() {
    const { RoomEnvironment } = await import('three/examples/jsm/environments/RoomEnvironment.js');
    if (this.disposed) return;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
  }

  private setupPostProcessing(w: number, h: number) {
    if (this.isSoftwareGl || this.isMobileDevice) return;
    const composer = new EffectComposer(this.renderer);
    composer.addPass(new RenderPass(this.scene, this.camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.36, 0.38, 0.88);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    this.composer = composer;
    this.bloomPass = bloom;
  }

  private applyQualityPixelRatio() {
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      return;
    }
    const maxDpr =
      this.settings.graphicsQuality === 'low'
        ? 1
        : this.isMobileDevice || this.settings.graphicsQuality === 'medium'
          ? 1.5
          : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  }

  private setupLights() {
    this.hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x090f24, 0.72);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xf8fafc, 1.45);
    this.keyLight.position.set(2, 18, 7);
    this.keyLight.castShadow = !this.isSoftwareGl && this.settings.graphicsQuality !== 'low';
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 4;
    this.keyLight.shadow.camera.far = 36;
    this.keyLight.shadow.camera.left = -12;
    this.keyLight.shadow.camera.right = 12;
    this.keyLight.shadow.camera.top = 8;
    this.keyLight.shadow.camera.bottom = -8;
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);

    // Subtle Cyan & Magenta Goal Rim Lights
    const leftRim = new THREE.PointLight(0x00f0ff, 2.2, 16, 1.6);
    leftRim.position.set(-10.2, 2.2, 0);
    this.scene.add(leftRim);

    const rightRim = new THREE.PointLight(0xff2bd6, 2.2, 16, 1.6);
    rightRim.position.set(10.2, 2.2, 0);
    this.scene.add(rightRim);
  }

  private buildArenaAndTable() {
    const backdrop = ARENA_BACKDROPS[0];
    this.scene.background = new THREE.Color(backdrop.skyHex);
    this.scene.fog = new THREE.FogExp2(backdrop.skyHex, 0.022);

    // Arena Architectural Floor & Grid
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x050914,
      roughness: 0.35,
      metalness: 0.45,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.25;
    floor.receiveShadow = true;
    this.scene.add(floor);

    this.floorGrid = new THREE.GridHelper(90, 45, 0x1d4ed8, 0x0f172a);
    this.floorGrid.position.y = -2.23;
    this.scene.add(this.floorGrid);

    // Futuristic Floating Stadium Ring Trusses
    this.arenaRingMat = new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      emissive: 0x1d4ed8,
      emissiveIntensity: 1.1,
      roughness: 0.3,
    });
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(18, 0.09, 10, 64), this.arenaRingMat);
    ring1.rotation.x = Math.PI / 2;
    ring1.position.y = -2.18;
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(24, 0.08, 10, 64), this.arenaRingMat);
    ring2.rotation.x = Math.PI / 2;
    ring2.position.y = 4.6;
    this.scene.add(ring1, ring2);

    // Table Pedestal Base
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x0b1222, metalness: 0.8, roughness: 0.3 });
    const ped = new THREE.Mesh(new THREE.BoxGeometry(13.5, 2.0, 6.8), baseMat);
    ped.position.y = -1.25;
    this.scene.add(ped);

    // Table Playing Surface (Rounded Rect + Glossy Clearcoat Physical Material)
    const surfShape = createRoundedRectShape(TABLE_HALF_X, TABLE_HALF_Z, CORNER_RADIUS);
    const surfGeo = new THREE.ShapeGeometry(surfShape, 24);
    surfGeo.rotateX(-Math.PI / 2);

    // Map UVs neatly to [0..1] over [-TABLE_HALF_X..TABLE_HALF_X] and [-TABLE_HALF_Z..TABLE_HALF_Z]
    const posAttr = surfGeo.attributes.position;
    const uvs = new Float32Array(posAttr.count * 2);
    for (let i = 0; i < posAttr.count; i++) {
      const px = posAttr.getX(i);
      const pz = posAttr.getZ(i);
      uvs[i * 2] = (px + TABLE_HALF_X) / (TABLE_HALF_X * 2);
      uvs[i * 2 + 1] = 1 - (pz + TABLE_HALF_Z) / (TABLE_HALF_Z * 2);
    }
    surfGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));

    this.surfaceTex = buildRinkTexture(this.customization.tableTheme);
    this.surfaceTex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();

    this.surfaceMat = new THREE.MeshPhysicalMaterial({
      map: this.surfaceTex,
      roughness: 0.14,
      metalness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.25,
    });
    const surfaceMesh = new THREE.Mesh(surfGeo, this.surfaceMat);
    surfaceMesh.position.y = 0;
    surfaceMesh.receiveShadow = true;
    this.scene.add(surfaceMesh);

    // Sub-table under-deck solid backing
    const deckUnder = new THREE.Mesh(
      new THREE.BoxGeometry(TABLE_HALF_X * 2 + 0.6, 0.35, TABLE_HALF_Z * 2 + 0.6),
      baseMat
    );
    deckUnder.position.y = -0.2;
    this.scene.add(deckUnder);

    // Beveled Metallic Perimeter Rails (Upper + Lower halves leaving goals completely open)
    this.frameMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.85,
      roughness: 0.25,
    });
    this.railNeonMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.3,
      roughness: 0.2,
    });

    const railExtrudeOpts: THREE.ExtrudeGeometryOptions = {
      depth: 0.44,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.05,
      bevelSegments: 2,
      curveSegments: 20,
    };

    ([1, -1] as const).forEach((sign) => {
      const shape = createHalfRailShape(sign);
      const geo = new THREE.ExtrudeGeometry(shape, railExtrudeOpts);
      geo.rotateX(-Math.PI / 2);
      const rail = new THREE.Mesh(geo, this.frameMat);
      rail.position.y = -0.02;
      rail.castShadow = true;
      rail.receiveShadow = true;
      this.scene.add(rail);
    });

    // Glowing Inner Neon Strip along the straight side rails
    const sideStripGeo = new THREE.BoxGeometry((TABLE_HALF_X - CORNER_RADIUS) * 2, 0.08, 0.09);
    const topNeon = new THREE.Mesh(sideStripGeo, this.railNeonMat);
    topNeon.position.set(0, 0.48, -TABLE_HALF_Z - 0.14);
    const botNeon = new THREE.Mesh(sideStripGeo, this.railNeonMat);
    botNeon.position.set(0, 0.48, TABLE_HALF_Z + 0.14);
    this.scene.add(topNeon, botNeon);

    // Goal Pockets (Left Cyan, Right Magenta)
    this.leftGoalNeonMat = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00f0ff,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    this.rightGoalNeonMat = new THREE.MeshStandardMaterial({
      color: 0xff2bd6,
      emissive: 0xff2bd6,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });

    const buildGoalPocket = (side: -1 | 1, neonMat: THREE.MeshStandardMaterial) => {
      const g = new THREE.Group();
      const xEdge = side * TABLE_HALF_X;

      // Dark pocket floor
      const pocketFloor = new THREE.Mesh(
        new THREE.BoxGeometry(GOAL_DEPTH, 0.06, GOAL_HALF_Z * 2),
        baseMat
      );
      pocketFloor.position.set(xEdge + side * (GOAL_DEPTH * 0.5), -0.03, 0);
      g.add(pocketFloor);

      // Back wall + Side walls
      const backWall = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.54, GOAL_HALF_Z * 2 + 0.3),
        this.frameMat
      );
      backWall.position.set(xEdge + side * GOAL_DEPTH, 0.25, 0);
      g.add(backWall);

      [-1, 1].forEach((zSign) => {
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.14, 0.56, 12),
          neonMat
        );
        post.position.set(xEdge, 0.28, zSign * GOAL_HALF_Z);
        g.add(post);
      });

      // Overhead Neon Goal Arch Bar
      const arch = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.14, GOAL_HALF_Z * 2 + 0.28),
        neonMat
      );
      arch.position.set(xEdge + side * 0.12, 0.54, 0);
      g.add(arch);

      // Glowing Goal Line Sensor Strip flush with surface
      const lineStrip = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.02, GOAL_HALF_Z * 2 - 0.1),
        neonMat
      );
      lineStrip.position.set(xEdge, 0.015, 0);
      g.add(lineStrip);

      this.scene.add(g);
    };

    buildGoalPocket(-1, this.leftGoalNeonMat);
    buildGoalPocket(1, this.rightGoalNeonMat);
  }

  private buildPuck() {
    this.puckGroup = new THREE.Group();

    // Soft contact shadow
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(PUCK_RADIUS * 2.7, PUCK_RADIUS * 2.7),
      new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false, opacity: 0.7 })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.012;
    this.puckGroup.add(shadowPlane);

    // Metallic chrome core
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.92,
      roughness: 0.14,
    });
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(PUCK_RADIUS * 0.94, PUCK_RADIUS * 0.96, PUCK_HEIGHT, 28),
      chromeMat
    );
    core.position.y = PUCK_HEIGHT / 2 + 0.01;
    core.castShadow = true;
    this.puckGroup.add(core);

    // Dark recessed center cap
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(PUCK_RADIUS * 0.62, PUCK_RADIUS * 0.62, PUCK_HEIGHT + 0.02, 24),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.5, roughness: 0.35 })
    );
    cap.position.y = PUCK_HEIGHT / 2 + 0.012;
    this.puckGroup.add(cap);

    // Glowing Neon Perimeter Ring & Top Emblem Ring
    this.puckNeonMat = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00f0ff,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(PUCK_RADIUS * 0.92, 0.05, 10, 28),
      this.puckNeonMat
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = PUCK_HEIGHT * 0.85;
    this.puckGroup.add(rim);

    const innerGlow = new THREE.Mesh(
      new THREE.RingGeometry(PUCK_RADIUS * 0.25, PUCK_RADIUS * 0.42, 24),
      this.puckNeonMat
    );
    innerGlow.rotation.x = -Math.PI / 2;
    innerGlow.position.y = PUCK_HEIGHT + 0.025;
    this.puckGroup.add(innerGlow);

    this.puckLight = new THREE.PointLight(0x00f0ff, 1.3, 4.5, 1.8);
    this.puckLight.position.y = 0.45;
    this.puckGroup.add(this.puckLight);

    this.scene.add(this.puckGroup);

    // Speed Trail Pool
    const trailGeo = new THREE.RingGeometry(PUCK_RADIUS * 0.55, PUCK_RADIUS * 0.92, 20);
    trailGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(
        trailGeo,
        new THREE.MeshBasicMaterial({
          color: 0x00f0ff,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        })
      );
      m.position.y = 0.025;
      m.visible = false;
      this.scene.add(m);
      this.trailMeshes.push(m);
    }
  }

  private createSingleMallet(colorHex: number, style: MalletStyleId): THREE.Group {
    const g = new THREE.Group();

    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(MALLET_RADIUS * 2.55, MALLET_RADIUS * 2.55),
      new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false, opacity: 0.72 })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.01;
    g.add(shadow);

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e293b,
      metalness: 0.45,
      roughness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.4,
    });
    const neonMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 1.45,
      roughness: 0.2,
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.9,
      roughness: 0.15,
    });

    // Wide Weighted Base Disc
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(MALLET_RADIUS * 0.95, MALLET_RADIUS, 0.16, 32),
      glassMat
    );
    base.position.y = 0.09;
    base.castShadow = true;
    g.add(base);

    // Outer Luminous Neon Bumper Ring
    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(MALLET_RADIUS * 0.96, 0.055, 10, 32),
      neonMat
    );
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.y = 0.15;
    g.add(outerRing);

    if (style === 'cyber_ring') {
      const innerTorus = new THREE.Mesh(
        new THREE.TorusGeometry(MALLET_RADIUS * 0.56, 0.04, 10, 28),
        neonMat
      );
      innerTorus.rotation.x = Math.PI / 2;
      innerTorus.position.y = 0.2;
      g.add(innerTorus);
    } else if (style === 'blade_prism') {
      const prism = new THREE.Mesh(
        new THREE.CylinderGeometry(MALLET_RADIUS * 0.58, MALLET_RADIUS * 0.72, 0.14, 6),
        neonMat
      );
      prism.position.y = 0.21;
      g.add(prism);
    }

    // Ergonomic Lathe Knob Handle
    const lathePts = [
      new THREE.Vector2(0.01, 0.16),
      new THREE.Vector2(0.28, 0.16),
      new THREE.Vector2(0.16, 0.28),
      new THREE.Vector2(0.26, 0.44),
      new THREE.Vector2(0.18, 0.52),
      new THREE.Vector2(0.0, 0.54),
    ];
    const knob = new THREE.Mesh(new THREE.LatheGeometry(lathePts, 24), chromeMat);
    knob.castShadow = true;
    g.add(knob);

    // Glowing Cap on Handle Top
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 20), neonMat);
    cap.position.y = 0.53;
    g.add(cap);

    // Subtle Additive Contact Halo so thumb placement never hides mallet boundary on mobile
    const touchHalo = new THREE.Mesh(
      new THREE.RingGeometry(MALLET_RADIUS * 1.05, MALLET_RADIUS * 1.24, 32),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    touchHalo.rotation.x = -Math.PI / 2;
    touchHalo.position.y = 0.018;
    g.add(touchHalo);

    return g;
  }

  private rebuildMallets(style: MalletStyleId) {
    if (this.mallet1Group) this.scene.remove(this.mallet1Group);
    if (this.mallet2Group) this.scene.remove(this.mallet2Group);

    this.mallet1Group = this.createSingleMallet(0x00f0ff, style);
    this.mallet1Light = new THREE.PointLight(0x00f0ff, 1.4, 5.0, 1.8);
    this.mallet1Light.position.y = 0.65;
    this.mallet1Group.add(this.mallet1Light);
    this.scene.add(this.mallet1Group);

    this.mallet2Group = this.createSingleMallet(0xff2bd6, style);
    this.mallet2Light = new THREE.PointLight(0xff2bd6, 1.4, 5.0, 1.8);
    this.mallet2Light.position.y = 0.65;
    this.mallet2Group.add(this.mallet2Light);
    this.scene.add(this.mallet2Group);
  }

  private buildParticlePool() {
    const geo = new THREE.OctahedronGeometry(0.085, 0);
    for (let i = 0; i < 72; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 1 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particles.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.4 });
    }
  }

  private spawnBurst(x: number, z: number, colorHex: number, count: number, speedScale: number) {
    if (this.settings.graphicsQuality === 'low' && count > 10) count = 8;
    let spawned = 0;
    for (const p of this.particles) {
      if (p.life > 0) continue;
      const angle = Math.random() * Math.PI * 2;
      const spd = (2.5 + Math.random() * 6.5) * speedScale;
      p.vx = Math.cos(angle) * spd;
      p.vy = 1.6 + Math.random() * 4.5 * speedScale;
      p.vz = Math.sin(angle) * spd;
      p.maxLife = 0.28 + Math.random() * 0.28;
      p.life = p.maxLife;
      p.mesh.position.set(x, 0.2, z);
      (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
      p.mesh.visible = true;
      spawned++;
      if (spawned >= count) break;
    }
  }

  // Public Configuration APIs
  public applySettings(next: HockeySettings) {
    this.settings = next;
    this.applyQualityPixelRatio();
    const shadowOn = !this.isSoftwareGl && next.graphicsQuality !== 'low';
    this.renderer.shadowMap.enabled = shadowOn;
    this.keyLight.castShadow = shadowOn;

    const lightsVisible = next.graphicsQuality !== 'low';
    if (this.puckLight) this.puckLight.visible = lightsVisible;
    if (this.mallet1Light) this.mallet1Light.visible = lightsVisible;
    if (this.mallet2Light) this.mallet2Light.visible = lightsVisible;
  }

  public applyCustomization(next: HockeyCustomization) {
    const prevStyle = this.customization.malletStyle;
    const prevTheme = this.customization.tableTheme;
    this.customization = next;

    const theme = TABLE_THEMES.find((t) => t.id === next.tableTheme) ?? TABLE_THEMES[0];
    if (prevTheme !== next.tableTheme || !this.surfaceTex) {
      this.surfaceTex?.dispose();
      this.surfaceTex = buildRinkTexture(next.tableTheme);
      this.surfaceTex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      this.surfaceMat.map = this.surfaceTex;
      this.surfaceMat.needsUpdate = true;
    }

    this.frameMat.color.set(theme.frameColor);
    this.railNeonMat.color.set(theme.railNeon);
    this.railNeonMat.emissive.set(theme.railNeon);

    const glowMul = next.glowIntensity === 'vivid' ? 1.5 : 0.95;
    this.railNeonMat.emissiveIntensity = glowMul;
    this.puckNeonMat.color.set(next.puckColor);
    this.puckNeonMat.emissive.set(next.puckColor);
    this.puckNeonMat.emissiveIntensity = glowMul * 1.15;
    if (this.puckLight) this.puckLight.color.set(next.puckColor);
    this.trailMeshes.forEach((m) => (m.material as THREE.MeshBasicMaterial).color.set(next.puckColor));

    if (this.bloomPass) {
      this.bloomPass.strength = next.glowIntensity === 'vivid' ? 0.42 : 0.24;
    }

    const backdrop = ARENA_BACKDROPS.find((b) => b.id === next.arenaBackdrop) ?? ARENA_BACKDROPS[0];
    this.scene.background = new THREE.Color(backdrop.skyHex);
    this.scene.fog = new THREE.FogExp2(backdrop.skyHex, 0.022);
    this.arenaRingMat.color.set(backdrop.ringHex);
    this.arenaRingMat.emissive.set(backdrop.ringHex);

    if (prevStyle !== next.malletStyle) {
      this.rebuildMallets(next.malletStyle);
    }
  }

  // Match Lifecycle Controls
  public startShowcase() {
    this.isShowcase = true;
    this.isPaused = false;
    this.matchWinner = null;
    this.goalBanner = null;
    this.lastHudSignature = '';
    this.physics = createInitialPhysicsState(0);
    this.physics.puck.vx = 9.5;
    this.physics.puck.vz = 5.2;
  }

  public startLocalMatch(opts: { mode: 'vs_ai' | 'local_2p'; aiDifficulty: AiDifficulty }) {
    this.isShowcase = false;
    this.mode = opts.mode;
    this.aiDifficulty = opts.aiDifficulty;
    this.isPaused = false;
    this.scoreP1 = 0;
    this.scoreP2 = 0;
    this.matchWinner = null;
    this.goalBanner = null;
    this.lastHudSignature = '';
    this.countdownTimer = 0.8;
    this.remainingSeconds =
      this.settings.matchTimerSeconds > 0 ? this.settings.matchTimerSeconds : null;
    this.physics = createInitialPhysicsState(0);
    this.aiMain = createAiState();
    this.p1Target = { x: -6.2, z: 0 };
    this.p2Target = { x: 6.2, z: 0 };
    this.audio.unlock();
    this.audio.playMatchStart();
    this.emitHud();
  }

  public startOnlineMatch(role: 1 | 2) {
    this.isShowcase = false;
    this.mode = 'online_2p';
    this.onlineRole = role;
    this.isPaused = false;
    this.scoreP1 = 0;
    this.scoreP2 = 0;
    this.matchWinner = null;
    this.goalBanner = null;
    this.lastHudSignature = '';
    this.physics = createInitialPhysicsState(0);
    this.onlinePuckTarget = { x: 0, z: 0, vx: 0, vz: 0 };
    this.onlineM1Target = { x: -6.2, z: 0 };
    this.onlineM2Target = { x: 6.2, z: 0 };
    this.p1Target = { x: -6.2, z: 0 };
    this.p2Target = { x: 6.2, z: 0 };
    this.audio.unlock();
    this.emitHud();
  }

  public applyOnlineSnapshot(snap: {
    scoreP1: number;
    scoreP2: number;
    targetScore: number;
    remainingSeconds: number | null;
    countdownSeconds: number;
    status: string;
    winner: 1 | 2 | 'draw' | null;
    puck: { x: number; z: number; vx: number; vz: number };
    m1: { x: number; z: number };
    m2: { x: number; z: number };
    hits?: { wall: number; mallet: number };
  }) {
    if (this.mode !== 'online_2p') return;
    this.scoreP1 = snap.scoreP1;
    this.scoreP2 = snap.scoreP2;
    this.remainingSeconds = snap.remainingSeconds;
    this.countdownTimer = snap.status === 'countdown' ? snap.countdownSeconds : 0;
    this.matchWinner = snap.winner;
    this.isPaused = snap.status === 'paused_disconnect';

    this.onlinePuckTarget = snap.puck;
    this.onlineM1Target = snap.m1;
    this.onlineM2Target = snap.m2;

    if (snap.hits?.mallet) {
      const spd = Math.hypot(snap.puck.vx, snap.puck.vz);
      this.audio.playMalletHit(Math.max(8, spd));
      this.spawnBurst(snap.puck.x, snap.puck.z, 0x00f0ff, 8, 0.9);
    }
    if (snap.hits?.wall) {
      const spd = Math.hypot(snap.puck.vx, snap.puck.vz);
      this.audio.playWallHit(Math.max(6, spd));
      this.spawnBurst(snap.puck.x, snap.puck.z, 0x93c5fd, 6, 0.7);
    }

    this.emitHud();
  }

  public notifyOnlineGoal(scorer: 1 | 2, scoreP1: number, scoreP2: number) {
    this.scoreP1 = scoreP1;
    this.scoreP2 = scoreP2;
    this.triggerGoalVisuals(scorer);
    this.emitHud();
  }

  public setPaused(paused: boolean) {
    this.isPaused = paused;
    this.emitHud();
  }

  private triggerGoalVisuals(scorer: 1 | 2) {
    this.goalBanner = { scorer, scoreP1: this.scoreP1, scoreP2: this.scoreP2 };
    this.cameraShake = 0.42;
    if (scorer === 1) this.goalFlashP2 = 1.0;
    else this.goalFlashP1 = 1.0;

    const goalX = scorer === 1 ? TABLE_HALF_X : -TABLE_HALF_X;
    const color = scorer === 1 ? 0x00f0ff : 0xff2bd6;
    this.spawnBurst(goalX, 0, color, 28, 1.45);
    this.audio.playGoal(scorer === 1);
  }

  // Pointer & Keyboard Input Wiring
  private attachEvents() {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('touchstart', this.onTouchPrevent, { passive: false });
    dom.addEventListener('touchmove', this.onTouchPrevent, { passive: false });
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    dom.addEventListener('webglcontextlost', this.onWebglContextLost);
  }

  private onTouchPrevent = (e: TouchEvent) => {
    if (e.cancelable) e.preventDefault();
  };

  private onWebglContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLost?.();
  };

  private onResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.applyQualityPixelRatio();
    this.composer?.setSize(w, h);
    this.bloomPass?.setSize(w, h);
  };

  private projectPointerToTable(clientX: number, clientY: number): { x: number; z: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_ndc, this.camera);
    if (_raycaster.ray.intersectPlane(_tablePlane, _hitPoint)) {
      return { x: _hitPoint.x, z: _hitPoint.z };
    }
    return null;
  }

  private onPointerDown = (e: PointerEvent) => {
    this.audio.unlock();
    if (this.isShowcase || this.isPaused || this.matchWinner) return;

    const pt = this.projectPointerToTable(e.clientX, e.clientY);
    if (!pt) return;

    let player: 1 | 2 = 1;
    if (this.mode === 'local_2p') {
      player = pt.x >= 0 ? 2 : 1;
    } else if (this.mode === 'online_2p') {
      player = this.onlineRole;
    }

    const clamped = clampMalletPosition(player, pt.x, pt.z);
    this.activePointers.set(e.pointerId, { player, x: clamped.x, z: clamped.z });
    if (player === 1) this.p1Target = clamped;
    else this.p2Target = clamped;

    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unsupported
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.isShowcase || this.isPaused || this.matchWinner) return;

    // On desktop mouse, allow smooth direct hover-tracking OR active pointer tracking
    const tracked = this.activePointers.get(e.pointerId);
    if (!tracked && e.pointerType !== 'mouse') return;
    if (e.pointerType === 'mouse' && this.mode === 'local_2p' && e.buttons === 0) return;

    // Use highest-precision coalesced touch event on 90Hz/120Hz mobile displays
    const coalesced = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : null;
    const latest = coalesced && coalesced.length > 0 ? coalesced[coalesced.length - 1] : e;

    const pt = this.projectPointerToTable(latest.clientX, latest.clientY);
    if (!pt) return;

    const player: 1 | 2 = tracked
      ? tracked.player
      : this.mode === 'online_2p'
        ? this.onlineRole
        : 1;

    const clamped = clampMalletPosition(player, pt.x, pt.z);
    if (tracked) {
      tracked.x = clamped.x;
      tracked.z = clamped.z;
    }
    if (player === 1) this.p1Target = clamped;
    else this.p2Target = clamped;
  };

  private onPointerUp = (e: PointerEvent) => {
    this.activePointers.delete(e.pointerId);
  };

  private onKeyDown = (e: KeyboardEvent) => {
    this.audio.unlock();
    this.keys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private applyKeyboardAndGamepadInput(dt: number) {
    const keySpeed = 15.5 * dt;
    let dx1 = 0;
    let dz1 = 0;
    if (this.keys.has('KeyW')) dz1 -= 1;
    if (this.keys.has('KeyS')) dz1 += 1;
    if (this.keys.has('KeyA')) dx1 -= 1;
    if (this.keys.has('KeyD')) dx1 += 1;

    // Single player also supports Arrow keys for P1
    if (this.mode !== 'local_2p') {
      if (this.keys.has('ArrowUp')) dz1 -= 1;
      if (this.keys.has('ArrowDown')) dz1 += 1;
      if (this.keys.has('ArrowLeft')) dx1 -= 1;
      if (this.keys.has('ArrowRight')) dx1 += 1;
    }

    if (dx1 !== 0 || dz1 !== 0) {
      const len = Math.hypot(dx1, dz1);
      if (this.mode === 'online_2p' && this.onlineRole === 2) {
        this.p2Target = clampMalletPosition(
          2,
          this.p2Target.x + (dx1 / len) * keySpeed,
          this.p2Target.z + (dz1 / len) * keySpeed
        );
      } else {
        this.p1Target = clampMalletPosition(
          1,
          this.p1Target.x + (dx1 / len) * keySpeed,
          this.p1Target.z + (dz1 / len) * keySpeed
        );
      }
    }

    if (this.mode === 'local_2p') {
      let dx2 = 0;
      let dz2 = 0;
      if (this.keys.has('ArrowUp')) dz2 -= 1;
      if (this.keys.has('ArrowDown')) dz2 += 1;
      if (this.keys.has('ArrowLeft')) dx2 -= 1;
      if (this.keys.has('ArrowRight')) dx2 += 1;
      if (dx2 !== 0 || dz2 !== 0) {
        const len = Math.hypot(dx2, dz2);
        this.p2Target = clampMalletPosition(
          2,
          this.p2Target.x + (dx2 / len) * keySpeed,
          this.p2Target.z + (dz2 / len) * keySpeed
        );
      }
    }

    // Optional Gamepad Polling
    if (typeof navigator !== 'undefined' && navigator.getGamepads) {
      const pads = navigator.getGamepads();
      const pad1 = pads[0];
      if (pad1) {
        const ax = Math.abs(pad1.axes[0] ?? 0) > 0.14 ? pad1.axes[0] : 0;
        const az = Math.abs(pad1.axes[1] ?? 0) > 0.14 ? pad1.axes[1] : 0;
        if (ax !== 0 || az !== 0) {
          if (this.mode === 'online_2p' && this.onlineRole === 2) {
            this.p2Target = clampMalletPosition(2, this.p2Target.x + ax * keySpeed, this.p2Target.z + az * keySpeed);
          } else {
            this.p1Target = clampMalletPosition(1, this.p1Target.x + ax * keySpeed, this.p1Target.z + az * keySpeed);
          }
        }
      }
      if (this.mode === 'local_2p' && pads[1]) {
        const pad2 = pads[1]!;
        const ax = Math.abs(pad2.axes[0] ?? 0) > 0.14 ? pad2.axes[0] : 0;
        const az = Math.abs(pad2.axes[1] ?? 0) > 0.14 ? pad2.axes[1] : 0;
        if (ax !== 0 || az !== 0) {
          this.p2Target = clampMalletPosition(2, this.p2Target.x + ax * keySpeed, this.p2Target.z + az * keySpeed);
        }
      }
    }
  }

  private startLoop() {
    const afterDraw = (cb: () => void) => {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) this.frameId = window.setTimeout(poll, 5);
        else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (this.disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, this.clock.getDelta()));
      const elapsed = this.clock.elapsedTime;

      this.stepSimulation(elapsed, dt);
      this.updateVisuals(elapsed, dt);

      if (
        this.composer &&
        !this.isSoftwareGl &&
        !this.isMobileDevice &&
        this.settings.graphicsQuality === 'high'
      ) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }

      if (this.isSoftwareGl) afterDraw(tick);
      else this.frameId = requestAnimationFrame(tick);
    };

    if (this.isSoftwareGl) afterDraw(tick);
    else this.frameId = requestAnimationFrame(tick);
  }

  private stepSimulation(elapsed: number, dt: number) {
    if (this.isShowcase) {
      // Exhibition AI vs AI background rally behind Main Menu
      const mirroredPuck: PhysicsState = {
        ...this.physics,
        puck: {
          x: -this.physics.puck.x,
          z: -this.physics.puck.z,
          vx: -this.physics.puck.vx,
          vz: -this.physics.puck.vz,
        },
        mallet2: {
          x: -this.physics.mallet1.x,
          z: -this.physics.mallet1.z,
          vx: -this.physics.mallet1.vx,
          vz: -this.physics.mallet1.vz,
        },
      };
      const m1Mirrored = computeAiMalletTarget(mirroredPuck, this.aiShowcaseLeft, 'medium', dt);
      const m1Target = { x: -m1Mirrored.x, z: -m1Mirrored.z };
      const m2Target = computeAiMalletTarget(this.physics, this.aiMain, 'medium', dt);
      const ev = stepHockeyPhysics(this.physics, m1Target, m2Target, dt);
      if (ev.goalScoredBy !== null) {
        this.physics = createInitialPhysicsState(ev.goalScoredBy === 1 ? 2 : 1);
        this.physics.puck.vx = (ev.goalScoredBy === 1 ? -1 : 1) * 7.5;
        this.physics.puck.vz = (Math.random() - 0.5) * 6.0;
      }
      return;
    }

    if (this.isPaused || this.matchWinner) return;

    this.applyKeyboardAndGamepadInput(dt);

    if (this.mode === 'online_2p') {
      // Send local player's desired position over WebSocket at up to 60Hz
      const now = performance.now();
      if (now - this.lastOnlineSendMs >= 16) {
        this.lastOnlineSendMs = now;
        const t = this.onlineRole === 1 ? this.p1Target : this.p2Target;
        this.callbacks.onOnlineInput?.(t.x, t.z);
      }
      // Smoothly interpolate puck & opponent mallet from authoritative server snapshots
      const alpha = 1 - Math.exp(-26 * dt);
      this.physics.puck.x += (this.onlinePuckTarget.x - this.physics.puck.x) * alpha;
      this.physics.puck.z += (this.onlinePuckTarget.z - this.physics.puck.z) * alpha;
      this.physics.puck.vx = this.onlinePuckTarget.vx;
      this.physics.puck.vz = this.onlinePuckTarget.vz;

      const localBlend = 1 - Math.exp(-38 * dt);
      if (this.onlineRole === 1) {
        this.physics.mallet1.x += (this.p1Target.x - this.physics.mallet1.x) * localBlend;
        this.physics.mallet1.z += (this.p1Target.z - this.physics.mallet1.z) * localBlend;
        this.physics.mallet2.x += (this.onlineM2Target.x - this.physics.mallet2.x) * alpha;
        this.physics.mallet2.z += (this.onlineM2Target.z - this.physics.mallet2.z) * alpha;
      } else {
        this.physics.mallet2.x += (this.p2Target.x - this.physics.mallet2.x) * localBlend;
        this.physics.mallet2.z += (this.p2Target.z - this.physics.mallet2.z) * localBlend;
        this.physics.mallet1.x += (this.onlineM1Target.x - this.physics.mallet1.x) * alpha;
        this.physics.mallet1.z += (this.onlineM1Target.z - this.physics.mallet1.z) * alpha;
      }
      return;
    }

    // Countdown before serve
    if (this.countdownTimer > 0) {
      this.countdownTimer = Math.max(0, this.countdownTimer - dt);
      this.physics.mallet1.x = THREE.MathUtils.damp(this.physics.mallet1.x, this.p1Target.x, 28, dt);
      this.physics.mallet1.z = THREE.MathUtils.damp(this.physics.mallet1.z, this.p1Target.z, 28, dt);
      return;
    }

    // Recover from Goal celebration
    if (this.physics.goalLockTimer > 0) {
      this.physics.goalLockTimer = Math.max(0, this.physics.goalLockTimer - dt);
      if (this.physics.goalLockTimer === 0) {
        this.goalBanner = null;
        const serveTo: 1 | 2 = this.lastGoalScorer === 1 ? 2 : 1;
        this.physics = createInitialPhysicsState(serveTo);
        this.p1Target = { x: -6.2, z: 0 };
        this.p2Target = { x: 6.2, z: 0 };
        this.emitHud();
      }
      return;
    }

    // Match Timer
    if (this.remainingSeconds !== null) {
      this.remainingSeconds = Math.max(0, this.remainingSeconds - dt);
      if (this.remainingSeconds <= 0) {
        this.matchWinner =
          this.scoreP1 > this.scoreP2 ? 1 : this.scoreP2 > this.scoreP1 ? 2 : 'draw';
        this.audio.playMatchEnd(this.matchWinner === 1);
        this.callbacks.onMatchFinish(this.matchWinner, this.scoreP1, this.scoreP2);
        this.emitHud();
        return;
      }
    }

    const m2Target =
      this.mode === 'vs_ai'
        ? computeAiMalletTarget(this.physics, this.aiMain, this.aiDifficulty, dt)
        : this.p2Target;

    const ev = stepHockeyPhysics(this.physics, this.p1Target, m2Target, dt);

    for (const mh of ev.malletHits) {
      this.audio.playMalletHit(mh.speed);
      this.spawnBurst(mh.x, mh.z, mh.player === 1 ? 0x00f0ff : 0xff2bd6, 10, 0.9);
    }
    for (const wh of ev.wallHits) {
      this.audio.playWallHit(wh.speed);
      this.spawnBurst(wh.x, wh.z, 0x93c5fd, 7, 0.75);
    }

    if (ev.goalScoredBy !== null) {
      const scorer = ev.goalScoredBy;
      this.lastGoalScorer = scorer;
      if (scorer === 1) this.scoreP1 += 1;
      else this.scoreP2 += 1;

      this.triggerGoalVisuals(scorer);
      this.callbacks.onGoal(scorer, this.scoreP1, this.scoreP2);

      if (this.scoreP1 >= this.settings.targetScore || this.scoreP2 >= this.settings.targetScore) {
        this.matchWinner = this.scoreP1 >= this.settings.targetScore ? 1 : 2;
        this.audio.playMatchEnd(this.matchWinner === 1);
        this.callbacks.onMatchFinish(this.matchWinner, this.scoreP1, this.scoreP2);
      }
      this.emitHud();
    }

    this.uiSyncAccum += dt;
    if (this.uiSyncAccum >= 0.08) {
      this.uiSyncAccum = 0;
      this.emitHud();
    }
    void elapsed;
  }

  private emitHud() {
    const remaining = this.remainingSeconds !== null ? Math.ceil(this.remainingSeconds) : null;
    const puckSpeed =
      Math.round(Math.hypot(this.physics.puck.vx, this.physics.puck.vz) * 10) / 10;
    const countdown = Math.ceil(this.countdownTimer);
    const sig = `${this.scoreP1}|${this.scoreP2}|${remaining ?? -1}|${Math.round(puckSpeed)}|${this.goalBanner?.scorer ?? 0}|${this.matchWinner ?? ''}|${this.isPaused ? 1 : 0}|${countdown}`;
    if (sig === this.lastHudSignature) return;
    this.lastHudSignature = sig;

    this.callbacks.onHudUpdate({
      scoreP1: this.scoreP1,
      scoreP2: this.scoreP2,
      targetScore: this.settings.targetScore,
      remainingSeconds: remaining,
      puckSpeed,
      goalBanner: this.goalBanner,
      matchWinner: this.matchWinner,
      isPaused: this.isPaused,
      countdownSeconds: countdown,
    });
  }

  private computeFramedCameraPose(
    angle: CameraAngle,
    outPos: THREE.Vector3,
    outLook: THREE.Vector3
  ) {
    let baseY = 14.2;
    let baseZ = 11.2;
    if (angle === 'top_down') {
      baseY = 17.8;
      baseZ = 2.2;
      outLook.set(0, 0, 0.1);
    } else if (angle === 'angled') {
      baseY = 11.0;
      baseZ = 14.5;
      outLook.set(0, -0.25, 0.35);
    } else {
      outLook.set(0, -0.3, 0.25);
    }

    const dx = baseY - outLook.y;
    const dz = baseZ - outLook.z;
    const baseDist = Math.hypot(dx, dz);

    const vTan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    const aspect = Math.max(0.32, this.camera.aspect || 1);
    const hTan = vTan * aspect;

    // Ensure full horizontal table width (-10.6..+10.6 including goals) and depth fit inside any phone screen
    const minDistX = 10.6 / (0.93 * hTan);
    const minDistZ = 6.2 / (0.92 * vTan);
    const scale = Math.max(1, minDistX / baseDist, minDistZ / baseDist);

    outPos.set(0, outLook.y + dx * scale, outLook.z + dz * scale);
  }

  private updateVisuals(elapsed: number, dt: number) {
    // Update 3D Puck & Mallets directly
    this.puckGroup.position.set(this.physics.puck.x, 0, this.physics.puck.z);
    this.mallet1Group.position.set(this.physics.mallet1.x, 0, this.physics.mallet1.z);
    this.mallet2Group.position.set(this.physics.mallet2.x, 0, this.physics.mallet2.z);

    // Puck Speed Trail
    const speed = Math.hypot(this.physics.puck.vx, this.physics.puck.vz);
    if (speed > 8.5 && this.settings.graphicsQuality !== 'low') {
      this.trailHistory.unshift({ x: this.physics.puck.x, z: this.physics.puck.z, alpha: 0.45 });
      if (this.trailHistory.length > this.trailMeshes.length) {
        this.trailHistory.length = this.trailMeshes.length;
      }
    }
    for (let i = 0; i < this.trailMeshes.length; i++) {
      const m = this.trailMeshes[i];
      const item = this.trailHistory[i];
      if (item && item.alpha > 0.02) {
        item.alpha = Math.max(0, item.alpha - dt * 2.4);
        m.visible = true;
        m.position.set(item.x, 0.025, item.z);
        const s = 0.65 + item.alpha * 0.65;
        m.scale.setScalar(s);
        (m.material as THREE.MeshBasicMaterial).opacity = item.alpha * 0.6;
      } else {
        m.visible = false;
      }
    }

    // Update Spark Particles
    for (const p of this.particles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.vy -= 14 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.05, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      const ratio = p.life / p.maxLife;
      p.mesh.scale.setScalar(ratio);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = ratio;
    }

    // Goal Flash Pulses
    const baseGlow = this.customization.glowIntensity === 'vivid' ? 1.5 : 0.95;
    this.goalFlashP1 = Math.max(0, this.goalFlashP1 - dt * 1.4);
    this.goalFlashP2 = Math.max(0, this.goalFlashP2 - dt * 1.4);
    this.leftGoalNeonMat.emissiveIntensity = baseGlow + this.goalFlashP1 * 3.5;
    this.rightGoalNeonMat.emissiveIntensity = baseGlow + this.goalFlashP2 * 3.5;

    // Camera Choreography
    if (this.isShowcase) {
      const a = elapsed * 0.22;
      _camGoalPos.set(Math.sin(a) * 14.5, 11.4 + Math.sin(a * 1.5) * 1.1, Math.cos(a) * 14.5);
      _camLook.set(0, -0.35, 0);
    } else {
      this.computeFramedCameraPose(this.settings.cameraAngle, _camGoalPos, _camLook);

      if (this.cameraShake > 0) {
        this.cameraShake = Math.max(0, this.cameraShake - dt * 1.3);
        _camGoalPos.x += (Math.random() - 0.5) * this.cameraShake * 0.7;
        _camGoalPos.y += (Math.random() - 0.5) * this.cameraShake * 0.5;
      }
    }

    const camAlpha = 1 - Math.exp(-7 * dt);
    this.camera.position.lerp(_camGoalPos, camAlpha);
    this.camera.lookAt(_camLook);
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.removeEventListener('touchstart', this.onTouchPrevent);
    this.renderer.domElement.removeEventListener('touchmove', this.onTouchPrevent);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onWebglContextLost);

    this.surfaceTex?.dispose();
    this.shadowTex.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

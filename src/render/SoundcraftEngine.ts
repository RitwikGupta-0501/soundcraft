import * as THREE from 'three';
import { PropAssetKind, SectionType } from '../types/worldSpec';
import { BuiltWorld, PlacedLandmark, PlacedRegion } from '../world/buildWorld';
import { createHeroStructure } from './heroStructures';
import { WATER_FRAGMENT_SHADER, WATER_VERTEX_SHADER } from './shaders/water';

const WORLD_SIZE = 22;
const HEIGHT_SCALE = 11.5;
const SLAB_BASE_Y = -2.2;

export type ViewMode = '2d' | '2.5d';

export interface ProjectedLabel {
  id: string;
  text: string;
  subtext?: string;
  kind: 'region' | 'landmark';
  time?: number;
  x: number;
  y: number;
  visible: boolean;
}

export interface LivePlaybackState {
  currentTime: number;
  duration: number;
  playing: boolean;
}

export interface EngineCallbacks {
  onFPS?: (fps: number) => void;
  onLabelsProjected?: (labels: ProjectedLabel[]) => void;
  onAzimuthChange?: (azimuthRad: number) => void;
  onActiveSectionChange?: (section: SectionType | null) => void;
}

export class SoundcraftEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.OrthographicCamera;
  private sunLight: THREE.DirectionalLight;
  private ambientLight: THREE.HemisphereLight;
  private worldGroup: THREE.Group;

  private waterMaterial: THREE.ShaderMaterial | null = null;
  private heightTexture: THREE.DataTexture | null = null;
  private traveller: THREE.Mesh | null = null;
  private travellerLight: THREE.PointLight | null = null;
  private particlePoints: THREE.Points | null = null;
  private particleBasePositions: Float32Array | null = null;
  private heroCores: Array<{ asset: string; core?: THREE.Mesh; light?: THREE.PointLight; baseGlow: number }> = [];
  private regionAnchors: Array<{ pos: THREE.Vector3; region: PlacedRegion }> = [];
  private landmarkAnchors: Array<{ pos: THREE.Vector3; landmark: PlacedLandmark }> = [];
  private currentWorld: BuiltWorld | null = null;
  private pathCurve: THREE.CatmullRomCurve3 | null = null;

  private viewMode: ViewMode = '2.5d';
  private reducedMotion = false;
  private revealProgress = 1;
  private terrainChunks: Array<{ mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; delay: number }> = [];
  private revealMaterials: Array<{
    mat: THREE.Material & { opacity: number };
    baseOpacity: number;
    baseTransparent: boolean;
    startAt: number;
    endAt: number;
  }> = [];
  private revealLights: Array<{ light: THREE.PointLight; baseIntensity: number; startAt: number; endAt: number }> = [];
  private revealObjects: Array<{ obj: THREE.Object3D; baseY: number; startAt: number; endAt: number }> = [];
  private rafId: number | null = null;
  private disposed = false;

  private targetElevation = 0.68;
  private currentElevation = 0.68;
  private targetAzimuth = Math.PI * 0.25;
  private currentAzimuth = Math.PI * 0.25;
  private targetZoom = 1.05;
  private currentZoom = 1.05;
  private panX = 0;
  private panZ = 0;
  private targetPanX = 0;
  private targetPanZ = 0;
  private autoOrbit = true;

  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private getPlayback: () => LivePlaybackState;
  private callbacks: EngineCallbacks;

  private readonly scratchVec = new THREE.Vector3();
  private readonly scratchMat = new THREE.Matrix4();
  private readonly scratchQuat = new THREE.Quaternion();
  private readonly scratchScale = new THREE.Vector3();
  private readonly scratchYAxis = new THREE.Vector3(0, 1, 0);

  private clockTime = 0;
  private lastFrameTime = performance.now();
  private fpsFrames = 0;
  private fpsLastReport = performance.now();
  private lastProjectionTime = 0;
  private lastSection: SectionType | null = null;
  private width = 1;
  private height = 1;
  private frustumSize = 26.5;

  constructor(
    container: HTMLElement,
    getPlayback: () => LivePlaybackState,
    callbacks: EngineCallbacks = {}
  ) {
    this.container = container;
    this.getPlayback = getPlayback;
    this.callbacks = callbacks;

    this.width = Math.max(1, container.clientWidth);
    this.height = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.width, this.height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#1a2234');
    this.scene.fog = new THREE.FogExp2('#1a2234', 0.004);

    const aspect = this.width / this.height;
    const isPortraitMobile = aspect < 0.9;
    this.targetZoom = isPortraitMobile ? Math.max(0.38, Math.min(0.85, aspect * 0.98)) : 1.05;
    this.currentZoom = this.targetZoom;
    this.camera = new THREE.OrthographicCamera(
      (-this.frustumSize * aspect) / 2,
      (this.frustumSize * aspect) / 2,
      this.frustumSize / 2,
      -this.frustumSize / 2,
      0.1,
      140
    );

    this.ambientLight = new THREE.HemisphereLight('#d4e2f0', '#334155', 0.95);
    this.sunLight = new THREE.DirectionalLight('#fff8eb', 1.6);
    this.sunLight.position.set(16, 26, 14);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 70;
    const sc = 15;
    this.sunLight.shadow.camera.left = -sc;
    this.sunLight.shadow.camera.right = sc;
    this.sunLight.shadow.camera.top = sc;
    this.sunLight.shadow.camera.bottom = -sc;
    this.sunLight.shadow.bias = -0.0008;

    const fillLight = new THREE.DirectionalLight('#cbd5e1', 0.56);
    fillLight.position.set(-18, 11, -14);
    this.scene.add(this.ambientLight, this.sunLight, fillLight);

    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    this.bindEvents();
    this.updateCameraTransform();
    this.lastFrameTime = performance.now();
    this.loop();
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('resize', this.onResize);
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.isDragging = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.autoOrbit = false;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.isDragging) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    if (this.viewMode === '2d' || e.shiftKey) {
      const f = 0.025 / this.currentZoom;
      this.targetPanX = Math.max(-8, Math.min(8, this.targetPanX - dx * f));
      this.targetPanZ = Math.max(-8, Math.min(8, this.targetPanZ - dy * f));
    } else {
      this.targetAzimuth -= dx * 0.0065;
      this.targetElevation = Math.max(0.28, Math.min(1.42, this.targetElevation + dy * 0.005));
    }
  };

  private onPointerUp = (): void => {
    this.isDragging = false;
  };

  private getZoomBounds(): { min: number; max: number; defaultZoom: number } {
    const aspect = this.width / Math.max(1, this.height);
    if (aspect < 0.9) {
      return {
        min: 0.34,
        max: 2.6,
        defaultZoom: Math.max(0.38, Math.min(0.85, aspect * 0.98)),
      };
    }
    return { min: 0.55, max: 3.0, defaultZoom: 1.05 };
  }

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const { min, max } = this.getZoomBounds();
    this.targetZoom = Math.max(min, Math.min(max, this.targetZoom * (e.deltaY > 0 ? 0.92 : 1.08)));
  };

  private onResize = (): void => {
    this.width = Math.max(1, this.container.clientWidth);
    this.height = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(this.width, this.height);
    const aspect = this.width / this.height;
    this.camera.left = (-this.frustumSize * aspect) / 2;
    this.camera.right = (this.frustumSize * aspect) / 2;
    this.camera.top = this.frustumSize / 2;
    this.camera.bottom = -this.frustumSize / 2;
    const { min, max } = this.getZoomBounds();
    this.targetZoom = Math.max(min, Math.min(max, this.targetZoom));
    this.camera.updateProjectionMatrix();
  };

  public setViewMode(mode: ViewMode): void {
    this.viewMode = mode;
    if (mode === '2d') {
      this.targetElevation = Math.PI / 2 - 0.015;
      this.targetAzimuth = 0;
      this.autoOrbit = false;
      this.targetPanX = 0;
      this.targetPanZ = 0;
      this.targetZoom = 1.02;
    } else {
      this.targetElevation = 0.68;
      this.targetAzimuth = Math.PI * 0.25;
      this.targetPanX = 0;
      this.targetPanZ = 0;
      this.targetZoom = 1.05;
      this.autoOrbit = !this.reducedMotion;
    }
  }

  public setReducedMotion(enabled: boolean): void {
    this.reducedMotion = enabled;
    if (enabled) this.autoOrbit = false;
  }

  public resetCamera(): void {
    this.setViewMode(this.viewMode);
  }

  public capturePosterPNG(): string {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  private clearWorld(): void {
    this.worldGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Points) {
        obj.geometry?.dispose();
        const mat = obj.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose();
      }
    });
    this.worldGroup.clear();
    if (this.heightTexture) {
      this.heightTexture.dispose();
      this.heightTexture = null;
    }
    this.waterMaterial = null;
    this.traveller = null;
    this.travellerLight = null;
    this.particlePoints = null;
    this.particleBasePositions = null;
    this.heroCores = [];
    this.regionAnchors = [];
    this.landmarkAnchors = [];
    this.terrainChunks = [];
    this.revealMaterials = [];
    this.revealLights = [];
    this.revealObjects = [];
    this.pathCurve = null;
  }

  private registerRevealMaterial(
    mat: THREE.Material & { opacity: number },
    startAt: number,
    endAt: number
  ): void {
    const baseOpacity = mat.opacity;
    const baseTransparent = mat.transparent;
    if (!this.reducedMotion) {
      mat.transparent = true;
      mat.opacity = 0;
      mat.depthWrite = false;
    }
    this.revealMaterials.push({ mat, baseOpacity, baseTransparent, startAt, endAt });
  }

  private registerObjectReveal(obj: THREE.Object3D, startAt: number, endAt: number, liftOffset = 0): void {
    const baseY = obj.position.y;
    if (liftOffset !== 0 && !this.reducedMotion) {
      obj.position.y = baseY - liftOffset;
    }
    if (liftOffset !== 0) {
      this.revealObjects.push({ obj, baseY, startAt, endAt });
    }
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.Points) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          if (m && 'opacity' in m) {
            this.registerRevealMaterial(m as THREE.Material & { opacity: number }, startAt, endAt);
          }
        }
      } else if (child instanceof THREE.PointLight) {
        const baseIntensity = child.intensity;
        if (!this.reducedMotion) child.intensity = 0;
        this.revealLights.push({ light: child, baseIntensity, startAt, endAt });
      }
    });
  }

  private toWorldY(hVal: number, waterLevel: number): number {
    return (hVal - waterLevel) * HEIGHT_SCALE;
  }

  public setWorld(world: BuiltWorld): void {
    this.clearWorld();
    this.currentWorld = world;
    const { resolution: res, heights, waterLevel, palette, spec } = world;

    this.scene.background = new THREE.Color(palette.sky);
    const fogDensity = this.viewMode === '2d' ? 0.0 : 0.002 + (1 - spec.global.B) * 0.0055;
    this.scene.fog = new THREE.FogExp2(palette.fog, fogDensity);

    // Keep the scene always clearly readable, with a subtle warm/cool vibe tint from the song
    const avgW = world.regions.reduce((a, r) => a + r.W, 0) / Math.max(1, world.regions.length);
    const coolSun = new THREE.Color('#dbeafe');
    const warmSun = new THREE.Color('#fff3d6');
    this.sunLight.color.copy(coolSun).lerp(warmSun, avgW);
    this.sunLight.intensity = 1.45 + spec.global.B * 0.35;
    this.ambientLight.color.copy(new THREE.Color(palette.sky)).lerp(new THREE.Color('#ffffff'), 0.55);
    this.ambientLight.groundColor.copy(new THREE.Color(palette.strataDeep)).lerp(new THREE.Color('#64748b'), 0.45);
    this.ambientLight.intensity = 0.92 + spec.global.B * 0.2;

    // 1. Terrain split into 4x4 (16) seamless square chunks that fade & rise into view
    const texData = new Uint8Array(res * res * 4);
    for (let i = 0; i < res * res; i++) {
      const hv = heights[i];
      const b = Math.max(0, Math.min(255, Math.round(Math.max(0, Math.min(1, hv)) * 255)));
      texData[i * 4] = b;
      texData[i * 4 + 1] = b;
      texData[i * 4 + 2] = b;
      texData[i * 4 + 3] = 255;
    }

    const chunkGrid = 4;
    const cellStep = (res - 1) / chunkGrid;
    const worldChunk = WORLD_SIZE / chunkGrid;
    const halfWorld = WORLD_SIZE / 2;

    // Deterministic organic stagger order so chunks materialize across the island
    for (let cz = 0; cz < chunkGrid; cz++) {
      for (let cx = 0; cx < chunkGrid; cx++) {
        const i0 = Math.floor(cx * cellStep);
        const i1 = cx === chunkGrid - 1 ? res - 1 : Math.floor((cx + 1) * cellStep);
        const j0 = Math.floor(cz * cellStep);
        const j1 = cz === chunkGrid - 1 ? res - 1 : Math.floor((cz + 1) * cellStep);
        const segX = Math.max(1, i1 - i0);
        const segZ = Math.max(1, j1 - j0);

        const cGeo = new THREE.PlaneGeometry(worldChunk, worldChunk, segX, segZ);
        cGeo.rotateX(-Math.PI / 2);
        const pos = cGeo.attributes.position as THREE.BufferAttribute;
        const cColors = new Float32Array(pos.count * 3);

        for (let lj = 0; lj <= segZ; lj++) {
          const gj = j0 + lj;
          for (let li = 0; li <= segX; li++) {
            const gi = i0 + li;
            const vIdx = lj * (segX + 1) + li;
            const hIdx = gj * res + gi;
            const hv = heights[hIdx];
            pos.setY(vIdx, Math.max(SLAB_BASE_Y + 0.3, this.toWorldY(hv, waterLevel)));
            cColors[vIdx * 3] = world.colors[hIdx * 3];
            cColors[vIdx * 3 + 1] = world.colors[hIdx * 3 + 1];
            cColors[vIdx * 3 + 2] = world.colors[hIdx * 3 + 2];
          }
        }

        cGeo.setAttribute('color', new THREE.BufferAttribute(cColors, 3));
        cGeo.computeVertexNormals();

        const cMat = new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.88,
          metalness: 0.04,
          flatShading: true,
          side: THREE.DoubleSide,
          transparent: !this.reducedMotion,
          opacity: this.reducedMotion ? 1 : 0,
        });

        const mesh = new THREE.Mesh(cGeo, cMat);
        mesh.position.set(
          -halfWorld + worldChunk * (cx + 0.5),
          this.reducedMotion ? 0 : -1.8,
          -halfWorld + worldChunk * (cz + 0.5)
        );
        mesh.receiveShadow = true;
        mesh.castShadow = true;
        this.worldGroup.add(mesh);

        const dist = Math.hypot(cx - 1.5, cz - 1.5) / 2.15;
        const jitter = ((cx * 7 + cz * 13) % 7) / 7;
        const delay = Math.min(0.68, dist * 0.42 + jitter * 0.26);
        this.terrainChunks.push({ mesh, mat: cMat, delay });
      }
    }

    // Heightmap texture for shoreline foam shader
    const heightTex = new THREE.DataTexture(texData, res, res, THREE.RGBAFormat);
    heightTex.magFilter = THREE.LinearFilter;
    heightTex.minFilter = THREE.LinearFilter;
    heightTex.wrapS = THREE.ClampToEdgeWrapping;
    heightTex.wrapT = THREE.ClampToEdgeWrapping;
    heightTex.needsUpdate = true;
    this.heightTexture = heightTex;

    // 2. Water plane (with OKLCH palette & sRGB/tonemap includes)
    const waterGeo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, 48, 48);
    this.waterMaterial = new THREE.ShaderMaterial({
      vertexShader: WATER_VERTEX_SHADER,
      fragmentShader: WATER_FRAGMENT_SHADER,
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uBass: { value: 0 },
        uEnergy: { value: 0 },
        uHeightMap: { value: heightTex },
        uSeaLevel: { value: waterLevel },
        uWorldSize: { value: WORLD_SIZE },
        uDeepColor: { value: new THREE.Color(palette.deepWater) },
        uShallowColor: { value: new THREE.Color(palette.shallowWater) },
        uOpacity: { value: this.reducedMotion ? 1 : 0 },
      },
    });
    const waterMesh = new THREE.Mesh(waterGeo, this.waterMaterial);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.y = 0;
    this.worldGroup.add(waterMesh);

    // 3. Solid geological strata cutaway slab + perimeter-clipped water slice
    this.buildSlabWalls(world);

    // 4. Path spline through section order + bridges over deep water
    if (world.pathPoints.length >= 2) {
      const pts3 = world.pathPoints.map(
        (pt) => new THREE.Vector3(pt.x * (WORLD_SIZE / 2), Math.max(0.08, this.toWorldY(pt.z, waterLevel) + 0.14), pt.y * (WORLD_SIZE / 2))
      );
      this.pathCurve = new THREE.CatmullRomCurve3(pts3);
      const sampled = this.pathCurve.getPoints(pts3.length * 2);
      const pathGeo = new THREE.BufferGeometry().setFromPoints(sampled);
      const pathMat = new THREE.LineDashedMaterial({
        color: palette.accent,
        dashSize: 0.35,
        gapSize: 0.2,
        transparent: true,
        opacity: 0.9,
      });
      const line = new THREE.Line(pathGeo, pathMat);
      line.computeLineDistances();
      this.registerRevealMaterial(pathMat, 0.55, 0.92);
      this.worldGroup.add(line);

      // Bridges over deep water
      const bridgeMat = new THREE.MeshStandardMaterial({ color: palette.strataTop, roughness: 0.9, flatShading: true });
      this.registerRevealMaterial(bridgeMat, 0.55, 0.92);
      for (const br of world.bridges) {
        const bGeo = new THREE.BoxGeometry(Math.max(0.55, br.length * (WORLD_SIZE / 2)), 0.1, 0.36);
        const bm = new THREE.Mesh(bGeo, bridgeMat);
        bm.position.set(br.x * (WORLD_SIZE / 2), 0.14, br.y * (WORLD_SIZE / 2));
        bm.rotation.y = -br.angle;
        bm.castShadow = true;
        this.worldGroup.add(bm);
      }

      // Playback Traveller marker moving along the path synced to audio currentTime
      const tGeo = new THREE.OctahedronGeometry(0.24, 0);
      const tMat = new THREE.MeshBasicMaterial({ color: palette.accent });
      this.registerRevealMaterial(tMat, 0.65, 1.0);
      this.traveller = new THREE.Mesh(tGeo, tMat);
      this.traveller.position.copy(pts3[0]);
      this.worldGroup.add(this.traveller);

      this.travellerLight = new THREE.PointLight(palette.accent, this.reducedMotion ? 6 : 0, 6, 1.3);
      this.traveller.add(this.travellerLight);
      this.revealLights.push({ light: this.travellerLight, baseIntensity: 6, startAt: 0.65, endAt: 1.0 });
    }

    // 5. Poisson-disc instanced props
    this.buildInstancedProps(world);

    // 6. Hero landmarks on flattened pads
    const accentCol = new THREE.Color(palette.accent);
    for (const lm of world.landmarks) {
      if (lm.asset === 'none') continue;
      const lx = lm.x * (WORLD_SIZE / 2);
      const lz = lm.y * (WORLD_SIZE / 2);
      const ly = Math.max(0.06, this.toWorldY(lm.z, waterLevel));
      const built = createHeroStructure(lm.asset, accentCol, true);
      built.group.position.set(lx, ly, lz);
      this.registerObjectReveal(built.group, 0.56, 0.98, 1.2);
      this.worldGroup.add(built.group);
      this.heroCores.push({
        asset: lm.asset,
        core: built.core,
        light: built.glowLight,
        baseGlow: built.baseGlowIntensity ?? 12,
      });
      this.landmarkAnchors.push({
        landmark: lm,
        pos: new THREE.Vector3(lx, ly + 2.1, lz),
      });
    }

    // 7. Region label anchors
    this.regionAnchors = world.regions.map((r) => ({
      region: r,
      pos: new THREE.Vector3(
        r.x * (WORLD_SIZE / 2),
        Math.max(0.45, this.toWorldY(r.heightAtCenter, waterLevel) + 0.65),
        r.y * (WORLD_SIZE / 2)
      ),
    }));

    // 8. Soft circular particles (dynamic count driven by L(t))
    this.buildParticles(world);

    this.renderer.shadowMap.needsUpdate = true;
    this.revealProgress = this.reducedMotion ? 1 : 0;
    this.worldGroup.position.y = 0;
    this.worldGroup.scale.set(1, 1, 1);
    this.projectLabels(true);
  }

  private buildSlabWalls(world: BuiltWorld): void {
    const { resolution: res, heights, waterLevel, palette } = world;
    const half = WORLD_SIZE / 2;
    const positions: number[] = [];
    const colors: number[] = [];
    const waterPositions: number[] = [];

    const strataTop = new THREE.Color(palette.strataTop);
    const strataMid1 = new THREE.Color(palette.sand).lerp(strataTop, 0.45);
    const strataMid2 = new THREE.Color(palette.strataMid);
    const strataLow = new THREE.Color(palette.rock).lerp(new THREE.Color(palette.strataDeep), 0.5);
    const deepEarth = new THREE.Color(palette.strataDeep);

    const sampleStrata = (y: number, out: THREE.Color) => {
      const band = Math.max(0, Math.min(1, (y - SLAB_BASE_Y) / 4.2));
      if (band > 0.72) out.copy(strataTop).lerp(strataMid1, (1 - band) / 0.28);
      else if (band > 0.48) out.copy(strataMid1).lerp(strataMid2, (0.72 - band) / 0.24);
      else if (band > 0.22) out.copy(strataMid2).lerp(strataLow, (0.48 - band) / 0.26);
      else out.copy(strataLow).lerp(deepEarth, (0.22 - band) / 0.22);
    };

    const c0 = new THREE.Color();
    const c1 = new THREE.Color();
    const c2 = new THREE.Color();
    const c3 = new THREE.Color();

    const getY = (gx: number, gz: number) => Math.max(SLAB_BASE_Y + 0.3, this.toWorldY(heights[gz * res + gx], waterLevel));
    const pushWall = (x0: number, z0: number, y0: number, x1: number, z1: number, y1: number) => {
      for (let l = 0; l < 3; l++) {
        const f0 = l / 3;
        const f1 = (l + 1) / 3;
        const yaT = y0 + (SLAB_BASE_Y - y0) * f0;
        const yaB = y0 + (SLAB_BASE_Y - y0) * f1;
        const ybT = y1 + (SLAB_BASE_Y - y1) * f0;
        const ybB = y1 + (SLAB_BASE_Y - y1) * f1;
        sampleStrata(yaT, c0);
        sampleStrata(ybT, c1);
        sampleStrata(yaB, c2);
        sampleStrata(ybB, c3);
        positions.push(x0, yaT, z0, x1, ybT, z1, x0, yaB, z0);
        colors.push(c0.r, c0.g, c0.b, c1.r, c1.g, c1.b, c2.r, c2.g, c2.b);
        positions.push(x1, ybT, z1, x1, ybB, z1, x0, yaB, z0);
        colors.push(c1.r, c1.g, c1.b, c3.r, c3.g, c3.b, c2.r, c2.g, c2.b);
      }
      if (y0 < 0 || y1 < 0) {
        waterPositions.push(x0, 0, z0, x1, 0, z1, x0, Math.min(0, y0), z0);
        waterPositions.push(x1, 0, z1, x1, Math.min(0, y1), z1, x0, Math.min(0, y0), z0);
      }
    };

    for (let i = 0; i < res - 1; i++) {
      const u0 = (i / (res - 1)) * WORLD_SIZE - half;
      const u1 = ((i + 1) / (res - 1)) * WORLD_SIZE - half;
      pushWall(u0, half, getY(i, res - 1), u1, half, getY(i + 1, res - 1));
      pushWall(u1, -half, getY(i + 1, 0), u0, -half, getY(i, 0));
      pushWall(half, u1, getY(res - 1, i + 1), half, u0, getY(res - 1, i));
      pushWall(-half, u0, getY(0, i), -half, u1, getY(0, i + 1));
    }

    const wallGeo = new THREE.BufferGeometry();
    wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    wallGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    wallGeo.computeVertexNormals();
    const wallMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, flatShading: true, side: THREE.DoubleSide });
    this.registerRevealMaterial(wallMat, 0.28, 0.84);
    this.worldGroup.add(new THREE.Mesh(wallGeo, wallMat));

    const baseGeo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE);
    baseGeo.rotateX(Math.PI / 2);
    const baseMat = new THREE.MeshStandardMaterial({ color: deepEarth, roughness: 1, side: THREE.DoubleSide });
    this.registerRevealMaterial(baseMat, 0.28, 0.84);
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.y = SLAB_BASE_Y;
    this.worldGroup.add(baseMesh);

    if (waterPositions.length > 0) {
      const wsGeo = new THREE.BufferGeometry();
      wsGeo.setAttribute('position', new THREE.Float32BufferAttribute(waterPositions, 3));
      wsGeo.computeVertexNormals();
      const wsMat = new THREE.MeshPhysicalMaterial({
        color: palette.shallowWater,
        transparent: true,
        opacity: 0.55,
        roughness: 0.15,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.registerRevealMaterial(wsMat, 0.34, 0.88);
      this.worldGroup.add(new THREE.Mesh(wsGeo, wsMat));
    }
  }

  private buildInstancedProps(world: BuiltWorld): void {
    const groups = new Map<PropAssetKind, typeof world.props>();
    for (const pr of world.props) {
      const list = groups.get(pr.asset) ?? [];
      list.push(pr);
      groups.set(pr.asset, list);
    }

    const makeMesh = (
      kind: PropAssetKind,
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      yOff: number
    ) => {
      const list = groups.get(kind);
      if (!list || list.length === 0) return;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      im.castShadow = true;
      im.receiveShadow = true;
      list.forEach((pr, idx) => {
        const y = this.toWorldY(pr.z, world.waterLevel) + yOff * pr.scale;
        this.scratchVec.set(pr.x * (WORLD_SIZE / 2), y, pr.y * (WORLD_SIZE / 2));
        this.scratchQuat.setFromAxisAngle(this.scratchYAxis, pr.rotation);
        this.scratchScale.setScalar(pr.scale);
        this.scratchMat.compose(this.scratchVec, this.scratchQuat, this.scratchScale);
        im.setMatrixAt(idx, this.scratchMat);
      });
      im.instanceMatrix.needsUpdate = true;
      if ('opacity' in mat) {
        this.registerRevealMaterial(mat as THREE.Material & { opacity: number }, 0.5, 0.94);
      }
      this.worldGroup.add(im);
    };

    const pineCol = new THREE.Color(world.palette.foliage);
    const treeCol = new THREE.Color(world.palette.foliageAlt);
    const blossomCol = new THREE.Color(world.palette.blossom);
    const flowerCol = new THREE.Color(world.palette.accent).lerp(blossomCol, 0.45);
    const ruinCol = new THREE.Color(world.palette.rock).lerp(new THREE.Color(world.palette.sand), 0.42);
    const lampCol = new THREE.Color(world.palette.accent).lerp(new THREE.Color('#fef3c7'), 0.55);
    const bldgCol = new THREE.Color(world.palette.building);
    makeMesh('pine', new THREE.ConeGeometry(0.18, 0.56, 5), new THREE.MeshStandardMaterial({ color: pineCol, roughness: 0.88, flatShading: true }), 0.26);
    makeMesh('tree', new THREE.DodecahedronGeometry(0.22, 0), new THREE.MeshStandardMaterial({ color: treeCol, roughness: 0.9, flatShading: true }), 0.18);
    makeMesh('sakura_tree', new THREE.DodecahedronGeometry(0.21, 0), new THREE.MeshStandardMaterial({ color: blossomCol, roughness: 0.8, flatShading: true }), 0.2);
    makeMesh('flower_field', new THREE.CylinderGeometry(0.18, 0.2, 0.06, 6), new THREE.MeshStandardMaterial({ color: flowerCol, roughness: 0.75, flatShading: true }), 0.03);
    makeMesh('rock', new THREE.DodecahedronGeometry(0.15, 0), new THREE.MeshStandardMaterial({ color: world.palette.rock, roughness: 0.95, flatShading: true }), 0.07);
    makeMesh('ruin_pillar', new THREE.CylinderGeometry(0.06, 0.07, 0.42, 7), new THREE.MeshStandardMaterial({ color: ruinCol, roughness: 0.9, flatShading: true }), 0.18);
    makeMesh('lamp_post', new THREE.CylinderGeometry(0.03, 0.04, 0.44, 5), new THREE.MeshBasicMaterial({ color: lampCol }), 0.22);
    makeMesh('building', new THREE.BoxGeometry(0.28, 0.65, 0.28), new THREE.MeshStandardMaterial({ color: bldgCol, roughness: 0.5, metalness: 0.4, flatShading: true }), 0.3);
    makeMesh('crystal', new THREE.OctahedronGeometry(0.14, 0), new THREE.MeshPhysicalMaterial({ color: world.palette.accent, emissive: world.palette.accent, emissiveIntensity: 0.65, transparent: true, opacity: 0.78, roughness: 0.1, clearcoat: 1, flatShading: true }), 0.08);
  }

  private buildParticles(world: BuiltWorld): void {
    const kind = world.spec.global.particles;
    if (kind === 'none') return;

    const maxCount = 280;
    const positions = new Float32Array(maxCount * 3);
    for (let i = 0; i < maxCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * WORLD_SIZE;
      positions[i * 3 + 1] = Math.random() * 9 + 0.5;
      positions[i * 3 + 2] = (Math.random() - 0.5) * WORLD_SIZE;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(8, 8, 1, 8, 8, 8);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 16, 16);
    }

    const color =
      kind === 'embers' ? '#fb923c' : kind === 'snow' ? '#ffffff' : kind === 'petals' ? '#fbcfe8' : kind === 'rain' ? '#bae6fd' : '#e2e8f0';
    const mat = new THREE.PointsMaterial({
      color,
      map: new THREE.CanvasTexture(canvas),
      size: kind === 'mist' ? 7 : kind === 'snow' ? 4.2 : 3.4,
      transparent: true,
      opacity: kind === 'mist' ? 0.35 : 0.78,
      sizeAttenuation: false,
      depthWrite: false,
    });

    this.particlePoints = new THREE.Points(geo, mat);
    this.particleBasePositions = positions;
    this.worldGroup.add(this.particlePoints);
  }

  private updateCameraTransform(): void {
    const dist = 34;
    const cosE = Math.cos(this.currentElevation);
    this.camera.position.set(
      this.panX + Math.sin(this.currentAzimuth) * cosE * dist,
      Math.sin(this.currentElevation) * dist,
      this.panZ + Math.cos(this.currentAzimuth) * cosE * dist
    );
    this.camera.lookAt(this.panX, 0.35, this.panZ);
    this.camera.zoom = this.currentZoom;
    this.camera.updateProjectionMatrix();
  }

  private projectLabels(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastProjectionTime < 36) return;
    this.lastProjectionTime = now;
    this.callbacks.onAzimuthChange?.(this.currentAzimuth);

    if (!this.callbacks.onLabelsProjected) return;
    const labels: ProjectedLabel[] = [];

    for (const { region, pos } of this.regionAnchors) {
      this.scratchVec.copy(pos).project(this.camera);
      labels.push({
        id: `rg-${region.type}`,
        text: region.name,
        subtext: `${region.type} · ${region.landform}`,
        kind: 'region',
        x: (this.scratchVec.x * 0.5 + 0.5) * this.width,
        y: (-this.scratchVec.y * 0.5 + 0.5) * this.height,
        visible: this.scratchVec.z >= -1 && this.scratchVec.z <= 1,
      });
    }
    for (const { landmark, pos } of this.landmarkAnchors) {
      this.scratchVec.copy(pos).project(this.camera);
      labels.push({
        id: landmark.id,
        text: landmark.name,
        kind: 'landmark',
        time: landmark.time,
        x: (this.scratchVec.x * 0.5 + 0.5) * this.width,
        y: (-this.scratchVec.y * 0.5 + 0.5) * this.height,
        visible: this.scratchVec.z >= -1 && this.scratchVec.z <= 1,
      });
    }

    // Simple vertical collision nudging so labels never stack
    labels.sort((a, b) => a.y - b.y);
    for (let i = 1; i < labels.length; i++) {
      const prev = labels[i - 1];
      const curr = labels[i];
      if (!prev.visible || !curr.visible) continue;
      if (Math.abs(curr.x - prev.x) < 110 && Math.abs(curr.y - prev.y) < 24) {
        curr.y = prev.y + 24;
      }
    }

    this.callbacks.onLabelsProjected(labels);
  }

  private sampleLoudness(t: number): number {
    const w = this.currentWorld;
    if (!w || w.spec.loudness.values.length === 0) return 0.35;
    const idx = Math.min(w.spec.loudness.values.length - 1, Math.max(0, Math.floor(t * w.spec.loudness.hz)));
    return w.spec.loudness.values[idx];
  }

  private computeBeatPulse(t: number): number {
    const beats = this.currentWorld?.spec.beats;
    if (!beats || beats.length === 0) return 0;
    // Find latest beat <= t
    let lo = 0;
    let hi = beats.length - 1;
    let latest = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (beats[mid] <= t) {
        latest = beats[mid];
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    if (latest < 0) return 0;
    return Math.exp(-(t - latest) / 0.15);
  }

  private loop = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);
    if (document.hidden) return;

    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    const playback = this.getPlayback();
    const world = this.currentWorld;
    const loud = playback.playing ? this.sampleLoudness(playback.currentTime) : 0.25;
    const pulse = !this.reducedMotion && playback.playing ? this.computeBeatPulse(playback.currentTime) : 0;

    this.clockTime += dt * (this.reducedMotion ? 0.5 : 1 + loud * 0.4);

    // Chunked fade-in + lift reveal across all layers (terrain -> slab/water -> props/path/hero)
    if (this.revealProgress < 1) {
      this.revealProgress = Math.min(1, this.revealProgress + dt * 0.46);
      const rp = this.revealProgress;

      for (const chunk of this.terrainChunks) {
        const local = Math.max(0, Math.min(1, (rp - chunk.delay) / 0.32));
        const ease = 1 - Math.pow(1 - local, 3);
        chunk.mat.opacity = ease;
        chunk.mesh.position.y = -1.8 * (1 - ease);
        // Set depthWrite cleanly without triggering a mid-animation shader recompile
        if (local >= 1 && !chunk.mat.depthWrite) {
          chunk.mat.depthWrite = true;
        }
      }

      if (this.waterMaterial) {
        const wp = Math.max(0, Math.min(1, (rp - 0.25) / 0.58));
        this.waterMaterial.uniforms.uOpacity.value = 1 - Math.pow(1 - wp, 3);
      }

      for (const rm of this.revealMaterials) {
        const lp = Math.max(0, Math.min(1, (rp - rm.startAt) / Math.max(0.01, rm.endAt - rm.startAt)));
        const ease = 1 - Math.pow(1 - lp, 3);
        rm.mat.opacity = rm.baseOpacity * ease;
        if (lp >= 1 && !rm.baseTransparent && !rm.mat.depthWrite) {
          rm.mat.depthWrite = true;
        }
      }

      for (const rl of this.revealLights) {
        const lp = Math.max(0, Math.min(1, (rp - rl.startAt) / Math.max(0.01, rl.endAt - rl.startAt)));
        rl.light.intensity = rl.baseIntensity * (1 - Math.pow(1 - lp, 3));
      }

      for (const ro of this.revealObjects) {
        const lp = Math.max(0, Math.min(1, (rp - ro.startAt) / Math.max(0.01, ro.endAt - ro.startAt)));
        const ease = 1 - Math.pow(1 - lp, 3);
        ro.obj.position.y = ro.baseY - 1.2 * (1 - ease);
      }
    }

    if (this.autoOrbit && !this.reducedMotion && this.viewMode === '2.5d') {
      this.targetAzimuth += dt * 0.06;
    }
    const lf = Math.min(1, dt * 6.5);
    this.currentElevation += (this.targetElevation - this.currentElevation) * lf;
    this.currentAzimuth += (this.targetAzimuth - this.currentAzimuth) * lf;
    this.currentZoom += (this.targetZoom - this.currentZoom) * lf;
    this.panX += (this.targetPanX - this.panX) * lf;
    this.panZ += (this.targetPanZ - this.panZ) * lf;
    this.updateCameraTransform();

    if (this.waterMaterial && world) {
      this.waterMaterial.uniforms.uTime.value = this.clockTime;
      this.waterMaterial.uniforms.uBass.value = this.reducedMotion ? 0 : loud * world.spec.global.Lo;
      this.waterMaterial.uniforms.uEnergy.value = loud;
    }

    // Move traveller along the section path strictly synced to audio currentTime
    if (this.traveller && this.pathCurve && world && playback.duration > 0) {
      const progress = Math.max(0, Math.min(1, playback.currentTime / playback.duration));
      this.pathCurve.getPointAt(progress, this.traveller.position);
      this.traveller.position.y += 0.32 + pulse * 0.14;
      this.traveller.scale.setScalar(1 + pulse * 0.28);
      if (this.travellerLight) {
        this.travellerLight.intensity = 5 + pulse * 7;
      }

      const activeSeg = world.spec.timeline.find(
        (s) => playback.currentTime >= s.start && playback.currentTime < s.end
      );
      const secType = activeSeg?.type ?? null;
      if (secType !== this.lastSection) {
        this.lastSection = secType;
        this.callbacks.onActiveSectionChange?.(secType);
      }
    }

    // Subtle beat pulse on hero lamps/cores (no jarring flashes!)
    for (const h of this.heroCores) {
      if (h.light) h.light.intensity = h.baseGlow + pulse * 6.5;
      if (h.core) {
        if (h.asset === 'crystal_spire' || h.asset === 'monolith_ring') {
          h.core.rotation.y += dt * (this.reducedMotion ? 0.15 : 0.45 + loud * 0.8);
        } else if (h.asset === 'lighthouse_fort') {
          h.core.rotation.y += dt * (this.reducedMotion ? 0.25 : 0.85);
        }
      }
    }

    // Dynamic particle count = N_max * (0.2 + 0.8 * L(t))
    if (this.particlePoints && this.particleBasePositions && world) {
      const geo = this.particlePoints.geometry;
      const total = this.particleBasePositions.length / 3;
      const visibleCount = Math.floor(total * (0.2 + 0.8 * loud));
      geo.setDrawRange(0, visibleCount);

      const posAttr = geo.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const pKind = world.spec.global.particles;
      const fallSpeed = pKind === 'embers' ? -1.4 : pKind === 'rain' ? 4.4 : 0.9;
      for (let i = 0; i < total; i++) {
        arr[i * 3 + 1] -= dt * fallSpeed * (0.6 + loud * 0.7);
        if (arr[i * 3 + 1] < 0.2) arr[i * 3 + 1] = 9.0;
        if (arr[i * 3 + 1] > 9.3) arr[i * 3 + 1] = 0.3;
      }
      posAttr.needsUpdate = true;
    }

    this.renderer.render(this.scene, this.camera);
    this.projectLabels();

    this.fpsFrames++;
    if (now - this.fpsLastReport >= 500) {
      this.callbacks.onFPS?.(Math.round((this.fpsFrames * 1000) / (now - this.fpsLastReport)));
      this.fpsFrames = 0;
      this.fpsLastReport = now;
    }
  };

  public dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('resize', this.onResize);
    this.clearWorld();
    this.renderer.dispose();
    if (dom.parentNode === this.container) this.container.removeChild(dom);
  }
}

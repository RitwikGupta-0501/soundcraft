import * as THREE from 'three';
import { Landmark, LiveAudioFrame, QualityMode, RegionLabel, ViewMode, WeatherType, WorldMap } from '../types';
import { BIOME_INDEX } from '../world/generator';
import { createHeroStructure, BuiltHero } from './heroStructures';
import { createLandmarkMesh } from './landmarks';
import { WATER_FRAGMENT_SHADER, WATER_VERTEX_SHADER } from './shaders/water';

const WORLD_SIZE = 22;
const CUBE_BASE_Y = -2.6;

export interface ProjectedLandmark {
  landmark: Landmark;
  x: number;
  y: number;
  visible: boolean;
}

export interface ProjectedRegion {
  region: RegionLabel;
  x: number;
  y: number;
  visible: boolean;
}

export interface EngineCallbacks {
  onFPS?: (fps: number) => void;
  onLandmarksProjected?: (items: ProjectedLandmark[]) => void;
  onRegionsProjected?: (items: ProjectedRegion[]) => void;
  onAzimuthChange?: (azimuthRad: number) => void;
  onActiveWeatherChange?: (weather: WeatherType, label: string) => void;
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
  private heroVisual: BuiltHero | null = null;
  private baseSkyColor = new THREE.Color('#182436');
  private stormSkyColor = new THREE.Color('#0c111b');
  private currentSkyColor = new THREE.Color('#182436');
  private lightningFlash = 0;
  private lastLightningTime = 0;
  private boltLine: THREE.Line | null = null;
  private boltLight: THREE.PointLight | null = null;
  private activeWeather: WeatherType = 'clear';
  private activeWeatherLabel = 'clear';
  private targetParticleColor = new THREE.Color('#fff4de');
  private currParticleColor = new THREE.Color('#fff4de');
  private targetParticleSize = 2.6;
  private currParticleSize = 2.6;
  private targetParticleOpacity = 0.3;
  private currParticleOpacity = 0.3;
  private targetWeatherSpeed = 0.7;
  private currWeatherSpeed = 0.7;
  private targetWindX = 0.25;
  private currWindX = 0.25;
  private currStorminess = 0;
  private landmarkBeacons: Array<{
    group: THREE.Group;
    ring: THREE.Mesh;
    beacon?: THREE.Mesh;
    landmark: Landmark;
  }> = [];
  private regionAnchors: Array<{ pos: THREE.Vector3; region: RegionLabel }> = [];
  private weatherPoints: THREE.Points | null = null;
  private weatherVelocities: Float32Array | null = null;
  private currentWorld: WorldMap | null = null;

  private viewMode: ViewMode = '2.5d';
  private quality: QualityMode = 'high';
  private rafId: number | null = null;
  private disposed = false;

  // Camera orbit / pan / zoom state
  private targetElevation = 0.72;
  private currentElevation = 0.72;
  private targetAzimuth = Math.PI * 0.25;
  private currentAzimuth = Math.PI * 0.25;
  private targetZoom = 1.05;
  private currentZoom = 1.05;
  private panX = 0;
  private panZ = 0;
  private targetPanX = 0;
  private targetPanZ = 0;
  private autoOrbit = true;

  // Pointer drag state
  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private getAudioFrame: () => LiveAudioFrame;
  private callbacks: EngineCallbacks;

  // Scratch objects to avoid GC in animation loop
  private readonly scratchVec = new THREE.Vector3();
  private readonly scratchMat = new THREE.Matrix4();
  private readonly scratchQuat = new THREE.Quaternion();
  private readonly scratchScale = new THREE.Vector3();
  private readonly scratchColor = new THREE.Color();
  private readonly scratchYAxis = new THREE.Vector3(0, 1, 0);

  private clockTime = 0;
  private lastFrameTime = performance.now();
  private fpsFrames = 0;
  private fpsLastReport = performance.now();
  private width = 1;
  private height = 1;
  private frustumSize = 26.5;
  private lastProjectionTime = 0;

  constructor(
    container: HTMLElement,
    getAudioFrame: () => LiveAudioFrame,
    callbacks: EngineCallbacks = {}
  ) {
    this.container = container;
    this.getAudioFrame = getAudioFrame;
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
    this.renderer.toneMappingExposure = 1.08;

    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#182436');
    this.scene.fog = new THREE.FogExp2('#182436', 0.003);

    const aspect = this.width / this.height;
    this.camera = new THREE.OrthographicCamera(
      (-this.frustumSize * aspect) / 2,
      (this.frustumSize * aspect) / 2,
      this.frustumSize / 2,
      -this.frustumSize / 2,
      0.1,
      120
    );

    this.ambientLight = new THREE.HemisphereLight('#c4d4e4', '#2c3947', 0.95);
    this.scene.add(this.ambientLight);

    this.sunLight = new THREE.DirectionalLight('#fff9ef', 1.65);
    this.sunLight.position.set(14, 22, 12);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 60;
    const sc = 12;
    this.sunLight.shadow.camera.left = -sc;
    this.sunLight.shadow.camera.right = sc;
    this.sunLight.shadow.camera.top = sc;
    this.sunLight.shadow.camera.bottom = -sc;
    this.sunLight.shadow.bias = -0.0008;
    this.scene.add(this.sunLight);

    // Soft side fill light opposite the sun so vertical cutaway strata never crush to black
    const fillLight = new THREE.DirectionalLight('#cbd5e1', 0.58);
    fillLight.position.set(-16, 10, -14);
    this.scene.add(fillLight);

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
      const panFactor = 0.022 / this.currentZoom;
      this.targetPanX = Math.max(-6, Math.min(6, this.targetPanX - dx * panFactor));
      this.targetPanZ = Math.max(-6, Math.min(6, this.targetPanZ - dy * panFactor));
    } else {
      this.targetAzimuth -= dx * 0.0065;
      this.targetElevation = Math.max(0.32, Math.min(1.42, this.targetElevation + dy * 0.005));
    }
  };

  private onPointerUp = (): void => {
    this.isDragging = false;
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 0.92 : 1.08;
    this.targetZoom = Math.max(0.55, Math.min(2.8, this.targetZoom * factor));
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
    this.camera.updateProjectionMatrix();
  };

  public setViewMode(mode: ViewMode): void {
    this.viewMode = mode;
    if (this.currentWorld) {
      this.scene.fog = new THREE.FogExp2(this.currentWorld.palette.fog, mode === '2d' ? 0.0 : 0.003);
    }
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
      this.targetZoom = 1.08;
      this.autoOrbit = true;
    }
  }

  public setQuality(quality: QualityMode): void {
    this.quality = quality;
    const dpr = quality === 'high' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    this.renderer.setPixelRatio(dpr);
    this.renderer.shadowMap.enabled = quality === 'high';
    this.renderer.shadowMap.needsUpdate = true;
    if (this.currentWorld) {
      this.setWorld(this.currentWorld);
    }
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
        if (Array.isArray(mat)) {
          mat.forEach((m) => m.dispose());
        } else {
          mat?.dispose();
        }
      }
    });
    this.worldGroup.clear();
    if (this.heightTexture) {
      this.heightTexture.dispose();
      this.heightTexture = null;
    }
    this.waterMaterial = null;
    this.heroVisual = null;
    this.boltLine = null;
    this.boltLight = null;
    this.landmarkBeacons = [];
    this.regionAnchors = [];
    this.weatherPoints = null;
    this.weatherVelocities = null;
  }

  public setWorld(world: WorldMap): void {
    this.clearWorld();
    this.currentWorld = world;
    const p = world.palette;

    // Clean neutral lighting so biome colors stay crisp and true
    this.baseSkyColor.set(p.sky);
    this.currentSkyColor.copy(this.baseSkyColor);
    this.scene.background = this.currentSkyColor;
    this.scene.fog = new THREE.FogExp2(p.fog, this.viewMode === '2d' ? 0.0 : 0.003);
    this.sunLight.color.set('#fff9ef');
    this.ambientLight.color.set('#c4d4e4');
    this.ambientLight.groundColor.set('#2c3947');

    // 1. Single Terrain Mesh with Vertex Colors + Subtle Contour Rings
    const res = world.resolution;
    const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, res - 1, res - 1);
    geo.rotateX(-Math.PI / 2);

    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(posAttr.count * 3);

    const biomeColors = [
      new THREE.Color(p.deepWater),
      new THREE.Color(p.shallowWater),
      new THREE.Color(p.sand),
      new THREE.Color(p.meadow),
      new THREE.Color(p.forest),
      new THREE.Color(p.highland),
      new THREE.Color(p.rock),
      new THREE.Color(p.snow),
      new THREE.Color(p.volcanic),
    ];

    const yScale = world.elevationScale * 2.5;
    const texData = new Uint8Array(res * res * 4);

    // Unified visual-only terrain blending on a cloned height buffer so every
    // centerpiece sits flush and merges seamlessly into the earth (Stage 1 stays pure!)
    const renderHeights = new Float32Array(world.heights);
    const volcanicMask = new Float32Array(res * res);
    const plazaMask = new Float32Array(res * res);
    const heroKind = world.hero?.kind;

    if (world.hero) {
      const hx = world.hero.x;
      const hz = world.hero.z;

      if (heroKind === 'volcano') {
        const outerR = 0.21;
        const rimH = Math.min(1.0, Math.max(world.hero.height + 0.16, 0.92));
        const pitH = rimH - 0.19;
        for (let gz = 0; gz < res; gz++) {
          const nz = gz / (res - 1) - 0.5;
          for (let gx = 0; gx < res; gx++) {
            const nx = gx / (res - 1) - 0.5;
            const d = Math.hypot(nx - hx, nz - hz);
            if (d >= outerR) continue;
            const idx = gz * res + gx;
            const u = d / outerR;
            if (u <= 0.26) {
              const innerT = u / 0.26;
              renderHeights[idx] = pitH + (rimH - pitH) * (innerT * innerT);
              volcanicMask[idx] = 1.0;
            } else {
              const slopeT = (u - 0.26) / 0.74;
              const smooth = Math.pow(1 - slopeT, 1.85);
              renderHeights[idx] = renderHeights[idx] * (1 - smooth) + rimH * smooth;
              volcanicMask[idx] = Math.min(1, smooth * 1.25);
            }
          }
        }
      } else if (
        heroKind === 'skyline_city' ||
        heroKind === 'citadel' ||
        heroKind === 'village' ||
        heroKind === 'alpine_sanctuary' ||
        heroKind === 'monolith_ring' ||
        heroKind === 'radio_tower' ||
        heroKind === 'giant_tree'
      ) {
        const flatR = heroKind === 'skyline_city' || heroKind === 'village' ? 0.068 : 0.048;
        const blendR = flatR + 0.065;
        const targetH = Math.max(world.seaLevel + 0.06, world.hero.height);
        for (let gz = 0; gz < res; gz++) {
          const nz = gz / (res - 1) - 0.5;
          for (let gx = 0; gx < res; gx++) {
            const nx = gx / (res - 1) - 0.5;
            const d = Math.hypot(nx - hx, nz - hz);
            if (d >= blendR) continue;
            const idx = gz * res + gx;
            if (d <= flatR) {
              renderHeights[idx] = targetH;
              plazaMask[idx] = 1.0;
            } else {
              const t = (d - flatR) / (blendR - flatR);
              const smooth = 1 - t * t * (3 - 2 * t);
              renderHeights[idx] = renderHeights[idx] * (1 - smooth) + targetH * smooth;
              plazaMask[idx] = smooth;
            }
          }
        }
      }
    }

    const lavaRimColor = new THREE.Color('#ff5519');
    const basaltColor = new THREE.Color('#2c2226');
    const plazaTint =
      heroKind === 'skyline_city' || heroKind === 'radio_tower'
        ? new THREE.Color('#475569')
        : heroKind === 'giant_tree'
        ? new THREE.Color(p.forest).lerp(new THREE.Color(p.meadow), 0.35)
        : heroKind === 'village'
        ? new THREE.Color(p.sand).lerp(new THREE.Color(p.meadow), 0.45)
        : new THREE.Color(p.rock).lerp(new THREE.Color('#cbd5e1'), 0.25);
    const crystalGroundColor = new THREE.Color(p.accent).lerp(new THREE.Color(p.rock), 0.55);
    const hasCrystalSpire = heroKind === 'crystal_spire';
    const chx = world.hero?.x ?? 0;
    const chz = world.hero?.z ?? 0;

    for (let i = 0; i < posAttr.count; i++) {
      const h = renderHeights[i];
      const biome = world.biomes[i];
      const y = (h - world.seaLevel) * yScale;
      posAttr.setY(i, Math.max(-0.55, y));

      const hv = Math.max(0, Math.min(255, Math.round(h * 255)));
      texData[i * 4] = hv;
      texData[i * 4 + 1] = hv;
      texData[i * 4 + 2] = hv;
      texData[i * 4 + 3] = 255;

      const baseCol = biomeColors[biome] ?? biomeColors[BIOME_INDEX.meadow];
      this.scratchColor.copy(baseCol);

      if (h > world.seaLevel) {
        const contour = Math.abs(((h * 18) % 1) - 0.5);
        if (contour < 0.035) {
          this.scratchColor.multiplyScalar(0.84);
        } else {
          this.scratchColor.multiplyScalar(0.92 + h * 0.18);
        }
      }

      const vm = volcanicMask[i];
      if (vm > 0.01) {
        this.scratchColor.lerp(basaltColor, Math.min(1, vm * 0.92));
        if (vm > 0.92) {
          this.scratchColor.lerp(lavaRimColor, (vm - 0.92) * 5.0);
        }
      }

      const pm = plazaMask[i];
      if (pm > 0.01) {
        this.scratchColor.lerp(plazaTint, pm * 0.62);
      }

      // Soft mineral sheen blending crystal_spire naturally into surrounding rock
      if (hasCrystalSpire) {
        const vx = (i % res) / (res - 1) - 0.5;
        const vz = Math.floor(i / res) / (res - 1) - 0.5;
        const cd = Math.hypot(vx - chx, vz - chz);
        if (cd < 0.12) {
          const glowT = Math.pow(1 - cd / 0.12, 1.8) * 0.65;
          this.scratchColor.lerp(crystalGroundColor, glowT);
        }
      }

      colors[i * 3] = this.scratchColor.r;
      colors[i * 3 + 1] = this.scratchColor.g;
      colors[i * 3 + 2] = this.scratchColor.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.04,
      flatShading: true,
      side: THREE.DoubleSide,
    });
    const terrainMesh = new THREE.Mesh(geo, terrainMat);
    terrainMesh.receiveShadow = true;
    terrainMesh.castShadow = this.quality === 'high';
    this.worldGroup.add(terrainMesh);

    // Compact heightmap DataTexture for animated shoreline foam
    const heightTex = new THREE.DataTexture(texData, res, res, THREE.RGBAFormat);
    heightTex.magFilter = THREE.LinearFilter;
    heightTex.minFilter = THREE.LinearFilter;
    heightTex.wrapS = THREE.ClampToEdgeWrapping;
    heightTex.wrapT = THREE.ClampToEdgeWrapping;
    heightTex.needsUpdate = true;
    this.heightTexture = heightTex;

    // 2. River / lava-fed flow hugging the MORPHED renderHeights (never pokes through volcano!)
    if (world.river.length > 3) {
      const hasVolcano = world.hero?.kind === 'volcano';
      const hx = world.hero?.x ?? 0;
      const hz = world.hero?.z ?? 0;
      const rimDist = 0.055; // inner caldera edge in normalized coords

      let filtered = world.river;
      if (hasVolcano) {
        filtered = world.river.filter((pt) => Math.hypot(pt.x - hx, pt.z - hz) >= 0.1);
        // Smoothly bridge from the outer caldera rim down toward the first outside river point
        if (filtered.length >= 2) {
          const first = filtered[0];
          const dx = first.x - hx;
          const dz = first.z - hz;
          const len = Math.hypot(dx, dz) || 0.01;
          const ux = dx / len;
          const uz = dz / len;
          const bridge: Array<{ x: number; z: number }> = [
            { x: hx + ux * rimDist, z: hz + uz * rimDist },
            { x: hx + ux * (rimDist + 0.025), z: hz + uz * (rimDist + 0.025) },
          ];
          filtered = [...bridge, ...filtered];
        }
      }

      if (filtered.length > 3) {
        const riverPts = filtered.map((pt) => {
          const gx = Math.max(0, Math.min(res - 1, Math.round((pt.x + 0.5) * (res - 1))));
          const gz = Math.max(0, Math.min(res - 1, Math.round((pt.z + 0.5) * (res - 1))));
          const h = renderHeights[gz * res + gx];
          const y = Math.max(0.05, (h - world.seaLevel) * yScale + 0.075);
          return new THREE.Vector3(pt.x * WORLD_SIZE, y, pt.z * WORLD_SIZE);
        });
        const curve = new THREE.CatmullRomCurve3(riverPts);
        const tubeGeo = new THREE.TubeGeometry(curve, Math.max(20, riverPts.length * 3), 0.1, 6, false);
        // Slightly flatten vertically so it reads as a stream, not a round pipe
        const tPos = tubeGeo.attributes.position as THREE.BufferAttribute;
        const tCol = new Float32Array(tPos.count * 3);
        const hotCol = new THREE.Color('#ff5a1f');
        const coolCol = new THREE.Color(p.shallowWater).lerp(new THREE.Color('#ffffff'), 0.14);
        const cTmp = new THREE.Color();

        for (let i = 0; i < tPos.count; i++) {
          const vx = tPos.getX(i);
          const vz = tPos.getZ(i);
          const nx = vx / WORLD_SIZE;
          const nz = vz / WORLD_SIZE;
          if (hasVolcano) {
            const d = Math.hypot(nx - hx, nz - hz);
            const coolT = Math.max(0, Math.min(1, (d - 0.05) / 0.17));
            cTmp.copy(hotCol).lerp(coolCol, coolT);
          } else {
            cTmp.copy(coolCol);
          }
          tCol[i * 3] = cTmp.r;
          tCol[i * 3 + 1] = cTmp.g;
          tCol[i * 3 + 2] = cTmp.b;
        }
        tubeGeo.setAttribute('color', new THREE.BufferAttribute(tCol, 3));

        const riverMat = new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.22,
          metalness: 0.12,
          emissive: hasVolcano ? '#3b150a' : p.shallowWater,
          emissiveIntensity: 0.35,
        });
        const riverMesh = new THREE.Mesh(tubeGeo, riverMat);
        this.worldGroup.add(riverMesh);
      }
    }

    // 3. GPU-Animated Water Plane BOUNDED cleanly to the diorama cube
    const waterSegs = this.quality === 'high' ? 52 : 24;
    const waterGeo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, waterSegs, waterSegs);
    this.waterMaterial = new THREE.ShaderMaterial({
      vertexShader: WATER_VERTEX_SHADER,
      fragmentShader: WATER_FRAGMENT_SHADER,
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uBass: { value: 0 },
        uEnergy: { value: 0 },
        uHeightMap: { value: heightTex },
        uSeaLevel: { value: world.seaLevel },
        uWorldSize: { value: WORLD_SIZE },
        uDeepColor: { value: new THREE.Color(p.deepWater) },
        uShallowColor: { value: new THREE.Color(p.shallowWater) },
      },
    });
    const waterMesh = new THREE.Mesh(waterGeo, this.waterMaterial);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.y = 0;
    this.worldGroup.add(waterMesh);

    // 3b. Diorama Cube Cutaway Walls (layered geological strata + water slice + bottom cap)
    this.buildCubeFrame(world, yScale, renderHeights);

    // 4. Instanced Props
    this.buildInstancedProps(world, yScale);

    // 4b. Optional Hero Centerpiece (for volcano, seat directly inside the carved caldera!)
    const accentCol = new THREE.Color(p.accent);
    if (world.hero) {
      let heroY =
        world.hero.kind === 'sunken_arch' || world.hero.kind === 'sunken_city'
          ? 0.0
          : Math.max(0.08, (world.hero.height - world.seaLevel) * yScale);
      if (world.hero.kind === 'volcano') {
        const gx = Math.max(0, Math.min(res - 1, Math.round((world.hero.x + 0.5) * (res - 1))));
        const gz = Math.max(0, Math.min(res - 1, Math.round((world.hero.z + 0.5) * (res - 1))));
        heroY = Math.max(0.2, (renderHeights[gz * res + gx] - world.seaLevel) * yScale);
      }
      this.heroVisual = createHeroStructure(world.hero.kind, accentCol, this.quality === 'high');
      this.heroVisual.group.position.set(
        world.hero.x * WORLD_SIZE,
        heroY,
        world.hero.z * WORLD_SIZE
      );
      this.worldGroup.add(this.heroVisual.group);
    }

    // 5. Distinct Procedural 3D Landmark Models
    const orderedLandmarks = [...world.landmarks].sort((a, b) => a.t - b.t);
    const trailPts: THREE.Vector3[] = [];

    for (const lm of orderedLandmarks) {
      const y = Math.max(0.08, (lm.height - world.seaLevel) * yScale);
      const lx = lm.x * WORLD_SIZE;
      const lz = lm.z * WORLD_SIZE;

      const built = createLandmarkMesh(lm.kind, accentCol, lm.intensity, this.quality === 'high');
      built.group.position.set(lx, y, lz);
      this.worldGroup.add(built.group);
      this.landmarkBeacons.push({
        group: built.group,
        ring: built.ring,
        beacon: built.beacon,
        landmark: lm,
      });

      trailPts.push(new THREE.Vector3(lx, y + 0.14, lz));
    }

    // 6. Dashed Song-Journey Trail draped over the terrain
    if (trailPts.length >= 2) {
      const smoothCurve = new THREE.CatmullRomCurve3(trailPts);
      const sampled = smoothCurve.getPoints(trailPts.length * 14).map((pt) => {
        const nx = pt.x / WORLD_SIZE;
        const nz = pt.z / WORLD_SIZE;
        const gx = Math.max(0, Math.min(res - 1, Math.round((nx + 0.5) * (res - 1))));
        const gz = Math.max(0, Math.min(res - 1, Math.round((nz + 0.5) * (res - 1))));
        const h = world.heights[gz * res + gx];
        const terrainY = Math.max(0.06, (h - world.seaLevel) * yScale + 0.16);
        return new THREE.Vector3(pt.x, Math.max(terrainY, pt.y * 0.2 + terrainY * 0.8), pt.z);
      });
      const trailGeo = new THREE.BufferGeometry().setFromPoints(sampled);
      const trailMat = new THREE.LineDashedMaterial({
        color: '#fef3c7',
        dashSize: 0.36,
        gapSize: 0.22,
        transparent: true,
        opacity: 0.82,
      });
      const trailLine = new THREE.Line(trailGeo, trailMat);
      trailLine.computeLineDistances();
      this.worldGroup.add(trailLine);
    }

    // 7. Store region label anchors
    this.regionAnchors = world.regions.map((region) => ({
      region,
      pos: new THREE.Vector3(
        region.x * WORLD_SIZE,
        Math.max(0.3, (region.height - world.seaLevel) * yScale + 0.45),
        region.z * WORLD_SIZE
      ),
    }));

    // 8. Weather particles
    this.activeWeather = world.weather;
    this.activeWeatherLabel = world.weatherTimeline[0]?.label ?? world.weather;
    this.callbacks.onActiveWeatherChange?.(this.activeWeather, this.activeWeatherLabel);
    this.buildWeather(world);

    this.renderer.shadowMap.needsUpdate = true;
    this.projectOverlays(true);
  }

  private buildCubeFrame(world: WorldMap, yScale: number, renderHeights: Float32Array): void {
    const res = world.resolution;
    const half = WORLD_SIZE / 2;
    const positions: number[] = [];
    const colors: number[] = [];

    // Crisp museum-diorama geological strata (never crushes to black!)
    const strataTop = new THREE.Color('#8c664a');    // warm topsoil / clay
    const strataMid1 = new THREE.Color('#b08d69');   // sandstone band
    const strataMid2 = new THREE.Color('#78716c');   // warm shale
    const strataLow = new THREE.Color('#57534e');    // deep bedrock
    const deepEarth = new THREE.Color('#3f4650');    // bottom slab

    const sampleStrata = (y: number, target: THREE.Color): void => {
      const band = Math.max(0, Math.min(1, (y - CUBE_BASE_Y) / 4.2));
      if (band > 0.72) target.copy(strataTop).lerp(strataMid1, (1 - band) / 0.28);
      else if (band > 0.48) target.copy(strataMid1).lerp(strataMid2, (0.72 - band) / 0.24);
      else if (band > 0.22) target.copy(strataMid2).lerp(strataLow, (0.48 - band) / 0.26);
      else target.copy(strataLow).lerp(deepEarth, (0.22 - band) / 0.22);
    };

    const colTopA = new THREE.Color();
    const colTopB = new THREE.Color();
    const colMidA = new THREE.Color();
    const colMidB = new THREE.Color();

    const getTerrainY = (gx: number, gz: number) =>
      Math.max(-0.55, (renderHeights[gz * res + gx] - world.seaLevel) * yScale);

    // Subdivide each vertical wall strip into 3 strata segments for smooth horizontal bands
    const layers = 3;
    const pushWall = (
      x0: number, z0: number, y0: number,
      x1: number, z1: number, y1: number
    ) => {
      for (let l = 0; l < layers; l++) {
        const f0 = l / layers;
        const f1 = (l + 1) / layers;
        const yaTop = y0 + (CUBE_BASE_Y - y0) * f0;
        const yaBot = y0 + (CUBE_BASE_Y - y0) * f1;
        const ybTop = y1 + (CUBE_BASE_Y - y1) * f0;
        const ybBot = y1 + (CUBE_BASE_Y - y1) * f1;

        sampleStrata(yaTop, colTopA);
        sampleStrata(ybTop, colTopB);
        sampleStrata(yaBot, colMidA);
        sampleStrata(ybBot, colMidB);

        // Triangle 1
        positions.push(x0, yaTop, z0, x1, ybTop, z1, x0, yaBot, z0);
        colors.push(colTopA.r, colTopA.g, colTopA.b, colTopB.r, colTopB.g, colTopB.b, colMidA.r, colMidA.g, colMidA.b);
        // Triangle 2
        positions.push(x1, ybTop, z1, x1, ybBot, z1, x0, yaBot, z0);
        colors.push(colTopB.r, colTopB.g, colTopB.b, colMidB.r, colMidB.g, colMidB.b, colMidA.r, colMidA.g, colMidA.b);
      }
    };

    const waterPositions: number[] = [];
    const pushWaterSlice = (
      x0: number, z0: number, y0: number,
      x1: number, z1: number, y1: number
    ) => {
      if (y0 >= 0 && y1 >= 0) return;
      const b0 = Math.min(0, y0);
      const b1 = Math.min(0, y1);
      waterPositions.push(x0, 0, z0, x1, 0, z1, x0, b0, z0);
      waterPositions.push(x1, 0, z1, x1, b1, z1, x0, b0, z0);
    };

    for (let i = 0; i < res - 1; i++) {
      const u0 = (i / (res - 1)) * WORLD_SIZE - half;
      const u1 = ((i + 1) / (res - 1)) * WORLD_SIZE - half;
      const f0 = getTerrainY(i, res - 1);
      const f1 = getTerrainY(i + 1, res - 1);
      const b0 = getTerrainY(i + 1, 0);
      const b1 = getTerrainY(i, 0);
      const r0 = getTerrainY(res - 1, i + 1);
      const r1 = getTerrainY(res - 1, i);
      const l0 = getTerrainY(0, i);
      const l1 = getTerrainY(0, i + 1);
      // Solid strata cutaway walls
      pushWall(u0, half, f0, u1, half, f1);
      pushWall(u1, -half, b0, u0, -half, b1);
      pushWall(half, u1, r0, half, u0, r1);
      pushWall(-half, u0, l0, -half, u1, l1);
      // Water cutaway ONLY where terrain is actually submerged below sea level (y = 0)
      pushWaterSlice(u0, half + 0.008, f0, u1, half + 0.008, f1);
      pushWaterSlice(u1, -half - 0.008, b0, u0, -half - 0.008, b1);
      pushWaterSlice(half + 0.008, u1, r0, half + 0.008, u0, r1);
      pushWaterSlice(-half - 0.008, u0, l0, -half - 0.008, u1, l1);
    }

    const wallGeo = new THREE.BufferGeometry();
    wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    wallGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    wallGeo.computeVertexNormals();
    const wallMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.04,
      flatShading: true,
      side: THREE.DoubleSide,
    });
    const wallMesh = new THREE.Mesh(wallGeo, wallMat);
    wallMesh.receiveShadow = true;
    this.worldGroup.add(wallMesh);

    // Bottom bedrock cap
    const baseGeo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE);
    baseGeo.rotateX(Math.PI / 2);
    const baseMat = new THREE.MeshStandardMaterial({ color: deepEarth, roughness: 1, side: THREE.DoubleSide });
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.y = CUBE_BASE_Y;
    this.worldGroup.add(baseMesh);

    // Exact perimeter-clipped translucent water slice (zero overlap over solid land!)
    if (waterPositions.length > 0) {
      const wsGeo = new THREE.BufferGeometry();
      wsGeo.setAttribute('position', new THREE.Float32BufferAttribute(waterPositions, 3));
      wsGeo.computeVertexNormals();
      const waterSideMat = new THREE.MeshPhysicalMaterial({
        color: world.palette.shallowWater,
        transparent: true,
        opacity: 0.52,
        roughness: 0.15,
        metalness: 0.05,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const wsMesh = new THREE.Mesh(wsGeo, waterSideMat);
      this.worldGroup.add(wsMesh);
    }

    // Remove the floating y=0 box wireframe so nothing draws over the solid strata walls
  }

  private buildInstancedProps(world: WorldMap, yScale: number): void {
    const p = world.palette;
    const cap = this.quality === 'high' ? world.props.length : Math.floor(world.props.length * 0.45);
    const props = world.props.slice(0, cap);

    const byKind: Record<string, typeof props> = {
      tree: [],
      pine: [],
      rock: [],
      crystal: [],
    };
    for (const pr of props) byKind[pr.kind].push(pr);

    const makeInstanced = (
      items: typeof props,
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      yOffset: number
    ) => {
      if (items.length === 0) return;
      const im = new THREE.InstancedMesh(geo, mat, items.length);
      im.castShadow = this.quality === 'high';
      im.receiveShadow = this.quality === 'high';
      items.forEach((pr, idx) => {
        const y = (pr.y - world.seaLevel) * yScale + yOffset * pr.scale;
        this.scratchVec.set(pr.x * WORLD_SIZE, y, pr.z * WORLD_SIZE);
        this.scratchQuat.setFromAxisAngle(this.scratchYAxis, pr.rotation);
        this.scratchScale.setScalar(pr.scale);
        this.scratchMat.compose(this.scratchVec, this.scratchQuat, this.scratchScale);
        im.setMatrixAt(idx, this.scratchMat);
      });
      im.instanceMatrix.needsUpdate = true;
      this.worldGroup.add(im);
    };

    makeInstanced(
      byKind.tree,
      new THREE.DodecahedronGeometry(0.18, 0),
      new THREE.MeshStandardMaterial({ color: p.forest, roughness: 0.9, flatShading: true }),
      0.16
    );
    makeInstanced(
      byKind.pine,
      new THREE.ConeGeometry(0.15, 0.44, 5),
      new THREE.MeshStandardMaterial({ color: p.forest, roughness: 0.85, flatShading: true }),
      0.21
    );
    makeInstanced(
      byKind.rock,
      new THREE.DodecahedronGeometry(0.15, 0),
      new THREE.MeshStandardMaterial({ color: p.rock, roughness: 0.95, flatShading: true }),
      0.08
    );
    makeInstanced(
      byKind.crystal,
      new THREE.OctahedronGeometry(0.14, 0),
      new THREE.MeshPhysicalMaterial({
        color: p.accent,
        emissive: p.accent,
        emissiveIntensity: 0.72,
        transparent: true,
        opacity: 0.78,
        roughness: 0.1,
        metalness: 0.1,
        clearcoat: 1.0,
        clearcoatRoughness: 0.1,
        flatShading: true,
      }),
      0.06
    );
  }

  private spawnLightningBolt(): void {
    if (!this.currentWorld) return;
    // Remove previous bolt if still mounted
    if (this.boltLine) {
      this.worldGroup.remove(this.boltLine);
      this.boltLine.geometry.dispose();
      (this.boltLine.material as THREE.Material).dispose();
      this.boltLine = null;
    }
    if (this.boltLight) {
      this.worldGroup.remove(this.boltLight);
      this.boltLight = null;
    }

    // Strike a real high landmark, hero, or random point on the terrain
    const yScale = this.currentWorld.elevationScale * 2.5;
    let tx = (Math.random() - 0.5) * WORLD_SIZE * 0.65;
    let tz = (Math.random() - 0.5) * WORLD_SIZE * 0.65;
    let ty = 1.0;

    if (this.currentWorld.hero && Math.random() < 0.45) {
      tx = this.currentWorld.hero.x * WORLD_SIZE;
      tz = this.currentWorld.hero.z * WORLD_SIZE;
      ty = Math.max(0.2, (this.currentWorld.hero.height - this.currentWorld.seaLevel) * yScale);
    } else if (this.currentWorld.landmarks.length > 0) {
      const lm =
        this.currentWorld.landmarks[
          Math.floor(Math.random() * this.currentWorld.landmarks.length)
        ];
      tx = lm.x * WORLD_SIZE;
      tz = lm.z * WORLD_SIZE;
      ty = Math.max(0.2, (lm.height - this.currentWorld.seaLevel) * yScale);
    }

    const skyY = 12.5;
    const segments = 9;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= segments; i++) {
      const f = i / segments;
      const jitter = i === 0 || i === segments ? 0 : (1 - Math.abs(f - 0.5)) * 1.15;
      pts.push(
        new THREE.Vector3(
          tx + (Math.random() - 0.5) * jitter,
          skyY * (1 - f) + ty * f,
          tz + (Math.random() - 0.5) * jitter
        )
      );
    }

    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color: '#e0f2fe',
      transparent: true,
      opacity: 1,
    });
    const line = new THREE.Line(geo, mat);
    this.boltLine = line;
    this.worldGroup.add(line);

    const flashLight = new THREE.PointLight('#bae6fd', 18, 16);
    flashLight.position.set(tx, ty + 0.8, tz);
    this.boltLight = flashLight;
    this.worldGroup.add(flashLight);
  }

  private applyWeatherVisuals(weather: WeatherType, instant = false): void {
    if (!this.currentWorld) return;
    const color =
      weather === 'embers'
        ? '#ff9447'
        : weather === 'snow'
        ? '#ffffff'
        : weather === 'storm' || weather === 'rain'
        ? '#a7c8eb'
        : this.currentWorld.palette.sunColor;
    const size =
      weather === 'mist'
        ? 6.5
        : weather === 'embers'
        ? 4.2
        : weather === 'snow'
        ? 3.8
        : weather === 'storm' || weather === 'rain'
        ? 3.2
        : 2.6;
    const opacity = weather === 'clear' ? 0.3 : weather === 'mist' ? 0.38 : 0.78;
    const speed =
      weather === 'storm' ? 5.2 : weather === 'rain' ? 3.8 : weather === 'embers' ? -1.1 : 0.7;
    const wind =
      weather === 'storm' ? 2.1 : weather === 'rain' ? 1.25 : weather === 'embers' ? 0.4 : 0.25;

    this.targetParticleColor.set(color);
    this.targetParticleSize = size;
    this.targetParticleOpacity = opacity;
    this.targetWeatherSpeed = speed;
    this.targetWindX = wind;

    if (instant) {
      this.currParticleColor.copy(this.targetParticleColor);
      this.currParticleSize = size;
      this.currParticleOpacity = opacity;
      this.currWeatherSpeed = speed;
      this.currWindX = wind;
    }
  }

  private buildWeather(world: WorldMap): void {
    const count = this.quality === 'high' ? (world.weather === 'clear' ? 70 : 260) : 90;
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * WORLD_SIZE * 1.4;
      positions[i * 3 + 1] = Math.random() * 8 + 0.5;
      positions[i * 3 + 2] = (Math.random() - 0.5) * WORLD_SIZE * 1.4;
      velocities[i] = 0.6 + Math.random() * 1.2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const color =
      world.weather === 'embers'
        ? '#ff9447'
        : world.weather === 'snow'
        ? '#ffffff'
        : world.weather === 'storm' || world.weather === 'rain'
        ? '#a7c8eb'
        : world.palette.sunColor;

    const size =
      world.weather === 'mist'
        ? 6.5
        : world.weather === 'embers'
        ? 4.2
        : world.weather === 'snow'
        ? 3.8
        : world.weather === 'storm' || world.weather === 'rain'
        ? 3.2
        : 2.6;
    const spriteCanvas = document.createElement('canvas');
    spriteCanvas.width = 16;
    spriteCanvas.height = 16;
    const sCtx = spriteCanvas.getContext('2d');
    if (sCtx) {
      const grad = sCtx.createRadialGradient(8, 8, 1, 8, 8, 8);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      sCtx.fillStyle = grad;
      sCtx.fillRect(0, 0, 16, 16);
    }
    const spriteTex = new THREE.CanvasTexture(spriteCanvas);

    const mat = new THREE.PointsMaterial({
      color,
      map: spriteTex,
      size,
      transparent: true,
      opacity: world.weather === 'clear' ? 0.35 : world.weather === 'mist' ? 0.38 : 0.78,
      sizeAttenuation: false,
      depthWrite: false,
    });

    this.weatherPoints = new THREE.Points(geo, mat);
    this.weatherVelocities = velocities;
    this.worldGroup.add(this.weatherPoints);
    this.applyWeatherVisuals(world.weather, true);
  }

  private updateCameraTransform(): void {
    const dist = 34;
    const cosE = Math.cos(this.currentElevation);
    const x = this.panX + Math.sin(this.currentAzimuth) * cosE * dist;
    const y = Math.sin(this.currentElevation) * dist;
    const z = this.panZ + Math.cos(this.currentAzimuth) * cosE * dist;

    this.camera.position.set(x, y, z);
    this.camera.lookAt(this.panX, 0.35, this.panZ);
    this.camera.zoom = this.currentZoom;
    this.camera.updateProjectionMatrix();
  }

  private projectOverlays(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastProjectionTime < 32) return;
    this.lastProjectionTime = now;

    this.callbacks.onAzimuthChange?.(this.currentAzimuth);

    if (this.callbacks.onLandmarksProjected && this.landmarkBeacons.length > 0) {
      const items: ProjectedLandmark[] = this.landmarkBeacons.map(({ group, landmark }) => {
        this.scratchVec.copy(group.position);
        this.scratchVec.y += 1.25;
        this.scratchVec.project(this.camera);
        return {
          landmark,
          x: (this.scratchVec.x * 0.5 + 0.5) * this.width,
          y: (-this.scratchVec.y * 0.5 + 0.5) * this.height,
          visible: this.scratchVec.z >= -1 && this.scratchVec.z <= 1,
        };
      });
      this.callbacks.onLandmarksProjected(items);
    }

    if (this.callbacks.onRegionsProjected && this.regionAnchors.length > 0) {
      const items: ProjectedRegion[] = this.regionAnchors.map(({ pos, region }) => {
        this.scratchVec.copy(pos);
        this.scratchVec.project(this.camera);
        return {
          region,
          x: (this.scratchVec.x * 0.5 + 0.5) * this.width,
          y: (-this.scratchVec.y * 0.5 + 0.5) * this.height,
          visible: this.scratchVec.z >= -1 && this.scratchVec.z <= 1,
        };
      });
      this.callbacks.onRegionsProjected(items);
    }
  }

  private loop = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    if (document.hidden) return;

    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    const audio = this.getAudioFrame();
    const playProgress = audio.duration > 0 ? audio.currentTime / audio.duration : -1;

    // Resolve active weather from Gemini's weatherTimeline at current song timestamp
    if (this.currentWorld && this.currentWorld.weatherTimeline.length > 0) {
      const tSec = Math.max(0, audio.currentTime);
      const match =
        this.currentWorld.weatherTimeline.find((w) => tSec >= w.startSec && tSec < w.endSec) ??
        this.currentWorld.weatherTimeline[0];
      if (match.weather !== this.activeWeather || match.label !== this.activeWeatherLabel) {
        this.activeWeather = match.weather;
        this.activeWeatherLabel = match.label;
        this.applyWeatherVisuals(match.weather);
        this.callbacks.onActiveWeatherChange?.(match.weather, match.label);
      }
    }

    // Sample current song timeline intensity for dynamic weather/sky progression
    let sectionIntensity = this.currentWorld?.dna.energy ?? 0.4;
    if (this.currentWorld && playProgress >= 0 && this.currentWorld.dna.timeline.length > 0) {
      const tl = this.currentWorld.dna.timeline;
      const idx = Math.min(tl.length - 1, Math.floor(playProgress * (tl.length - 1)));
      sectionIntensity = tl[idx].energy * 0.65 + audio.energy * 0.35;
    }

    this.clockTime += dt * (1 + (audio.playing ? sectionIntensity * 0.95 : 0));

    // Beat-synced lightning strike (3D bolt + sky flash + ground light)
    if (
      audio.playing &&
      this.currentWorld &&
      (this.activeWeather === 'storm' || this.currentWorld.hero?.kind === 'volcano') &&
      audio.beat > 0.72 &&
      sectionIntensity > 0.55 &&
      now - this.lastLightningTime > 1200
    ) {
      this.lightningFlash = 0.85;
      this.lastLightningTime = now;
      this.spawnLightningBolt();
    }
    this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.8);

    // Fade out active 3D lightning bolt & impact flash
    if (this.boltLine) {
      const mat = this.boltLine.material as THREE.LineBasicMaterial;
      mat.opacity = Math.max(0, this.lightningFlash * 1.35);
      if (this.lightningFlash <= 0.02) {
        this.worldGroup.remove(this.boltLine);
        this.boltLine.geometry.dispose();
        mat.dispose();
        this.boltLine = null;
      }
    }
    if (this.boltLight) {
      this.boltLight.intensity = Math.max(0, this.lightningFlash * 22);
      if (this.lightningFlash <= 0.02) {
        this.worldGroup.remove(this.boltLight);
        this.boltLight = null;
      }
    }

    // Smoothly crossfade weather visuals over ~2.5-3.5s (no jarring snaps!)
    const weatherLerp = Math.min(1, dt * 0.85);
    this.currParticleColor.lerp(this.targetParticleColor, weatherLerp);
    this.currParticleSize += (this.targetParticleSize - this.currParticleSize) * weatherLerp;
    this.currParticleOpacity += (this.targetParticleOpacity - this.currParticleOpacity) * weatherLerp;
    this.currWeatherSpeed += (this.targetWeatherSpeed - this.currWeatherSpeed) * weatherLerp;
    this.currWindX += (this.targetWindX - this.currWindX) * weatherLerp;
    if (this.weatherPoints) {
      const wMat = this.weatherPoints.material as THREE.PointsMaterial;
      wMat.color.copy(this.currParticleColor);
      wMat.size = this.currParticleSize;
      wMat.opacity = this.currParticleOpacity;
    }

    // Only darken the sky dynamically during storm/rain/ember weather (smoothly!)
    const isDarkWeather =
      this.activeWeather === 'storm' ||
      this.activeWeather === 'rain' ||
      this.activeWeather === 'embers';
    const targetStorminess =
      audio.playing && isDarkWeather
        ? Math.max(0, Math.min(1, (sectionIntensity - 0.42) * 0.85))
        : 0;
    this.currStorminess += (targetStorminess - this.currStorminess) * Math.min(1, dt * 0.7);
    this.currentSkyColor.copy(this.baseSkyColor).lerp(this.stormSkyColor, this.currStorminess * 0.42);
    if (this.lightningFlash > 0.02) {
      this.currentSkyColor.lerp(this.scratchColor.set('#dbeafe'), this.lightningFlash * 0.55);
    }
    this.scene.background = this.currentSkyColor;
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(this.currentSkyColor);
      this.scene.fog.density =
        this.viewMode === '2d' ? 0.0 : 0.002 + this.currStorminess * 0.004;
    }
    this.sunLight.intensity = 1.65 - this.currStorminess * 0.32 + this.lightningFlash * 2.4;

    // Animate hero centerpiece (volcano lava, crystal spin, monolith float, lighthouse beam)
    if (this.heroVisual && this.currentWorld?.hero) {
      const heroKind = this.currentWorld.hero.kind;
      if (this.heroVisual.glowLight) {
        const baseGlow = this.heroVisual.baseGlowIntensity ?? 12;
        this.heroVisual.glowLight.intensity = baseGlow + audio.bass * 8.0 + audio.beat * 6.0;
      }
      if (this.heroVisual.core) {
        if (heroKind === 'crystal_spire' || heroKind === 'monolith_ring') {
          this.heroVisual.core.rotation.y += dt * (0.45 + audio.energy * 1.15);
        } else if (heroKind === 'lighthouse_fort') {
          this.heroVisual.core.rotation.y += dt * 0.9;
        } else if (heroKind === 'volcano') {
          this.heroVisual.core.scale.setScalar(1 + audio.bass * 0.08);
        } else if (heroKind === 'sunken_arch') {
          this.heroVisual.core.position.y = 0.55 + Math.sin(this.clockTime * 2.1) * 0.08;
        }
      }
    }

    if (this.autoOrbit && this.viewMode === '2.5d') {
      this.targetAzimuth += dt * 0.08;
    }
    const lerpFactor = Math.min(1, dt * 6.5);
    this.currentElevation += (this.targetElevation - this.currentElevation) * lerpFactor;
    this.currentAzimuth += (this.targetAzimuth - this.currentAzimuth) * lerpFactor;
    this.currentZoom += (this.targetZoom - this.currentZoom) * lerpFactor;
    this.panX += (this.targetPanX - this.panX) * lerpFactor;
    this.panZ += (this.targetPanZ - this.panZ) * lerpFactor;
    this.updateCameraTransform();

    if (this.waterMaterial) {
      this.waterMaterial.uniforms.uTime.value = this.clockTime;
      this.waterMaterial.uniforms.uBass.value = audio.bass;
      this.waterMaterial.uniforms.uEnergy.value = audio.energy;
    }

    for (let i = 0; i < this.landmarkBeacons.length; i++) {
      const { ring, beacon, landmark } = this.landmarkBeacons[i];
      const active = playProgress >= 0 && Math.abs(playProgress - landmark.t) < 0.08;
      const pulse = 1 + audio.beat * 0.35 + (active ? 0.5 + Math.sin(this.clockTime * 6) * 0.25 : 0);
      ring.scale.setScalar(pulse);
      if (beacon) {
        beacon.scale.setScalar(1 + (active ? 0.3 : audio.bass * 0.16));
      }
    }

    if (this.weatherPoints && this.weatherVelocities && this.currentWorld) {
      const attr = this.weatherPoints.geometry.attributes.position as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const speedMult = this.currWeatherSpeed * (0.65 + sectionIntensity * 0.75);
      const windX = this.currWindX * (audio.playing ? 0.7 + sectionIntensity * 0.8 : 0.4);
      for (let i = 0; i < this.weatherVelocities.length; i++) {
        const v = this.weatherVelocities[i];
        arr[i * 3 + 1] -= dt * v * speedMult;
        arr[i * 3] += dt * v * windX;
        if (arr[i * 3 + 1] < 0.2) arr[i * 3 + 1] = 8.5;
        if (arr[i * 3 + 1] > 8.8) arr[i * 3 + 1] = 0.4;
        if (arr[i * 3] > WORLD_SIZE * 0.55) arr[i * 3] = -WORLD_SIZE * 0.55;
      }
      attr.needsUpdate = true;
    }

    this.renderer.render(this.scene, this.camera);
    this.projectOverlays();

    this.fpsFrames++;
    if (now - this.fpsLastReport >= 500) {
      const fps = Math.round((this.fpsFrames * 1000) / (now - this.fpsLastReport));
      this.callbacks.onFPS?.(fps);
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
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import * as THREE from 'three';
import { createHeroStructure } from '../render/heroStructures';
import { createLandmarkMesh } from '../render/landmarks';
import { HeroFormationKind, LandmarkKind } from '../types';

const HERO_KINDS: HeroFormationKind[] = [
  'volcano',
  'crystal_spire',
  'sunken_arch',
  'alpine_sanctuary',
  'citadel',
  'monolith_ring',
  'radio_tower',
  'giant_tree',
  'lighthouse_fort',
  'skyline_city',
  'village',
  'sunken_city',
];

const LANDMARK_KINDS: LandmarkKind[] = [
  'harbor',
  'lighthouse',
  'ruins',
  'tower',
  'summit',
  'observatory',
  'campfire',
  'flower_field',
  'sakura_tree',
];

interface LabelPos {
  id: string;
  label: string;
  tag: string;
  x: number;
  y: number;
  visible: boolean;
}

export function DebugGallery() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [labels, setLabels] = useState<LabelPos[]>([]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let width = Math.max(1, host.clientWidth);
    let height = Math.max(1, host.clientHeight);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0f172a');

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 200);
    let azimuth = 0;
    let elevation = 0.52;
    let distance = 28;
    let panX = 0;
    let panZ = 0;

    const hemi = new THREE.HemisphereLight('#cbd5e1', '#1e293b', 0.95);
    const sun = new THREE.DirectionalLight('#fff8eb', 1.6);
    sun.position.set(16, 26, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const fill = new THREE.DirectionalLight('#93c5fd', 0.55);
    fill.position.set(-18, 12, -12);
    scene.add(hemi, sun, fill);

    // Subtle showroom floor
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(70, 32),
      new THREE.MeshStandardMaterial({ color: '#172033', roughness: 0.92 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const pedestalGeo = new THREE.CylinderGeometry(1.85, 2.05, 0.28, 10);
    const pedestalMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.85, flatShading: true });
    const lmPedestalGeo = new THREE.CylinderGeometry(1.05, 1.2, 0.22, 8);

    const accentPalette = ['#38bdf8', '#f43f5e', '#f59e0b', '#10b981', '#a78bfa', '#fb923c'];
    const animated: Array<{ kind: string; core?: THREE.Mesh }> = [];
    const anchors: Array<{ id: string; label: string; tag: string; pos: THREE.Vector3 }> = [];

    // Row 1: All 11 Hero Centerpieces
    const heroSpacing = 4.9;
    const heroStartX = -((HERO_KINDS.length - 1) * heroSpacing) / 2;
    HERO_KINDS.forEach((kind, i) => {
      const x = heroStartX + i * heroSpacing;
      const z = -3.8;
      const ped = new THREE.Mesh(pedestalGeo, pedestalMat);
      ped.position.set(x, 0.14, z);
      ped.receiveShadow = true;
      scene.add(ped);

      const accent = new THREE.Color(accentPalette[i % accentPalette.length]);
      const built = createHeroStructure(kind, accent, true);
      built.group.position.set(x, 0.28, z);
      scene.add(built.group);
      animated.push({ kind, core: built.core });
      anchors.push({ id: `h-${kind}`, label: kind, tag: 'CENTERPIECE', pos: new THREE.Vector3(x, -0.2, z + 2.15) });
    });

    // Row 2: All 7 Landmark Models
    const lmSpacing = 4.6;
    const lmStartX = -((LANDMARK_KINDS.length - 1) * lmSpacing) / 2;
    LANDMARK_KINDS.forEach((kind, i) => {
      const x = lmStartX + i * lmSpacing;
      const z = 4.6;
      const ped = new THREE.Mesh(lmPedestalGeo, pedestalMat);
      ped.position.set(x, 0.11, z);
      ped.receiveShadow = true;
      scene.add(ped);

      const accent = new THREE.Color(accentPalette[(i + 2) % accentPalette.length]);
      const built = createLandmarkMesh(kind, accent, 0.85, true);
      built.group.position.set(x, 0.22, z);
      built.group.scale.setScalar(1.55);
      scene.add(built.group);
      anchors.push({ id: `l-${kind}`, label: kind, tag: 'LANDMARK', pos: new THREE.Vector3(x, -0.15, z + 1.45) });
    });

    const updateCam = () => {
      camera.position.set(
        panX + Math.sin(azimuth) * Math.cos(elevation) * distance,
        Math.sin(elevation) * distance,
        panZ + Math.cos(azimuth) * Math.cos(elevation) * distance
      );
      camera.lookAt(panX, 0.8, panZ);
    };
    updateCam();

    let dragging = false;
    let lx = 0;
    let ly = 0;
    const onDown = (e: PointerEvent) => {
      dragging = true;
      lx = e.clientX;
      ly = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lx;
      const dy = e.clientY - ly;
      lx = e.clientX;
      ly = e.clientY;
      if (e.shiftKey) {
        panX = Math.max(-26, Math.min(26, panX - dx * 0.04));
        panZ = Math.max(-10, Math.min(10, panZ - dy * 0.04));
      } else {
        azimuth -= dx * 0.006;
        elevation = Math.max(0.18, Math.min(1.4, elevation + dy * 0.005));
      }
      updateCam();
    };
    const onUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      distance = Math.max(6, Math.min(60, distance * (e.deltaY > 0 ? 1.09 : 0.91)));
      updateCam();
    };
    const onResize = () => {
      width = Math.max(1, host.clientWidth);
      height = Math.max(1, host.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    };

    renderer.domElement.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('resize', onResize);

    let rafId = 0;
    let lastProj = 0;
    const v = new THREE.Vector3();
    const tick = () => {
      rafId = requestAnimationFrame(tick);
      for (const item of animated) {
        if (!item.core) continue;
        if (item.kind === 'crystal_spire' || item.kind === 'monolith_ring') {
          item.core.rotation.y += 0.012;
        } else if (item.kind === 'lighthouse_fort') {
          item.core.rotation.y += 0.018;
        }
      }
      renderer.render(scene, camera);

      const now = performance.now();
      if (now - lastProj > 40) {
        lastProj = now;
        setLabels(
          anchors.map((a) => {
            v.copy(a.pos).project(camera);
            return {
              id: a.id,
              label: a.label,
              tag: a.tag,
              x: (v.x * 0.5 + 0.5) * width,
              y: (-v.y * 0.5 + 0.5) * height,
              visible: v.z >= -1 && v.z <= 1,
            };
          })
        );
      }
    };
    tick();

    return () => {
      cancelAnimationFrame(rafId);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
      if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <div className="app-root">
      <div ref={hostRef} className="canvas-host" />

      <div className="landmark-layer">
        {labels.map((l) =>
          l.visible ? (
            <div
              key={l.id}
              style={{
                position: 'absolute',
                left: l.x,
                top: l.y,
                transform: 'translate(-50%, -50%)',
                textAlign: 'center',
                pointerEvents: 'none',
                fontSize: 11,
                fontWeight: 600,
                color: '#f8fafc',
                textShadow: '0 1px 4px rgba(0,0,0,0.85)',
              }}
            >
              <div style={{ fontSize: 8.5, letterSpacing: '0.12em', color: '#38bdf8' }}>{l.tag}</div>
              <div>{l.label}</div>
            </div>
          ) : null
        )}
      </div>

      <div className="top-bar">
        <div className="glass-card brand-card">
          <div className="brand-name">Debug Gallery</div>
          <div className="world-subtitle">
            {HERO_KINDS.length} Centerpieces · {LANDMARK_KINDS.length} Landmarks · Drag to orbit, Shift+drag to pan, Scroll to zoom
          </div>
        </div>
        <a href="/" className="icon-btn" style={{ textDecoration: 'none' }}>
          <ArrowLeft size={13} /> Back to Soundcraft
        </a>
      </div>
    </div>
  );
}

import * as THREE from 'three';
import { LandmarkKind } from '../types';

export interface BuiltLandmark {
  group: THREE.Group;
  ring: THREE.Mesh;
  beacon?: THREE.Mesh;
}

export function createLandmarkMesh(
  kind: LandmarkKind,
  accentColor: THREE.Color,
  intensity: number,
  castShadow: boolean
): BuiltLandmark {
  const group = new THREE.Group();
  const s = 0.85 + intensity * 0.35;

  const stoneMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    roughness: 0.88,
    flatShading: true,
  });
  const darkStoneMat = new THREE.MeshStandardMaterial({
    color: '#64748b',
    roughness: 0.9,
    flatShading: true,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: '#7c5338',
    roughness: 0.9,
    flatShading: true,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 0.68,
    roughness: 0.25,
    flatShading: true,
  });

  let beacon: THREE.Mesh | undefined;

  if (kind === 'lighthouse') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * s, 0.22 * s, 0.78 * s, 8), stoneMat);
    base.position.y = 0.39 * s;
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.155 * s, 0.18 * s, 0.22 * s, 8), accentMat);
    stripe.position.y = 0.42 * s;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.18 * s, 0.22 * s, 8), darkStoneMat);
    cap.position.y = 1.02 * s;
    beacon = new THREE.Mesh(new THREE.SphereGeometry(0.11 * s, 8, 8), accentMat);
    beacon.position.y = 0.85 * s;
    group.add(base, stripe, beacon, cap);
  } else if (kind === 'harbor') {
    // Wooden dock pier + posts + tiny moored sailboat + beacon lantern
    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.62 * s, 0.08 * s, 0.3 * s), woodMat);
    deck.position.y = 0.14 * s;
    for (const px of [-0.24, 0.24]) {
      for (const pz of [-0.11, 0.11]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * s, 0.03 * s, 0.28 * s, 5), woodMat);
        post.position.set(px * s, 0.09 * s, pz * s);
        group.add(post);
      }
    }
    const hull = new THREE.Mesh(new THREE.BoxGeometry(0.32 * s, 0.08 * s, 0.16 * s), woodMat);
    hull.position.set(0.04 * s, 0.06 * s, 0.32 * s);
    const sail = new THREE.Mesh(new THREE.ConeGeometry(0.11 * s, 0.34 * s, 3), stoneMat);
    sail.position.set(0.04 * s, 0.26 * s, 0.32 * s);
    beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.085 * s, 0), accentMat);
    beacon.position.set(0.24 * s, 0.34 * s, 0);
    group.add(deck, hull, sail, beacon);
  } else if (kind === 'tower') {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * s, 0.2 * s, 0.92 * s, 6), darkStoneMat);
    body.position.y = 0.46 * s;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.19 * s, 0.14 * s, 0.18 * s, 6), stoneMat);
    crown.position.y = 0.92 * s;
    beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.12 * s, 0), accentMat);
    beacon.position.y = 1.15 * s;
    group.add(body, crown, beacon);
  } else if (kind === 'ruins') {
    // Stepped ancient plinth + standing/broken/toppled columns + cracked lintel + rubble
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.72 * s, 0.08 * s, 0.56 * s), darkStoneMat);
    plinth.position.y = 0.04 * s;
    const col1 = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * s, 0.07 * s, 0.62 * s, 8), stoneMat);
    col1.position.set(-0.22 * s, 0.38 * s, -0.1 * s);
    const col2 = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * s, 0.07 * s, 0.54 * s, 8), stoneMat);
    col2.position.set(0.06 * s, 0.34 * s, -0.1 * s);
    const col3Broken = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * s, 0.07 * s, 0.28 * s, 8), stoneMat);
    col3Broken.position.set(0.24 * s, 0.2 * s, 0.1 * s);
    const toppled = new THREE.Mesh(new THREE.CylinderGeometry(0.055 * s, 0.065 * s, 0.42 * s, 8), stoneMat);
    toppled.rotation.z = Math.PI / 2 - 0.12;
    toppled.rotation.y = 0.4;
    toppled.position.set(-0.08 * s, 0.09 * s, 0.18 * s);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.42 * s, 0.09 * s, 0.16 * s), stoneMat);
    lintel.position.set(-0.08 * s, 0.66 * s, -0.1 * s);
    lintel.rotation.z = -0.18;
    const rubble1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.07 * s, 0), darkStoneMat);
    rubble1.position.set(0.22 * s, 0.07 * s, -0.02 * s);
    const rubble2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.055 * s, 0), stoneMat);
    rubble2.position.set(-0.28 * s, 0.07 * s, 0.14 * s);
    beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.075 * s, 0), accentMat);
    beacon.position.set(0.08 * s, 0.26 * s, 0.12 * s);
    group.add(plinth, col1, col2, col3Broken, toppled, lintel, rubble1, rubble2, beacon);
  } else if (kind === 'summit') {
    const cairn1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2 * s, 0), darkStoneMat);
    cairn1.position.y = 0.14 * s;
    const cairn2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.13 * s, 0), stoneMat);
    cairn2.position.y = 0.34 * s;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02 * s, 0.02 * s, 0.52 * s, 5), woodMat);
    pole.position.y = 0.62 * s;
    const flag = new THREE.Mesh(new THREE.ConeGeometry(0.14 * s, 0.24 * s, 3), accentMat);
    flag.position.set(0.11 * s, 0.8 * s, 0);
    flag.rotation.z = -Math.PI / 2;
    beacon = flag;
    group.add(cairn1, cairn2, pole, flag);
  } else if (kind === 'observatory') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * s, 0.25 * s, 0.38 * s, 10), stoneMat);
    base.position.y = 0.19 * s;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.22 * s, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      darkStoneMat
    );
    dome.position.y = 0.38 * s;
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.04 * s, 0.055 * s, 0.34 * s, 6), accentMat);
    scope.position.set(0.1 * s, 0.54 * s, 0);
    scope.rotation.z = -0.6;
    beacon = scope;
    group.add(base, dome, scope);
  } else {
    // Cozy expedition camp: stone fire ring + logs + glowing flame + tent!
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const pebble = new THREE.Mesh(new THREE.DodecahedronGeometry(0.055 * s, 0), darkStoneMat);
      pebble.position.set(Math.cos(ang) * 0.17 * s, 0.05 * s, Math.sin(ang) * 0.17 * s);
      group.add(pebble);
    }
    const log1 = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * s, 0.03 * s, 0.34 * s, 5), woodMat);
    log1.rotation.z = Math.PI / 2;
    log1.rotation.y = 0.5;
    log1.position.y = 0.07 * s;
    const log2 = log1.clone();
    log2.rotation.y = -0.5;
    beacon = new THREE.Mesh(new THREE.ConeGeometry(0.11 * s, 0.34 * s, 6), accentMat);
    beacon.position.y = 0.22 * s;

    const tent = new THREE.Mesh(new THREE.ConeGeometry(0.22 * s, 0.32 * s, 4), stoneMat);
    tent.position.set(-0.34 * s, 0.15 * s, 0.18 * s);
    tent.rotation.y = 0.45;
    group.add(log1, log2, beacon, tent);
  }

  // Subtle selection / pulse ring on the ground
  const ringGeo = new THREE.RingGeometry(0.28 * s, 0.4 * s, 24);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: accentColor,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.05;
  group.add(ring);

  group.traverse((child) => {
    if (child instanceof THREE.Mesh && child !== ring) {
      child.castShadow = castShadow;
      child.receiveShadow = castShadow;
    }
  });

  return { group, ring, beacon };
}

import * as THREE from 'three';
import { HeroFormationKind } from '../types';

export interface BuiltHero {
  group: THREE.Group;
  core?: THREE.Mesh;
  glowLight?: THREE.PointLight;
}

export function createHeroStructure(
  kind: HeroFormationKind,
  accentColor: THREE.Color,
  castShadow: boolean
): BuiltHero {
  const group = new THREE.Group();
  let core: THREE.Mesh | undefined;
  let glowLight: THREE.PointLight | undefined;

  if (kind === 'volcano') {
    // Terrain itself is morphed into a seamless caldera cone — no floating cap!
    const lavaMat = new THREE.MeshStandardMaterial({
      color: '#ff6a1a',
      emissive: '#ff3b00',
      emissiveIntensity: 2.2,
      roughness: 0.18,
    });
    core = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.85, 0.16, 16), lavaMat);
    core.position.y = 0.24;
    group.add(core);

    // 3 glowing lava streams hugging the morphed caldera rim and flanks
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2 + 0.5;
      const pts = [
        new THREE.Vector3(Math.cos(ang) * 0.72, 0.28, Math.sin(ang) * 0.72),
        new THREE.Vector3(Math.cos(ang) * 1.18, 0.52, Math.sin(ang) * 1.18),
        new THREE.Vector3(Math.cos(ang) * 1.85, -0.05, Math.sin(ang) * 1.85),
        new THREE.Vector3(Math.cos(ang) * 2.55, -0.72, Math.sin(ang) * 2.55),
      ];
      const streamCurve = new THREE.CatmullRomCurve3(pts);
      const streamGeo = new THREE.TubeGeometry(streamCurve, 14, 0.12, 6, false);
      const stream = new THREE.Mesh(streamGeo, lavaMat);
      group.add(stream);
    }

    // Warm glowing caldera light
    glowLight = new THREE.PointLight('#ff5a1f', 8.0, 14);
    glowLight.position.set(0, 1.1, 0);
    group.add(glowLight);

    // Subtle basalt rock outcrops right along the rim
    const rockMat = new THREE.MeshStandardMaterial({
      color: '#2c2226',
      roughness: 0.94,
      flatShading: true,
    });
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2 + 0.25;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18 + (i % 2) * 0.08, 0), rockMat);
      rock.position.set(Math.cos(ang) * 1.12, 0.56, Math.sin(ang) * 1.12);
      rock.castShadow = castShadow;
      group.add(rock);
    }
  } else if (kind === 'crystal_spire') {
    const crystalMat = new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: accentColor,
      emissiveIntensity: 0.85,
      roughness: 0.15,
      metalness: 0.25,
      flatShading: true,
    });
    core = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), crystalMat);
    core.scale.set(0.72, 2.35, 0.72);
    core.position.y = 1.25;
    core.castShadow = castShadow;
    group.add(core);

    glowLight = new THREE.PointLight(accentColor.getHex(), 3.2, 8);
    glowLight.position.set(0, 1.5, 0);
    group.add(glowLight);

    // Orbiting shard cluster around base
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2;
      const shard = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.85, 5), crystalMat);
      shard.position.set(Math.cos(ang) * 0.65, 0.36, Math.sin(ang) * 0.65);
      shard.rotation.z = -Math.cos(ang) * 0.3;
      shard.rotation.x = Math.sin(ang) * 0.3;
      shard.castShadow = castShadow;
      group.add(shard);
    }
  } else if (kind === 'sunken_arch') {
    const stoneMat = new THREE.MeshStandardMaterial({
      color: '#64748b',
      roughness: 0.9,
      flatShading: true,
    });
    const arch = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.19, 6, 14, Math.PI), stoneMat);
    arch.position.y = 0.05;
    arch.castShadow = castShadow;
    group.add(arch);

    const orbMat = new THREE.MeshStandardMaterial({
      color: '#93c5fd',
      emissive: '#3b82f6',
      emissiveIntensity: 1.1,
      roughness: 0.2,
    });
    core = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), orbMat);
    core.position.y = 0.55;
    group.add(core);

    glowLight = new THREE.PointLight('#60a5fa', 2.4, 7);
    glowLight.position.set(0, 0.65, 0);
    group.add(glowLight);
  } else {
    // alpine_sanctuary
    const stoneMat = new THREE.MeshStandardMaterial({
      color: '#e2e8f0',
      roughness: 0.85,
      flatShading: true,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: accentColor,
      emissiveIntensity: 0.25,
      roughness: 0.55,
      flatShading: true,
    });
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 0.22, 8), stoneMat);
    plinth.position.y = 0.11;
    const pavilion = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 0.62, 6), stoneMat);
    pavilion.position.y = 0.52;
    core = new THREE.Mesh(new THREE.ConeGeometry(0.72, 0.52, 6), roofMat);
    core.position.y = 1.05;
    plinth.castShadow = castShadow;
    pavilion.castShadow = castShadow;
    core.castShadow = castShadow;
    group.add(plinth, pavilion, core);
  }

  return { group, core, glowLight };
}

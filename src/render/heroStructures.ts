import * as THREE from 'three';
import { HeroFormationKind } from '../types';

export interface BuiltHero {
  group: THREE.Group;
  core?: THREE.Mesh;
  glowLight?: THREE.PointLight;
  baseGlowIntensity?: number;
}

function makeGlowSprite(color: THREE.Color, scale: number, opacity = 0.65): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.28, 'rgba(255,255,255,0.55)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  const mat = new THREE.SpriteMaterial({
    map: tex,
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale, scale, 1);
  return sprite;
}

export function createHeroStructure(
  kind: HeroFormationKind,
  accentColor: THREE.Color,
  castShadow: boolean
): BuiltHero {
  const group = new THREE.Group();
  let core: THREE.Mesh | undefined;
  let glowLight: THREE.PointLight | undefined;
  let baseGlowIntensity = 12;

  const stoneMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    roughness: 0.88,
    flatShading: true,
  });
  const darkStoneMat = new THREE.MeshStandardMaterial({
    color: '#475569',
    roughness: 0.9,
    flatShading: true,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: '#7c5338',
    roughness: 0.92,
    flatShading: true,
  });

  if (kind === 'volcano') {
    const lavaMat = new THREE.MeshStandardMaterial({
      color: '#ff6a1a',
      emissive: '#ff3b00',
      emissiveIntensity: 2.3,
      roughness: 0.18,
    });
    core = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.85, 0.16, 16), lavaMat);
    core.position.y = 0.24;
    group.add(core);

    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2 + 0.5;
      const pts = [
        new THREE.Vector3(Math.cos(ang) * 0.72, 0.28, Math.sin(ang) * 0.72),
        new THREE.Vector3(Math.cos(ang) * 1.18, 0.52, Math.sin(ang) * 1.18),
        new THREE.Vector3(Math.cos(ang) * 1.85, -0.05, Math.sin(ang) * 1.85),
        new THREE.Vector3(Math.cos(ang) * 2.55, -0.72, Math.sin(ang) * 2.55),
      ];
      const streamGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.12, 6, false);
      group.add(new THREE.Mesh(streamGeo, lavaMat));
    }

    baseGlowIntensity = 22;
    glowLight = new THREE.PointLight('#ff5a1f', baseGlowIntensity, 16, 1.15);
    glowLight.position.set(0, 1.25, 0);
    group.add(glowLight);

    const halo = makeGlowSprite(new THREE.Color('#ff6a1a'), 4.2, 0.52);
    halo.position.y = 0.85;
    group.add(halo);

    const rockMat = new THREE.MeshStandardMaterial({ color: '#2c2226', roughness: 0.94, flatShading: true });
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2 + 0.25;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18 + (i % 2) * 0.08, 0), rockMat);
      rock.position.set(Math.cos(ang) * 1.12, 0.56, Math.sin(ang) * 1.12);
      rock.castShadow = castShadow;
      group.add(rock);
    }
  } else if (kind === 'crystal_spire') {
    const outerCrystalMat = new THREE.MeshPhysicalMaterial({
      color: accentColor,
      emissive: accentColor,
      emissiveIntensity: 0.95,
      transparent: true,
      opacity: 0.76,
      roughness: 0.08,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      flatShading: true,
    });
    const innerCoreMat = new THREE.MeshBasicMaterial({
      color: accentColor.clone().lerp(new THREE.Color('#ffffff'), 0.5),
      transparent: true,
      opacity: 0.95,
    });

    core = new THREE.Mesh(new THREE.OctahedronGeometry(0.58, 0), outerCrystalMat);
    core.scale.set(0.74, 2.45, 0.74);
    core.position.y = 1.08;
    core.castShadow = castShadow;
    group.add(core);

    const innerCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), innerCoreMat);
    innerCore.scale.set(0.68, 2.1, 0.68);
    innerCore.position.y = 1.08;
    group.add(innerCore);

    // Stronger PBR PointLight with gentle decay so glow visibly pools across surrounding rocks
    baseGlowIntensity = 20;
    glowLight = new THREE.PointLight(accentColor.getHex(), baseGlowIntensity, 16, 1.15);
    glowLight.position.set(0, 1.5, 0);
    group.add(glowLight);

    const halo = makeGlowSprite(accentColor, 4.4, 0.62);
    halo.position.y = 1.25;
    group.add(halo);

    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28 + (i % 2) * 0.08, 0), darkStoneMat);
      rock.position.set(Math.cos(ang) * 0.56, 0.02, Math.sin(ang) * 0.56);
      rock.scale.set(1.2, 0.65, 1.0);
      rock.castShadow = castShadow;
      group.add(rock);
    }
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + 0.35;
      const shard = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.88 + (i % 2) * 0.28, 5), outerCrystalMat);
      shard.position.set(Math.cos(ang) * 0.62, 0.24, Math.sin(ang) * 0.62);
      shard.rotation.z = -Math.cos(ang) * 0.38;
      shard.rotation.x = Math.sin(ang) * 0.38;
      shard.castShadow = castShadow;
      group.add(shard);
    }
  } else if (kind === 'sunken_arch') {
    const arch = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.19, 6, 14, Math.PI), darkStoneMat);
    arch.position.y = 0.05;
    arch.castShadow = castShadow;
    group.add(arch);

    const orbMat = new THREE.MeshStandardMaterial({
      color: '#93c5fd',
      emissive: '#3b82f6',
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    core = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), orbMat);
    core.position.y = 0.55;
    group.add(core);

    baseGlowIntensity = 12;
    glowLight = new THREE.PointLight('#60a5fa', baseGlowIntensity, 12, 1.2);
    glowLight.position.set(0, 0.75, 0);
    group.add(glowLight);

    const halo = makeGlowSprite(new THREE.Color('#60a5fa'), 2.6, 0.5);
    halo.position.y = 0.55;
    group.add(halo);
  } else if (kind === 'citadel') {
    // Fortified hilltop stone keep + 4 corner turrets + warm lit windows
    const warmMat = new THREE.MeshBasicMaterial({ color: '#fde68a' });
    const keep = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.15, 1.1), stoneMat);
    keep.position.y = 0.52;
    keep.castShadow = castShadow;
    group.add(keep);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.92, 0.58, 4), new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.65, flatShading: true }));
    roof.position.y = 1.38;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = castShadow;
    group.add(roof);

    for (const sx of [-0.62, 0.62]) {
      for (const sz of [-0.62, 0.62]) {
        const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 1.28, 7), darkStoneMat);
        turret.position.set(sx, 0.58, sz);
        turret.castShadow = castShadow;
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.36, 7), roof.material);
        cap.position.set(sx, 1.38, sz);
        group.add(turret, cap);
      }
    }
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 1.14), warmMat);
    win.position.y = 0.68;
    group.add(win);

    baseGlowIntensity = 12;
    glowLight = new THREE.PointLight('#fbbf24', baseGlowIntensity, 12, 1.25);
    glowLight.position.set(0, 1.1, 0);
    group.add(glowLight);
  } else if (kind === 'monolith_ring') {
    const runeMat = new THREE.MeshBasicMaterial({ color: accentColor });
    for (let i = 0; i < 7; i++) {
      const ang = (i / 7) * Math.PI * 2;
      const h = 0.95 + (i % 3) * 0.22;
      const stone = new THREE.Mesh(new THREE.BoxGeometry(0.26, h, 0.14), darkStoneMat);
      stone.position.set(Math.cos(ang) * 0.95, h / 2 - 0.08, Math.sin(ang) * 0.95);
      stone.lookAt(0, h / 2, 0);
      stone.castShadow = castShadow;
      group.add(stone);
    }
    core = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), runeMat);
    core.position.y = 0.92;
    group.add(core);

    baseGlowIntensity = 15;
    glowLight = new THREE.PointLight(accentColor.getHex(), baseGlowIntensity, 13, 1.2);
    glowLight.position.set(0, 1.0, 0);
    group.add(glowLight);

    const halo = makeGlowSprite(accentColor, 3.2, 0.56);
    halo.position.y = 0.92;
    group.add(halo);
  } else if (kind === 'radio_tower') {
    const metalMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.65, roughness: 0.35, flatShading: true });
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.22, 0.65), darkStoneMat);
    base.position.y = 0.08;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.28, 2.35, 4), metalMat);
    mast.position.y = 1.25;
    mast.rotation.y = Math.PI / 4;
    mast.castShadow = castShadow;
    group.add(base, mast);

    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.06, 0.14, 10), stoneMat);
    dish.position.set(0.22, 1.35, 0);
    dish.rotation.z = -1.1;
    group.add(dish);

    const beaconMat = new THREE.MeshBasicMaterial({ color: accentColor });
    core = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), beaconMat);
    core.position.y = 2.48;
    group.add(core);

    baseGlowIntensity = 16;
    glowLight = new THREE.PointLight(accentColor.getHex(), baseGlowIntensity, 14, 1.2);
    glowLight.position.set(0, 2.5, 0);
    group.add(glowLight);

    const halo = makeGlowSprite(accentColor, 2.8, 0.72);
    halo.position.y = 2.48;
    group.add(halo);
  } else if (kind === 'giant_tree') {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.44, 1.45, 7), woodMat);
    trunk.position.y = 0.68;
    trunk.castShadow = castShadow;
    group.add(trunk);

    const canopyMat = new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: accentColor,
      emissiveIntensity: 0.35,
      roughness: 0.78,
      flatShading: true,
    });
    const puffs: Array<[number, number, number, number]> = [
      [0, 1.65, 0, 0.85],
      [0.58, 1.42, 0.3, 0.56],
      [-0.55, 1.46, -0.25, 0.58],
      [0.12, 1.45, -0.56, 0.52],
      [-0.18, 1.48, 0.56, 0.5],
    ];
    for (const [px, py, pz, r] of puffs) {
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), canopyMat);
      puff.position.set(px, py, pz);
      puff.castShadow = castShadow;
      group.add(puff);
    }

    baseGlowIntensity = 10;
    glowLight = new THREE.PointLight(accentColor.getHex(), baseGlowIntensity, 12, 1.25);
    glowLight.position.set(0, 1.6, 0);
    group.add(glowLight);
  } else if (kind === 'lighthouse_fort') {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, 1.85, 10), stoneMat);
    tower.position.y = 0.88;
    tower.castShadow = castShadow;
    const stripe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.285, 0.325, 0.45, 10),
      new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.65 })
    );
    stripe.position.y = 0.92;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.35, 10), darkStoneMat);
    cap.position.y = 2.02;
    group.add(tower, stripe, cap);

    // Rotating translucent light cone beam
    const beamGeo = new THREE.ConeGeometry(0.65, 3.2, 12, 1, true);
    beamGeo.translate(0, -1.6, 0);
    beamGeo.rotateZ(Math.PI / 2);
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#fef3c7',
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    core = new THREE.Mesh(beamGeo, beamMat);
    core.position.y = 1.78;
    group.add(core);

    baseGlowIntensity = 16;
    glowLight = new THREE.PointLight('#fde68a', baseGlowIntensity, 14, 1.2);
    glowLight.position.set(0, 1.82, 0);
    group.add(glowLight);
  } else if (kind === 'skyline_city') {
    // Cluster of modern glass skyscrapers with glowing window bands + rooftop spires
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#334155',
      roughness: 0.16,
      metalness: 0.72,
      clearcoat: 0.9,
      flatShading: true,
    });
    const litBandMat = new THREE.MeshBasicMaterial({ color: accentColor });
    const towers: Array<[number, number, number, number, number]> = [
      [0, 0, 0.54, 2.35, 0.54],
      [-0.68, 0.28, 0.44, 1.55, 0.44],
      [0.64, -0.22, 0.46, 1.78, 0.46],
      [-0.36, -0.66, 0.42, 1.18, 0.42],
      [0.48, 0.62, 0.38, 1.05, 0.38],
      [-0.78, -0.45, 0.34, 0.85, 0.34],
      [0.92, 0.3, 0.34, 0.92, 0.34],
    ];
    for (const [tx, tz, w, h, d] of towers) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), glassMat);
      b.position.set(tx, h / 2 - 0.12, tz);
      b.castShadow = castShadow;
      b.receiveShadow = castShadow;
      group.add(b);

      // Glowing horizontal neon/window bands
      for (let ly = 0.35; ly < h - 0.2; ly += 0.38) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.06, d + 0.02), litBandMat);
        band.position.set(tx, ly - 0.12, tz);
        group.add(band);
      }
    }
    // Tall spire on central skyscraper
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.05, 0.65, 5), stoneMat);
    spire.position.set(0, 2.55, 0);
    group.add(spire);

    baseGlowIntensity = 18;
    glowLight = new THREE.PointLight(accentColor.getHex(), baseGlowIntensity, 15, 1.2);
    glowLight.position.set(0, 1.85, 0);
    group.add(glowLight);

    const halo = makeGlowSprite(accentColor, 4.0, 0.45);
    halo.position.y = 1.75;
    group.add(halo);
  } else if (kind === 'village') {
    // Cozy cluster of pitched-roof cottages with warm glowing windows + central lantern
    const plasterMat = new THREE.MeshStandardMaterial({ color: '#e7e5e4', roughness: 0.9, flatShading: true });
    const roofMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.72, flatShading: true });
    const warmMat = new THREE.MeshBasicMaterial({ color: '#fde68a' });

    const houses: Array<[number, number, number, number]> = [
      [0.52, 0.18, 0.4, 0.34],
      [-0.48, 0.35, 0.38, 0.3],
      [-0.35, -0.52, 0.44, 0.36],
      [0.32, -0.62, 0.36, 0.3],
      [-0.88, -0.1, 0.34, 0.28],
    ];
    for (const [hx, hz, s, h] of houses) {
      const body = new THREE.Mesh(new THREE.BoxGeometry(s, h, s * 0.85), plasterMat);
      body.position.set(hx, h / 2 - 0.06, hz);
      body.rotation.y = (hx + hz) * 1.1;
      body.castShadow = castShadow;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(s * 0.76, h * 0.78, 4), roofMat);
      roof.position.set(hx, h + h * 0.32 - 0.06, hz);
      roof.rotation.y = body.rotation.y + Math.PI / 4;
      roof.castShadow = castShadow;
      const win = new THREE.Mesh(new THREE.BoxGeometry(s * 0.24, h * 0.28, s * 0.88), warmMat);
      win.position.set(hx, h * 0.45 - 0.06, hz);
      win.rotation.y = body.rotation.y;
      group.add(body, roof, win);
    }
    // Central village lantern post
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.55, 5), woodMat);
    post.position.y = 0.25;
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), warmMat);
    lamp.position.y = 0.55;
    group.add(post, lamp);

    baseGlowIntensity = 12;
    glowLight = new THREE.PointLight('#fbbf24', baseGlowIntensity, 12, 1.25);
    glowLight.position.set(0, 0.75, 0);
    group.add(glowLight);
  } else {
    // alpine_sanctuary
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

  return { group, core, glowLight, baseGlowIntensity };
}

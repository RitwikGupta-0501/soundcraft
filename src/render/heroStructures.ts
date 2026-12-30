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
    // Weathered asymmetric ancient sea-arch with carved crest fins, flanking pillars & bioluminescent orb
    const seaStoneMat = new THREE.MeshStandardMaterial({
      color: '#4f6473',
      roughness: 0.88,
      flatShading: true,
    });
    const mossMat = new THREE.MeshStandardMaterial({
      color: '#2f6f68',
      roughness: 0.92,
      flatShading: true,
    });

    const archMain = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.2, 7, 16, Math.PI * 1.06), seaStoneMat);
    archMain.position.y = 0.02;
    archMain.rotation.z = -0.04;
    archMain.castShadow = castShadow;
    group.add(archMain);

    // Sculpted keystone crest & jagged side ribs
    const keystone = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.34), seaStoneMat);
    keystone.position.set(0, 1.12, 0);
    keystone.rotation.z = 0.08;
    group.add(keystone);

    for (const side of [-1, 1]) {
      const buttress = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.88, 0.42), seaStoneMat);
      buttress.position.set(side * 1.02, 0.32, 0);
      buttress.rotation.z = side * -0.12;
      buttress.castShadow = castShadow;
      const flankCol = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.62, 6), mossMat);
      flankCol.position.set(side * 1.38, 0.22, 0.24);
      group.add(buttress, flankCol);
    }

    // Glowing suspended sea-ring + floating orb
    const orbMat = new THREE.MeshStandardMaterial({
      color: '#99f6e4',
      emissive: '#14b8a6',
      emissiveIntensity: 1.8,
      roughness: 0.15,
    });
    core = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), orbMat);
    core.position.y = 0.62;
    group.add(core);

    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.46, 0.035, 6, 18),
      new THREE.MeshBasicMaterial({ color: '#5eead4', transparent: true, opacity: 0.78 })
    );
    innerRing.position.y = 0.62;
    group.add(innerRing);

    baseGlowIntensity = 16;
    glowLight = new THREE.PointLight('#2dd4bf', baseGlowIntensity, 14, 1.18);
    glowLight.position.set(0, 0.78, 0);
    group.add(glowLight);

    const halo = makeGlowSprite(new THREE.Color('#2dd4bf'), 3.4, 0.56);
    halo.position.y = 0.62;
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
    // Stonehenge-style trilithon circle + inner bluestones + central altar + rune core
    const sarsenMat = new THREE.MeshStandardMaterial({ color: '#78716c', roughness: 0.94, flatShading: true });
    const blueStoneMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.9, flatShading: true });
    const trilithons = 5;
    for (let i = 0; i < trilithons; i++) {
      const ang = (i / trilithons) * Math.PI * 2;
      const pivot = new THREE.Group();
      pivot.rotation.y = ang;

      const leftPillar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.18, 0.18), sarsenMat);
      leftPillar.position.set(-0.24, 0.54, 1.18);
      leftPillar.castShadow = castShadow;

      const rightPillar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.14, 0.18), sarsenMat);
      rightPillar.position.set(0.24, 0.52, 1.18);
      rightPillar.castShadow = castShadow;

      // Leave one lintel collapsed/tilted for authentic ancient Stonehenge look
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.19, 0.24), sarsenMat);
      if (i === 3) {
        lintel.position.set(0.18, 0.1, 1.48);
        lintel.rotation.set(0.15, 0.3, -0.18);
      } else {
        lintel.position.set(0, 1.18, 1.18);
      }
      lintel.castShadow = castShadow;
      pivot.add(leftPillar, rightPillar, lintel);
      group.add(pivot);
    }

    // Inner horseshoe of smaller bluestones
    for (let i = 0; i < 6; i++) {
      const ang = -Math.PI * 0.72 + (i / 5) * Math.PI * 1.44;
      const bs = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.58 + (i % 2) * 0.16, 0.12), blueStoneMat);
      bs.position.set(Math.cos(ang) * 0.62, 0.24, Math.sin(ang) * 0.62);
      bs.lookAt(0, 0.24, 0);
      bs.castShadow = castShadow;
      group.add(bs);
    }

    // Flat central altar slab + hovering rune core
    const altar = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 0.42), blueStoneMat);
    altar.position.y = 0.04;
    group.add(altar);

    const runeMat = new THREE.MeshBasicMaterial({ color: accentColor });
    core = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), runeMat);
    core.position.y = 0.88;
    group.add(core);

    baseGlowIntensity = 15;
    glowLight = new THREE.PointLight(accentColor.getHex(), baseGlowIntensity, 13, 1.2);
    glowLight.position.set(0, 1.0, 0);
    group.add(glowLight);

    const halo = makeGlowSprite(accentColor, 3.0, 0.52);
    halo.position.y = 0.88;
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
  } else if (kind === 'sunken_city') {
    // Atlantis-style ruined sunken city: concentric broken marble rings, tilted domes, columns & teal obelisk
    const marbleMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.82, flatShading: true });
    const tealStoneMat = new THREE.MeshStandardMaterial({ color: '#3b6a73', roughness: 0.88, flatShading: true });
    const aquaGlowMat = new THREE.MeshBasicMaterial({ color: '#5eead4' });

    // Concentric broken ring plaza
    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.16, 5, 18, Math.PI * 1.55), tealStoneMat);
    outerRing.rotation.x = Math.PI / 2;
    outerRing.rotation.z = 0.35;
    outerRing.position.y = 0.05;
    group.add(outerRing);

    const innerDisk = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.82, 0.22, 12), marbleMat);
    innerDisk.position.y = 0.04;
    innerDisk.receiveShadow = castShadow;
    group.add(innerDisk);

    // Central glowing Atlantean obelisk
    core = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.55, 4), tealStoneMat);
    core.position.y = 0.86;
    core.rotation.y = Math.PI / 4;
    core.castShadow = castShadow;
    group.add(core);

    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.19, 0), aquaGlowMat);
    gem.position.y = 1.78;
    group.add(gem);

    // Broken domed temples & leaning colonnade around the ring
    const templePositions: Array<[number, number, number, number]> = [
      [0.95, 0.25, 0.36, 0.12],
      [-0.88, 0.42, 0.32, -0.18],
      [-0.28, -0.98, 0.3, 0.14],
    ];
    for (const [tx, tz, r, tilt] of templePositions) {
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r, 0.46, 8), marbleMat);
      drum.position.set(tx, 0.18, tz);
      drum.rotation.z = tilt;
      drum.castShadow = castShadow;
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(r * 0.88, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2),
        tealStoneMat
      );
      dome.position.set(tx, 0.38, tz);
      dome.rotation.z = tilt;
      dome.castShadow = castShadow;
      group.add(drum, dome);
    }

    // Broken leaning pillars emerging from the water
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + 0.2;
      const ph = 0.35 + (i % 3) * 0.28;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, ph, 7), marbleMat);
      col.position.set(Math.cos(ang) * 0.68, ph / 2 - 0.05, Math.sin(ang) * 0.68);
      col.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.16;
      col.castShadow = castShadow;
      group.add(col);
    }

    baseGlowIntensity = 18;
    glowLight = new THREE.PointLight('#2dd4bf', baseGlowIntensity, 15, 1.18);
    glowLight.position.set(0, 1.35, 0);
    group.add(glowLight);

    const halo = makeGlowSprite(new THREE.Color('#2dd4bf'), 4.2, 0.52);
    halo.position.y = 1.68;
    group.add(halo);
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

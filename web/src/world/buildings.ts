import * as THREE from 'three';
import type { BuildingDef, WorldData } from '../sim/types';
import { MaterialLibrary } from './materials';

export interface ColliderBox {
  minX: number; maxX: number; minZ: number; maxZ: number;
  buildingId: string;
}

export interface TrafficSignal {
  red: THREE.MeshStandardMaterial;
  yellow: THREE.MeshStandardMaterial;
  green: THREE.MeshStandardMaterial;
  phaseOffset: number;
}

export interface BuiltWorld {
  root: THREE.Group;
  colliders: ColliderBox[];
  waterMeshes: THREE.Mesh[];
  lampLights: THREE.PointLight[];
  doorMarkers: Map<string, THREE.Mesh>;
  trafficSignals: TrafficSignal[];
  porchLanterns: THREE.Group;
}

export function buildExteriorWorld(world: WorldData, mats: MaterialLibrary): BuiltWorld {
  const root = new THREE.Group();
  const colliders: ColliderBox[] = [];
  const waterMeshes: THREE.Mesh[] = [];
  const lampLights: THREE.PointLight[] = [];
  const doorMarkers = new Map<string, THREE.Mesh>();
  const trafficSignals: TrafficSignal[] = [];

  // Valley terrain plane with gentle surrounding hills ring
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(world.size + 240, world.size + 240, 1, 1), mats.grass);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  root.add(ground);

  // Rolling distant valley hills for cinematic horizon framing
  const hillMat = new THREE.MeshStandardMaterial({ color: '#456139', roughness: 0.98 });
  for (let i = 0; i < 18; i += 1) {
    const a = (i / 18) * Math.PI * 2;
    const dist = 285 + (i % 3) * 36;
    const r = 68 + (i % 4) * 26;
    const h = 26 + (i % 5) * 14;
    const hill = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), hillMat);
    hill.scale.set(1.4, h / r, 1.0);
    hill.position.set(Math.cos(a) * dist, -2, Math.sin(a) * dist);
    hill.rotation.y = a;
    root.add(hill);
  }

  // Dirt farm track in Oakhaven Farms
  const dirtPatch = new THREE.Mesh(new THREE.PlaneGeometry(78, 80), mats.dirt);
  dirtPatch.rotation.x = -Math.PI / 2;
  dirtPatch.position.set(140, 0.015, 134);
  dirtPatch.receiveShadow = true;
  root.add(dirtPatch);

  // Park Plaza & fountain ring
  const parkPlaza = new THREE.Mesh(new THREE.CylinderGeometry(16, 16.4, 0.08, 28), mats.sidewalk);
  parkPlaza.position.set(4, 0.04, 98);
  parkPlaza.receiveShadow = true;
  root.add(parkPlaza);
  const fountainRim = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.1, 0.72, 20), mats.curb);
  fountainRim.position.set(4, 0.36, 98);
  fountainRim.castShadow = true;
  root.add(fountainRim);
  const fountainWater = new THREE.Mesh(
    new THREE.CylinderGeometry(3.3, 3.3, 0.58, 20),
    new THREE.MeshStandardMaterial({ color: '#3b8ea5', roughness: 0.12, metalness: 0.65 })
  );
  fountainWater.position.set(4, 0.42, 98);
  root.add(fountainWater);
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.55, 2.2, 12), mats.curb);
  spire.position.set(4, 1.4, 98);
  spire.castShadow = true;
  root.add(spire);

  // Colorful Central Park flowerbeds
  const flowerColors = ['#e76f51', '#f4a261', '#e9c46a', '#d978a8', '#8ecae6'];
  [[-6, 90], [14, 90], [-4, 108], [14, 108]].forEach(([fx, fz], fi) => {
    const bed = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.22, 1.8), mats.dirt);
    bed.position.set(fx, 0.11, fz);
    root.add(bed);
    for (let k = -2; k <= 2; k += 1) {
      const bloom = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.34, 0),
        new THREE.MeshStandardMaterial({ color: flowerColors[(fi + k + 5) % flowerColors.length], roughness: 0.85 })
      );
      bloom.position.set(fx + k * 0.92, 0.34, fz + ((k % 2) * 0.25 - 0.12));
      root.add(bloom);
    }
  });

  // Crosswalk zebra stripes & cycling traffic signals at central intersections
  [[-56, 0], [64, 0], [-56, 70], [64, 70], [-56, -70], [64, -70]].forEach(([ix, iz], iIdx) => {
    for (let s = -4; s <= 4; s += 1.6) {
      const z1 = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.098, 2.6), mats.whitePaint);
      z1.position.set(ix + s, 0.049, iz + 8.6);
      const z2 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.098, 0.75), mats.whitePaint);
      z2.position.set(ix + 8.6, 0.049, iz + s);
      root.add(z1, z2);
    }
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 5.4, 8), mats.metalDark);
    post.position.set(ix + 8.2, 2.7, iz + 8.2);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.35, 0.45), mats.metalDark);
    box.position.set(ix + 8.2, 5.1, iz + 8.2);
    const red = new THREE.MeshStandardMaterial({ color: '#451212', emissive: '#ff2b2b', emissiveIntensity: 0 });
    const yellow = new THREE.MeshStandardMaterial({ color: '#453b12', emissive: '#ffcc2b', emissiveIntensity: 0 });
    const green = new THREE.MeshStandardMaterial({ color: '#124520', emissive: '#2be06a', emissiveIntensity: 0 });
    const lR = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), red);
    lR.position.set(ix + 8.2, 5.48, iz + 8.42);
    const lY = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), yellow);
    lY.position.set(ix + 8.2, 5.1, iz + 8.42);
    const lG = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), green);
    lG.position.set(ix + 8.2, 4.72, iz + 8.42);
    root.add(post, box, lR, lY, lG);
    trafficSignals.push({ red, yellow, green, phaseOffset: iIdx * 4.5 });
  });

  // Optional warm porch lanterns for Player Cottage (upgrade_lights)
  const porchLanterns = new THREE.Group();
  [-3.2, 3.2].forEach((lx) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.9, 8), mats.metalDark);
    post.position.set(-96 + lx, 0.95, 114.6);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), mats.windowNight);
    bulb.position.set(-96 + lx, 2.0, 114.6);
    const pl = new THREE.PointLight('#ffce7a', 10, 14, 1.6);
    pl.position.set(-96 + lx, 2.0, 114.6);
    porchLanterns.add(post, bulb, pl);
  });
  porchLanterns.visible = false;
  root.add(porchLanterns);

  // Market Square cobblestone apron
  const marketApron = new THREE.Mesh(new THREE.PlaneGeometry(54, 42), mats.sidewalk);
  marketApron.rotation.x = -Math.PI / 2;
  marketApron.position.set(108, 0.025, 24);
  marketApron.receiveShadow = true;
  root.add(marketApron);

  // Roads, Sidewalks, Lane Stripes, and Crosswalks
  for (const road of world.roads) {
    const len = road.to - road.from;
    const mid = (road.from + road.to) / 2;
    const swW = road.width + (road.kind === 'highway' ? 2.5 : 4.2);

    const sw = new THREE.Mesh(new THREE.BoxGeometry(road.axis === 'x' ? len : swW, 0.06, road.axis === 'x' ? swW : len), mats.sidewalk);
    sw.position.set(road.axis === 'x' ? mid : road.pos, 0.03, road.axis === 'x' ? road.pos : mid);
    sw.receiveShadow = true;
    root.add(sw);

    const asph = new THREE.Mesh(new THREE.BoxGeometry(road.axis === 'x' ? len : road.width, 0.08, road.axis === 'x' ? road.width : len), mats.asphalt);
    asph.position.set(road.axis === 'x' ? mid : road.pos, 0.04, road.axis === 'x' ? road.pos : mid);
    asph.receiveShadow = true;
    root.add(asph);

    // Dashed yellow centerlines
    for (let s = road.from + 6; s < road.to - 6; s += 11) {
      const dash = new THREE.Mesh(
        new THREE.BoxGeometry(road.axis === 'x' ? 4.4 : 0.24, 0.095, road.axis === 'x' ? 0.24 : 4.4),
        mats.yellowPaint
      );
      dash.position.set(road.axis === 'x' ? s : road.pos, 0.048, road.axis === 'x' ? road.pos : s);
      root.add(dash);
    }

    // Streetlamps spaced neatly
    if (road.kind === 'avenue') {
      for (let p = road.from + 20; p < road.to - 10; p += 42) {
        const offset = road.width / 2 + 1.4;
        const lx = road.axis === 'x' ? p : road.pos + offset;
        const lz = road.axis === 'x' ? road.pos + offset : p;
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 5.2, 8), mats.metalDark);
        pole.position.set(lx, 2.6, lz);
        pole.castShadow = true;
        root.add(pole);
        const globe = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), mats.lampGlow);
        globe.position.set(lx, 5.3, lz);
        root.add(globe);
        if (Math.abs(p) < 120 && lampLights.length < 8) {
          const pl = new THREE.PointLight('#ffd28a', 0, 22, 1.8);
          pl.position.set(lx, 5.1, lz);
          root.add(pl);
          lampLights.push(pl);
        }
      }
    }
  }

  // Animated Water Bodies (Central Park Pond & Alder Creek Lake)
  const waterMat = new THREE.MeshStandardMaterial({
    color: '#2c7894',
    roughness: 0.14,
    metalness: 0.68,
    transparent: true,
    opacity: 0.88,
  });
  for (const wb of world.waterBodies) {
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.16, 32), new THREE.MeshStandardMaterial({ color: '#39524f', roughness: 0.9 }));
    basin.scale.set(wb.rx + 1.4, 1, wb.rz + 1.4);
    basin.position.set(wb.x, -0.02, wb.z);
    root.add(basin);

    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.12, 32), waterMat);
    mesh.scale.set(wb.rx, 1, wb.rz);
    mesh.position.set(wb.x, 0.04, wb.z);
    mesh.userData.baseY = 0.04;
    root.add(mesh);
    waterMeshes.push(mesh);
  }

  // Wooden pier near Abandoned Boathouse
  const pier = new THREE.Mesh(new THREE.BoxGeometry(10, 0.35, 3.6), mats.woodPlank);
  pier.position.set(205, 0.25, 118);
  pier.receiveShadow = true;
  root.add(pier);

  // Market outdoor stalls with striped awnings
  const awningColors = ['#b23a48', '#2c6e49', '#c97b32', '#355c96'];
  for (let i = 0; i < 4; i += 1) {
    const sx = 88 + i * 10;
    const sz = 14;
    const table = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.95, 2.2), mats.woodPlank);
    table.position.set(sx, 0.48, sz);
    table.castShadow = true;
    root.add(table);
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(6.0, 0.18, 2.8),
      new THREE.MeshStandardMaterial({ color: awningColors[i % awningColors.length], roughness: 0.85 })
    );
    awning.position.set(sx, 2.7, sz);
    awning.rotation.x = 0.16;
    awning.castShadow = true;
    root.add(awning);
    [-2.7, 2.7].forEach((px) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.7, 6), mats.metalDark);
      post.position.set(sx + px, 1.35, sz + 1.0);
      root.add(post);
    });
  }

  // Bus Shelters with Glass Panels & Signage
  for (const stop of world.busStops) {
    const sh = new THREE.Group();
    sh.position.set(stop.pos.x, 0, stop.pos.z);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.18, 2.2), mats.metalDark);
    roof.position.y = 2.65;
    roof.castShadow = true;
    sh.add(roof);
    const back = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.4, 0.12), new THREE.MeshStandardMaterial({ color: '#8ecae6', transparent: true, opacity: 0.35, roughness: 0.1, metalness: 0.5 }));
    back.position.set(0, 1.3, 0.95);
    sh.add(back);
    [-2.1, 2.1].forEach((px) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.65, 8), mats.metalDark);
      post.position.set(px, 1.32, 0.95);
      sh.add(post);
    });
    const bench = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.48, 0.56), mats.woodPlank);
    bench.position.set(0, 0.42, 0.4);
    sh.add(bench);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.48, 0.08), new THREE.MeshStandardMaterial({ map: mats.getSignTexture('BUS STOP', '#1d3557', '#f1faee') }));
    sign.position.set(2.3, 2.1, 0);
    sh.add(sign);
    root.add(sh);
  }

  // Hidden Woodland Shrine stone landmark
  const shrine = new THREE.Group();
  shrine.position.set(50, 0, 156);
  const shrineBase = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.6, 0.4, 12), mats.curb);
  shrineBase.position.y = 0.2;
  shrine.add(shrineBase);
  const shrineArchL = new THREE.Mesh(new THREE.BoxGeometry(0.65, 3.6, 0.65), mats.curb);
  shrineArchL.position.set(-1.5, 2.0, 0);
  const shrineArchR = shrineArchL.clone();
  shrineArchR.position.x = 1.5;
  const shrineTop = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.65, 0.9), mats.curb);
  shrineTop.position.set(0, 3.85, 0);
  shrine.add(shrineArchL, shrineArchR, shrineTop);
  root.add(shrine);

  // Old Storm Culvert brick arch
  const culvert = new THREE.Group();
  culvert.position.set(-150, 0, -172);
  const bank = new THREE.Mesh(new THREE.BoxGeometry(12, 4.6, 5), mats.brick);
  bank.position.y = 2.3;
  culvert.add(bank);
  const hole = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 5.2, 16), new THREE.MeshBasicMaterial({ color: '#14171a' }));
  hole.rotation.x = Math.PI / 2;
  hole.position.y = 1.6;
  culvert.add(hole);
  root.add(culvert);

  // Build every architectural building
  for (const b of world.buildings) {
    const built = buildSingleBuilding(b, mats);
    root.add(built.group);
    colliders.push({
      minX: b.x - b.w / 2 - 0.5,
      maxX: b.x + b.w / 2 + 0.5,
      minZ: b.z - b.d / 2 - 0.5,
      maxZ: b.z + b.d / 2 + 0.5,
      buildingId: b.id,
    });
    if (b.enterable && b.doorAnchor) {
      const glow = new THREE.Mesh(
        new THREE.RingGeometry(0.65, 0.95, 24),
        new THREE.MeshBasicMaterial({ color: '#f4c56a', side: THREE.DoubleSide, transparent: true, opacity: 0.78 })
      );
      glow.rotation.x = -Math.PI / 2;
      glow.position.set(b.doorAnchor.x, 0.09, b.doorAnchor.z);
      root.add(glow);
      doorMarkers.set(b.id, glow);
    }
  }

  // Trees, Cedars, Orchard rows & Park Benches
  const treeCoords: [number, number, boolean][] = [
    [-76, 108, false], [-138, 144, false], [-168, 114, true], [-102, 146, false],
    [-12, 92, false], [26, 94, false], [-22, 128, false], [48, 112, true],
    [40, 148, true], [60, 144, true], [62, 162, true], [34, 160, true],
    [-28, 142, false], [2, 154, false], [148, 92, false], [164, 92, false],
    [180, 92, false], [164, 148, false], [178, 156, false], [-152, -40, true],
    [-156, -18, true], [-158, 18, false], [-166, 38, true], [-196, -120, true],
    [-212, -128, true], [-232, -162, true], [-204, -160, true], [-182, -148, true],
    [-162, -146, true], [74, -138, true], [146, -130, true], [156, -104, false],
    [36, -130, false], [-32, -122, false], [-66, 36, false], [78, 60, false],
  ];
  for (const [tx, tz, isPine] of treeCoords) {
    const tree = buildTree(mats, isPine, 0.85 + Math.abs(Math.sin(tx * 0.3 + tz * 0.2)) * 0.55);
    tree.position.set(tx, 0, tz);
    root.add(tree);
  }

  // Park benches
  [[4, 88, 0], [16, 100, Math.PI * 0.5], [-8, 102, -Math.PI * 0.5], [10, 112, Math.PI]].forEach(([bx, bz, ry]) => {
    const b = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.14, 0.58), mats.woodPlank);
    seat.position.y = 0.48;
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.52, 0.1), mats.woodPlank);
    back.position.set(0, 0.8, -0.25);
    back.rotation.x = -0.15;
    b.add(seat, back);
    [-0.95, 0.95].forEach((lx) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.48, 0.5), mats.metalDark);
      leg.position.set(lx, 0.24, 0);
      b.add(leg);
    });
    b.position.set(bx, 0, bz);
    b.rotation.y = ry;
    root.add(b);
  });

  // Orchard farm fences
  for (let i = 0; i < 6; i += 1) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.2, 0.22), mats.woodPlank);
    post.position.set(118 + i * 7, 0.6, 102);
    root.add(post);
  }
  const rail = new THREE.Mesh(new THREE.BoxGeometry(35.5, 0.14, 0.12), mats.woodPlank);
  rail.position.set(135.5, 0.9, 102);
  root.add(rail);

  return { root, colliders, waterMeshes, lampLights, doorMarkers, trafficSignals, porchLanterns };
}

function buildTree(mats: MaterialLibrary, isPine: boolean, scale: number): THREE.Group {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, 3.2, 8), mats.bark);
  trunk.position.y = 1.6;
  trunk.castShadow = true;
  g.add(trunk);

  if (isPine) {
    for (let i = 0; i < 3; i += 1) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(2.4 - i * 0.52, 3.4 - i * 0.4, 9), mats.pine);
      cone.position.y = 3.2 + i * 1.9;
      cone.castShadow = true;
      g.add(cone);
    }
  } else {
    const crownPositions: [number, number, number, number][] = [
      [0, 4.4, 0, 2.25], [1.1, 4.0, 0.7, 1.55], [-1.0, 4.1, -0.5, 1.65], [0.2, 5.2, -0.6, 1.5],
    ];
    for (const [cx, cy, cz, r] of crownPositions) {
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), mats.foliage);
      puff.position.set(cx, cy, cz);
      puff.castShadow = true;
      g.add(puff);
    }
  }
  g.scale.setScalar(scale);
  return g;
}

function buildSingleBuilding(b: BuildingDef, mats: MaterialLibrary): { group: THREE.Group } {
  const group = new THREE.Group();
  group.position.set(b.x, 0, b.z);
  group.rotation.y = b.rotY;

  const isBrick = b.style === 'brick_house' || b.style === 'campus_hall' || b.style === 'barn';
  const wallMat = mats.getWallMaterial(b.wallColor, isBrick);
  const trimMat = mats.getWallMaterial(b.trimColor, false);
  const roofMat = new THREE.MeshStandardMaterial({ color: b.roofColor, bumpMap: mats.roofShingle.bumpMap, bumpScale: 0.06, roughness: 0.85 });

  // Stone foundation plinth
  const base = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.6, 0.45, b.d + 0.6), mats.curb);
  base.position.y = 0.225;
  base.receiveShadow = true;
  group.add(base);

  // Main architectural mass
  const shell = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), wallMat);
  shell.position.y = 0.45 + b.h / 2;
  shell.castShadow = true;
  shell.receiveShadow = true;
  group.add(shell);

  // Roof shape by style
  if (b.style === 'observatory') {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(b.w * 0.48, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), roofMat);
    dome.position.y = 0.45 + b.h;
    dome.castShadow = true;
    group.add(dome);
  } else if (b.style === 'midrise' || b.style === 'office_tower' || b.style === 'clinic' || b.style === 'police' || b.style === 'garage') {
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.5, 0.7, b.d + 0.5), trimMat);
    parapet.position.y = 0.45 + b.h + 0.3;
    parapet.castShadow = true;
    group.add(parapet);
    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(b.w - 0.4, 0.3, b.d - 0.4), roofMat);
    roofCap.position.y = 0.45 + b.h + 0.45;
    group.add(roofCap);
  } else {
    // Pitched hip/gable roof overhang + chimney
    const roofH = b.style === 'barn' ? 4.2 : 2.8;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(b.w, b.d) * 0.76, roofH, 4), roofMat);
    roof.rotation.y = Math.PI * 0.25;
    roof.scale.set(b.w / Math.max(b.w, b.d), 1, b.d / Math.max(b.w, b.d));
    roof.position.y = 0.45 + b.h + roofH / 2 - 0.05;
    roof.castShadow = true;
    group.add(roof);
  }

  // Front Door + Canopy/Porch + Trim Frame
  const doorW = b.kind === 'hospital' || b.kind === 'school' || b.kind === 'office' ? 3.2 : 1.75;
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.45, 2.7, 0.3), trimMat);
  doorFrame.position.set(0, 1.8, b.d / 2 + 0.08);
  group.add(doorFrame);
  const door = new THREE.Mesh(new THREE.BoxGeometry(doorW, 2.4, 0.16), b.kind === 'hospital' || b.kind === 'office' ? mats.windowGlass : mats.woodPlank);
  door.position.set(0, 1.65, b.d / 2 + 0.18);
  group.add(door);

  const canopy = new THREE.Mesh(new THREE.BoxGeometry(doorW + 2.4, 0.22, 1.8), trimMat);
  canopy.position.set(0, 3.25, b.d / 2 + 0.9);
  canopy.castShadow = true;
  group.add(canopy);

  // Recessed Reflective Window Grid (front & back, plus sides)
  const floors = Math.max(1, Math.floor(b.h / 3.8));
  const colsFront = Math.max(2, Math.floor((b.w - 3) / 4.2));
  for (let f = 0; f < floors; f += 1) {
    const wy = 2.6 + f * 3.6;
    if (wy > b.h - 0.6) continue;
    for (let c = 0; c < colsFront; c += 1) {
      const wx = -((colsFront - 1) * 3.6) / 2 + c * 3.6;
      if (f === 0 && Math.abs(wx) < doorW * 0.9) continue;
      [-1, 1].forEach((side) => {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.85, 0.18), trimMat);
        frame.position.set(wx, wy, side * (b.d / 2 + 0.04));
        const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 1.5), mats.windowGlass);
        glass.position.set(wx, wy, side * (b.d / 2 + 0.145));
        if (side < 0) glass.rotation.y = Math.PI;
        group.add(frame, glass);
      });
    }
  }

  // Distinct Landmarks (Clinic blue cross, College clocktower, Building Signboard)
  if (b.style === 'clinic') {
    const crossMat = new THREE.MeshStandardMaterial({ color: '#2d9cdb', emissive: '#2d9cdb', emissiveIntensity: 0.45 });
    const v = new THREE.Mesh(new THREE.BoxGeometry(0.7, 2.5, 0.3), crossMat);
    const h = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.7, 0.3), crossMat);
    v.position.set(0, b.h - 2.0, b.d / 2 + 0.25);
    h.position.copy(v.position);
    group.add(v, h);
  }
  if (b.style === 'campus_hall') {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(4.8, 7.2, 4.8), wallMat);
    tower.position.set(0, b.h + 4.0, 0);
    tower.castShadow = true;
    const spire = new THREE.Mesh(new THREE.ConeGeometry(3.5, 4.5, 4), roofMat);
    spire.rotation.y = Math.PI * 0.25;
    spire.position.set(0, b.h + 9.8, 0);
    group.add(tower, spire);
  }
  if (b.signText) {
    const signBg = b.style === 'diner' ? '#8b2635' : b.style === 'police' ? '#1e3a5f' : b.style === 'clinic' ? '#1d5d8c' : '#20262e';
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(Math.min(b.w * 0.7, 8.6), 1.35, 0.22),
      new THREE.MeshStandardMaterial({ map: mats.getSignTexture(b.signText, signBg, '#f8f2e4'), roughness: 0.45 })
    );
    sign.position.set(0, Math.min(b.h - 0.3, 4.55), b.d / 2 + 0.26);
    group.add(sign);
  }

  return { group };
}

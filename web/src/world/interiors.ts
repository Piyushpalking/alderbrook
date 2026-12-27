import * as THREE from 'three';
import type { InteriorDef, WorldData } from '../sim/types';
import { MaterialLibrary } from './materials';

export const INTERIOR_Y = -80;

export interface BuiltInterior {
  def: InteriorDef;
  group: THREE.Group;
  origin: THREE.Vector3;
  stationMeshes: Map<string, THREE.Mesh>;
}

export function buildAllInteriors(world: WorldData, mats: MaterialLibrary): Map<string, BuiltInterior> {
  const map = new Map<string, BuiltInterior>();
  world.interiors.forEach((def, idx) => {
    const origin = new THREE.Vector3(idx * 45, INTERIOR_Y, 0);
    const group = new THREE.Group();
    group.position.copy(origin);

    const floorMat = mats.getWallMaterial(def.floorColor, false);
    const wallMat = mats.getWallMaterial(def.wallColor, false);
    const accentMat = mats.getWallMaterial(def.accentColor, false);

    // Floor & Ceiling
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(def.width, def.depth), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    group.add(floor);

    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(def.width, def.depth), mats.whitePaint);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = def.height;
    group.add(ceiling);

    // Four solid interior walls
    const back = new THREE.Mesh(new THREE.BoxGeometry(def.width, def.height, 0.35), wallMat);
    back.position.set(0, def.height / 2, -def.depth / 2);
    const front = back.clone();
    front.position.z = def.depth / 2;
    const left = new THREE.Mesh(new THREE.BoxGeometry(0.35, def.height, def.depth), wallMat);
    left.position.set(-def.width / 2, def.height / 2, 0);
    const right = left.clone();
    right.position.x = def.width / 2;
    group.add(back, front, left, right);

    // Cozy warm interior lighting
    const light = new THREE.PointLight('#fff1d4', 28, 28, 1.3);
    light.position.set(0, def.height - 0.6, 0);
    group.add(light);

    // Ceiling fixture
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.2, 14), mats.windowNight);
    lamp.position.set(0, def.height - 0.15, 0);
    group.add(lamp);

    // Exit door & floor glow marker
    const exitDoor = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.5, 0.2), mats.woodPlank);
    exitDoor.position.set(def.exitPos.x, 1.25, def.depth / 2 - 0.2);
    group.add(exitDoor);
    const exitGlow = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 0.9, 20),
      new THREE.MeshBasicMaterial({ color: '#70e0b0', side: THREE.DoubleSide })
    );
    exitGlow.rotation.x = -Math.PI / 2;
    exitGlow.position.set(def.exitPos.x, 0.06, def.exitPos.z);
    group.add(exitGlow);

    // Interior furniture tailored to building type
    if (def.id === 'int_player_home') {
      const bed = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.65, 2.8), accentMat);
      bed.position.set(-4.2, 0.35, -3.4);
      const pillow = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.25, 0.6), mats.whitePaint);
      pillow.position.set(-4.2, 0.72, -4.3);
      const wardrobe = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.4, 0.9), mats.woodPlank);
      wardrobe.position.set(4.2, 1.2, -4.2);
      const counter = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.95, 1.0), mats.whitePaint);
      counter.position.set(4.0, 0.48, 2.4);
      const rug = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 3.2), accentMat);
      rug.rotation.x = -Math.PI / 2;
      rug.position.set(0, 0.02, 0.4);
      group.add(bed, pillow, wardrobe, counter, rug);

      // Visual home upgrades toggled by owned upgrade IDs
      const plants = new THREE.Group();
      plants.name = 'upgrade_plants';
      [[-5.6, 2.8], [5.4, -0.6]].forEach(([px, pz]) => {
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.5, 10), new THREE.MeshStandardMaterial({ color: '#9c6644', roughness: 0.85 }));
        pot.position.set(px, 0.25, pz);
        const fern = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), mats.foliage);
        fern.position.set(px, 0.82, pz);
        plants.add(pot, fern);
      });
      plants.visible = false;
      group.add(plants);

      const bookshelf = new THREE.Group();
      bookshelf.name = 'upgrade_bookshelf';
      const frame = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 0.65), mats.woodPlank);
      frame.position.set(0, 1.1, -5.2);
      const books = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.42, 0.52), new THREE.MeshStandardMaterial({ color: '#7a3e48', roughness: 0.78 }));
      books.position.set(0, 1.45, -5.05);
      bookshelf.add(frame, books);
      bookshelf.visible = false;
      group.add(bookshelf);
    } else if (def.id === 'int_alder_diner') {
      const counter = new THREE.Mesh(new THREE.BoxGeometry(9.0, 1.05, 1.2), accentMat);
      counter.position.set(0, 0.52, -3.2);
      group.add(counter);
      for (let i = -3; i <= 3; i += 2) {
        const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.72, 12), mats.metalDark);
        stool.position.set(i, 0.36, -1.9);
        group.add(stool);
      }
      [-4.8, 4.8].forEach((tx) => {
        const booth = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.78, 1.4), mats.woodPlank);
        booth.position.set(tx, 0.39, 1.6);
        group.add(booth);
      });
    } else {
      const desk = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.05, 1.3), accentMat);
      desk.position.set(0, 0.52, -3.5);
      group.add(desk);
      const shelfL = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.3, 4.5), mats.woodPlank);
      shelfL.position.set(-def.width / 2 + 1.2, 1.15, -1.5);
      const shelfR = shelfL.clone();
      shelfR.position.x = def.width / 2 - 1.2;
      group.add(shelfL, shelfR);
    }

    // Station glowing floor rings
    const stationMeshes = new Map<string, THREE.Mesh>();
    for (const st of def.stations) {
      const marker = new THREE.Mesh(
        new THREE.RingGeometry(0.55, 0.82, 20),
        new THREE.MeshBasicMaterial({ color: '#f4c56a', side: THREE.DoubleSide })
      );
      marker.rotation.x = -Math.PI / 2;
      marker.position.set(st.pos.x, 0.06, st.pos.z);
      group.add(marker);
      stationMeshes.set(st.id, marker);
    }

    map.set(def.id, { def, group, origin, stationMeshes });
  });
  return map;
}

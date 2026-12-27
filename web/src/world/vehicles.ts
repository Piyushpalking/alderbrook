import * as THREE from 'three';
import type { VehicleArchetype } from '../sim/types';

export class VehicleRig {
  readonly root = new THREE.Group();
  readonly chassis = new THREE.Group();
  readonly wheels: THREE.Mesh[] = [];
  private bodyMat: THREE.MeshStandardMaterial;
  private brakeMat: THREE.MeshStandardMaterial;
  private headLightMat: THREE.MeshStandardMaterial;
  readonly archetype: VehicleArchetype;

  constructor(arch: VehicleArchetype, colorHex: string, isPolice = false) {
    this.archetype = arch;
    this.root.add(this.chassis);

    this.bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.28, metalness: 0.58 });
    const glassMat = new THREE.MeshStandardMaterial({ color: '#1b2b38', roughness: 0.08, metalness: 0.9 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#22262a', roughness: 0.65, metalness: 0.35 });
    const tireMat = new THREE.MeshStandardMaterial({ color: '#1a1b1d', roughness: 0.92 });
    const rimMat = new THREE.MeshStandardMaterial({ color: '#c4ccd4', roughness: 0.25, metalness: 0.85 });
    this.headLightMat = new THREE.MeshStandardMaterial({ color: '#fff5dc', emissive: '#ffe9b5', emissiveIntensity: 0.35 });
    this.brakeMat = new THREE.MeshStandardMaterial({ color: '#9e1c24', emissive: '#ff2b38', emissiveIntensity: 0.25 });

    const w = arch.width;
    const h = arch.height;
    const l = arch.length;

    // Main lower body
    const lowerH = arch.id === 'city_bus' ? h * 0.72 : h * 0.48;
    const lower = new THREE.Mesh(new THREE.BoxGeometry(w, lowerH, l), this.bodyMat);
    lower.position.y = 0.42 + lowerH / 2;
    lower.castShadow = true;
    lower.receiveShadow = true;
    this.chassis.add(lower);

    // Cabin greenhouse
    if (arch.id === 'city_bus') {
      const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, h * 0.36, l * 0.92), glassMat);
      band.position.y = 1.85;
      this.chassis.add(band);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.28, l + 0.02), new THREE.MeshStandardMaterial({ color: '#e9c46a', roughness: 0.5 }));
      stripe.position.y = 1.05;
      this.chassis.add(stripe);
    } else {
      const cabLen = arch.id === 'ridge_pickup' ? l * 0.42 : l * 0.54;
      const cabZ = arch.id === 'ridge_pickup' ? l * 0.08 : -l * 0.06;
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, h * 0.42, cabLen), this.bodyMat);
      cabin.position.set(0, 0.42 + lowerH + h * 0.2, cabZ);
      cabin.castShadow = true;
      this.chassis.add(cabin);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(w * 0.89, h * 0.3, cabLen * 0.86), glassMat);
      glass.position.set(0, cabin.position.y, cabZ);
      this.chassis.add(glass);
    }

    // Bumpers
    const frontB = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.22, 0.2), trimMat);
    frontB.position.set(0, 0.44, l / 2);
    const rearB = frontB.clone();
    rearB.position.z = -l / 2;
    this.chassis.add(frontB, rearB);

    // Headlights & Taillights
    [-w * 0.34, w * 0.34].forEach((lx) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), this.headLightMat);
      hl.position.set(lx, 0.78, l / 2 + 0.02);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.08), this.brakeMat);
      tl.position.set(lx, 0.82, -l / 2 - 0.02);
      this.chassis.add(hl, tl);
    });

    if (isPolice) {
      const barR = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.28), new THREE.MeshStandardMaterial({ color: '#ff2b38', emissive: '#ff2b38', emissiveIntensity: 1.0 }));
      barR.position.set(-0.3, 0.42 + lowerH + h * 0.44, 0);
      const barB = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.28), new THREE.MeshStandardMaterial({ color: '#2b7fff', emissive: '#2b7fff', emissiveIntensity: 1.0 }));
      barB.position.set(0.3, 0.42 + lowerH + h * 0.44, 0);
      this.chassis.add(barR, barB);
    }

    // Four wheels with rims
    const r = arch.id === 'city_bus' ? 0.52 : arch.id === 'ridge_pickup' ? 0.44 : 0.37;
    const zOff = l * 0.32;
    const xOff = w * 0.49;
    [[-xOff, zOff], [xOff, zOff], [-xOff, -zOff], [xOff, -zOff]].forEach(([wx, wz]) => {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.28, 14), tireMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, r, wz);
      wheel.castShadow = true;
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.58, r * 0.58, 0.3, 10), rimMat);
      wheel.add(rim);
      this.root.add(wheel);
      this.wheels.push(wheel);
    });
  }

  setColor(hex: string): void {
    this.bodyMat.color.set(hex);
  }

  updateLights(nightFactor: number, braking: boolean): void {
    this.headLightMat.emissiveIntensity = THREE.MathUtils.lerp(0.2, 2.2, nightFactor);
    this.brakeMat.emissiveIntensity = braking ? 2.4 : THREE.MathUtils.lerp(0.18, 0.9, nightFactor);
  }

  updateMotion(speed: number, steer: number, dt: number): void {
    for (const w of this.wheels) {
      w.rotation.x += speed * dt * 2.1;
    }
    // Subtle suspension pitch & body roll feel
    this.chassis.rotation.z = THREE.MathUtils.lerp(this.chassis.rotation.z, -steer * Math.min(1, Math.abs(speed) / 14) * 0.055, dt * 8);
    this.chassis.rotation.x = THREE.MathUtils.lerp(this.chassis.rotation.x, THREE.MathUtils.clamp(-speed * 0.0025, -0.04, 0.04), dt * 6);
  }
}

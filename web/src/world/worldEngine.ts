import * as THREE from 'three';
import type { SimulationEngine } from '../sim/engine';
import type { GameDataBundle, GraphicsPreset, WeatherKind } from '../sim/types';
import { clamp, dist2D } from '../sim/rng';
import { dominantMood, pushToast } from '../sim/worldState';
import { recordIncident } from '../sim/incidents';
import { advanceActiveJob, grantSkillXp } from '../sim/playerLife';
import { MaterialLibrary } from './materials';
import { SkyWeatherSystem } from './skyWeather';
import { ArticulatedCharacter } from './characters';
import { buildExteriorWorld, type BuiltWorld } from './buildings';
import { buildAllInteriors, type BuiltInterior } from './interiors';
import { VehicleRig } from './vehicles';

export interface InputState {
  moveX: number;
  moveZ: number;
  sprint: boolean;
  jump: boolean;
  lookDeltaX: number;
  lookDeltaY: number;
  gas: boolean;
  brake: boolean;
  steer: number;
}

export type InteractionTarget =
  | { kind: 'npc'; id: string; label: string; dist: number }
  | { kind: 'door'; buildingId: string; interiorId: string; label: string; dist: number }
  | { kind: 'exit'; interiorId: string; label: string; dist: number }
  | { kind: 'station'; stationId: string; stationKind: string; label: string; shopId?: string; jobId?: string; dist: number }
  | { kind: 'vehicle'; vehicleId: string; label: string; dist: number }
  | { kind: 'bus'; stopId: string; label: string; dist: number }
  | { kind: 'job_marker'; label: string; dist: number }
  | { kind: 'garage'; label: string; dist: number };

export interface EngineCallbacks {
  onThunder?: () => void;
  onFootstep?: (surface: 'grass' | 'road' | 'wood' | 'water') => void;
  onImpact?: (strength: number) => void;
  onDoor?: () => void;
  onHorn?: () => void;
  onEngineRpm?: (speedRatio: number) => void;
}

interface TrafficCar {
  rig: VehicleRig;
  loop: { x: number; z: number }[];
  segIndex: number;
  t: number;
  speed: number;
  baseSpeed: number;
  isBus?: boolean;
}

export class WorldEngine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.25, 680);
  readonly mats: MaterialLibrary;
  readonly sky: SkyWeatherSystem;
  readonly exterior: BuiltWorld;
  readonly interiors: Map<string, BuiltInterior>;
  readonly playerChar: ArticulatedCharacter;
  readonly npcChars = new Map<string, ArticulatedCharacter>();
  readonly vehicleRigs = new Map<string, VehicleRig>();
  readonly trafficCars: TrafficCar[] = [];
  readonly jobBeacon: THREE.Mesh;
  readonly sim: SimulationEngine;
  readonly data: GameDataBundle;
  readonly cb: EngineCallbacks;

  camYaw = 0;
  camPitch = 0.24;
  playerVelY = 0;
  vehicleSpeed = 0;
  swimming = false;
  nearestInteraction: InteractionTarget | null = null;
  private stepAccum = 0;
  private busStopPause = 0;
  private time = 0;
  private animId = 0;
  private lastTs = 0;
  private disposed = false;
  private inputProvider: () => InputState;
  private onFrameHook?: (dt: number) => void;
  private playerWorldPos = new THREE.Vector3();

  constructor(
    container: HTMLElement,
    sim: SimulationEngine,
    inputProvider: () => InputState,
    cb: EngineCallbacks = {},
    onFrameHook?: (dt: number) => void
  ) {
    this.sim = sim;
    this.data = sim.data;
    this.inputProvider = inputProvider;
    this.cb = cb;
    this.onFrameHook = onFrameHook;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setSize(container.clientWidth || 1280, container.clientHeight || 720);
    container.appendChild(this.renderer.domElement);

    this.camera.aspect = (container.clientWidth || 1280) / Math.max(1, container.clientHeight || 720);
    this.camera.updateProjectionMatrix();

    this.mats = new MaterialLibrary();
    this.sky = new SkyWeatherSystem(this.scene);

    this.exterior = buildExteriorWorld(this.data.world, this.mats);
    this.scene.add(this.exterior.root);

    this.interiors = buildAllInteriors(this.data.world, this.mats);
    for (const bi of this.interiors.values()) {
      this.scene.add(bi.group);
    }

    // Player character
    this.playerChar = new ArticulatedCharacter({ ...this.sim.state.player.appearance, height: 1.0 });
    this.scene.add(this.playerChar.root);

    // 24 handcrafted citizens
    for (const seed of this.data.npcs.npcs) {
      const char = new ArticulatedCharacter(seed.appearance, seed.name.split(' ')[0]);
      this.scene.add(char.root);
      this.npcChars.set(seed.id, char);
    }

    // Drivable / parked vehicles
    for (const v of this.sim.state.vehicles) {
      const arch = this.data.items.vehicles.find((a) => a.id === v.archetypeId) ?? this.data.items.vehicles[0];
      const rig = new VehicleRig(arch, v.color, v.id === 'veh_cruiser');
      rig.root.position.set(v.pos.x, 0, v.pos.z);
      rig.root.rotation.y = v.rotY;
      this.scene.add(rig.root);
      this.vehicleRigs.set(v.id, rig);
    }

    // Ambient road traffic cars + City Transit Bus
    const sedanArch = this.data.items.vehicles.find((a) => a.id === 'alder_sedan')!;
    const busArch = this.data.items.vehicles.find((a) => a.id === 'city_bus')!;
    const trafficColors = ['#c9973e', '#9aa4ad', '#5e6b78', '#7b3e3b'];
    trafficColors.forEach((hex, idx) => {
      const rig = new VehicleRig(sedanArch, hex);
      this.scene.add(rig.root);
      const loop = idx % 2 === 0 ? this.data.world.trafficLoop : this.data.world.innerTrafficLoop;
      this.trafficCars.push({ rig, loop, segIndex: idx % loop.length, t: 0.25, speed: 9.5, baseSpeed: 9.5 });
    });

    const busRig = new VehicleRig(busArch, '#2a6f97');
    this.scene.add(busRig.root);
    this.trafficCars.push({
      rig: busRig,
      loop: this.data.world.innerTrafficLoop,
      segIndex: 0,
      t: 0.0,
      speed: 7.2,
      baseSpeed: 7.2,
      isBus: true,
    });

    // Amber beacon for active job target
    this.jobBeacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.9, 6.0, 14, 1, true),
      new THREE.MeshBasicMaterial({ color: '#f4a261', transparent: true, opacity: 0.52, side: THREE.DoubleSide })
    );
    this.jobBeacon.visible = false;
    this.scene.add(this.jobBeacon);

    this.applyGraphicsPreset(this.sim.state.settings.graphics);
    this.syncPlayerMeshFromState();

    window.addEventListener('resize', this.handleResize);
    this.lastTs = performance.now();
    this.loop(this.lastTs);
  }

  private handleResize = (): void => {
    const parent = this.renderer.domElement.parentElement;
    if (!parent) return;
    const w = parent.clientWidth || window.innerWidth;
    const h = Math.max(1, parent.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  applyGraphicsPreset(preset: GraphicsPreset): void {
    const dpr = window.devicePixelRatio || 1;
    if (preset === 'low') {
      this.renderer.setPixelRatio(Math.min(1.0, dpr));
      this.renderer.shadowMap.enabled = false;
      this.sky.sunLight.shadow.mapSize.set(512, 512);
      this.camera.far = 420;
    } else if (preset === 'medium') {
      this.renderer.setPixelRatio(Math.min(1.5, dpr));
      this.renderer.shadowMap.enabled = true;
      this.sky.sunLight.shadow.mapSize.set(1024, 1024);
      this.camera.far = 560;
    } else {
      this.renderer.setPixelRatio(Math.min(2.0, dpr));
      this.renderer.shadowMap.enabled = true;
      this.sky.sunLight.shadow.mapSize.set(2048, 2048);
      this.camera.far = 700;
    }
    this.camera.updateProjectionMatrix();
  }

  setWeather(kind: WeatherKind): void {
    this.sim.state.weather.kind = kind;
    this.sim.state.weather.targetKind = kind;
    this.sim.state.weather.transition = 1;
    this.sim.state.weather.intensity = kind === 'storm' ? 1 : kind === 'rain' ? 0.65 : kind === 'fog' ? 0.55 : kind === 'cloudy' ? 0.3 : 0;
  }

  private loop = (ts: number): void => {
    if (this.disposed) return;
    this.animId = requestAnimationFrame(this.loop);
    const dt = clamp((ts - this.lastTs) / 1000, 0.001, 0.08);
    this.lastTs = ts;
    this.time += dt;

    const input = this.inputProvider();
    this.camYaw -= input.lookDeltaX;
    this.camPitch = clamp(this.camPitch + input.lookDeltaY, 0.05, 0.92);

    this.stepPlayerOrVehicle(input, dt);
    this.sim.tick(dt, { sprinting: input.sprint, swimming: this.swimming });
    this.stepTraffic(dt);
    this.syncWorldVisuals(dt);
    this.nearestInteraction = this.findNearestInteraction();
    this.updateCamera(dt);

    if (this.onFrameHook) this.onFrameHook(dt);
    this.renderer.render(this.scene, this.camera);
  };

  private isInWater(x: number, z: number): boolean {
    for (const wb of this.data.world.waterBodies) {
      const nx = (x - wb.x) / (wb.rx * 0.96);
      const nz = (z - wb.z) / (wb.rz * 0.96);
      if (nx * nx + nz * nz <= 1.0) return true;
    }
    return false;
  }

  private resolveExteriorCollision(x: number, z: number, radius: number): { x: number; z: number } {
    let rx = clamp(x, -this.data.world.halfSize + 10, this.data.world.halfSize - 10);
    let rz = clamp(z, -this.data.world.halfSize + 10, this.data.world.halfSize - 10);
    for (const c of this.exterior.colliders) {
      if (rx + radius > c.minX && rx - radius < c.maxX && rz + radius > c.minZ && rz - radius < c.maxZ) {
        const dl = Math.abs(rx + radius - c.minX);
        const dr = Math.abs(c.maxX - (rx - radius));
        const dt = Math.abs(rz + radius - c.minZ);
        const db = Math.abs(c.maxZ - (rz - radius));
        const m = Math.min(dl, dr, dt, db);
        if (m === dl) rx = c.minX - radius;
        else if (m === dr) rx = c.maxX + radius;
        else if (m === dt) rz = c.minZ - radius;
        else rz = c.maxZ + radius;
      }
    }
    return { x: rx, z: rz };
  }

  private stepPlayerOrVehicle(input: InputState, dt: number): void {
    const p = this.sim.state.player;
    const indoors = Boolean(p.location.buildingId);

    if (p.inVehicleId && !indoors) {
      const vState = this.sim.state.vehicles.find((v) => v.id === p.inVehicleId);
      const arch = vState ? this.data.items.vehicles.find((a) => a.id === vState.archetypeId) : undefined;
      if (!vState || !arch) {
        p.inVehicleId = null;
        return;
      }
      const boost = vState.tuned ? 1.24 : 1.0;
      const maxSpd = arch.maxSpeed * boost;
      if (input.gas) this.vehicleSpeed += arch.accel * boost * dt;
      else if (input.brake) this.vehicleSpeed -= arch.brake * dt;
      else this.vehicleSpeed *= Math.pow(0.18, dt);
      this.vehicleSpeed = clamp(this.vehicleSpeed, -maxSpd * 0.4, maxSpd);

      if (Math.abs(this.vehicleSpeed) > 0.25) {
        const dir = this.vehicleSpeed >= 0 ? 1 : -1;
        vState.rotY -= input.steer * arch.turnRate * dir * Math.min(1, Math.abs(this.vehicleSpeed) / 7) * dt;
      }

      const nx = vState.pos.x + Math.sin(vState.rotY) * this.vehicleSpeed * dt;
      const nz = vState.pos.z + Math.cos(vState.rotY) * this.vehicleSpeed * dt;
      const res = this.resolveExteriorCollision(nx, nz, arch.width * 0.72);
      if (Math.hypot(res.x - nx, res.z - nz) > 0.05 && Math.abs(this.vehicleSpeed) > 4) {
        vState.damage = clamp(vState.damage + Math.abs(this.vehicleSpeed) * 0.6, 0, 100);
        this.vehicleSpeed *= -0.35;
        this.cb.onImpact?.(0.8);
      }
      vState.pos.x = res.x;
      vState.pos.z = res.z;
      p.location.localPos.x = res.x;
      p.location.localPos.z = res.z;
      p.location.rotY = vState.rotY;
      this.camYaw = THREE.MathUtils.lerp(this.camYaw, vState.rotY + Math.PI, Math.min(1, dt * 1.4));

      // Check vehicle clipping NPCs
      if (Math.abs(this.vehicleSpeed) > 5.0) {
        for (const npc of Object.values(this.sim.state.npcs)) {
          if (npc.indoor || npc.actionState === 'recovering') continue;
          if (dist2D(npc.pos.x, npc.pos.z, vState.pos.x, vState.pos.z) < 2.2) {
            recordIncident(this.data, this.sim.state, {
              type: 'vehicle_hit',
              actorId: 'player',
              targetId: npc.id,
              locationId: npc.districtId,
              severity: Math.min(95, Math.abs(this.vehicleSpeed) * 5.5),
            });
            this.vehicleSpeed *= 0.4;
            this.cb.onImpact?.(1.0);
          }
        }
      }

      if (Math.abs(this.vehicleSpeed) > 3) {
        grantSkillXp(this.sim.state, 'driving', dt * 0.5);
      }
      this.cb.onEngineRpm?.(Math.abs(this.vehicleSpeed) / maxSpd);
      const rig = this.vehicleRigs.get(vState.id);
      if (rig) {
        rig.root.position.set(vState.pos.x, 0, vState.pos.z);
        rig.root.rotation.y = vState.rotY;
        rig.updateMotion(this.vehicleSpeed, input.steer, dt);
        rig.updateLights(this.sky.nightFactor, input.brake);
      }
      this.playerChar.root.visible = false;
      return;
    }

    this.cb.onEngineRpm?.(0);
    this.playerChar.root.visible = true;

    const len = Math.hypot(input.moveX, input.moveZ);
    const moveMag = Math.min(1, len);
    const canSprint = input.sprint && p.vitals.stamina > 8;
    const baseSpeed = this.swimming ? 3.8 : canSprint ? 9.6 : 5.4;

    if (moveMag > 0.05) {
      const mx = input.moveX / (len || 1);
      const mz = input.moveZ / (len || 1);
      const fwdX = -Math.sin(this.camYaw);
      const fwdZ = -Math.cos(this.camYaw);
      const rightX = Math.cos(this.camYaw);
      const rightZ = -Math.sin(this.camYaw);
      const dx = fwdX * mz + rightX * mx;
      const dz = fwdZ * mz + rightZ * mx;
      const dLen = Math.hypot(dx, dz) || 1;
      const nx = p.location.localPos.x + (dx / dLen) * baseSpeed * moveMag * dt;
      const nz = p.location.localPos.z + (dz / dLen) * baseSpeed * moveMag * dt;

      if (indoors && p.location.buildingId) {
        const bi = Array.from(this.interiors.values()).find((x) => x.def.buildingId === p.location.buildingId);
        if (bi) {
          p.location.localPos.x = clamp(nx, -bi.def.width / 2 + 0.9, bi.def.width / 2 - 0.9);
          p.location.localPos.z = clamp(nz, -bi.def.depth / 2 + 0.9, bi.def.depth / 2 - 0.9);
        }
      } else {
        const res = this.resolveExteriorCollision(nx, nz, 0.45);
        p.location.localPos.x = res.x;
        p.location.localPos.z = res.z;
      }

      p.location.rotY = Math.atan2(dx, dz);
      this.stepAccum += dt * (canSprint ? 1.55 : 1.0);
      if (this.stepAccum >= 0.44) {
        this.stepAccum = 0;
        const surf = this.swimming ? 'water' : indoors ? 'wood' : 'road';
        this.cb.onFootstep?.(surf);
      }
      if (canSprint) grantSkillXp(this.sim.state, 'athletics', dt * 0.45);
    }

    // Jump & Swim Buoyancy
    this.swimming = !indoors && this.isInWater(p.location.localPos.x, p.location.localPos.z);
    if (this.swimming) {
      p.location.localPos.y = -0.18 + Math.sin(this.time * 3) * 0.05;
      this.playerVelY = 0;
    } else {
      if (input.jump && p.location.localPos.y <= 0.02) {
        this.playerVelY = 6.2;
      }
      this.playerVelY -= 16.0 * dt;
      p.location.localPos.y = Math.max(0, p.location.localPos.y + this.playerVelY * dt);
      if (p.location.localPos.y === 0) this.playerVelY = 0;
    }

    this.syncPlayerMeshFromState();
    const animMode = this.swimming ? 'swim' : moveMag > 0.05 ? (canSprint ? 'run' : 'walk') : 'idle';
    this.playerChar.update(dt, animMode);
  }

  private syncPlayerMeshFromState(): void {
    const p = this.sim.state.player;
    if (p.location.buildingId) {
      const bi = Array.from(this.interiors.values()).find((x) => x.def.buildingId === p.location.buildingId);
      if (bi) {
        this.playerWorldPos.set(
          bi.origin.x + p.location.localPos.x,
          bi.origin.y + p.location.localPos.y,
          bi.origin.z + p.location.localPos.z
        );
      }
    } else {
      this.playerWorldPos.set(p.location.localPos.x, p.location.localPos.y, p.location.localPos.z);
    }
    this.playerChar.root.position.copy(this.playerWorldPos);
    this.playerChar.root.rotation.y = p.location.rotY;
  }

  private stepTraffic(dt: number): void {
    const px = this.sim.state.player.location.localPos.x;
    const pz = this.sim.state.player.location.localPos.z;
    const outdoors = !this.sim.state.player.location.buildingId;

    for (const car of this.trafficCars) {
      if (car.isBus && this.busStopPause > 0) {
        this.busStopPause -= dt;
        car.rig.updateLights(this.sky.nightFactor, true);
        continue;
      }

      const a = car.loop[car.segIndex];
      const b = car.loop[(car.segIndex + 1) % car.loop.length];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const cx = a.x + (b.x - a.x) * car.t;
      const cz = a.z + (b.z - a.z) * car.t;

      // Yield softly if player is right ahead
      const playerAhead = outdoors && dist2D(cx, cz, px, pz) < 6.5;
      car.speed = THREE.MathUtils.lerp(car.speed, playerAhead ? 0 : car.baseSpeed, dt * 4);
      car.t += (car.speed * dt) / segLen;
      if (car.t >= 1) {
        car.t -= 1;
        car.segIndex = (car.segIndex + 1) % car.loop.length;
        if (car.isBus) this.busStopPause = 3.0;
      }

      const na = car.loop[car.segIndex];
      const nb = car.loop[(car.segIndex + 1) % car.loop.length];
      const wx = na.x + (nb.x - na.x) * car.t;
      const wz = na.z + (nb.z - na.z) * car.t;
      car.rig.root.position.set(wx, 0, wz);
      car.rig.root.rotation.y = Math.atan2(nb.x - na.x, nb.z - na.z);
      car.rig.updateMotion(car.speed, 0, dt);
      car.rig.updateLights(this.sky.nightFactor, playerAhead);
    }
  }

  private syncWorldVisuals(dt: number): void {
    const indoors = Boolean(this.sim.state.player.location.buildingId);
    const hourFloat = this.sim.state.clock.hour + this.sim.state.clock.minute / 60;
    const { thunderTriggered } = this.sky.update(
      this.scene,
      hourFloat,
      this.sim.state.weather.targetKind,
      this.sim.state.weather.intensity,
      this.playerWorldPos,
      dt,
      indoors
    );
    if (thunderTriggered) this.cb.onThunder?.();

    this.mats.setWetness(this.sky.wetness, this.sky.nightFactor);
    for (const pl of this.exterior.lampLights) {
      pl.intensity = this.sky.nightFactor * 16;
    }

    // Subtle animated water shimmer
    for (const wm of this.exterior.waterMeshes) {
      wm.position.y = (wm.userData.baseY as number) + Math.sin(this.time * 1.8) * 0.03;
    }

    // Pulse door markers gently
    this.exterior.doorMarkers.forEach((m) => {
      const s = 1 + Math.sin(this.time * 3.0) * 0.08;
      m.scale.set(s, s, 1);
    });

    // Cycle traffic signals (Green 6s -> Yellow 2s -> Red 6s)
    for (const sig of this.exterior.trafficSignals) {
      const ph = (this.time + sig.phaseOffset) % 14;
      sig.green.emissiveIntensity = ph < 6 ? 2.2 : 0;
      sig.yellow.emissiveIntensity = ph >= 6 && ph < 8 ? 2.2 : 0;
      sig.red.emissiveIntensity = ph >= 8 ? 2.2 : 0;
    }

    // Sync purchased home upgrades visually
    const ups = this.sim.state.player.homeUpgrades;
    this.exterior.porchLanterns.visible = ups.includes('upgrade_lights');
    const homeInt = this.interiors.get('int_player_home');
    if (homeInt) {
      const plants = homeInt.group.getObjectByName('upgrade_plants');
      const shelf = homeInt.group.getObjectByName('upgrade_bookshelf');
      if (plants) plants.visible = ups.includes('upgrade_plants');
      if (shelf) shelf.visible = ups.includes('upgrade_bookshelf');
    }

    // Update active job beacon
    const aj = this.sim.state.player.activeJob;
    if (aj && !indoors) {
      this.jobBeacon.visible = true;
      this.jobBeacon.position.set(aj.targetPos.x, 3.0, aj.targetPos.z);
      this.jobBeacon.rotation.y += dt * 1.4;
    } else {
      this.jobBeacon.visible = false;
    }

    // Update all 24 NPC articulated characters (with mobile LOD/visibility culling)
    for (const seed of this.data.npcs.npcs) {
      const npc = this.sim.state.npcs[seed.id];
      const char = this.npcChars.get(seed.id);
      if (!npc || !char) continue;
      const distToPlayer = dist2D(npc.pos.x, npc.pos.z, this.playerWorldPos.x, this.playerWorldPos.z);
      const visible = !indoors && !npc.indoor && npc.actionState !== 'recovering' && distToPlayer < 170;
      char.root.visible = visible;
      if (!visible) continue;

      char.root.position.set(npc.pos.x, 0, npc.pos.z);
      char.root.rotation.y = npc.rotY;
      if (char.nameTag) {
        char.nameTag.visible = distToPlayer < 11;
      }
      if (distToPlayer < 75) {
        char.setMood(dominantMood(npc.emotions));
        const mode =
          npc.actionState === 'flee' ? 'flee'
          : npc.actionState === 'retaliate' ? 'run'
          : npc.actionState === 'walk' || npc.actionState === 'confront' ? 'walk'
          : npc.actionState === 'work' || npc.actionState === 'socialize' ? 'talk'
          : 'idle';
        char.update(dt, mode);
      }
    }

    // Update parked vehicle colors/damage visuals
    for (const v of this.sim.state.vehicles) {
      const rig = this.vehicleRigs.get(v.id);
      if (!rig) continue;
      rig.setColor(v.color);
      if (this.sim.state.player.inVehicleId !== v.id) {
        rig.updateLights(this.sky.nightFactor, false);
      }
    }
  }

  private updateCamera(dt: number): void {
    const p = this.sim.state.player;
    const indoors = Boolean(p.location.buildingId);
    if (this.sim.state.settings.firstPerson) {
      const eye = this.playerWorldPos.clone().add(new THREE.Vector3(0, 1.62, 0));
      this.camera.position.copy(eye);
      const look = eye.clone().add(new THREE.Vector3(-Math.sin(this.camYaw), -this.camPitch * 0.65, -Math.cos(this.camYaw)));
      this.camera.lookAt(look);
      this.playerChar.root.visible = false;
      return;
    }

    const dist = p.inVehicleId ? 10.5 : indoors ? 5.2 : 6.8;
    const heightOff = p.inVehicleId ? 3.8 : indoors ? 2.4 : 2.9;
    const target = this.playerWorldPos.clone().add(new THREE.Vector3(0, p.inVehicleId ? 1.5 : 1.45, 0));
    const desired = new THREE.Vector3(
      target.x + Math.sin(this.camYaw) * Math.cos(this.camPitch) * dist,
      Math.max(indoors ? target.y + 0.6 : 1.1, target.y + Math.sin(this.camPitch) * dist + heightOff * 0.25),
      target.z + Math.cos(this.camYaw) * Math.cos(this.camPitch) * dist
    );
    this.camera.position.lerp(desired, Math.min(1, dt * 10));
    this.camera.lookAt(target);
  }

  private findNearestInteraction(): InteractionTarget | null {
    const p = this.sim.state.player;
    let best: InteractionTarget | null = null;
    const pick = (cand: InteractionTarget) => {
      if (!best || cand.dist < best.dist) best = cand;
    };

    if (p.inVehicleId) {
      return { kind: 'vehicle', vehicleId: p.inVehicleId, label: 'Exit Vehicle', dist: 0 };
    }

    if (p.location.buildingId) {
      const bi = Array.from(this.interiors.values()).find((x) => x.def.buildingId === p.location.buildingId);
      if (!bi) return null;
      const dExit = dist2D(p.location.localPos.x, p.location.localPos.z, bi.def.exitPos.x, bi.def.exitPos.z);
      if (dExit < 3.0) pick({ kind: 'exit', interiorId: bi.def.id, label: `Exit ${bi.def.name}`, dist: dExit });
      for (const st of bi.def.stations) {
        const d = dist2D(p.location.localPos.x, p.location.localPos.z, st.pos.x, st.pos.z);
        if (d < 3.2) {
          pick({ kind: 'station', stationId: st.id, stationKind: st.kind, label: st.label, shopId: st.shopId, jobId: st.jobId, dist: d });
        }
      }
      return best;
    }

    const px = p.location.localPos.x;
    const pz = p.location.localPos.z;

    // Active job marker
    if (p.activeJob) {
      const dj = dist2D(px, pz, p.activeJob.targetPos.x, p.activeJob.targetPos.z);
      if (dj < 5.0) pick({ kind: 'job_marker', label: p.activeJob.stage === 'pickup' ? 'Pick Up Package' : 'Complete Delivery', dist: dj });
    }

    // NPCs
    for (const seed of this.data.npcs.npcs) {
      const npc = this.sim.state.npcs[seed.id];
      if (!npc || npc.indoor || npc.actionState === 'recovering') continue;
      const d = dist2D(px, pz, npc.pos.x, npc.pos.z);
      if (d < 4.2) pick({ kind: 'npc', id: seed.id, label: `Talk to ${seed.name}`, dist: d });
    }

    // Enterable Building Doors
    for (const b of this.data.world.buildings) {
      if (!b.enterable || !b.interiorId || !b.doorAnchor) continue;
      const d = dist2D(px, pz, b.doorAnchor.x, b.doorAnchor.z);
      if (d < 3.8) pick({ kind: 'door', buildingId: b.id, interiorId: b.interiorId, label: `Enter ${b.name}`, dist: d });
    }

    // Vehicles
    for (const v of this.sim.state.vehicles) {
      const d = dist2D(px, pz, v.pos.x, v.pos.z);
      if (d < 4.2) {
        const arch = this.data.items.vehicles.find((a) => a.id === v.archetypeId);
        pick({ kind: 'vehicle', vehicleId: v.id, label: v.owned ? `Drive ${arch?.name ?? 'Car'}` : `Inspect ${arch?.name ?? 'Car'}`, dist: d });
      }
    }

    // Garage customization spot
    const dg = dist2D(px, pz, this.data.world.garageSpot.x, this.data.world.garageSpot.z);
    if (dg < 5.5) pick({ kind: 'garage', label: 'Auto Garage: Paint & Tune', dist: dg });

    // Bus Stops
    for (const stop of this.data.world.busStops) {
      const d = dist2D(px, pz, stop.pos.x, stop.pos.z);
      if (d < 4.2) pick({ kind: 'bus', stopId: stop.id, label: `Bus Stop: ${stop.name}`, dist: d });
    }

    return best;
  }

  enterBuilding(buildingId: string, interiorId: string): void {
    const bi = this.interiors.get(interiorId);
    if (!bi) return;
    this.sim.state.player.inVehicleId = null;
    this.sim.state.player.location.buildingId = buildingId;
    this.sim.state.player.location.anchorId = interiorId;
    this.sim.state.player.location.localPos = { x: bi.def.exitPos.x, y: 0, z: bi.def.exitPos.z - 0.8 };
    this.sim.state.player.location.rotY = Math.PI;
    this.camYaw = 0;
    this.cb.onDoor?.();
    this.syncPlayerMeshFromState();
  }

  exitBuilding(): void {
    const bId = this.sim.state.player.location.buildingId;
    const b = this.data.world.buildings.find((x) => x.id === bId);
    this.sim.state.player.location.buildingId = null;
    this.sim.state.player.location.anchorId = b?.id ?? 'player_porch';
    if (b?.doorAnchor) {
      this.sim.state.player.location.localPos = { x: b.doorAnchor.x, y: 0, z: b.doorAnchor.z };
    }
    this.cb.onDoor?.();
    this.syncPlayerMeshFromState();
  }

  enterOrExitVehicle(vehicleId: string): boolean {
    const p = this.sim.state.player;
    if (p.inVehicleId) {
      const v = this.sim.state.vehicles.find((x) => x.id === p.inVehicleId);
      if (v) {
        p.location.localPos = { x: v.pos.x + 2.2, y: 0, z: v.pos.z };
      }
      p.inVehicleId = null;
      this.vehicleSpeed = 0;
      this.syncPlayerMeshFromState();
      return true;
    }
    const v = this.sim.state.vehicles.find((x) => x.id === vehicleId);
    if (!v) return false;
    if (!v.owned) {
      pushToast(this.sim.state, 'info', 'Not Owned', 'Visit Auto Garage to buy or inspect vehicles.');
      return false;
    }
    p.inVehicleId = v.id;
    return true;
  }

  performStrike(): void {
    const p = this.sim.state.player;
    if (p.inVehicleId || p.location.buildingId) return;
    this.playerChar.triggerPunch();
    this.cb.onImpact?.(0.55);

    const px = p.location.localPos.x;
    const pz = p.location.localPos.z;
    for (const seed of this.data.npcs.npcs) {
      const npc = this.sim.state.npcs[seed.id];
      if (!npc || npc.indoor || npc.actionState === 'recovering') continue;
      if (dist2D(px, pz, npc.pos.x, npc.pos.z) <= 3.0) {
        recordIncident(this.data, this.sim.state, {
          type: 'punch',
          actorId: 'player',
          targetId: seed.id,
          locationId: npc.districtId,
          severity: 58,
        });
        this.cb.onImpact?.(1.0);
        break;
      }
    }
  }

  honkHorn(): void {
    this.cb.onHorn?.();
    const px = this.sim.state.player.location.localPos.x;
    const pz = this.sim.state.player.location.localPos.z;
    for (const seed of this.data.npcs.npcs) {
      const npc = this.sim.state.npcs[seed.id];
      if (!npc || npc.indoor) continue;
      if (dist2D(px, pz, npc.pos.x, npc.pos.z) < 16 && seed.personality.boldness < 0.55) {
        npc.emotions.stress = clamp(npc.emotions.stress + 18, 0, 100);
        npc.actionState = 'flee';
        npc.stateTimer = 4;
      }
    }
  }

  fastTravelBus(stopId: string): boolean {
    const stop = this.data.world.busStops.find((s) => s.id === stopId);
    if (!stop) return false;
    const fare = 5;
    if (this.sim.state.player.cash < fare) {
      pushToast(this.sim.state, 'warning', 'Not Enough Cash', 'Bus fare is $5.');
      return false;
    }
    this.sim.state.player.cash -= fare;
    this.sim.state.player.inVehicleId = null;
    this.sim.state.player.location.buildingId = null;
    this.sim.state.player.location.localPos = { x: stop.pos.x, y: 0, z: stop.pos.z + 2.4 };
    pushToast(this.sim.state, 'info', `Arrived: ${stop.name}`, 'Transit fare: -$5');
    this.syncPlayerMeshFromState();
    return true;
  }

  completeJobMarker(): void {
    advanceActiveJob(this.data, this.sim.state);
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.animId);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.dispose();
  }
}

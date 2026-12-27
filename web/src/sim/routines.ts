import type { GameDataBundle, WorldState } from './types';
import { clamp, dist2D } from './rng';
import { findDistrictAt } from './worldState';

export function stepNpcRoutines(
  data: GameDataBundle,
  state: WorldState,
  deltaRealSec: number,
  deltaGameMin: number
): void {
  const hour = state.clock.hour;
  const isStorming = state.weather.targetKind === 'storm' || (state.weather.kind === 'rain' && state.weather.intensity > 0.5);
  const px = state.player.location.localPos.x;
  const pz = state.player.location.localPos.z;
  const playerOutdoors = !state.player.location.buildingId;

  for (const seed of data.npcs.npcs) {
    const npc = state.npcs[seed.id];
    if (!npc) continue;

    // Gentle emotion decay toward baseline
    const baseJoy = seed.personality.friendliness * 40 + 28;
    npc.emotions.anger = clamp(npc.emotions.anger - deltaGameMin * 0.14, 0, 100);
    npc.emotions.fear = clamp(npc.emotions.fear - deltaGameMin * 0.18, 0, 100);
    npc.emotions.stress = clamp(npc.emotions.stress - deltaGameMin * 0.12, 0, 100);
    npc.emotions.sadness = clamp(npc.emotions.sadness - deltaGameMin * 0.08, 0, 100);
    npc.emotions.joy = clamp(npc.emotions.joy + (baseJoy - npc.emotions.joy) * clamp(deltaGameMin * 0.04, 0, 0.2), 0, 100);

    // Recovering from severe knock-down
    if (npc.actionState === 'recovering') {
      if (state.clock.totalMinutes >= npc.recoverUntilMin) {
        npc.actionState = 'idle';
      } else {
        continue;
      }
    }

    // Active short-term emotional states
    if (npc.stateTimer > 0) {
      npc.stateTimer = Math.max(0, npc.stateTimer - deltaRealSec);
      if (npc.actionState === 'flee' && playerOutdoors) {
        const dx = npc.pos.x - px;
        const dz = npc.pos.z - pz;
        const d = Math.hypot(dx, dz) || 1;
        const speed = 5.4;
        npc.pos.x = clamp(npc.pos.x + (dx / d) * speed * deltaRealSec, -220, 220);
        npc.pos.z = clamp(npc.pos.z + (dz / d) * speed * deltaRealSec, -220, 220);
        npc.rotY = Math.atan2(dx, dz);
        npc.districtId = findDistrictAt(data, npc.pos.x, npc.pos.z);
        continue;
      }
      if ((npc.actionState === 'confront' || npc.actionState === 'retaliate') && playerOutdoors) {
        const dx = px - npc.pos.x;
        const dz = pz - npc.pos.z;
        const d = Math.hypot(dx, dz) || 1;
        npc.rotY = Math.atan2(dx, dz);
        if (d > 2.2) {
          const speed = npc.actionState === 'retaliate' ? 4.4 : 3.2;
          npc.pos.x += (dx / d) * speed * deltaRealSec;
          npc.pos.z += (dz / d) * speed * deltaRealSec;
        }
        continue;
      }
      if (npc.stateTimer === 0) {
        npc.actionState = 'idle';
      }
    }

    // Schedule selection
    const block = seed.schedule.find((b) => hour >= b.from && hour < b.to) ?? seed.schedule[0];
    npc.activity = block.activity;

    // Weather override: shelter indoors during heavy rain/storm unless police on duty
    const seekShelter = isStorming && !block.indoor && seed.appearance.role !== 'police' && block.activity !== 'work';
    npc.indoor = block.indoor || seekShelter;
    npc.targetPos = { x: block.pos.x, z: block.pos.z };

    // Move smoothly toward routine destination
    const dx = npc.targetPos.x - npc.pos.x;
    const dz = npc.targetPos.z - npc.pos.z;
    const dist = Math.hypot(dx, dz);

    if (dist > 0.8) {
      const speed = 2.6;
      const step = Math.min(dist, speed * Math.max(deltaRealSec, deltaGameMin * 1.4));
      npc.pos.x += (dx / dist) * step;
      npc.pos.z += (dz / dist) * step;
      npc.rotY = Math.atan2(dx, dz);
      npc.actionState = seekShelter ? 'shelter' : 'walk';
    } else {
      npc.actionState = npc.indoor
        ? block.activity === 'sleep' ? 'sleep' : 'shelter'
        : block.activity === 'work' ? 'work' : block.activity === 'socialize' ? 'socialize' : 'idle';
    }

    // Avoid standing right next to feared player
    if (playerOutdoors && npc.playerRelation.fear >= 48 && dist2D(npc.pos.x, npc.pos.z, px, pz) < 9 && !npc.indoor) {
      const fdx = npc.pos.x - px;
      const fdz = npc.pos.z - pz;
      const fd = Math.hypot(fdx, fdz) || 1;
      npc.pos.x = clamp(npc.pos.x + (fdx / fd) * 2.8 * deltaRealSec, -220, 220);
      npc.pos.z = clamp(npc.pos.z + (fdz / fd) * 2.8 * deltaRealSec, -220, 220);
      npc.rotY = Math.atan2(fdx, fdz);
    }

    npc.districtId = findDistrictAt(data, npc.pos.x, npc.pos.z);
  }
}

export function fastForwardNpcRoutines(data: GameDataBundle, state: WorldState): void {
  const hour = state.clock.hour;
  for (const seed of data.npcs.npcs) {
    const npc = state.npcs[seed.id];
    if (!npc) continue;
    const block = seed.schedule.find((b) => hour >= b.from && hour < b.to) ?? seed.schedule[0];
    npc.pos = { x: block.pos.x, z: block.pos.z };
    npc.targetPos = { x: block.pos.x, z: block.pos.z };
    npc.districtId = block.districtId;
    npc.indoor = block.indoor;
    npc.activity = block.activity;
    npc.actionState = block.indoor ? 'sleep' : block.activity === 'work' ? 'work' : 'idle';
  }
}

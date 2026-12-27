import type { GameDataBundle, PlayerAppearance, PlayerSkills, WorldState } from './types';
import { clamp } from './rng';
import { advanceClock, pushToast } from './worldState';
import { fastForwardNpcRoutines } from './routines';
import { checkStoryDeadlines, getDeadlinesWithinHours } from './story';
import { recordIncident, triggerPlayerClinicRecovery } from './incidents';

export function grantSkillXp(state: WorldState, skill: keyof PlayerSkills, xp: number): boolean {
  state.player.skillXp[skill] += xp;
  const needed = state.player.skills[skill] * 60;
  if (state.player.skillXp[skill] >= needed) {
    state.player.skillXp[skill] -= needed;
    state.player.skills[skill] += 1;
    pushToast(state, 'info', 'Skill Leveled Up!', `${skill.charAt(0).toUpperCase() + skill.slice(1)} is now Lv.${state.player.skills[skill]}.`);
    return true;
  }
  return false;
}

export function stepPlayerVitals(
  data: GameDataBundle,
  state: WorldState,
  deltaGameMin: number,
  sprinting: boolean,
  swimming: boolean
): { collapsed: boolean } {
  const v = state.player.vitals;
  v.hunger = clamp(v.hunger - deltaGameMin * 0.042, 0, 100);
  v.thirst = clamp(v.thirst - deltaGameMin * 0.056, 0, 100);
  v.energy = clamp(v.energy - deltaGameMin * 0.032, 0, 100);

  if (sprinting || swimming) {
    const drain = swimming ? 0.55 : 0.42;
    v.stamina = clamp(v.stamina - deltaGameMin * (drain * 10) / Math.max(1, 1 + (state.player.skills.athletics - 1) * 0.1), 0, 100);
  } else {
    v.stamina = clamp(v.stamina + deltaGameMin * 8.5, 0, 100);
  }

  if (v.hunger <= 5 || v.thirst <= 5) {
    v.health = clamp(v.health - deltaGameMin * 0.25, 0, 100);
  } else if (v.hunger >= 55 && v.thirst >= 55 && v.energy >= 40) {
    v.health = clamp(v.health + deltaGameMin * 0.08, 0, 100);
  }

  if (v.health <= 0) {
    triggerPlayerClinicRecovery(data, state);
    return { collapsed: true };
  }
  return { collapsed: false };
}

export function useItem(data: GameDataBundle, state: WorldState, itemId: string): boolean {
  const count = state.player.inventory[itemId] ?? 0;
  if (count <= 0) return false;
  const def = data.items.items.find((i) => i.id === itemId);
  if (!def) return false;
  state.player.inventory[itemId] = count - 1;
  if (state.player.inventory[itemId] === 0) delete state.player.inventory[itemId];
  state.player.vitals.hunger = clamp(state.player.vitals.hunger + def.hunger, 0, 100);
  state.player.vitals.thirst = clamp(state.player.vitals.thirst + def.thirst, 0, 100);
  state.player.vitals.health = clamp(state.player.vitals.health + def.health, 0, 100);
  state.player.vitals.energy = clamp(state.player.vitals.energy + def.energy, 0, 100);
  pushToast(state, 'info', `Used ${def.name}`, def.desc);
  return true;
}

export function buyItem(data: GameDataBundle, state: WorldState, itemId: string): { ok: boolean; reason?: string } {
  const def = data.items.items.find((i) => i.id === itemId);
  if (!def) return { ok: false, reason: 'Item not found.' };
  if (state.player.cash < def.price) return { ok: false, reason: `Need $${def.price}.` };
  state.player.cash -= def.price;
  state.player.inventory[itemId] = (state.player.inventory[itemId] ?? 0) + 1;
  pushToast(state, 'info', `Bought ${def.name}`, `-$${def.price}`);
  return { ok: true };
}

export function buyHomeUpgrade(data: GameDataBundle, state: WorldState, upgradeId: string): { ok: boolean; reason?: string } {
  const def = data.items.homeUpgrades.find((u) => u.id === upgradeId);
  if (!def) return { ok: false, reason: 'Upgrade not found.' };
  if (state.player.homeUpgrades.includes(upgradeId)) return { ok: false, reason: 'Already owned.' };
  if (state.player.cash < def.price) return { ok: false, reason: `Need $${def.price}.` };
  state.player.cash -= def.price;
  state.player.homeUpgrades.push(upgradeId);
  pushToast(state, 'info', `Home Upgraded: ${def.name}`, def.effect);
  return { ok: true };
}

export function sleepPlayer(
  data: GameDataBundle,
  state: WorldState,
  hours: number
): { crossedDeadlines: string[] } {
  const safeHours = clamp(Math.round(hours), 1, 12);
  advanceClock(state, safeHours * 60);
  const plush = state.player.homeUpgrades.includes('upgrade_bed');
  const plants = state.player.homeUpgrades.includes('upgrade_plants');
  state.player.vitals.energy = clamp(state.player.vitals.energy + safeHours * (plush ? 18 : 13) + (plants ? 8 : 0), 0, 100);
  state.player.vitals.health = clamp(state.player.vitals.health + (plush ? 28 : 12), 0, 100);
  state.player.vitals.hunger = clamp(state.player.vitals.hunger - safeHours * 2.2, 5, 100);
  state.player.vitals.thirst = clamp(state.player.vitals.thirst - safeHours * 2.8, 5, 100);
  if (state.player.homeUpgrades.includes('upgrade_bookshelf')) {
    grantSkillXp(state, 'charisma', 14);
  }
  fastForwardNpcRoutines(data, state);
  const crossedDeadlines = checkStoryDeadlines(data, state);
  pushToast(state, 'info', `Slept ${safeHours}h`, `Restored energy. It is now Day ${state.clock.day}.`);
  return { crossedDeadlines };
}

export function previewSleepDeadlines(data: GameDataBundle, state: WorldState, hours: number): string[] {
  return getDeadlinesWithinHours(data, state, hours).map((a) => `${a.title} (Day ${a.deadlineDay} ${a.deadlineHour}:00)`);
}

export function startJob(data: GameDataBundle, state: WorldState, jobId: string): boolean {
  const job = data.items.jobs.find((j) => j.id === jobId);
  const station = data.world.jobStations.find((s) => s.jobId === jobId);
  if (!job || !station) return false;
  state.player.activeJob = {
    jobId,
    stage: 'pickup',
    targetPos: { ...station.startPos },
    label: `Pick up: ${job.name}`,
  };
  pushToast(state, 'info', 'Job Started', `${job.name} — head to the amber marker.`);
  return true;
}

export function advanceActiveJob(data: GameDataBundle, state: WorldState): { completed: boolean; pay: number } {
  const active = state.player.activeJob;
  if (!active) return { completed: false, pay: 0 };
  const station = data.world.jobStations.find((s) => s.jobId === active.jobId);
  const job = data.items.jobs.find((j) => j.id === active.jobId);
  if (!station || !job) return { completed: false, pay: 0 };

  if (active.stage === 'pickup') {
    active.stage = 'deliver';
    active.targetPos = { ...station.targetPos };
    active.label = `Deliver: ${station.label}`;
    pushToast(state, 'info', 'Package Picked Up', station.label);
    return { completed: false, pay: 0 };
  }

  const skillBonus = Math.round((state.player.skills[job.skill] - 1) * 6);
  const pay = job.pay + skillBonus;
  state.player.cash += pay;
  state.player.vitals.energy = clamp(state.player.vitals.energy - job.energyCost, 0, 100);
  state.player.vitals.hunger = clamp(state.player.vitals.hunger - job.hungerCost, 0, 100);
  state.player.vitals.thirst = clamp(state.player.vitals.thirst - job.thirstCost, 0, 100);
  advanceClock(state, job.durationMin);
  grantSkillXp(state, job.skill, job.xp);
  recordIncident(data, state, {
    type: 'help',
    actorId: 'player',
    targetId: job.npcOwnerId,
    locationId: station.districtId,
    severity: 28,
    context: job.name,
    emitToast: false,
  });
  state.player.activeJob = null;
  pushToast(state, 'info', `Job Complete (+$${pay})`, `${job.name} finished. ${job.skill} XP +${job.xp}.`);
  return { completed: true, pay };
}

export function customizeAppearance(state: WorldState, patch: Partial<PlayerAppearance>, name?: string): void {
  state.player.appearance = { ...state.player.appearance, ...patch };
  if (name && name.trim().length > 0) {
    state.player.name = name.trim().slice(0, 24);
  }
}

export function purchaseOrPaintVehicle(
  data: GameDataBundle,
  state: WorldState,
  vehicleId: string,
  opts: { paintHex?: string; tune?: boolean; buy?: boolean }
): { ok: boolean; reason?: string } {
  const veh = state.vehicles.find((v) => v.id === vehicleId);
  const arch = veh ? data.items.vehicles.find((a) => a.id === veh.archetypeId) : undefined;
  if (!veh || !arch) return { ok: false, reason: 'Vehicle not found.' };

  if (opts.buy && !veh.owned) {
    if (state.player.cash < arch.price) return { ok: false, reason: `Need $${arch.price}.` };
    state.player.cash -= arch.price;
    veh.owned = true;
    pushToast(state, 'info', `Purchased ${arch.name}`, `-$${arch.price}`);
  }
  if (opts.paintHex) {
    const cost = 35;
    if (state.player.cash < cost) return { ok: false, reason: `Paint costs $${cost}.` };
    state.player.cash -= cost;
    veh.color = opts.paintHex;
    veh.damage = 0;
    pushToast(state, 'info', 'Vehicle Resprayed', `Repaired & painted (-$${cost}).`);
  }
  if (opts.tune && !veh.tuned) {
    const cost = 110;
    if (state.player.cash < cost) return { ok: false, reason: `Engine tune costs $${cost}.` };
    state.player.cash -= cost;
    veh.tuned = true;
    pushToast(state, 'info', 'Engine Tuned', 'Improved acceleration and top speed.');
  }
  return { ok: true };
}

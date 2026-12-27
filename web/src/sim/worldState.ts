import type {
  GameDataBundle,
  GameSettings,
  NpcRuntimeState,
  RelationTier,
  SimToast,
  WeatherKind,
  WorldState,
} from './types';
import { clamp, dist2D } from './rng';

export function defaultSettings(): GameSettings {
  return {
    graphics: 'medium',
    masterVolume: 0.75,
    musicVolume: 0.35,
    sfxVolume: 0.8,
    controlScale: 1.0,
    controlOpacity: 0.82,
    leftHanded: false,
    inspectorEnabled: false,
    firstPerson: false,
    timeScale: 1.0,
  };
}

export function createInitialWorldState(data: GameDataBundle, seed = 20261227): WorldState {
  const startDay = 1;
  const startHour = 8;
  const startMinute = 15;
  const totalMinutes = (startDay - 1) * 1440 + startHour * 60 + startMinute;

  const npcs: Record<string, NpcRuntimeState> = {};
  for (const seedNpc of data.npcs.npcs) {
    const block = seedNpc.schedule.find((b) => startHour >= b.from && startHour < b.to) ?? seedNpc.schedule[0];
    npcs[seedNpc.id] = {
      id: seedNpc.id,
      pos: { x: block.pos.x, z: block.pos.z },
      targetPos: { x: block.pos.x, z: block.pos.z },
      rotY: 0,
      districtId: block.districtId,
      indoor: block.indoor,
      activity: block.activity,
      actionState: block.indoor ? 'sleep' : block.activity === 'work' ? 'work' : 'idle',
      stateTimer: 0,
      emotions: {
        anger: 4,
        fear: 4,
        trust: Math.round(seedNpc.personality.friendliness * 55 + 15),
        joy: Math.round(seedNpc.personality.friendliness * 45 + 30),
        sadness: 6,
        stress: 10,
      },
      playerRelation: {
        affinity: Math.round((seedNpc.personality.friendliness - 0.35) * 28),
        trust: Math.round(seedNpc.personality.friendliness * 40 + 20),
        respect: 42,
        fear: 0,
        grudge: 0,
        interactionCount: 0,
        lastInteractionMin: 0,
      },
      ties: JSON.parse(JSON.stringify(seedNpc.ties)),
      memories: [],
      cash: seedNpc.cash,
      lastSocialTickMin: totalMinutes,
      lastGossipSentAt: {},
      recoverUntilMin: 0,
      promiseActive: null,
    };
  }

  const arcs: WorldState['story']['arcs'] = {};
  for (const arc of data.story.arcs) {
    arcs[arc.id] = {
      id: arc.id,
      stage: 'open',
      resolved: false,
      resolvedAtMin: null,
      outcome: null,
    };
  }

  return {
    seed,
    clock: {
      day: startDay,
      hour: startHour,
      minute: startMinute,
      totalMinutes,
    },
    weather: {
      kind: 'clear',
      intensity: 0.0,
      targetKind: 'clear',
      transition: 1,
      nextChangeAt: totalMinutes + 210,
    },
    player: {
      name: 'Alex',
      location: {
        districtId: data.world.spawnAnchor.districtId,
        buildingId: null,
        anchorId: data.world.spawnAnchor.anchorId,
        localPos: { ...data.world.spawnAnchor.pos },
        rotY: Math.PI,
      },
      inVehicleId: null,
      vitals: {
        health: 100,
        stamina: 100,
        hunger: 88,
        thirst: 86,
        energy: 92,
      },
      cash: 120,
      finesOwed: 0,
      inventory: {
        apple_bundle: 2,
        spring_water: 2,
        fresh_coffee: 1,
      },
      skills: { athletics: 1, charisma: 1, driving: 1, workcraft: 1 },
      skillXp: { athletics: 0, charisma: 0, driving: 0, workcraft: 0 },
      appearance: {
        skin: '#dfa97f',
        hair: '#2a1f1a',
        hairStyle: 'short',
        jacket: '#2c4c7c',
        shirt: '#f4efe6',
        pants: '#2f3640',
      },
      homeUpgrades: [],
      activeJob: null,
    },
    npcs,
    incidents: [],
    gossipLog: [],
    story: {
      flags: {},
      arcs,
      ended: false,
      endingId: null,
    },
    discoveries: {
      locations: [],
      metNpcIds: [],
      knownSecrets: [],
      knownRumors: [],
    },
    vehicles: data.world.parkedVehicles.map((pv) => ({
      id: pv.id,
      archetypeId: pv.archetypeId,
      owned: pv.owned,
      pos: { x: pv.x, z: pv.z },
      rotY: pv.rotY,
      color: pv.color,
      damage: 0,
      tuned: false,
    })),
    settings: defaultSettings(),
    toasts: [],
    nextIdCounter: 1,
    lastOffscreenTickMin: totalMinutes,
  };
}

export function nextId(state: WorldState, prefix: string): string {
  const id = `${prefix}_${state.nextIdCounter}`;
  state.nextIdCounter += 1;
  return id;
}

export function pushToast(
  state: WorldState,
  kind: SimToast['kind'],
  title: string,
  detail: string
): void {
  state.toasts.push({
    id: nextId(state, 'toast'),
    kind,
    title,
    detail,
    createdAtMs: Date.now(),
  });
  if (state.toasts.length > 6) {
    state.toasts.splice(0, state.toasts.length - 6);
  }
}

export function findDistrictAt(data: GameDataBundle, x: number, z: number): string {
  let best = data.world.districts[0]?.id ?? 'residential';
  let bestRatio = Infinity;
  for (const d of data.world.districts) {
    const ratio = dist2D(x, z, d.center.x, d.center.z) / Math.max(1, d.radius);
    if (ratio < bestRatio) {
      bestRatio = ratio;
      best = d.id;
    }
  }
  return best;
}

export function advanceClock(state: WorldState, deltaMinutes: number): void {
  state.clock.totalMinutes += deltaMinutes;
  const totalWhole = Math.floor(state.clock.totalMinutes);
  state.clock.day = Math.floor(totalWhole / 1440) + 1;
  const minInDay = totalWhole % 1440;
  state.clock.hour = Math.floor(minInDay / 60);
  state.clock.minute = state.clock.totalMinutes - Math.floor(state.clock.totalMinutes / 60) * 60;
}

export function advanceWeather(state: WorldState, deltaMinutes: number, rng: () => number): void {
  if (state.clock.totalMinutes >= state.weather.nextChangeAt) {
    const roll = rng();
    let next: WeatherKind = 'clear';
    if (roll < 0.42) next = 'clear';
    else if (roll < 0.64) next = 'cloudy';
    else if (roll < 0.78) next = 'fog';
    else if (roll < 0.92) next = 'rain';
    else next = 'storm';

    state.weather.targetKind = next;
    state.weather.transition = 0;
    state.weather.nextChangeAt = state.clock.totalMinutes + 180 + Math.floor(rng() * 240);
  }

  if (state.weather.transition < 1) {
    state.weather.transition = clamp(state.weather.transition + deltaMinutes * 0.08, 0, 1);
    if (state.weather.transition >= 1) {
      state.weather.kind = state.weather.targetKind;
    }
  }

  const targetIntensity =
    state.weather.targetKind === 'storm'
      ? 1.0
      : state.weather.targetKind === 'rain'
      ? 0.65
      : state.weather.targetKind === 'fog'
      ? 0.55
      : state.weather.targetKind === 'cloudy'
      ? 0.3
      : 0.0;

  state.weather.intensity = clamp(
    state.weather.intensity + (targetIntensity - state.weather.intensity) * clamp(deltaMinutes * 0.08, 0.05, 1),
    0,
    1
  );
}

export function getRelationTier(rel: { affinity: number; trust: number; grudge: number; fear: number }): RelationTier {
  if (rel.grudge >= 55 || rel.affinity <= -35) return 'Hostile';
  if (rel.fear >= 45 || rel.grudge >= 25 || rel.affinity <= -10) return 'Wary';
  if (rel.affinity >= 70 && rel.trust >= 65) return 'Close Friend';
  if (rel.affinity >= 38 && rel.trust >= 50) return 'Trusted';
  return rel.affinity >= 12 ? 'Acquaintance' : 'Stranger';
}

export function computeTownReputation(state: WorldState): number {
  const npcs = Object.values(state.npcs);
  if (npcs.length === 0) return 50;
  let sum = 0;
  for (const n of npcs) {
    sum += 50 + n.playerRelation.affinity * 0.4 + (n.playerRelation.trust - 50) * 0.25 - n.playerRelation.grudge * 0.35;
  }
  return Math.round(clamp(sum / npcs.length, 0, 100));
}

export function dominantMood(emotions: NpcRuntimeState['emotions']): string {
  const entries: [string, number][] = [
    ['Angry', emotions.anger],
    ['Afraid', emotions.fear],
    ['Stressed', emotions.stress],
    ['Sad', emotions.sadness],
    ['Happy', emotions.joy],
    ['Calm', emotions.trust * 0.85],
  ];
  entries.sort((a, b) => b[1] - a[1]);
  return entries[0][0];
}

export function formatTimeAgo(currentMin: number, pastMin: number): string {
  const diff = Math.max(0, currentMin - pastMin);
  if (diff < 15) return 'just moments ago';
  if (diff < 90) return 'earlier today';
  if (diff < 1440) return `${Math.round(diff / 60)} hours ago`;
  const days = Math.max(1, Math.round(diff / 1440));
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

export function formatClock(clock: { day: number; hour: number; minute: number }): string {
  const h = clock.hour % 12 === 0 ? 12 : clock.hour % 12;
  const m = Math.floor(clock.minute).toString().padStart(2, '0');
  const suffix = clock.hour < 12 ? 'AM' : 'PM';
  return `Day ${clock.day} · ${h}:${m} ${suffix}`;
}

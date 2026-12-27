import type { ActiveWorldEvent, GameDataBundle, WorldLogEntry, WorldState } from './types';
import { clamp, dist2D } from './rng';
import { nextId, pushToast } from './worldState';
import { recordIncident } from './incidents';

export function appendWorldLog(
  state: WorldState,
  kind: WorldLogEntry['kind'],
  text: string
): void {
  if (!state.worldLog) state.worldLog = [];
  state.worldLog.push({
    id: nextId(state, 'log'),
    day: state.clock.day,
    hour: state.clock.hour,
    kind,
    text,
  });
  if (state.worldLog.length > 80) {
    state.worldLog.splice(0, state.worldLog.length - 80);
  }
}

export function checkProactiveConfrontation(
  data: GameDataBundle,
  state: WorldState
): string | null {
  if (state.player.location.buildingId || state.player.inVehicleId) return null;
  if (state.pendingConfrontationNpcId) return state.pendingConfrontationNpcId;

  const px = state.player.location.localPos.x;
  const pz = state.player.location.localPos.z;
  const cooldowns = state.lastConfrontationAtMin ?? {};

  for (const seed of data.npcs.npcs) {
    const npc = state.npcs[seed.id];
    if (!npc || npc.indoor || npc.actionState === 'recovering' || npc.actionState === 'sleep') continue;
    if (seed.personality.boldness < 0.55 || npc.playerRelation.grudge < 40) continue;

    const lastAt = cooldowns[seed.id] ?? -9999;
    if (state.clock.totalMinutes - lastAt < 180) continue;

    const hasUnresolved = npc.memories.some(
      (m) => !m.resolved && m.actorId === 'player' && (m.type === 'punch' || m.type === 'vehicle_hit' || m.type === 'threat' || m.type === 'insult')
    );
    if (!hasUnresolved) continue;

    if (dist2D(px, pz, npc.pos.x, npc.pos.z) <= 5.2) {
      npc.actionState = 'confront';
      npc.stateTimer = 8;
      if (!state.lastConfrontationAtMin) state.lastConfrontationAtMin = {};
      state.lastConfrontationAtMin[seed.id] = state.clock.totalMinutes;
      state.pendingConfrontationNpcId = seed.id;
      appendWorldLog(state, 'confrontation', `${seed.name} confronted you over an unresolved grudge.`);
      pushToast(state, 'warning', `${seed.name} confronts you!`, 'An unresolved grudge just caught up with you.');
      return seed.id;
    }
  }
  return null;
}

export function triggerAutonomousNpcEvent(
  data: GameDataBundle,
  state: WorldState,
  rng: () => number
): WorldLogEntry | null {
  // Check rival pairs first for juicy living-town dynamics
  const rivalPairs: [string, string, string][] = [
    ['rohan', 'sam', 'Rohan and Sam traded sharp words outside Harbor Market about spring produce prices.'],
    ['victor', 'claire', 'Claire pressed Victor Cross on the missing dock ledger outside Alderwood Plaza.'],
    ['maya', 'victor', 'Maya challenged Victor over cutting Alderbrook Clinic evening hours.'],
  ];

  const roll = rng();
  if (roll < 0.55) {
    const [aId, bId, line] = rivalPairs[Math.floor(rng() * rivalPairs.length)];
    const a = state.npcs[aId];
    const b = state.npcs[bId];
    if (a && b) {
      if (!a.ties[bId]) a.ties[bId] = { relation: 'rival', affinity: -20, trust: 25 };
      if (!b.ties[aId]) b.ties[aId] = { relation: 'rival', affinity: -20, trust: 25 };
      a.ties[bId].affinity = clamp(a.ties[bId].affinity - 4, -100, 100);
      b.ties[aId].affinity = clamp(b.ties[aId].affinity - 4, -100, 100);
      a.emotions.stress = clamp(a.emotions.stress + 10, 0, 100);
      b.emotions.stress = clamp(b.emotions.stress + 10, 0, 100);
      appendWorldLog(state, 'social', line);
      return state.worldLog![state.worldLog!.length - 1];
    }
  }

  // Positive independent neighborhood event
  const friends: [string, string, string][] = [
    ['nina', 'carlos', 'Nina and Carlos hosted an impromptu coffee break for the afternoon crew at Alder Diner.'],
    ['arthur', 'elena', 'Arthur shared old valley sketches with Professor Novak beside Mirror Pond.'],
    ['grace', 'dr_meera', 'Grace dropped off warm sourdough loaves at Alderbrook Clinic reception.'],
  ];
  const [f1, f2, fLine] = friends[Math.floor(rng() * friends.length)];
  const n1 = state.npcs[f1];
  const n2 = state.npcs[f2];
  if (n1 && n2) {
    if (!n1.ties[f2]) n1.ties[f2] = { relation: 'friend', affinity: 45, trust: 65 };
    if (!n2.ties[f1]) n2.ties[f1] = { relation: 'friend', affinity: 45, trust: 65 };
    n1.ties[f2].affinity = clamp(n1.ties[f2].affinity + 3, -100, 100);
    n2.ties[f1].affinity = clamp(n2.ties[f1].affinity + 3, -100, 100);
    n1.emotions.joy = clamp(n1.emotions.joy + 8, 0, 100);
    n2.emotions.joy = clamp(n2.emotions.joy + 8, 0, 100);
    appendWorldLog(state, 'social', fLine);
    return state.worldLog![state.worldLog!.length - 1];
  }
  void data;
  return null;
}

export function maybeSpawnWorldEvent(
  state: WorldState,
  rng: () => number
): ActiveWorldEvent | null {
  if (state.activeWorldEvent) return null;
  const nextAt = state.nextEventAtMin ?? (state.clock.totalMinutes + 95);
  if (state.clock.totalMinutes < nextAt) {
    state.nextEventAtMin = nextAt;
    return null;
  }

  state.nextEventAtMin = state.clock.totalMinutes + 150 + Math.floor(rng() * 110);
  const templates: Omit<ActiveWorldEvent, 'id' | 'createdAtMin'>[] = [
    {
      kind: 'lost_wallet',
      title: 'Lost Wallet on Maple Terrace',
      description: 'You notice a worn leather wallet belonging to Priya Patel near the curb with $65 inside.',
      npcId: 'priya',
      choices: [
        { id: 'return', label: 'Return wallet intact', hint: '+$25 reward, strong trust & positive gossip' },
        { id: 'keep', label: 'Pocket the $65 cash', hint: '+$65 cash, risks resentment if heard' },
      ],
    },
    {
      kind: 'clinic_drive',
      title: 'Clinic Volunteer Call',
      description: 'Dr. Meera needs quick help organizing urgent-care supplies before evening rush.',
      npcId: 'dr_meera',
      choices: [
        { id: 'volunteer', label: 'Pitch in ($35 stipend)', hint: 'Builds trust with clinic staff' },
        { id: 'skip', label: 'Decline for now', hint: 'Saves energy, no relationship gain' },
      ],
    },
    {
      kind: 'market_boom',
      title: 'Harbor Market Flash Sale',
      description: 'Rohan is clearing fresh crates before dusk and offering quick side cash for spreading the word.',
      npcId: 'rohan',
      choices: [
        { id: 'help_market', label: 'Help advertise stalls (+$40)', hint: 'Good reputation around Harbor Market' },
        { id: 'skip', label: 'Walk on by' },
      ],
    },
    {
      kind: 'lantern_evening',
      title: 'Mirror Pond Lantern Gathering',
      description: 'Arthur and Zoe are lighting paper lanterns by Central Park to calm town nerves.',
      npcId: 'arthur',
      choices: [
        { id: 'join', label: 'Join the gathering', hint: 'Restores energy & warms neighbor bonds' },
        { id: 'skip', label: 'Stay solo tonight' },
      ],
    },
  ];

  const picked = templates[Math.floor(rng() * templates.length)];
  const ev: ActiveWorldEvent = {
    ...picked,
    id: nextId(state, 'wev'),
    createdAtMin: state.clock.totalMinutes,
  };
  state.activeWorldEvent = ev;
  appendWorldLog(state, 'event', `World Event: ${ev.title}`);
  pushToast(state, 'story', `Town Event: ${ev.title}`, 'Tap the event banner to respond.');
  return ev;
}

export function resolveWorldEventChoice(
  data: GameDataBundle,
  state: WorldState,
  choiceId: string
): string {
  const ev = state.activeWorldEvent;
  if (!ev) return '';
  state.activeWorldEvent = null;

  if (ev.kind === 'lost_wallet') {
    if (choiceId === 'return') {
      state.player.cash += 25;
      recordIncident(data, state, {
        type: 'good_deed',
        actorId: 'player',
        targetId: 'priya',
        locationId: 'residential',
        severity: 62,
        context: 'Returned lost wallet',
      });
      appendWorldLog(state, 'event', 'You returned Priya Patel\'s lost wallet intact.');
      return 'Priya beams with relief and gives you a $25 thank-you gift. Neighbors take notice!';
    }
    state.player.cash += 65;
    recordIncident(data, state, {
      type: 'promise_broken',
      actorId: 'player',
      targetId: 'priya',
      locationId: 'residential',
      severity: 32,
      context: 'Kept someone\'s lost cash',
      emitToast: false,
    });
    appendWorldLog(state, 'event', 'You quietly pocketed $65 from a lost wallet.');
    pushToast(state, 'warning', 'Kept $65', 'You feel uneasy knowing someone lost it.');
    return 'You pocketed $65. Hopefully nobody saw you bend down.';
  }

  if (ev.kind === 'clinic_drive' && choiceId === 'volunteer') {
    state.player.cash += 35;
    state.player.vitals.energy = clamp(state.player.vitals.energy - 10, 0, 100);
    recordIncident(data, state, {
      type: 'help',
      actorId: 'player',
      targetId: 'dr_meera',
      locationId: 'clinic_district',
      severity: 54,
      context: 'Clinic volunteer drive',
    });
    appendWorldLog(state, 'event', 'You volunteered during the Alderbrook Clinic rush.');
    return 'Dr. Meera thanks you deeply for pitching in (+$35 stipend).';
  }

  if (ev.kind === 'market_boom' && choiceId === 'help_market') {
    state.player.cash += 40;
    recordIncident(data, state, {
      type: 'help',
      actorId: 'player',
      targetId: 'rohan',
      locationId: 'market',
      severity: 44,
      context: 'Harbor Market flash sale',
    });
    appendWorldLog(state, 'event', 'You helped spread the word for Harbor Market (+$40).');
    return 'Rohan slips you $40 with a big grin!';
  }

  if (ev.kind === 'lantern_evening' && choiceId === 'join') {
    state.player.vitals.energy = clamp(state.player.vitals.energy + 18, 0, 100);
    recordIncident(data, state, {
      type: 'good_deed',
      actorId: 'player',
      targetId: 'arthur',
      locationId: 'park',
      severity: 42,
      context: 'Mirror Pond lantern evening',
    });
    appendWorldLog(state, 'event', 'You spent a peaceful evening lighting lanterns at Mirror Pond.');
    return 'Warm light drifts across Mirror Pond. Your spirits lift.';
  }

  return 'You let the moment pass.';
}

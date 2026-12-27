import type {
  GameDataBundle,
  IncidentType,
  MemoryRecord,
  NpcSeed,
  ReactionResult,
  WorldIncident,
  WorldState,
} from './types';
import { clamp, dist2D } from './rng';
import { nextId, pushToast } from './worldState';

function findSeed(data: GameDataBundle, id: string): NpcSeed | undefined {
  return data.npcs.npcs.find((n) => n.id === id);
}

function defaultSummary(type: IncidentType, actorName: string, targetName: string, context?: string): string {
  switch (type) {
    case 'punch': return `${actorName} punched ${targetName}`;
    case 'bump': return `${actorName} bumped into ${targetName}`;
    case 'vehicle_hit': return `${actorName}'s vehicle clipped ${targetName}`;
    case 'insult': return `${actorName} insulted ${targetName}`;
    case 'threat': return `${actorName} threatened ${targetName}`;
    case 'gift': return `${actorName} gave ${context ?? 'a gift'} to ${targetName}`;
    case 'help': return `${actorName} helped ${targetName}`;
    case 'apology': return `${actorName} apologized to ${targetName}`;
    case 'promise_kept': return `${actorName} kept a promise to ${targetName}`;
    case 'promise_broken': return `${actorName} broke a promise to ${targetName}`;
    case 'good_deed': return `${actorName} did a kind deed for ${targetName}`;
    case 'fine_paid': return `${actorName} settled a precinct fine`;
    case 'confrontation': return `${targetName} confronted ${actorName}`;
    case 'story_choice': return `${actorName} made a decisive choice: ${context ?? 'story event'}`;
  }
}

export function findWitnesses(
  state: WorldState,
  x: number,
  z: number,
  excludeIds: string[],
  radius = 28
): string[] {
  const excluded = new Set(excludeIds);
  const witnesses: string[] = [];
  for (const npc of Object.values(state.npcs)) {
    if (excluded.has(npc.id) || npc.indoor || npc.actionState === 'sleep') continue;
    if (dist2D(npc.pos.x, npc.pos.z, x, z) <= radius) {
      witnesses.push(npc.id);
    }
  }
  return witnesses;
}

export function recordIncident(
  data: GameDataBundle,
  state: WorldState,
  params: {
    type: IncidentType;
    actorId: string;
    targetId: string;
    locationId: string;
    severity: number;
    witnessIds?: string[];
    context?: string;
    emitToast?: boolean;
  }
): { incident: WorldIncident; reactions: ReactionResult[] } {
  const targetSeed = findSeed(data, params.targetId);
  const targetState = state.npcs[params.targetId];
  const actorName = params.actorId === 'player' ? state.player.name : (findSeed(data, params.actorId)?.name ?? params.actorId);
  const targetName = params.targetId === 'player' ? state.player.name : (targetSeed?.name ?? params.targetId);

  const witnessIds = params.witnessIds ?? (
    targetState
      ? findWitnesses(state, targetState.pos.x, targetState.pos.z, [params.actorId, params.targetId], 28)
      : []
  );

  const incident: WorldIncident = {
    id: nextId(state, 'inc'),
    type: params.type,
    actorId: params.actorId,
    targetId: params.targetId,
    witnessIds,
    locationId: params.locationId,
    severity: clamp(params.severity, 0, 100),
    timestampMin: state.clock.totalMinutes,
    day: state.clock.day,
    context: params.context,
    summary: defaultSummary(params.type, actorName, targetName, params.context),
  };

  state.incidents.push(incident);
  if (state.incidents.length > 250) {
    state.incidents.splice(0, state.incidents.length - 250);
  }

  const reactions: ReactionResult[] = [];
  if (targetState && targetSeed && params.actorId === 'player') {
    if (!state.discoveries.metNpcIds.includes(targetSeed.id)) {
      state.discoveries.metNpcIds.push(targetSeed.id);
    }

    const mem: MemoryRecord = {
      id: nextId(state, 'mem'),
      incidentId: incident.id,
      type: incident.type,
      actorId: incident.actorId,
      targetId: incident.targetId,
      source: 'direct',
      sourceNpcId: null,
      hopCount: 0,
      credibility: 1.0,
      salience: clamp(incident.severity + targetSeed.personality.vindictiveness * 18 + (1 - targetSeed.personality.forgiveness) * 14, 15, 100),
      severity: incident.severity,
      timestampMin: incident.timestampMin,
      day: incident.day,
      locationId: incident.locationId,
      summary: incident.summary,
      resolved: params.type === 'gift' || params.type === 'help' || params.type === 'good_deed' || params.type === 'fine_paid',
      context: params.context,
    };
    targetState.memories.push(mem);
    if (targetState.memories.length > 40) {
      targetState.memories.splice(0, targetState.memories.length - 40);
    }

    const reaction = applyDirectReaction(data, state, targetSeed, targetState, incident);
    reactions.push(reaction);

    if (params.emitToast !== false) {
      const gossipHint = reaction.gossipIntent ? ' • Likely to tell others' : '';
      if (params.type === 'punch' || params.type === 'vehicle_hit' || params.type === 'threat' || params.type === 'insult') {
        pushToast(state, 'memory', `${targetSeed.name} remembered this`, `${reaction.message}${gossipHint}`);
      } else if (params.type === 'gift' || params.type === 'help' || params.type === 'promise_kept') {
        pushToast(state, 'memory', `${targetSeed.name} appreciated that`, reaction.message);
      }
      if (reaction.fineAdded > 0) {
        pushToast(state, 'law', `Precinct Fine +$${reaction.fineAdded}`, `${targetSeed.name} reported the offense.`);
      }
    }
  }

  // Witnesses form their own memories and shift opinions slightly immediately!
  for (const wId of witnessIds) {
    const wSeed = findSeed(data, wId);
    const wState = state.npcs[wId];
    if (!wSeed || !wState || params.actorId !== 'player') continue;

    const negative = params.type === 'punch' || params.type === 'vehicle_hit' || params.type === 'threat' || params.type === 'insult';
    const tieToTarget = wState.ties[params.targetId];
    const loyaltyBoost = tieToTarget ? Math.max(0.5, 1 + tieToTarget.affinity / 120) : 1;

    wState.memories.push({
      id: nextId(state, 'mem'),
      incidentId: incident.id,
      type: incident.type,
      actorId: incident.actorId,
      targetId: incident.targetId,
      source: 'witnessed',
      sourceNpcId: null,
      hopCount: 0,
      credibility: 0.92,
      salience: clamp(incident.severity * 0.72 * loyaltyBoost, 12, 95),
      severity: incident.severity,
      timestampMin: incident.timestampMin,
      day: incident.day,
      locationId: incident.locationId,
      summary: `Witnessed: ${incident.summary}`,
      resolved: !negative,
      context: params.context,
    });

    if (negative) {
      const impact = clamp(Math.round((incident.severity * 0.22) * loyaltyBoost), 2, 24);
      wState.playerRelation.affinity = clamp(wState.playerRelation.affinity - impact, -100, 100);
      wState.playerRelation.trust = clamp(wState.playerRelation.trust - Math.round(impact * 0.8), 0, 100);
      wState.playerRelation.grudge = clamp(wState.playerRelation.grudge + Math.round(impact * (0.4 + wSeed.personality.vindictiveness * 0.6)), 0, 100);
      wState.emotions.stress = clamp(wState.emotions.stress + impact * 0.7, 0, 100);

      // Police witness escalates fine immediately!
      if (wSeed.appearance.role === 'police' && (params.type === 'punch' || params.type === 'vehicle_hit' || params.type === 'threat')) {
        const fine = params.type === 'vehicle_hit' ? 120 : params.type === 'punch' ? 75 : 40;
        state.player.finesOwed += fine;
        wState.actionState = 'confront';
        wState.stateTimer = 8;
        reactions.push({
          npcId: wId,
          reaction: 'fine_issued',
          message: `${wSeed.name} witnessed the incident and issued a $${fine} fine.`,
          fineAdded: fine,
          gossipIntent: true,
          relationshipDelta: -impact,
        });
        if (params.emitToast !== false) {
          pushToast(state, 'law', `Witnessed by ${wSeed.name}`, `Citation issued: $${fine} fine.`);
        }
      }
    } else if (params.type === 'gift' || params.type === 'help' || params.type === 'good_deed') {
      const boost = Math.round(clamp(incident.severity * 0.14 * loyaltyBoost, 1, 12));
      wState.playerRelation.affinity = clamp(wState.playerRelation.affinity + boost, -100, 100);
      wState.playerRelation.trust = clamp(wState.playerRelation.trust + Math.round(boost * 0.6), 0, 100);
    }
  }

  return { incident, reactions };
}

function applyDirectReaction(
  _data: GameDataBundle,
  state: WorldState,
  seed: NpcSeed,
  npc: typeof state.npcs[string],
  inc: WorldIncident
): ReactionResult {
  const p = seed.personality;
  const rel = npc.playerRelation;
  rel.interactionCount += 1;
  rel.lastInteractionMin = inc.timestampMin;

  let fineAdded = 0;
  let gossipIntent = false;
  let delta = 0;

  if (inc.type === 'punch' || inc.type === 'vehicle_hit') {
    const base = inc.type === 'vehicle_hit' ? 38 : 30;
    const scale = clamp(inc.severity / 50, 0.7, 1.8);
    delta = -Math.round(base * scale * (0.7 + p.vindictiveness * 0.7));
    rel.affinity = clamp(rel.affinity + delta, -100, 100);
    rel.trust = clamp(rel.trust - Math.round(Math.abs(delta) * 0.85), 0, 100);
    rel.grudge = clamp(rel.grudge + Math.round(20 + p.vindictiveness * 38), 0, 100);
    npc.emotions.anger = clamp(npc.emotions.anger + 38 + p.boldness * 35, 0, 100);
    npc.emotions.fear = clamp(npc.emotions.fear + (1 - p.boldness) * 58, 0, 100);
    npc.emotions.stress = clamp(npc.emotions.stress + 42, 0, 100);
    npc.emotions.joy = clamp(npc.emotions.joy - 35, 0, 100);
    gossipIntent = p.sociability > 0.38 || inc.severity >= 55;

    // Non-lethal severe hit puts NPC in brief clinic recovery without soft-locking!
    if (inc.severity >= 85) {
      npc.actionState = 'recovering';
      npc.recoverUntilMin = state.clock.totalMinutes + 180;
    }

    if (seed.appearance.role === 'police') {
      fineAdded = inc.type === 'vehicle_hit' ? 150 : 95;
      state.player.finesOwed += fineAdded;
      npc.actionState = 'confront';
      npc.stateTimer = 10;
      return {
        npcId: seed.id,
        reaction: 'fine_issued',
        message: `${seed.name} cited you ($${fineAdded}) for assaulting an officer.`,
        fineAdded,
        gossipIntent: true,
        relationshipDelta: delta,
      };
    }

    if (p.boldness >= 0.72 && p.vindictiveness >= 0.45) {
      npc.actionState = 'retaliate';
      npc.stateTimer = 7;
      return {
        npcId: seed.id,
        reaction: 'retaliate',
        message: `${seed.name} is furious and strikes back!`,
        fineAdded,
        gossipIntent,
        relationshipDelta: delta,
      };
    }
    if (p.boldness < 0.45) {
      rel.fear = clamp(rel.fear + Math.round(38 + (1 - p.boldness) * 28), 0, 100);
      npc.actionState = 'flee';
      npc.stateTimer = 14;
      return {
        npcId: seed.id,
        reaction: 'flee',
        message: `${seed.name} is frightened and backs away quickly.`,
        fineAdded,
        gossipIntent: true,
        relationshipDelta: delta,
      };
    }
    npc.actionState = 'confront';
    npc.stateTimer = 9;
    return {
      npcId: seed.id,
      reaction: 'confront',
      message: `${seed.name} glares at you and demands an explanation.`,
      fineAdded,
      gossipIntent,
      relationshipDelta: delta,
    };
  }

  if (inc.type === 'bump') {
    delta = -Math.round((4 + inc.severity * 0.1) * (1 - p.forgiveness * 0.4));
    rel.affinity = clamp(rel.affinity + delta, -100, 100);
    npc.emotions.stress = clamp(npc.emotions.stress + 14, 0, 100);
    npc.emotions.anger = clamp(npc.emotions.anger + (1 - p.forgiveness) * 20, 0, 100);
    return {
      npcId: seed.id,
      reaction: 'upset',
      message: `${seed.name} looks annoyed that you bumped into them.`,
      fineAdded: 0,
      gossipIntent: false,
      relationshipDelta: delta,
    };
  }

  if (inc.type === 'insult' || inc.type === 'threat') {
    const isThreat = inc.type === 'threat';
    delta = -(isThreat ? 24 : 14) - Math.round(p.vindictiveness * 10);
    rel.affinity = clamp(rel.affinity + delta, -100, 100);
    rel.trust = clamp(rel.trust - (isThreat ? 20 : 10), 0, 100);
    rel.grudge = clamp(rel.grudge + (isThreat ? 24 : 12), 0, 100);
    npc.emotions.anger = clamp(npc.emotions.anger + (isThreat ? 28 : 20), 0, 100);
    if (isThreat && p.boldness < 0.45) {
      rel.fear = clamp(rel.fear + 28, 0, 100);
      npc.actionState = 'flee';
      npc.stateTimer = 10;
    } else if (p.boldness >= 0.65) {
      npc.actionState = 'confront';
      npc.stateTimer = 6;
    }
    return {
      npcId: seed.id,
      reaction: p.boldness < 0.45 && isThreat ? 'flee' : 'confront',
      message: isThreat ? `${seed.name} won't forget that threat.` : `${seed.name} feels stung by your remark.`,
      fineAdded: isThreat && seed.appearance.role === 'police' ? (state.player.finesOwed += 50, 50) : 0,
      gossipIntent: p.sociability > 0.45,
      relationshipDelta: delta,
    };
  }

  if (inc.type === 'gift' || inc.type === 'help' || inc.type === 'promise_kept' || inc.type === 'good_deed') {
    delta = Math.round(clamp(inc.severity * 0.48 + p.empathy * 8, 8, 34));
    rel.affinity = clamp(rel.affinity + delta, -100, 100);
    rel.trust = clamp(rel.trust + Math.round(delta * 0.7), 0, 100);
    rel.respect = clamp(rel.respect + Math.round(delta * 0.5), 0, 100);
    rel.grudge = clamp(rel.grudge - Math.round(delta * 0.35), 0, 100);
    rel.fear = clamp(rel.fear - 12, 0, 100);
    npc.emotions.joy = clamp(npc.emotions.joy + 24, 0, 100);
    npc.emotions.anger = clamp(npc.emotions.anger - 18, 0, 100);
    npc.emotions.trust = clamp(npc.emotions.trust + 18, 0, 100);
    return {
      npcId: seed.id,
      reaction: inc.type === 'help' || inc.type === 'promise_kept' ? 'grateful' : 'pleased',
      message: `${seed.name} warmly appreciates your kindness.`,
      fineAdded: 0,
      gossipIntent: p.sociability > 0.55,
      relationshipDelta: delta,
    };
  }

  if (inc.type === 'promise_broken') {
    delta = -26;
    rel.affinity = clamp(rel.affinity + delta, -100, 100);
    rel.trust = clamp(rel.trust - 32, 0, 100);
    rel.grudge = clamp(rel.grudge + 26, 0, 100);
    return {
      npcId: seed.id,
      reaction: 'upset',
      message: `${seed.name} is disappointed you broke your word.`,
      fineAdded: 0,
      gossipIntent: true,
      relationshipDelta: delta,
    };
  }

  if (inc.type === 'apology') {
    const charismaBonus = (state.player.skills.charisma - 1) * 0.08;
    const score = p.forgiveness + charismaBonus - p.vindictiveness * 0.55 - rel.grudge * 0.004;
    if (score >= 0.22) {
      delta = Math.round(14 + p.forgiveness * 16);
      rel.affinity = clamp(rel.affinity + delta, -100, 100);
      rel.grudge = clamp(rel.grudge - Math.round(28 + p.forgiveness * 24), 0, 100);
      rel.fear = clamp(rel.fear - 18, 0, 100);
      npc.emotions.anger = clamp(npc.emotions.anger - 32, 0, 100);
      npc.emotions.sadness = clamp(npc.emotions.sadness - 12, 0, 100);
      for (const m of npc.memories) {
        if (!m.resolved && m.actorId === 'player' && m.severity <= 75) {
          m.resolved = true;
        }
      }
      npc.actionState = 'idle';
      return {
        npcId: seed.id,
        reaction: 'forgive',
        message: `${seed.name} softens and accepts your apology.`,
        fineAdded: 0,
        gossipIntent: false,
        relationshipDelta: delta,
      };
    }
    rel.affinity = clamp(rel.affinity - 2, -100, 100);
    return {
      npcId: seed.id,
      reaction: 'upset',
      message: `${seed.name} isn't ready to forgive you yet.`,
      fineAdded: 0,
      gossipIntent: false,
      relationshipDelta: -2,
    };
  }

  return {
    npcId: seed.id,
    reaction: 'neutral',
    message: `${seed.name} takes note.`,
    fineAdded: 0,
    gossipIntent: false,
    relationshipDelta: 0,
  };
}

export function triggerPlayerClinicRecovery(data: GameDataBundle, state: WorldState): number {
  const clinicAnchor = data.world.anchors['clinic_entrance'];
  const fee = Math.min(state.player.cash, 45);
  state.player.cash = Math.max(0, state.player.cash - fee);
  state.player.vitals.health = 82;
  state.player.vitals.stamina = 90;
  state.player.vitals.energy = 75;
  state.player.vitals.hunger = Math.max(state.player.vitals.hunger, 55);
  state.player.vitals.thirst = Math.max(state.player.vitals.thirst, 55);
  state.player.inVehicleId = null;
  state.player.location = {
    districtId: clinicAnchor.districtId,
    buildingId: null,
    anchorId: 'clinic_entrance',
    localPos: { ...clinicAnchor.pos },
    rotY: 0,
  };
  pushToast(state, 'warning', 'Alderbrook Clinic', `Dr. Meera treated you after you collapsed. Fee: $${fee}.`);
  return fee;
}

export function settlePoliceFine(data: GameDataBundle, state: WorldState): { paid: number; jailed: boolean } {
  const owed = state.player.finesOwed;
  if (owed <= 0) return { paid: 0, jailed: false };
  if (state.player.cash >= owed) {
    state.player.cash -= owed;
    state.player.finesOwed = 0;
    recordIncident(data, state, {
      type: 'fine_paid',
      actorId: 'player',
      targetId: 'officer_hale',
      locationId: 'police_block',
      severity: 20,
      context: `$${owed}`,
    });
    const hale = state.npcs['officer_hale'];
    if (hale) {
      hale.playerRelation.grudge = clamp(hale.playerRelation.grudge - 22, 0, 100);
      hale.playerRelation.trust = clamp(hale.playerRelation.trust + 10, 0, 100);
    }
    pushToast(state, 'law', 'Fines Settled', `Paid $${owed} at Civic Precinct.`);
    return { paid: owed, jailed: false };
  }
  // Holding-cell time skip if unable to pay
  const partial = state.player.cash;
  state.player.cash = 0;
  state.player.finesOwed = 0;
  state.clock.totalMinutes += 240;
  const totalWhole = Math.floor(state.clock.totalMinutes);
  state.clock.day = Math.floor(totalWhole / 1440) + 1;
  state.clock.hour = Math.floor((totalWhole % 1440) / 60);
  state.clock.minute = state.clock.totalMinutes - Math.floor(state.clock.totalMinutes / 60) * 60;
  pushToast(state, 'law', 'Holding Cell (4h)', `Couldn't cover $${owed}; paid $${partial} and served 4 hours.`);
  return { paid: partial, jailed: true };
}

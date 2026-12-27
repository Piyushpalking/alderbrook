import type { GameDataBundle, GossipEntry, MemoryRecord, NpcSeed, WorldState } from './types';
import { clamp, dist2D } from './rng';
import { nextId, pushToast } from './worldState';

const MAX_HOPS = 3;
const CREDIBILITY_DECAY = 0.75;
const GOSSIP_COOLDOWN_MIN = 45;

function seedMap(data: GameDataBundle): Map<string, NpcSeed> {
  return new Map(data.npcs.npcs.map((n) => [n.id, n]));
}

export function propagateGossipPair(
  data: GameDataBundle,
  state: WorldState,
  speakerId: string,
  listenerId: string
): GossipEntry | null {
  if (speakerId === listenerId) return null;
  const seeds = seedMap(data);
  const sSeed = seeds.get(speakerId);
  const lSeed = seeds.get(listenerId);
  const speaker = state.npcs[speakerId];
  const listener = state.npcs[listenerId];
  if (!sSeed || !lSeed || !speaker || !listener) return null;

  const lastSent = speaker.lastGossipSentAt[listenerId] ?? -9999;
  if (state.clock.totalMinutes - lastSent < GOSSIP_COOLDOWN_MIN) return null;

  // Higher sociability makes someone much more likely to share recent news
  if (sSeed.personality.sociability < 0.28) return null;

  // Choose highest-salience shareable memory not already known by listener
  const knownByListener = new Set(listener.memories.map((m) => m.incidentId));
  const candidates = speaker.memories
    .filter((m) => (
      m.hopCount < MAX_HOPS &&
      m.salience >= 24 &&
      m.targetId !== listenerId && // Don't gossip to victim about their own incident
      m.actorId !== listenerId &&
      m.sourceNpcId !== listenerId && // Don't bounce back to originator
      !knownByListener.has(m.incidentId)
    ))
    .sort((a, b) => b.salience - a.salience);

  const chosen = candidates[0];
  if (!chosen) return null;

  const tieTrust = listener.ties[speakerId]?.trust ?? 50;
  const credibility = clamp(chosen.credibility * CREDIBILITY_DECAY * (0.7 + tieTrust / 250), 0.15, 0.95);

  const newMem: MemoryRecord = {
    id: nextId(state, 'mem'),
    incidentId: chosen.incidentId,
    type: chosen.type,
    actorId: chosen.actorId,
    targetId: chosen.targetId,
    source: 'gossip',
    sourceNpcId: speakerId,
    hopCount: chosen.hopCount + 1,
    credibility,
    salience: clamp(chosen.salience * 0.82, 12, 95),
    severity: chosen.severity,
    timestampMin: state.clock.totalMinutes,
    day: state.clock.day,
    locationId: chosen.locationId,
    summary: `Heard from ${sSeed.name}: ${chosen.summary.replace(/^Witnessed:\s*/, '').replace(/^Heard from [^:]+:\s*/, '')}`,
    resolved: chosen.resolved,
    context: chosen.context,
  };

  listener.memories.push(newMem);
  if (listener.memories.length > 40) {
    listener.memories.splice(0, listener.memories.length - 40);
  }
  speaker.lastGossipSentAt[listenerId] = state.clock.totalMinutes;

  // Apply relationship ripple based on credibility & listener's tie to the target
  if (chosen.actorId === 'player') {
    const tieToTarget = listener.ties[chosen.targetId];
    const loyalty = tieToTarget ? Math.max(0.55, 1 + tieToTarget.affinity / 100) : 1;
    const isNegative = chosen.type === 'punch' || chosen.type === 'vehicle_hit' || chosen.type === 'insult' || chosen.type === 'threat' || chosen.type === 'promise_broken';
    const isPositive = chosen.type === 'gift' || chosen.type === 'help' || chosen.type === 'good_deed' || chosen.type === 'promise_kept';

    if (isNegative) {
      const drop = Math.max(2, Math.round(chosen.severity * 0.18 * credibility * loyalty));
      listener.playerRelation.affinity = clamp(listener.playerRelation.affinity - drop, -100, 100);
      listener.playerRelation.trust = clamp(listener.playerRelation.trust - Math.round(drop * 0.8), 0, 100);
      listener.playerRelation.grudge = clamp(listener.playerRelation.grudge + Math.round(drop * (0.25 + lSeed.personality.vindictiveness * 0.5)), 0, 100);
    } else if (isPositive) {
      const boost = Math.max(1, Math.round(chosen.severity * 0.12 * credibility * loyalty));
      listener.playerRelation.affinity = clamp(listener.playerRelation.affinity + boost, -100, 100);
      listener.playerRelation.trust = clamp(listener.playerRelation.trust + Math.round(boost * 0.6), 0, 100);
    }
  }

  const entry: GossipEntry = {
    id: nextId(state, 'gos'),
    incidentId: chosen.incidentId,
    fromNpcId: speakerId,
    toNpcId: listenerId,
    aboutNpcId: chosen.actorId,
    type: chosen.type,
    credibility,
    timestampMin: state.clock.totalMinutes,
    summary: `${sSeed.name} told ${lSeed.name}: "${newMem.summary}"`,
  };

  state.gossipLog.push(entry);
  if (state.gossipLog.length > 100) {
    state.gossipLog.splice(0, state.gossipLog.length - 100);
  }

  // Only surface toast if player is nearby or it's an important rumor about player
  if (chosen.actorId === 'player' && (chosen.hopCount === 0 || state.discoveries.metNpcIds.includes(listenerId))) {
    pushToast(state, 'gossip', 'Word is spreading', `${sSeed.name} talked to ${lSeed.name} about you.`);
  }

  return entry;
}

export function runSocialGossipTick(data: GameDataBundle, state: WorldState): number {
  const list = Object.values(state.npcs);
  let spreadCount = 0;

  for (let i = 0; i < list.length; i += 1) {
    const a = list[i];
    if (a.activity === 'sleep' || a.actionState === 'recovering') continue;
    for (let j = i + 1; j < list.length; j += 1) {
      const b = list[j];
      if (b.activity === 'sleep' || b.actionState === 'recovering') continue;
      const dist = dist2D(a.pos.x, a.pos.z, b.pos.x, b.pos.z);
      if (dist > 14 && !(a.districtId === b.districtId && a.activity === 'work' && b.activity === 'work')) {
        continue;
      }

      // Independent NPC-to-NPC affinity nudging
      const sA = data.npcs.npcs.find((n) => n.id === a.id);
      const sB = data.npcs.npcs.find((n) => n.id === b.id);
      if (sA && sB && state.clock.totalMinutes - a.lastSocialTickMin > 25) {
        const compat = 1 - Math.abs(sA.personality.friendliness - sB.personality.friendliness);
        const shift = compat >= 0.65 ? 0.6 : -0.25;
        if (!a.ties[b.id]) a.ties[b.id] = { relation: 'acquaintance', affinity: 8, trust: 50 };
        if (!b.ties[a.id]) b.ties[a.id] = { relation: 'acquaintance', affinity: 8, trust: 50 };
        a.ties[b.id].affinity = clamp(a.ties[b.id].affinity + shift, -100, 100);
        b.ties[a.id].affinity = clamp(b.ties[a.id].affinity + shift, -100, 100);
        a.ties[b.id].trust = clamp(a.ties[b.id].trust + (shift > 0 ? 0.4 : -0.2), 0, 100);
        b.ties[a.id].trust = clamp(b.ties[a.id].trust + (shift > 0 ? 0.4 : -0.2), 0, 100);
        a.lastSocialTickMin = state.clock.totalMinutes;
      }

      const g1 = propagateGossipPair(data, state, a.id, b.id);
      if (g1) spreadCount += 1;
      const g2 = propagateGossipPair(data, state, b.id, a.id);
      if (g2) spreadCount += 1;
    }
  }

  return spreadCount;
}

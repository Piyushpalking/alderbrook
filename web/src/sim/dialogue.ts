import type {
  DialogueChoice,
  DialogueView,
  GameDataBundle,
  NpcSeed,
  WorldState,
} from './types';
import { pick, createRng } from './rng';
import { dominantMood, formatTimeAgo, getRelationTier } from './worldState';

export function buildDialogueView(
  data: GameDataBundle,
  state: WorldState,
  npcId: string
): DialogueView | null {
  const seed = data.npcs.npcs.find((n) => n.id === npcId);
  const npc = state.npcs[npcId];
  if (!seed || !npc) return null;

  if (!state.discoveries.metNpcIds.includes(npcId)) {
    state.discoveries.metNpcIds.push(npcId);
  }

  const rng = createRng(Math.floor(state.clock.totalMinutes) + npcId.charCodeAt(0) * 131 + npc.playerRelation.interactionCount * 17);
  const tier = getRelationTier(npc.playerRelation);
  const mood = dominantMood(npc.emotions);
  const voicePool = data.dialogue.greetings[seed.voice][tier] ?? data.dialogue.greetings.warm.Stranger;
  const lines: string[] = [pick(voicePool, rng)];

  // Check highest-salience unresolved memory or recent gossip about player
  const unresolvedBad = npc.memories
    .filter((m) => !m.resolved && m.actorId === 'player' && (m.type === 'punch' || m.type === 'vehicle_hit' || m.type === 'bump' || m.type === 'insult' || m.type === 'threat' || m.type === 'promise_broken'))
    .sort((a, b) => b.salience - a.salience)[0];

  const recentGossip = npc.memories
    .filter((m) => m.source === 'gossip' && m.actorId === 'player' && !m.resolved)
    .sort((a, b) => b.timestampMin - a.timestampMin)[0];

  let memoryHighlight: string | null = null;
  if (unresolvedBad && unresolvedBad.source !== 'gossip') {
    const key = `${unresolvedBad.type}_direct`;
    const tpl = data.dialogue.memoryLines[key];
    if (tpl) {
      memoryHighlight = tpl.replace('{when}', formatTimeAgo(state.clock.totalMinutes, unresolvedBad.timestampMin));
      lines.push(memoryHighlight);
    }
  } else if (recentGossip) {
    const srcName = data.npcs.npcs.find((n) => n.id === recentGossip.sourceNpcId)?.name ?? 'someone';
    const tgtName = data.npcs.npcs.find((n) => n.id === recentGossip.targetId)?.name ?? 'a neighbor';
    const isNeg = recentGossip.type === 'punch' || recentGossip.type === 'vehicle_hit' || recentGossip.type === 'insult' || recentGossip.type === 'threat';
    const tpl = isNeg ? data.dialogue.memoryLines.gossip_bad : data.dialogue.memoryLines.gossip_good;
    if (tpl) {
      memoryHighlight = tpl.replace('{source}', srcName).replace('{target}', tgtName);
      lines.push(memoryHighlight);
    }
  } else {
    const recentGood = npc.memories
      .filter((m) => m.actorId === 'player' && (m.type === 'gift' || m.type === 'help' || m.type === 'good_deed'))
      .sort((a, b) => b.timestampMin - a.timestampMin)[0];
    if (recentGood && recentGood.source === 'direct') {
      const tpl = recentGood.type === 'gift' ? data.dialogue.memoryLines.gift_good : data.dialogue.memoryLines.help_good;
      memoryHighlight = tpl.replace('{context}', recentGood.context ?? 'gift');
      lines.push(memoryHighlight);
    } else if (state.weather.intensity > 0.35) {
      lines.push(data.dialogue.weatherRemarks[state.weather.targetKind]);
    }
  }

  const choices: DialogueChoice[] = [];

  if (unresolvedBad) {
    choices.push({ id: 'apologize', label: 'Apologize sincerely', kind: 'apologize', hint: 'Depends on personality & charisma' });
  }
  if (npc.playerRelation.grudge >= 30 && state.player.cash >= 35) {
    choices.push({ id: 'restitution', label: 'Offer $35 restitution to make amends', kind: 'restitution', hint: 'Strongly lowers grudge & resolves conflict' });
  }

  choices.push({ id: 'chat', label: 'Chat & catch up', kind: 'chat' });
  choices.push({ id: 'rumor', label: 'Ask about town rumors', kind: 'rumor' });

  // Gift option from inventory
  const ownedGiftId = seed.preferences.find((p) => (state.player.inventory[p] ?? 0) > 0)
    ?? Object.keys(state.player.inventory).find((id) => (state.player.inventory[id] ?? 0) > 0);
  if (ownedGiftId) {
    const itemDef = data.items.items.find((it) => it.id === ownedGiftId);
    if (itemDef) {
      const fav = seed.preferences.includes(ownedGiftId) ? ' ★ Favorite' : '';
      choices.push({ id: `gift_${ownedGiftId}`, label: `Give ${itemDef.name}${fav}`, kind: 'gift', itemId: ownedGiftId });
    }
  }

  // Story-specific choices!
  appendStoryChoices(state, seed, choices);

  // Job owner choice
  const job = data.items.jobs.find((j) => j.npcOwnerId === npcId);
  if (job && !state.player.activeJob) {
    choices.push({ id: `job_${job.id}`, label: `Ask for work: ${job.name} ($${job.pay})`, kind: 'job', jobId: job.id });
  }

  choices.push({ id: 'insult', label: 'Make a sharp insult', kind: 'insult', hint: 'Damages trust & may spread' });
  choices.push({ id: 'leave', label: 'Leave conversation', kind: 'leave' });

  return {
    npcId: seed.id,
    npcName: seed.name,
    occupation: seed.occupation,
    tier,
    mood,
    affinity: Math.round(npc.playerRelation.affinity),
    trust: Math.round(npc.playerRelation.trust),
    grudge: Math.round(npc.playerRelation.grudge),
    fear: Math.round(npc.playerRelation.fear),
    lines,
    memoryHighlight,
    choices,
  };
}

function appendStoryChoices(state: WorldState, seed: NpcSeed, choices: DialogueChoice[]): void {
  // Arc 1: Clinic Funding Vote
  if (!state.story.arcs.clinic_vote?.resolved) {
    if (seed.id === 'dr_meera' || seed.id === 'maya') {
      choices.push({ id: 'story_back_clinic', label: 'Promise to back Clinic funding', kind: 'story', storyAction: 'back_clinic' });
    }
    if (seed.id === 'victor') {
      choices.push({ id: 'story_back_plaza', label: 'Back Victor\'s Plaza deal (+$140)', kind: 'story', storyAction: 'back_plaza' });
    }
  }

  // Arc 2: Boathouse Ledger
  if (state.story.flags.boathouse_ledger_found && !state.story.arcs.boathouse_ledger?.resolved) {
    if (seed.id === 'claire') {
      choices.push({ id: 'story_expose_ledger', label: 'Hand Boathouse Ledger to Claire (Expose)', kind: 'story', storyAction: 'expose_ledger' });
    }
    if (seed.id === 'officer_hale') {
      choices.push({ id: 'story_ledger_law', label: 'Turn Boathouse Ledger into Police', kind: 'story', storyAction: 'expose_ledger_law' });
    }
    if (seed.id === 'victor') {
      choices.push({ id: 'story_sell_ledger', label: 'Return Ledger privately to Victor (+$250)', kind: 'story', storyAction: 'suppress_ledger' });
    }
  }

  // Arc 3: Two Families Divided
  if (!state.story.arcs.two_families?.resolved) {
    if (seed.id === 'rohan') {
      if (state.story.flags.spoke_sam) {
        choices.push({ id: 'story_reconcile', label: 'Broker peace between Rohan & Sam', kind: 'story', storyAction: 'reconcile_families' });
      } else {
        choices.push({ id: 'story_side_rohan', label: 'Side with Rohan over Sam', kind: 'story', storyAction: 'side_market' });
      }
    }
    if (seed.id === 'sam') {
      if (!state.story.flags.spoke_sam) {
        choices.push({ id: 'story_ask_feud', label: 'Ask Sam about his feud with Rohan', kind: 'story', storyAction: 'ask_feud_sam' });
      }
      choices.push({ id: 'story_side_sam', label: 'Side with Sam over Harbor Market', kind: 'story', storyAction: 'side_farm' });
    }
  }
}

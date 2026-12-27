import type { GameDataBundle, StoryArcDef, StoryEndingDef, WorldState } from './types';
import { computeTownReputation, pushToast } from './worldState';
import { recordIncident } from './incidents';

export function arcDeadlineMinutes(arc: StoryArcDef): number {
  return (arc.deadlineDay - 1) * 1440 + arc.deadlineHour * 60;
}

export function getDeadlinesWithinHours(
  data: GameDataBundle,
  state: WorldState,
  hoursAhead: number
): StoryArcDef[] {
  const fromMin = state.clock.totalMinutes;
  const toMin = fromMin + hoursAhead * 60;
  return data.story.arcs.filter((arc) => {
    const rt = state.story.arcs[arc.id];
    if (!rt || rt.resolved) return false;
    const dl = arcDeadlineMinutes(arc);
    return dl > fromMin && dl <= toMin;
  });
}

export function applyStoryAction(
  data: GameDataBundle,
  state: WorldState,
  npcId: string,
  action: string
): string {
  if (action === 'back_clinic' && !state.story.arcs.clinic_vote?.resolved) {
    state.story.arcs.clinic_vote = { id: 'clinic_vote', stage: 'backed_clinic', resolved: true, resolvedAtMin: state.clock.totalMinutes, outcome: 'backed_clinic' };
    state.story.flags.clinic_backed = true;
    recordIncident(data, state, { type: 'promise_kept', actorId: 'player', targetId: 'dr_meera', locationId: 'clinic_district', severity: 68, context: 'Backed Alderbrook Clinic funding' });
    recordIncident(data, state, { type: 'good_deed', actorId: 'player', targetId: 'maya', locationId: 'clinic_district', severity: 56, context: 'Defended the clinic' });
    recordIncident(data, state, { type: 'story_choice', actorId: 'player', targetId: 'victor', locationId: 'offices', severity: 40, context: 'Opposed Plaza cut' });
    if (state.npcs.victor) state.npcs.victor.playerRelation.affinity = Math.max(-100, state.npcs.victor.playerRelation.affinity - 22);
    pushToast(state, 'story', 'Clinic Funding Secured', 'Dr. Meera and Maya rallied behind you. Victor is displeased.');
    evaluateStoryEnding(data, state);
    return 'Thank you for standing with the clinic. Alderbrook won\'t forget this.';
  }

  if (action === 'back_plaza' && !state.story.arcs.clinic_vote?.resolved) {
    state.story.arcs.clinic_vote = { id: 'clinic_vote', stage: 'backed_plaza', resolved: true, resolvedAtMin: state.clock.totalMinutes, outcome: 'backed_plaza' };
    state.story.flags.plaza_backed = true;
    state.player.cash += 140;
    recordIncident(data, state, { type: 'story_choice', actorId: 'player', targetId: 'victor', locationId: 'offices', severity: 55, context: 'Backed Plaza redevelopment' });
    if (state.npcs.victor) {
      state.npcs.victor.playerRelation.affinity = Math.min(100, state.npcs.victor.playerRelation.affinity + 28);
      state.npcs.victor.playerRelation.trust = Math.min(100, state.npcs.victor.playerRelation.trust + 20);
    }
    if (state.npcs.maya) state.npcs.maya.playerRelation.affinity = Math.max(-100, state.npcs.maya.playerRelation.affinity - 28);
    if (state.npcs.dr_meera) state.npcs.dr_meera.playerRelation.affinity = Math.max(-100, state.npcs.dr_meera.playerRelation.affinity - 30);
    pushToast(state, 'story', 'Plaza Deal Backed (+$140)', 'Victor Cross paid your consulting fee. Clinic supporters feel betrayed.');
    evaluateStoryEnding(data, state);
    return 'Smart decision. Progress requires tough choices—here is your $140 fee.';
  }

  if ((action === 'expose_ledger' || action === 'expose_ledger_law') && !state.story.arcs.boathouse_ledger?.resolved) {
    state.story.arcs.boathouse_ledger = { id: 'boathouse_ledger', stage: 'exposed', resolved: true, resolvedAtMin: state.clock.totalMinutes, outcome: 'exposed' };
    state.story.flags.ledger_exposed = true;
    recordIncident(data, state, { type: 'good_deed', actorId: 'player', targetId: npcId, locationId: 'police_block', severity: 78, context: 'Exposed Boathouse Ledger' });
    if (state.npcs.claire) state.npcs.claire.playerRelation.affinity = Math.min(100, state.npcs.claire.playerRelation.affinity + 34);
    if (state.npcs.officer_hale) state.npcs.officer_hale.playerRelation.trust = Math.min(100, state.npcs.officer_hale.playerRelation.trust + 32);
    if (state.npcs.victor) {
      state.npcs.victor.playerRelation.affinity = Math.max(-100, state.npcs.victor.playerRelation.affinity - 50);
      state.npcs.victor.playerRelation.grudge = Math.min(100, state.npcs.victor.playerRelation.grudge + 55);
    }
    pushToast(state, 'story', 'Ledger Exposed!', 'The dock-fund scandal broke across Alderbrook.');
    evaluateStoryEnding(data, state);
    return 'This changes everything. You brought the truth into daylight.';
  }

  if (action === 'suppress_ledger' && !state.story.arcs.boathouse_ledger?.resolved) {
    state.story.arcs.boathouse_ledger = { id: 'boathouse_ledger', stage: 'suppressed', resolved: true, resolvedAtMin: state.clock.totalMinutes, outcome: 'suppressed' };
    state.story.flags.ledger_suppressed = true;
    state.player.cash += 250;
    if (state.npcs.victor) state.npcs.victor.playerRelation.affinity = Math.min(100, state.npcs.victor.playerRelation.affinity + 35);
    if (state.npcs.claire) state.npcs.claire.playerRelation.trust = Math.max(0, state.npcs.claire.playerRelation.trust - 22);
    pushToast(state, 'story', 'Ledger Buried (+$250)', 'Victor rewarded your discretion. Whispers may linger.');
    evaluateStoryEnding(data, state);
    return 'You understand how towns actually survive. Keep this between us.';
  }

  if (action === 'ask_feud_sam') {
    state.story.flags.spoke_sam = true;
    if (!state.discoveries.knownRumors.includes('Sam still keeps the unsigned partnership draft with Rohan.')) {
      state.discoveries.knownRumors.push('Sam still keeps the unsigned partnership draft with Rohan.');
    }
    pushToast(state, 'story', 'Feud Insight', 'You can now broker peace with Rohan at Harbor Market.');
    return 'Tell Rohan I never wanted a war—I just wanted fair pay after that storm hit.';
  }

  if (action === 'reconcile_families' && !state.story.arcs.two_families?.resolved) {
    state.story.arcs.two_families = { id: 'two_families', stage: 'reconciled', resolved: true, resolvedAtMin: state.clock.totalMinutes, outcome: 'reconciled' };
    state.story.flags.families_reconciled = true;
    recordIncident(data, state, { type: 'promise_kept', actorId: 'player', targetId: 'rohan', locationId: 'market', severity: 66, context: 'Mended feud with Sam' });
    recordIncident(data, state, { type: 'good_deed', actorId: 'player', targetId: 'sam', locationId: 'village', severity: 62, context: 'Mended feud with Rohan' });
    if (state.npcs.rohan?.ties.sam) state.npcs.rohan.ties.sam.affinity = 48;
    if (state.npcs.sam?.ties.rohan) state.npcs.sam.ties.rohan.affinity = 48;
    state.player.cash += 60;
    pushToast(state, 'story', 'Families Reconciled (+$60)', 'Rohan and Sam agreed to meet over coffee!');
    evaluateStoryEnding(data, state);
    return 'I... alright. If Sam means it, I\'ll bury the hatchet. Thank you for stepping in.';
  }

  if ((action === 'side_market' || action === 'side_farm') && !state.story.arcs.two_families?.resolved) {
    const market = action === 'side_market';
    state.story.arcs.two_families = {
      id: 'two_families',
      stage: market ? 'sided_market' : 'sided_farm',
      resolved: true,
      resolvedAtMin: state.clock.totalMinutes,
      outcome: market ? 'sided_market' : 'sided_farm',
    };
    if (state.npcs.rohan) state.npcs.rohan.playerRelation.affinity += market ? 24 : -22;
    if (state.npcs.sam) state.npcs.sam.playerRelation.affinity += market ? -24 : 24;
    pushToast(state, 'story', market ? 'Sided with Market' : 'Sided with Oakhaven', 'The feud deepened, shifting loyalties.');
    evaluateStoryEnding(data, state);
    return 'Good to know who actually has my back around here.';
  }

  return 'I\'ll keep that in mind.';
}

export function checkStoryDeadlines(data: GameDataBundle, state: WorldState): string[] {
  const triggered: string[] = [];
  for (const arc of data.story.arcs) {
    const rt = state.story.arcs[arc.id];
    if (!rt || rt.resolved) continue;
    const dl = arcDeadlineMinutes(arc);
    if (state.clock.totalMinutes < dl) continue;

    if (arc.id === 'clinic_vote') {
      rt.stage = 'missed_compromise';
      rt.outcome = 'missed_compromise';
      pushToast(state, 'story', 'Deadline Passed: Clinic Vote', 'The council enacted strained partial clinic hours without you.');
    } else if (arc.id === 'boathouse_ledger') {
      rt.stage = 'missed_lost';
      rt.outcome = 'missed_lost';
      pushToast(state, 'story', 'Deadline Passed: Ledger', 'High creek water ruined the boathouse trail before anyone acted.');
    } else if (arc.id === 'two_families') {
      rt.stage = 'missed_frozen';
      rt.outcome = 'missed_frozen';
      pushToast(state, 'story', 'Deadline Passed: Harvest Feud', 'The season turned with Rohan and Sam still not speaking.');
    } else if (arc.id === 'officers_dilemma') {
      const hale = state.npcs.officer_hale;
      if (hale && hale.playerRelation.trust >= 62 && state.player.finesOwed === 0) {
        rt.stage = 'trusted_ally';
        rt.outcome = 'trusted_ally';
      } else if (state.player.finesOwed > 50 || (hale && hale.playerRelation.grudge >= 35)) {
        rt.stage = 'strained_law';
        rt.outcome = 'strained_law';
      } else {
        rt.stage = 'missed_neutral';
        rt.outcome = 'missed_neutral';
      }
      pushToast(state, 'story', 'Precinct Stance Decided', `Sergeant Hale finalized the precinct's posture (${rt.outcome.replace('_', ' ')}).`);
    }

    rt.resolved = true;
    rt.resolvedAtMin = state.clock.totalMinutes;
    triggered.push(arc.id);
  }

  if (triggered.length > 0) {
    evaluateStoryEnding(data, state);
  }
  return triggered;
}

export function evaluateStoryEnding(data: GameDataBundle, state: WorldState): StoryEndingDef | null {
  if (state.story.ended && state.story.endingId) {
    return data.story.endings.find((e) => e.id === state.story.endingId) ?? null;
  }

  const allResolved = data.story.arcs.every((a) => state.story.arcs[a.id]?.resolved);
  if (!allResolved) return null;

  const rep = computeTownReputation(state);
  let endingId = 'quiet_homestead';

  if (rep <= 30 || state.player.finesOwed >= 180) {
    endingId = 'persona_non_grata';
  } else if (state.story.flags.ledger_exposed && state.story.arcs.officers_dilemma?.outcome !== 'strained_law') {
    endingId = 'truth_above_all';
  } else if (state.story.flags.clinic_backed && state.story.flags.families_reconciled && rep >= 58) {
    endingId = 'heart_of_alderbrook';
  } else if (state.story.flags.plaza_backed || state.story.flags.ledger_suppressed || state.player.cash >= 550) {
    endingId = 'self_made_tycoon';
  }

  state.story.ended = true;
  state.story.endingId = endingId;
  const def = data.story.endings.find((e) => e.id === endingId) ?? null;
  if (def) {
    pushToast(state, 'story', `Chapter Complete: ${def.title}`, 'Open World Dossier to view your ending summary—you can keep playing freely.');
  }
  return def;
}

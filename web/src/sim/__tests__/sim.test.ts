import { describe, it, expect } from 'vitest';
import world from '../../../public/data/world-data.json';
import npcs from '../../../public/data/npcs-seed.json';
import story from '../../../public/data/story-seed.json';
import dialogue from '../../../public/data/dialogue-templates.json';
import items from '../../../public/data/items-vehicles.json';
import type { GameDataBundle } from '../types';
import { SimulationEngine } from '../engine';
import { recordIncident, triggerPlayerClinicRecovery, settlePoliceFine } from '../incidents';
import { propagateGossipPair, runSocialGossipTick } from '../gossip';
import { buildDialogueView } from '../dialogue';
import { previewSleepDeadlines, sleepPlayer, buyItem, startJob, advanceActiveJob, buyHomeUpgrade, purchaseOrPaintVehicle } from '../playerLife';
import { serializeWorld, parseSaveJson, hydrateWorldFromSnapshot } from '../persistence';
import { createInitialWorldState } from '../worldState';

const DATA = { world, npcs, story, dialogue, items } as unknown as GameDataBundle;

describe('Alderbrook Living-World Simulation Core', () => {
  it('initializes all 24 handcrafted citizens with schedules and ties', () => {
    const engine = new SimulationEngine(DATA);
    expect(Object.keys(engine.state.npcs).length).toBe(24);
    expect(engine.state.npcs.maya.ties.rohan.relation).toBe('friend');
    expect(engine.state.npcs.rohan.ties.sam.affinity).toBeLessThan(0);
  });

  it('produces personality-differentiated reactions to being punched', () => {
    const engine = new SimulationEngine(DATA);
    // Victor is bold (0.86) + vindictive (0.90) -> retaliates
    const rVictor = recordIncident(DATA, engine.state, {
      type: 'punch',
      actorId: 'player',
      targetId: 'victor',
      locationId: 'offices',
      severity: 55,
      witnessIds: [],
    });
    expect(rVictor.reactions[0].reaction).toBe('retaliate');
    expect(engine.state.npcs.victor.playerRelation.grudge).toBeGreaterThan(40);

    // Hannah is shy/low-boldness (0.24) -> flees
    const rHannah = recordIncident(DATA, engine.state, {
      type: 'punch',
      actorId: 'player',
      targetId: 'hannah',
      locationId: 'campus',
      severity: 55,
      witnessIds: [],
    });
    expect(rHannah.reactions[0].reaction).toBe('flee');
    expect(engine.state.npcs.hannah.playerRelation.fear).toBeGreaterThan(50);

    // Arthur is forgiving (0.92) -> accepts apology after minor incident
    recordIncident(DATA, engine.state, {
      type: 'insult',
      actorId: 'player',
      targetId: 'arthur',
      locationId: 'park',
      severity: 35,
      witnessIds: [],
    });
    const rApol = recordIncident(DATA, engine.state, {
      type: 'apology',
      actorId: 'player',
      targetId: 'arthur',
      locationId: 'park',
      severity: 35,
      witnessIds: [],
    });
    expect(rApol.reactions[0].reaction).toBe('forgive');
    expect(engine.state.npcs.arthur.memories.every((m) => m.resolved || m.type === 'apology')).toBe(true);
  });

  it('propagates gossip with credibility decay and prevents infinite loops', () => {
    const engine = new SimulationEngine(DATA);
    const { incident } = recordIncident(DATA, engine.state, {
      type: 'punch',
      actorId: 'player',
      targetId: 'maya',
      locationId: 'clinic_district',
      severity: 65,
      witnessIds: ['rohan'], // Rohan witnessed Maya getting punched
    });

    // Rohan (high sociability) tells Priya (his sister)
    const g1 = propagateGossipPair(DATA, engine.state, 'rohan', 'priya');
    expect(g1).not.toBeNull();
    expect(g1!.incidentId).toBe(incident.id);
    expect(g1!.credibility).toBeLessThan(0.92);
    expect(engine.state.npcs.priya.playerRelation.affinity).toBeLessThan(
      createInitialWorldState(DATA).npcs.priya.playerRelation.affinity
    );

    // Re-running immediately should NOT duplicate gossip
    const dup = propagateGossipPair(DATA, engine.state, 'rohan', 'priya');
    expect(dup).toBeNull();

    // Dialogue with Priya now references the gossip and names Rohan Patel!
    const dlg = buildDialogueView(DATA, engine.state, 'priya');
    expect(dlg?.memoryHighlight).toContain('Rohan Patel');
  });

  it('triggers police witness citations and non-lethal fine/holding-cell resolution', () => {
    const engine = new SimulationEngine(DATA);
    recordIncident(DATA, engine.state, {
      type: 'punch',
      actorId: 'player',
      targetId: 'maya',
      locationId: 'police_block',
      severity: 60,
      witnessIds: ['officer_hale'],
    });
    expect(engine.state.player.finesOwed).toBeGreaterThan(0);
    engine.state.player.cash = 10; // Can't cover full fine -> 4h holding cell time skip
    const res = settlePoliceFine(DATA, engine.state);
    expect(res.jailed).toBe(true);
    expect(engine.state.player.finesOwed).toBe(0);
  });

  it('handles non-lethal clinic recovery when health hits 0', () => {
    const engine = new SimulationEngine(DATA);
    engine.state.player.cash = 100;
    engine.state.player.vitals.health = 0;
    const fee = triggerPlayerClinicRecovery(DATA, engine.state);
    expect(fee).toBe(45);
    expect(engine.state.player.vitals.health).toBeGreaterThan(50);
    expect(engine.state.player.location.anchorId).toBe('clinic_entrance');
  });

  it('warns before sleeping past a soft story deadline and resolves autonomously once', () => {
    const engine = new SimulationEngine(DATA);
    // Move clock to Day 4, 15:00 (3 hours before Clinic Funding Vote deadline)
    engine.state.clock.day = 4;
    engine.state.clock.hour = 15;
    engine.state.clock.minute = 0;
    engine.state.clock.totalMinutes = 3 * 1440 + 15 * 60;

    const warnings = previewSleepDeadlines(DATA, engine.state, 6);
    expect(warnings.some((w) => w.includes('Clinic Funding Vote'))).toBe(true);

    const { crossedDeadlines } = sleepPlayer(DATA, engine.state, 6);
    expect(crossedDeadlines).toContain('clinic_vote');
    expect(engine.state.story.arcs.clinic_vote.resolved).toBe(true);
    expect(engine.state.story.arcs.clinic_vote.outcome).toBe('missed_compromise');

    // Sleeping again should never re-trigger clinic_vote
    const second = sleepPlayer(DATA, engine.state, 4);
    expect(second.crossedDeadlines).not.toContain('clinic_vote');
  });

  it('supports interactive jobs, shopping, home upgrades, and vehicle customization', () => {
    const engine = new SimulationEngine(DATA);
    const startCash = engine.state.player.cash;
    expect(buyItem(DATA, engine.state, 'flower_bouquet').ok).toBe(true);
    expect(engine.state.player.inventory.flower_bouquet).toBe(1);

    expect(startJob(DATA, engine.state, 'job_market')).toBe(true);
    expect(advanceActiveJob(DATA, engine.state).completed).toBe(false); // pickup -> deliver
    const jobRes = advanceActiveJob(DATA, engine.state);
    expect(jobRes.completed).toBe(true);
    expect(engine.state.player.cash).toBeGreaterThan(startCash - 22);

    engine.state.player.cash = 300;
    expect(buyHomeUpgrade(DATA, engine.state, 'upgrade_bed').ok).toBe(true);
    expect(purchaseOrPaintVehicle(DATA, engine.state, 'veh_player_sedan', { paintHex: '#7f332c', tune: true }).ok).toBe(true);
    expect(engine.state.vehicles.find((v) => v.id === 'veh_player_sedan')?.tuned).toBe(true);
  });

  it('survives 48 in-game hours of autonomous world simulation and evolving NPC ties', () => {
    const engine = new SimulationEngine(DATA);
    const startMayaPos = { ...engine.state.npcs.maya.pos };
    for (let i = 0; i < 288; i += 1) {
      // Simulate in 10-minute bursts cleanly
      engine.state.clock.totalMinutes += 10;
      const whole = Math.floor(engine.state.clock.totalMinutes);
      engine.state.clock.day = Math.floor(whole / 1440) + 1;
      engine.state.clock.hour = Math.floor((whole % 1440) / 60);
      engine.state.clock.minute = 0;
      runSocialGossipTick(DATA, engine.state);
      engine.tick(0.2);
    }
    expect(engine.state.clock.day).toBeGreaterThanOrEqual(3);
    expect(engine.state.npcs.maya.pos.x).not.toBeNaN();
    expect(engine.state.npcs.maya.pos.z).not.toBeNaN();
    expect(
      engine.state.npcs.maya.pos.x !== startMayaPos.x || engine.state.npcs.maya.pos.z !== startMayaPos.z
    ).toBe(true);
  });

  it('round-trips persistent saves cleanly and rejects corrupted JSON safely', () => {
    const engine = new SimulationEngine(DATA);
    engine.state.player.cash = 432;
    engine.state.player.location.buildingId = 'alder_diner';
    engine.state.player.location.anchorId = 'diner_counter';
    recordIncident(DATA, engine.state, {
      type: 'gift',
      actorId: 'player',
      targetId: 'maya',
      locationId: 'clinic_district',
      severity: 35,
      context: 'Cedar Park Bouquet',
    });

    const json = JSON.stringify(serializeWorld(engine.state, 'slot_1'));
    const parsed = parseSaveJson(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const fresh = new SimulationEngine(DATA);
    hydrateWorldFromSnapshot(fresh.state, parsed.data);
    expect(fresh.state.player.cash).toBe(432);
    expect(fresh.state.player.location.buildingId).toBe('alder_diner');
    expect(fresh.state.npcs.maya.memories.length).toBeGreaterThan(0);

    expect(parseSaveJson('{bad json').ok).toBe(false);
    expect(parseSaveJson(JSON.stringify({ schemaVersion: '0.1.0' })).ok).toBe(false);
  });

  it('branches to Truth Above All ending when ledger is exposed and arcs resolve', () => {
    const engine = new SimulationEngine(DATA);
    engine.state.story.flags.boathouse_ledger_found = true;
    engine.chooseDialogue('claire', { id: 'expose', label: 'Expose', kind: 'story', storyAction: 'expose_ledger' });
    engine.chooseDialogue('dr_meera', { id: 'clinic', label: 'Clinic', kind: 'story', storyAction: 'back_clinic' });
    engine.state.story.flags.spoke_sam = true;
    engine.chooseDialogue('rohan', { id: 'rec', label: 'Reconcile', kind: 'story', storyAction: 'reconcile_families' });
    // Advance past Day 7 officers_dilemma deadline
    engine.state.clock.day = 7;
    engine.state.clock.hour = 19;
    engine.state.clock.totalMinutes = 6 * 1440 + 19 * 60;
    engine.state.lastOffscreenTickMin = 0;
    engine.tick(0.05);
    expect(engine.state.story.ended).toBe(true);
    expect(engine.state.story.endingId).toBe('truth_above_all');
  });

  it('triggers proactive confrontation for bold grudging NPCs and resolves via restitution', () => {
    const engine = new SimulationEngine(DATA);
    // Victor is bold (0.86) and vindictive (0.90)
    recordIncident(DATA, engine.state, {
      type: 'punch',
      actorId: 'player',
      targetId: 'victor',
      locationId: 'offices',
      severity: 65,
      witnessIds: [],
    });
    engine.state.player.location.buildingId = null;
    engine.state.player.inVehicleId = null;
    engine.state.player.location.localPos = { x: engine.state.npcs.victor.pos.x + 2, y: 0, z: engine.state.npcs.victor.pos.z };
    engine.state.player.cash = 100;

    engine.tick(0.05);
    expect(engine.state.pendingConfrontationNpcId).toBe('victor');

    const dlg = engine.getDialogue('victor');
    const restChoice = dlg?.choices.find((c) => c.kind === 'restitution');
    expect(restChoice).toBeDefined();
    engine.chooseDialogue('victor', restChoice!);
    expect(engine.state.player.cash).toBe(65);
    expect(engine.state.npcs.victor.memories.every((m) => m.resolved)).toBe(true);
  });

  it('generates autonomous NPC-to-NPC events and resolves random world events', () => {
    const engine = new SimulationEngine(DATA);
    // Force random world event
    engine.state.nextEventAtMin = 0;
    engine.state.lastOffscreenTickMin = 0;
    engine.tick(0.05);
    expect(engine.state.activeWorldEvent).not.toBeNull();
    const firstChoice = engine.state.activeWorldEvent!.choices[0].id;
    const reply = engine.resolveWorldEvent(firstChoice);
    expect(reply.length).toBeGreaterThan(5);
    expect(engine.state.activeWorldEvent).toBeNull();
    expect((engine.state.worldLog ?? []).length).toBeGreaterThan(0);
  });
});

import type { DialogueChoice, DialogueView, GameDataBundle, ReactionResult, WorldState } from './types';
import { clamp, createRng, dist2D, pick } from './rng';
import {
  advanceClock,
  advanceWeather,
  createInitialWorldState,
  findDistrictAt,
  pushToast,
} from './worldState';
import { recordIncident, settlePoliceFine } from './incidents';
import { runSocialGossipTick } from './gossip';
import { stepNpcRoutines } from './routines';
import { buildDialogueView } from './dialogue';
import { applyStoryAction, checkStoryDeadlines } from './story';
import { grantSkillXp, startJob, stepPlayerVitals } from './playerLife';
import {
  appendWorldLog,
  checkProactiveConfrontation,
  maybeSpawnWorldEvent,
  resolveWorldEventChoice,
  triggerAutonomousNpcEvent,
} from './worldEvents';

export class SimulationEngine {
  readonly data: GameDataBundle;
  state: WorldState;
  private rng: () => number;

  constructor(data: GameDataBundle, initialState?: WorldState) {
    this.data = data;
    this.state = initialState ?? createInitialWorldState(data);
    this.rng = createRng(this.state.seed);
  }

  tick(deltaRealSec: number, opts?: { sprinting?: boolean; swimming?: boolean }): void {
    const dt = clamp(deltaRealSec, 0, 0.25);
    // 1 real second ≈ 1 in-game minute (times user speed setting)
    const deltaGameMin = dt * 1.0 * this.state.settings.timeScale;

    advanceClock(this.state, deltaGameMin);
    advanceWeather(this.state, deltaGameMin, this.rng);
    stepNpcRoutines(this.data, this.state, dt, deltaGameMin);
    stepPlayerVitals(this.data, this.state, deltaGameMin, Boolean(opts?.sprinting), Boolean(opts?.swimming));
    checkProactiveConfrontation(this.data, this.state);

    // Check hidden location discovery
    if (!this.state.player.location.buildingId) {
      const px = this.state.player.location.localPos.x;
      const pz = this.state.player.location.localPos.z;
      this.state.player.location.districtId = findDistrictAt(this.data, px, pz);
      for (const h of this.data.world.hiddenLocations) {
        if (!this.state.discoveries.locations.includes(h.id) && dist2D(px, pz, h.pos.x, h.pos.z) <= h.radius) {
          this.state.discoveries.locations.push(h.id);
          this.state.player.cash += h.rewardCash;
          pushToast(this.state, 'discovery', `Discovered: ${h.name} (+$${h.rewardCash})`, h.description);
          appendWorldLog(this.state, 'story', `Discovered hidden landmark: ${h.name}.`);
          if (h.storyClue) {
            this.state.story.flags[h.storyClue] = true;
            pushToast(stateSafe(this.state), 'story', 'Story Clue Found!', 'Bring the Boathouse Ledger to Claire, Hale, or Victor.');
          }
        }
      }
    }

    // Periodic off-screen gossip & autonomous NPC-to-NPC social tick
    if (this.state.clock.totalMinutes - this.state.lastOffscreenTickMin >= 5) {
      this.state.lastOffscreenTickMin = this.state.clock.totalMinutes;
      runSocialGossipTick(this.data, this.state);
      checkStoryDeadlines(this.data, this.state);
      maybeSpawnWorldEvent(this.state, this.rng);
      if (this.rng() < 0.14) {
        triggerAutonomousNpcEvent(this.data, this.state, this.rng);
      }
    }
  }

  resolveWorldEvent(choiceId: string): string {
    return resolveWorldEventChoice(this.data, this.state, choiceId);
  }

  getDialogue(npcId: string): DialogueView | null {
    return buildDialogueView(this.data, this.state, npcId);
  }

  chooseDialogue(npcId: string, choice: DialogueChoice): { response: string; reaction?: ReactionResult } {
    const seed = this.data.npcs.npcs.find((n) => n.id === npcId);
    const npc = this.state.npcs[npcId];
    if (!seed || !npc) return { response: '...' };

    if (choice.kind === 'chat') {
      npc.playerRelation.affinity = clamp(npc.playerRelation.affinity + 4 + seed.personality.friendliness * 3, -100, 100);
      npc.playerRelation.trust = clamp(npc.playerRelation.trust + 3, 0, 100);
      npc.playerRelation.interactionCount += 1;
      npc.playerRelation.lastInteractionMin = this.state.clock.totalMinutes;
      grantSkillXp(this.state, 'charisma', 6);
      // Reveal NPC secret once trusted!
      if (npc.playerRelation.trust >= 68 && !this.state.discoveries.knownSecrets.includes(seed.id)) {
        this.state.discoveries.knownSecrets.push(seed.id);
        pushToast(this.state, 'discovery', `Secret Learned: ${seed.name}`, seed.secret);
        return { response: `Between us... ${seed.secret}` };
      }
      return { response: `Always nice having a real conversation. ${seed.goals[0]} keeps me busy lately.` };
    }

    if (choice.kind === 'rumor') {
      const rumor = pick(this.data.dialogue.rumorLines, this.rng);
      if (!this.state.discoveries.knownRumors.includes(rumor)) {
        this.state.discoveries.knownRumors.push(rumor);
        pushToast(this.state, 'gossip', `Rumor from ${seed.name}`, rumor);
      }
      return { response: rumor };
    }

    if (choice.kind === 'apologize') {
      const { reactions } = recordIncident(this.data, this.state, {
        type: 'apology',
        actorId: 'player',
        targetId: npcId,
        locationId: npc.districtId,
        severity: 35,
      });
      const r = reactions[0];
      const msg = r?.reaction === 'forgive'
        ? this.data.dialogue.memoryLines.apology_accepted
        : this.data.dialogue.memoryLines.apology_rejected;
      return { response: msg, reaction: r };
    }

    if (choice.kind === 'restitution') {
      const cost = 35;
      if (this.state.player.cash < cost) {
        return { response: 'You don\'t have enough cash for that right now.' };
      }
      this.state.player.cash -= cost;
      npc.cash += cost;
      npc.playerRelation.grudge = clamp(npc.playerRelation.grudge - 45, 0, 100);
      npc.playerRelation.affinity = clamp(npc.playerRelation.affinity + 18, -100, 100);
      npc.playerRelation.trust = clamp(npc.playerRelation.trust + 12, 0, 100);
      npc.emotions.anger = clamp(npc.emotions.anger - 40, 0, 100);
      npc.actionState = 'idle';
      for (const m of npc.memories) {
        if (m.actorId === 'player' && !m.resolved) m.resolved = true;
      }
      appendWorldLog(this.state, 'social', `Paid $${cost} restitution to ${seed.name} to mend past conflict.`);
      pushToast(this.state, 'memory', `Amends made with ${seed.name}`, `-$${cost} restitution cleared past tension.`);
      return { response: `Fair enough. Stepping up like this says a lot—we're square.` };
    }

    if (choice.kind === 'gift' && choice.itemId) {
      const count = this.state.player.inventory[choice.itemId] ?? 0;
      const itemDef = this.data.items.items.find((i) => i.id === choice.itemId);
      if (count > 0 && itemDef) {
        this.state.player.inventory[choice.itemId] = count - 1;
        if (this.state.player.inventory[choice.itemId] === 0) delete this.state.player.inventory[choice.itemId];
        const isFav = seed.preferences.includes(choice.itemId);
        const sev = isFav ? itemDef.giftAffinity + 18 : itemDef.giftAffinity;
        const { reactions } = recordIncident(this.data, this.state, {
          type: 'gift',
          actorId: 'player',
          targetId: npcId,
          locationId: npc.districtId,
          severity: sev,
          context: itemDef.name,
        });
        grantSkillXp(this.state, 'charisma', 10);
        return {
          response: isFav
            ? `Wait—${itemDef.name}?! That's honestly my favorite. Thank you so much!`
            : `Oh, thank you for the ${itemDef.name}! That's very thoughtful.`,
          reaction: reactions[0],
        };
      }
    }

    if (choice.kind === 'insult') {
      const { reactions } = recordIncident(this.data, this.state, {
        type: 'insult',
        actorId: 'player',
        targetId: npcId,
        locationId: npc.districtId,
        severity: 42,
      });
      return { response: 'Wow. Remember that the next time you need anything in Alderbrook.', reaction: reactions[0] };
    }

    if (choice.kind === 'job' && choice.jobId) {
      startJob(this.data, this.state, choice.jobId);
      return { response: 'Great—head to the amber marker to get started. I\'ll pay as soon as it\'s done.' };
    }

    if (choice.kind === 'story' && choice.storyAction) {
      const text = applyStoryAction(this.data, this.state, npcId, choice.storyAction);
      return { response: text };
    }

    return { response: 'Take care out there.' };
  }

  payFines(): { paid: number; jailed: boolean } {
    return settlePoliceFine(this.data, this.state);
  }
}

function stateSafe(s: WorldState): WorldState {
  return s;
}

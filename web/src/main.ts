import './styles.css';
import type { GameDataBundle } from './sim/types';
import { SimulationEngine } from './sim/engine';
import {
  AUTO_SLOT,
  hydrateWorldFromSnapshot,
  loadFromLocalStorage,
  saveToLocalStorage,
} from './sim/persistence';
import { WorldEngine } from './world/worldEngine';
import { AudioEngine } from './audio/AudioEngine';
import { HudController } from './ui/HudController';

async function loadDataBundle(): Promise<GameDataBundle> {
  const fetchJson = async <T>(url: string): Promise<T> => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to load ${url}`);
    return res.json() as Promise<T>;
  };
  const [world, npcs, story, dialogue, items] = await Promise.all([
    fetchJson('./data/world-data.json'),
    fetchJson('./data/npcs-seed.json'),
    fetchJson('./data/story-seed.json'),
    fetchJson('./data/dialogue-templates.json'),
    fetchJson('./data/items-vehicles.json'),
  ]);
  return { world, npcs, story, dialogue, items } as GameDataBundle;
}

async function bootstrap(): Promise<void> {
  const root = document.getElementById('game-root')!;
  const canvasHost = document.createElement('div');
  canvasHost.className = 'canvas-host';
  root.appendChild(canvasHost);

  const data = await loadDataBundle();
  const sim = new SimulationEngine(data);
  const audio = new AudioEngine();

  let hud: HudController | null = null;
  const world = new WorldEngine(
    canvasHost,
    sim,
    () => (hud ? hud.sampleInput() : { moveX: 0, moveZ: 0, sprint: false, jump: false, lookDeltaX: 0, lookDeltaY: 0, gas: false, brake: false, steer: 0 }),
    {
      onThunder: () => audio.playThunder(),
      onFootstep: (s) => audio.playFootstep(s),
      onImpact: (st) => audio.playImpact(st),
      onDoor: () => audio.playDoor(),
      onHorn: () => audio.playHorn(),
      onEngineRpm: (r) => audio.updateEngine(r),
    },
    () => {
      if (hud) hud.updateHud();
      audio.updateAmbience(sim.state.weather.targetKind, sim.state.weather.intensity, Boolean(sim.state.player.location.buildingId));
    }
  );

  hud = new HudController(root, sim, world, audio);

  // Expose safe bridge hook for Flutter shell & debugging
  const w = window as unknown as {
    __alderbrook?: {
      saveNow: () => string;
      getSummary: () => object;
      setWeather: (k: 'clear' | 'cloudy' | 'fog' | 'rain' | 'storm') => void;
    };
  };
  w.__alderbrook = {
    saveNow: () => saveToLocalStorage(sim.state, AUTO_SLOT).json,
    getSummary: () => ({
      day: sim.state.clock.day,
      hour: sim.state.clock.hour,
      cash: sim.state.player.cash,
      district: sim.state.player.location.districtId,
      npcCount: Object.keys(sim.state.npcs).length,
      incidents: sim.state.incidents.length,
      gossip: sim.state.gossipLog.length,
    }),
    setWeather: (k) => world.setWeather(k),
  };

  // Auto-save periodically every 30 seconds
  window.setInterval(() => {
    const res = saveToLocalStorage(sim.state, AUTO_SLOT);
    const bridge = (window as unknown as { AlderbrookBridge?: { postMessage: (s: string) => void } }).AlderbrookBridge;
    if (bridge) bridge.postMessage(JSON.stringify({ type: 'save_backup', slotId: AUTO_SLOT, json: res.json }));
  }, 30000);

  // Landing splash over the LIVE breathing 3D world!
  const savedCheck = loadFromLocalStorage(AUTO_SLOT);
  const splash = document.createElement('div');
  splash.className = 'title-screen';
  splash.innerHTML = `
    <div class="title-badge">Living Open-World 3D · Simulation v1.0</div>
    <h1>Alderbrook</h1>
    <p>Every resident has a personality, a daily routine, friends, grudges, and a memory. How you live writes the story of the valley.</p>
    <div class="title-actions">
      ${savedCheck.ok ? '<button class="btn primary" id="btn-continue">Continue World</button>' : ''}
      <button class="btn ${savedCheck.ok ? '' : 'primary'}" id="btn-new">Enter Alderbrook</button>
    </div>
  `;
  root.appendChild(splash);

  splash.querySelector('#btn-continue')?.addEventListener('click', () => {
    audio.unlock();
    if (savedCheck.ok) {
      hydrateWorldFromSnapshot(sim.state, savedCheck.data);
      world.playerChar.applyLook(sim.state.player.appearance);
    }
    splash.remove();
  });
  splash.querySelector('#btn-new')!.addEventListener('click', () => {
    audio.unlock();
    splash.remove();
  });

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

void bootstrap();

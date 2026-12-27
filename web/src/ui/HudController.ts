import type { SimulationEngine } from '../sim/engine';
import type { WorldEngine, InputState } from '../world/worldEngine';
import type { AudioEngine } from '../audio/AudioEngine';
import { computeTownReputation, dominantMood, formatClock, getRelationTier } from '../sim/worldState';
import {
  buyHomeUpgrade,
  buyItem,
  customizeAppearance,
  previewSleepDeadlines,
  purchaseOrPaintVehicle,
  sleepPlayer,
  useItem,
} from '../sim/playerLife';
import {
  hydrateWorldFromSnapshot,
  loadFromLocalStorage,
  parseSaveJson,
  saveToLocalStorage,
  serializeWorld,
} from '../sim/persistence';
import type { GraphicsPreset, WeatherKind } from '../sim/types';

function haptic(kind: 'light' | 'medium' = 'light'): void {
  const bridge = (window as unknown as { AlderbrookBridge?: { postMessage: (s: string) => void } }).AlderbrookBridge;
  if (bridge) bridge.postMessage(JSON.stringify({ type: 'haptic', kind }));
}

function backupSaveToFlutter(slotId: string, json: string): void {
  const bridge = (window as unknown as { AlderbrookBridge?: { postMessage: (s: string) => void } }).AlderbrookBridge;
  if (bridge) bridge.postMessage(JSON.stringify({ type: 'save_backup', slotId, json }));
}

export class HudController {
  private root: HTMLElement;
  private sim: SimulationEngine;
  private world: WorldEngine;
  private audio: AudioEngine;
  private modalLayer: HTMLDivElement;
  private minimapCtx: CanvasRenderingContext2D;
  private clockEl: HTMLSpanElement;
  private districtEl: HTMLSpanElement;
  private cashEl: HTMLSpanElement;
  private fineEl: HTMLSpanElement;
  private bars: Record<string, HTMLDivElement> = {};
  private toastLayer: HTMLDivElement;
  private interactBtn: HTMLButtonElement;
  private jobBanner: HTMLDivElement;
  private walkRow: HTMLDivElement;
  private driveBar: HTMLDivElement;
  private driveSteer: HTMLDivElement;
  private joystickZone: HTMLDivElement;
  private touchControls: HTMLDivElement;
  private modalOpen = false;
  private lastToastKey = '';
  private lastInteractLabel = '';

  input: InputState = {
    moveX: 0,
    moveZ: 0,
    sprint: false,
    jump: false,
    lookDeltaX: 0,
    lookDeltaY: 0,
    gas: false,
    brake: false,
    steer: 0,
  };
  private keys = new Set<string>();
  private pointerLookId: number | null = null;
  private pointerLookLast = { x: 0, y: 0 };
  private joyId: number | null = null;
  private joyOrigin = { x: 0, y: 0 };

  constructor(root: HTMLElement, sim: SimulationEngine, world: WorldEngine, audio: AudioEngine) {
    this.root = root;
    this.sim = sim;
    this.world = world;
    this.audio = audio;

    // Look drag surface (right side of screen)
    const look = document.createElement('div');
    look.className = 'look-surface';
    root.appendChild(look);

    const hud = document.createElement('div');
    hud.className = 'hud';
    hud.innerHTML = `
      <div class="hud-top">
        <div class="hud-vitals">
          <div class="hud-cash-row">
            <span class="cash-val" id="hud-cash">$120</span>
            <span class="fine-val" id="hud-fine"></span>
          </div>
          <div class="vital-bar-row"><span>♥</span><div class="bar-track"><div class="bar-fill" id="bar-health" style="background:#e45c5c;width:100%"></div></div></div>
          <div class="vital-bar-row"><span>⚡</span><div class="bar-track"><div class="bar-fill" id="bar-stamina" style="background:#f0b85f;width:100%"></div></div></div>
          <div class="vital-bar-row"><span>🍽</span><div class="bar-track"><div class="bar-fill" id="bar-hunger" style="background:#61c992;width:88%"></div></div></div>
          <div class="vital-bar-row"><span>💧</span><div class="bar-track"><div class="bar-fill" id="bar-thirst" style="background:#68b8d6;width:86%"></div></div></div>
          <div class="vital-bar-row"><span>🌙</span><div class="bar-track"><div class="bar-fill" id="bar-energy" style="background:#b794f4;width:92%"></div></div></div>
        </div>
        <div class="hud-center-pill">
          <span id="hud-clock">Day 1 · 8:15 AM</span>
          <span>•</span>
          <span id="hud-district">Maple Terrace</span>
        </div>
        <div class="hud-right">
          <div class="hud-quick-btns">
            <button class="icon-btn" id="btn-bag" title="Inventory & Items">🎒</button>
            <button class="icon-btn" id="btn-dossier" title="World Dossier">📓</button>
            <button class="icon-btn" id="btn-cam" title="Toggle 1st / 3rd Person">🎥</button>
            <button class="icon-btn" id="btn-pause" title="Pause & Settings">☰</button>
          </div>
          <div class="minimap-wrap"><canvas id="minimap" width="108" height="108"></canvas></div>
        </div>
      </div>
      <div class="job-banner" id="job-banner"></div>
      <div class="toasts" id="toasts"></div>
      <div class="touch-controls" id="touch-controls">
        <div class="joystick-zone" id="joystick-zone"><div class="joystick-knob" id="joystick-knob"></div></div>
        <div class="drive-steer" id="drive-steer">
          <button class="act-btn" id="btn-steer-l">◀</button>
          <button class="act-btn" id="btn-steer-r">▶</button>
        </div>
        <div class="actions-zone">
          <button class="interact-btn" id="btn-interact">Interact</button>
          <div class="action-row" id="walk-row">
            <button class="act-btn" id="btn-strike">Push</button>
            <button class="act-btn" id="btn-jump">Jump</button>
            <button class="act-btn" id="btn-sprint">Run</button>
          </div>
          <div class="driving-bar" id="drive-bar">
            <button class="act-btn" id="btn-horn">Horn</button>
            <button class="act-btn" id="btn-brake">Brake</button>
            <button class="act-btn active" id="btn-gas">Gas</button>
          </div>
        </div>
      </div>
      <div class="kbd-hint">WASD Move · Mouse Drag Look · E Interact · F Push/Strike · Shift Run · Space Jump · H Horn · Tab Dossier · Esc Menu</div>
    `;
    root.appendChild(hud);

    this.modalLayer = document.createElement('div');
    this.modalLayer.style.display = 'none';
    root.appendChild(this.modalLayer);

    this.clockEl = hud.querySelector('#hud-clock')!;
    this.districtEl = hud.querySelector('#hud-district')!;
    this.cashEl = hud.querySelector('#hud-cash')!;
    this.fineEl = hud.querySelector('#hud-fine')!;
    this.toastLayer = hud.querySelector('#toasts')!;
    this.interactBtn = hud.querySelector('#btn-interact')!;
    this.jobBanner = hud.querySelector('#job-banner')!;
    this.walkRow = hud.querySelector('#walk-row')!;
    this.driveBar = hud.querySelector('#drive-bar')!;
    this.driveSteer = hud.querySelector('#drive-steer')!;
    this.joystickZone = hud.querySelector('#joystick-zone')!;
    this.touchControls = hud.querySelector('#touch-controls')!;
    this.minimapCtx = (hud.querySelector('#minimap') as HTMLCanvasElement).getContext('2d')!;

    ['health', 'stamina', 'hunger', 'thirst', 'energy'].forEach((k) => {
      this.bars[k] = hud.querySelector(`#bar-${k}`)!;
    });

    this.bindInputs(look, hud);
    this.applyControlSettings();
  }

  private applyControlSettings(): void {
    const s = this.sim.state.settings;
    this.touchControls.classList.toggle('left-handed', s.leftHanded);
    this.touchControls.style.opacity = String(s.controlOpacity);
    this.joystickZone.style.transform = `scale(${s.controlScale})`;
    const az = this.touchControls.querySelector('.actions-zone') as HTMLElement | null;
    if (az) az.style.transform = `scale(${s.controlScale})`;
  }

  private bindInputs(look: HTMLElement, hud: HTMLElement): void {
    // Camera drag look
    look.addEventListener('pointerdown', (e) => {
      this.audio.unlock();
      if (this.modalOpen) return;
      this.pointerLookId = e.pointerId;
      this.pointerLookLast = { x: e.clientX, y: e.clientY };
    });
    window.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.pointerLookId && !this.modalOpen) {
        const dx = e.clientX - this.pointerLookLast.x;
        const dy = e.clientY - this.pointerLookLast.y;
        this.pointerLookLast = { x: e.clientX, y: e.clientY };
        this.input.lookDeltaX += dx * 0.0065;
        this.input.lookDeltaY += dy * 0.0045;
      }
      if (e.pointerId === this.joyId) {
        this.updateJoystick(e.clientX, e.clientY);
      }
    });
    window.addEventListener('pointerup', (e) => {
      if (e.pointerId === this.pointerLookId) this.pointerLookId = null;
      if (e.pointerId === this.joyId) {
        this.joyId = null;
        this.input.moveX = 0;
        this.input.moveZ = 0;
        const knob = this.joystickZone.querySelector('#joystick-knob') as HTMLDivElement;
        knob.style.transform = 'translate(0px,0px)';
      }
    });

    // Virtual Joystick
    this.joystickZone.addEventListener('pointerdown', (e) => {
      this.audio.unlock();
      e.preventDefault();
      this.joyId = e.pointerId;
      const r = this.joystickZone.getBoundingClientRect();
      this.joyOrigin = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      this.updateJoystick(e.clientX, e.clientY);
    });

    // Touch buttons
    const holdBtn = (sel: string, down: () => void, up: () => void) => {
      const el = hud.querySelector(sel) as HTMLButtonElement;
      el.addEventListener('pointerdown', (e) => { this.audio.unlock(); e.preventDefault(); down(); haptic('light'); });
      el.addEventListener('pointerup', up);
      el.addEventListener('pointerleave', up);
      el.addEventListener('pointercancel', up);
    };

    holdBtn('#btn-sprint', () => { this.input.sprint = true; }, () => { this.input.sprint = false; });
    holdBtn('#btn-jump', () => { this.input.jump = true; }, () => { this.input.jump = false; });
    holdBtn('#btn-gas', () => { this.input.gas = true; }, () => { this.input.gas = false; });
    holdBtn('#btn-brake', () => { this.input.brake = true; }, () => { this.input.brake = false; });
    holdBtn('#btn-steer-l', () => { this.input.steer = -1; }, () => { this.input.steer = 0; });
    holdBtn('#btn-steer-r', () => { this.input.steer = 1; }, () => { this.input.steer = 0; });

    hud.querySelector('#btn-strike')!.addEventListener('click', () => {
      this.audio.unlock();
      this.world.performStrike();
      haptic('medium');
    });
    hud.querySelector('#btn-horn')!.addEventListener('click', () => {
      this.audio.unlock();
      this.world.honkHorn();
      haptic('light');
    });
    this.interactBtn.addEventListener('click', () => {
      this.audio.unlock();
      this.triggerInteract();
      haptic('light');
    });

    hud.querySelector('#btn-bag')!.addEventListener('click', () => this.openInventoryModal());
    hud.querySelector('#btn-dossier')!.addEventListener('click', () => this.openDossierModal());
    hud.querySelector('#btn-cam')!.addEventListener('click', () => {
      this.sim.state.settings.firstPerson = !this.sim.state.settings.firstPerson;
    });
    hud.querySelector('#btn-pause')!.addEventListener('click', () => this.openPauseModal());

    // Desktop keyboard support
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      this.audio.unlock();
      const k = e.key.toLowerCase();
      this.keys.add(k);
      if (k === 'e' && !this.modalOpen) this.triggerInteract();
      if (k === 'f' && !this.modalOpen) this.world.performStrike();
      if (k === 'h' && !this.modalOpen) this.world.honkHorn();
      if (k === 'tab') { e.preventDefault(); this.modalOpen ? this.closeModal() : this.openDossierModal(); }
      if (k === 'escape') { this.modalOpen ? this.closeModal() : this.openPauseModal(); }
      if (k === 'v') this.sim.state.settings.firstPerson = !this.sim.state.settings.firstPerson;
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase());
    });
  }

  private updateJoystick(cx: number, cy: number): void {
    const maxR = 44;
    const dx = cx - this.joyOrigin.x;
    const dy = cy - this.joyOrigin.y;
    const d = Math.hypot(dx, dy);
    const clamped = Math.min(maxR, d);
    const nx = d > 0.001 ? dx / d : 0;
    const ny = d > 0.001 ? dy / d : 0;
    const knob = this.joystickZone.querySelector('#joystick-knob') as HTMLDivElement;
    knob.style.transform = `translate(${nx * clamped}px, ${ny * clamped}px)`;
    this.input.moveX = nx * (clamped / maxR);
    this.input.moveZ = -ny * (clamped / maxR);
  }

  sampleInput(): InputState {
    if (this.modalOpen) {
      return { moveX: 0, moveZ: 0, sprint: false, jump: false, lookDeltaX: 0, lookDeltaY: 0, gas: false, brake: false, steer: 0 };
    }
    let mx = this.input.moveX;
    let mz = this.input.moveZ;
    if (this.keys.has('w') || this.keys.has('arrowup')) mz = 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) mz = -1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) mx = -1;
    if (this.keys.has('d') || this.keys.has('arrowright')) mx = 1;

    const out: InputState = {
      moveX: mx,
      moveZ: mz,
      sprint: this.input.sprint || this.keys.has('shift'),
      jump: this.input.jump || this.keys.has(' '),
      lookDeltaX: this.input.lookDeltaX,
      lookDeltaY: this.input.lookDeltaY,
      gas: this.input.gas || this.keys.has('w') || this.keys.has('arrowup'),
      brake: this.input.brake || this.keys.has('s') || this.keys.has('arrowdown'),
      steer: this.input.steer || ((this.keys.has('d') || this.keys.has('arrowright') ? 1 : 0) - (this.keys.has('a') || this.keys.has('arrowleft') ? 1 : 0)),
    };
    this.input.lookDeltaX = 0;
    this.input.lookDeltaY = 0;
    return out;
  }

  updateHud(): void {
    const s = this.sim.state;
    const wIcon = s.weather.targetKind === 'storm' ? '⛈' : s.weather.targetKind === 'rain' ? '🌧' : s.weather.targetKind === 'fog' ? '🌫' : s.weather.targetKind === 'cloudy' ? '☁' : '☀';
    this.clockEl.textContent = `${wIcon} ${formatClock(s.clock)}`;
    const distName = this.sim.data.world.districts.find((d) => d.id === s.player.location.districtId)?.name ?? 'Alderbrook';
    const kmh = Math.round(Math.abs(this.world.vehicleSpeed) * 3.6);
    this.districtEl.textContent = s.player.inVehicleId
      ? `${distName} · ${kmh} km/h`
      : s.player.location.buildingId ? 'Indoors' : distName;
    this.cashEl.textContent = `$${Math.floor(s.player.cash)}`;
    this.fineEl.textContent = s.player.finesOwed > 0 ? `Fine $${s.player.finesOwed}` : '';

    (['health', 'stamina', 'hunger', 'thirst', 'energy'] as const).forEach((k) => {
      this.bars[k].style.width = `${Math.round(s.player.vitals[k])}%`;
    });

    // Proactive NPC confrontation triggers dialogue automatically
    if (s.pendingConfrontationNpcId && !this.modalOpen) {
      const cId = s.pendingConfrontationNpcId;
      s.pendingConfrontationNpcId = null;
      this.openDialogueModal(cId);
    }

    // Driving vs Walking controls toggle
    const driving = Boolean(s.player.inVehicleId);
    this.walkRow.style.display = driving ? 'none' : 'flex';
    this.joystickZone.style.display = driving ? 'none' : 'flex';
    this.driveBar.style.display = driving ? 'flex' : 'none';
    this.driveSteer.style.display = driving ? 'flex' : 'none';

    // Context interact button
    const inter = this.world.nearestInteraction;
    if (inter && !this.modalOpen) {
      this.interactBtn.style.display = 'inline-flex';
      if (inter.label !== this.lastInteractLabel) {
        this.interactBtn.textContent = `${inter.label} [E]`;
        this.lastInteractLabel = inter.label;
      }
    } else {
      this.interactBtn.style.display = 'none';
      this.lastInteractLabel = '';
    }

    // Active job or clickable random world event banner
    if (s.activeWorldEvent) {
      this.jobBanner.style.display = 'block';
      this.jobBanner.style.pointerEvents = 'auto';
      this.jobBanner.style.cursor = 'pointer';
      this.jobBanner.textContent = `✦ Event: ${s.activeWorldEvent.title} (Tap)`;
      this.jobBanner.onclick = () => this.openWorldEventModal();
    } else if (s.player.activeJob) {
      this.jobBanner.style.display = 'block';
      this.jobBanner.style.pointerEvents = 'none';
      this.jobBanner.textContent = `📦 ${s.player.activeJob.label}`;
      this.jobBanner.onclick = null;
    } else {
      this.jobBanner.style.display = 'none';
      this.jobBanner.onclick = null;
    }

    // Toast rendering
    const now = Date.now();
    const visibleToasts = s.toasts.filter((t) => now - t.createdAtMs < 6200).slice(-3);
    const key = visibleToasts.map((t) => t.id).join(',');
    if (key !== this.lastToastKey) {
      this.lastToastKey = key;
      this.toastLayer.innerHTML = visibleToasts
        .map((t) => `<div class="toast ${t.kind}"><strong>${t.title}</strong><span>${t.detail}</span></div>`)
        .join('');
    }

    this.drawMinimap();
  }

  private drawMinimap(): void {
    const ctx = this.minimapCtx;
    const w = 108;
    const half = w / 2;
    const scale = w / 460;
    const px = this.sim.state.player.location.localPos.x;
    const pz = this.sim.state.player.location.localPos.z;

    ctx.clearRect(0, 0, w, w);
    ctx.fillStyle = '#18242e';
    ctx.fillRect(0, 0, w, w);

    // Roads
    ctx.fillStyle = '#47535e';
    for (const r of this.sim.data.world.roads) {
      if (r.axis === 'x') {
        const y = half + r.pos * scale;
        ctx.fillRect(half + r.from * scale, y - 1.5, (r.to - r.from) * scale, 3);
      } else {
        const x = half + r.pos * scale;
        ctx.fillRect(x - 1.5, half + r.from * scale, 3, (r.to - r.from) * scale);
      }
    }

    // Water bodies
    ctx.fillStyle = '#2c7894';
    for (const wb of this.sim.data.world.waterBodies) {
      ctx.beginPath();
      ctx.ellipse(half + wb.x * scale, half + wb.z * scale, wb.rx * scale, wb.rz * scale, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Enterable buildings
    ctx.fillStyle = '#d8ccb8';
    for (const b of this.sim.data.world.buildings) {
      if (!b.enterable) continue;
      ctx.fillRect(half + b.x * scale - 2, half + b.z * scale - 2, 4, 4);
    }

    // Active NPCs
    for (const npc of Object.values(this.sim.state.npcs)) {
      if (npc.indoor) continue;
      ctx.fillStyle = npc.playerRelation.grudge >= 35 ? '#e45c5c' : '#70d6a3';
      ctx.fillRect(half + npc.pos.x * scale - 1.2, half + npc.pos.z * scale - 1.2, 2.4, 2.4);
    }

    // Job marker
    if (this.sim.state.player.activeJob) {
      const jt = this.sim.state.player.activeJob.targetPos;
      ctx.fillStyle = '#f4a261';
      ctx.beginPath();
      ctx.arc(half + jt.x * scale, half + jt.z * scale, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player dot
    ctx.fillStyle = '#f0b85f';
    ctx.beginPath();
    ctx.arc(half + px * scale, half + pz * scale, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  private triggerInteract(): void {
    const t = this.world.nearestInteraction;
    if (!t) return;
    if (t.kind === 'npc') this.openDialogueModal(t.id);
    else if (t.kind === 'door') this.world.enterBuilding(t.buildingId, t.interiorId);
    else if (t.kind === 'exit') this.world.exitBuilding();
    else if (t.kind === 'vehicle') this.world.enterOrExitVehicle(t.vehicleId);
    else if (t.kind === 'job_marker') this.world.completeJobMarker();
    else if (t.kind === 'bus') this.openBusModal(t.stopId);
    else if (t.kind === 'garage') this.openGarageModal();
    else if (t.kind === 'station') this.handleStation(t);
  }

  private handleStation(t: Extract<NonNullable<WorldEngine['nearestInteraction']>, { kind: 'station' }>): void {
    if (t.stationKind === 'sleep') this.openSleepModal();
    else if (t.stationKind === 'customize') this.openCustomizeModal();
    else if (t.stationKind === 'home_food') {
      this.sim.state.player.vitals.hunger = Math.min(100, this.sim.state.player.vitals.hunger + 38);
      this.sim.state.player.vitals.thirst = Math.min(100, this.sim.state.player.vitals.thirst + 45);
      this.openSimpleModal('Home Kitchen', 'You cooked a warm simple meal and drank fresh water. Hunger and thirst restored!');
    } else if (t.stationKind === 'shop' && t.shopId) this.openShopModal(t.shopId);
    else if (t.stationKind === 'clinic') this.openClinicModal();
    else if (t.stationKind === 'police_desk') this.openPoliceModal();
    else if (t.stationKind === 'job' && t.jobId) {
      this.sim.chooseDialogue('rohan', { id: 'j', label: 'job', kind: 'job', jobId: t.jobId });
    } else if (t.stationKind === 'notice_board' || t.stationKind === 'council_desk') {
      this.openDossierModal('story');
    }
  }

  private showModal(html: string): HTMLDivElement {
    this.modalOpen = true;
    this.modalLayer.style.display = 'flex';
    this.modalLayer.className = 'modal-backdrop';
    this.modalLayer.innerHTML = `<div class="modal-card">${html}</div>`;
    return this.modalLayer.querySelector('.modal-card')!;
  }

  closeModal(): void {
    this.modalOpen = false;
    this.modalLayer.style.display = 'none';
    this.modalLayer.innerHTML = '';
  }

  private openSimpleModal(title: string, body: string): void {
    const card = this.showModal(`
      <div class="modal-head"><h2>${title}</h2><button class="btn small" id="m-close">Close</button></div>
      <p style="font-size:14px;line-height:1.5;color:#dce4ec">${body}</p>
    `);
    card.querySelector('#m-close')!.addEventListener('click', () => this.closeModal());
  }

  private openDialogueModal(npcId: string, overrideReply?: string): void {
    const view = this.sim.getDialogue(npcId);
    if (!view) return;
    const card = this.showModal(`
      <div class="modal-head">
        <div>
          <h2>${view.npcName}</h2>
          <div class="modal-sub">${view.occupation} · ${view.tier} · Mood: ${view.mood}</div>
        </div>
        <button class="btn small" id="m-close">✕</button>
      </div>
      <div style="display:flex;gap:12px;font-size:11px;color:#b8c4d0;margin-bottom:10px">
        <span>Affinity: <b>${view.affinity}</b></span>
        <span>Trust: <b>${view.trust}</b></span>
        <span>Grudge: <b>${view.grudge}</b></span>
        <span>Fear: <b>${view.fear}</b></span>
      </div>
      <div class="dialogue-box">
        ${overrideReply ? `<p style="margin:0 0 8px">${overrideReply}</p>` : view.lines.map((l) => `<p style="margin:0 0 8px">${l}</p>`).join('')}
        ${view.memoryHighlight ? `<span class="memory-chip">💭 Remembers: ${view.memoryHighlight}</span>` : ''}
      </div>
      <div class="choice-list">
        ${view.choices.map((c, idx) => `
          <button class="choice-btn" data-idx="${idx}">
            <span>${c.label}</span>
            ${c.hint ? `<small>${c.hint}</small>` : ''}
          </button>
        `).join('')}
      </div>
    `);
    card.querySelector('#m-close')!.addEventListener('click', () => this.closeModal());
    card.querySelectorAll('.choice-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const c = view.choices[Number((btn as HTMLElement).dataset.idx)];
        if (c.kind === 'leave') {
          this.closeModal();
          return;
        }
        const res = this.sim.chooseDialogue(npcId, c);
        this.openDialogueModal(npcId, res.response);
      });
    });
  }

  private openInventoryModal(): void {
    const inv = this.sim.state.player.inventory;
    const entries = Object.entries(inv);
    const card = this.showModal(`
      <div class="modal-head"><h2>Inventory & Skills</h2><button class="btn small" id="m-close">Close</button></div>
      <div style="display:flex;gap:14px;flex-wrap:wrap;font-size:12px;margin-bottom:12px;color:#cbd5df">
        <span>Athletics Lv.${this.sim.state.player.skills.athletics}</span>
        <span>Charisma Lv.${this.sim.state.player.skills.charisma}</span>
        <span>Driving Lv.${this.sim.state.player.skills.driving}</span>
        <span>Workcraft Lv.${this.sim.state.player.skills.workcraft}</span>
      </div>
      <div class="grid-cards">
        ${entries.length === 0 ? '<p class="modal-sub">Bag is empty. Visit Harbor Market or Alder Diner.</p>' : entries.map(([id, qty]) => {
          const def = this.sim.data.items.items.find((i) => i.id === id);
          if (!def) return '';
          return `<div class="info-card"><h4>${def.name} ×${qty}</h4><p>${def.desc}</p><button class="btn small primary" data-use="${id}">Use</button></div>`;
        }).join('')}
      </div>
    `);
    card.querySelector('#m-close')!.addEventListener('click', () => this.closeModal());
    card.querySelectorAll('[data-use]').forEach((b) => {
      b.addEventListener('click', () => {
        useItem(this.sim.data, this.sim.state, (b as HTMLElement).dataset.use!);
        this.openInventoryModal();
      });
    });
  }

  private openShopModal(shopId: string): void {
    const shop = this.sim.data.items.shops.find((s) => s.id === shopId);
    if (!shop) return;
    const card = this.showModal(`
      <div class="modal-head"><div><h2>${shop.name}</h2><div class="modal-sub">Cash: $${Math.floor(this.sim.state.player.cash)}</div></div><button class="btn small" id="m-close">Close</button></div>
      <div class="grid-cards">
        ${shop.items.map((id) => {
          const it = this.sim.data.items.items.find((x) => x.id === id)!;
          return `<div class="info-card"><h4>${it.name} — $${it.price}</h4><p>${it.desc}</p><button class="btn small primary" data-buy="${id}">Buy</button></div>`;
        }).join('')}
      </div>
    `);
    card.querySelector('#m-close')!.addEventListener('click', () => this.closeModal());
    card.querySelectorAll('[data-buy]').forEach((b) => {
      b.addEventListener('click', () => {
        buyItem(this.sim.data, this.sim.state, (b as HTMLElement).dataset.buy!);
        this.openShopModal(shopId);
      });
    });
  }

  private openClinicModal(): void {
    const card = this.showModal(`
      <div class="modal-head"><h2>Alderbrook Clinic</h2><button class="btn small" id="m-close">Close</button></div>
      <p style="font-size:13px;color:#cbd5df">Dr. Meera can restore full health ($25) or sell first-aid kits.</p>
      <div class="choice-list">
        <button class="choice-btn" id="c-heal"><span>Receive Medical Checkup ($25)</span><small>Restores health & stamina</small></button>
        <button class="choice-btn" id="c-shop"><span>Browse Clinic Supplies</span></button>
      </div>
    `);
    card.querySelector('#m-close')!.addEventListener('click', () => this.closeModal());
    card.querySelector('#c-heal')!.addEventListener('click', () => {
      if (this.sim.state.player.cash >= 25) {
        this.sim.state.player.cash -= 25;
        this.sim.state.player.vitals.health = 100;
        this.sim.state.player.vitals.stamina = 100;
        this.closeModal();
      }
    });
    card.querySelector('#c-shop')!.addEventListener('click', () => this.openShopModal('shop_clinic'));
  }

  private openPoliceModal(): void {
    const owed = this.sim.state.player.finesOwed;
    const card = this.showModal(`
      <div class="modal-head"><h2>Civic Precinct Front Desk</h2><button class="btn small" id="m-close">Close</button></div>
      <p style="font-size:14px">${owed > 0 ? `You have <b>$${owed}</b> in unpaid citations.` : 'Your record is currently clean. Zero fines owed.'}</p>
      ${owed > 0 ? `<button class="btn primary" id="p-pay">Settle Fines ($${owed}) or Serve 4h</button>` : ''}
    `);
    card.querySelector('#m-close')!.addEventListener('click', () => this.closeModal());
    card.querySelector('#p-pay')?.addEventListener('click', () => {
      this.sim.payFines();
      this.closeModal();
    });
  }

  private openSleepModal(): void {
    const warnings = previewSleepDeadlines(this.sim.data, this.sim.state, 8);
    const upgrades = this.sim.data.items.homeUpgrades;
    const card = this.showModal(`
      <div class="modal-head"><h2>14 Maple — Rest & Upgrades</h2><button class="btn small" id="m-close">Close</button></div>
      ${warnings.length > 0 ? `<div class="info-card" style="border-color:#e45c5c;margin-bottom:10px"><h4>⚠ Upcoming Story Deadline</h4><p>${warnings.join('<br>')}</p></div>` : ''}
      <div class="title-actions" style="justify-content:flex-start;margin-bottom:16px">
        <button class="btn primary" data-sl="4">Nap 4h</button>
        <button class="btn primary" data-sl="8">Sleep 8h</button>
      </div>
      <h3 style="font-size:14px;margin:8px 0">Home Upgrades</h3>
      <div class="grid-cards">
        ${upgrades.map((u) => {
          const owned = this.sim.state.player.homeUpgrades.includes(u.id);
          return `<div class="info-card"><h4>${u.name} ${owned ? '✓' : `— $${u.price}`}</h4><p>${u.effect}</p>${owned ? '' : `<button class="btn small" data-up="${u.id}">Buy</button>`}</div>`;
        }).join('')}
      </div>
    `);
    card.querySelector('#m-close')!.addEventListener('click', () => this.closeModal());
    card.querySelectorAll('[data-sl]').forEach((b) => {
      b.addEventListener('click', () => {
        sleepPlayer(this.sim.data, this.sim.state, Number((b as HTMLElement).dataset.sl));
        this.closeModal();
      });
    });
    card.querySelectorAll('[data-up]').forEach((b) => {
      b.addEventListener('click', () => {
        buyHomeUpgrade(this.sim.data, this.sim.state, (b as HTMLElement).dataset.up!);
        this.openSleepModal();
      });
    });
  }

  private openBusModal(currentStopId: string): void {
    const card = this.showModal(`
      <div class="modal-head"><div><h2>Alder Transit Loop</h2><div class="modal-sub">Flat fare: $5</div></div><button class="btn small" id="m-close">Close</button></div>
      <div class="choice-list">
        ${this.sim.data.world.busStops.filter((s) => s.id !== currentStopId).map((s) => `
          <button class="choice-btn" data-stop="${s.id}"><span>Ride to ${s.name}</span><small>$5</small></button>
        `).join('')}
      </div>
    `);
    card.querySelector('#m-close')!.addEventListener('click', () => this.closeModal());
    card.querySelectorAll('[data-stop]').forEach((b) => {
      b.addEventListener('click', () => {
        this.world.fastTravelBus((b as HTMLElement).dataset.stop!);
        this.closeModal();
      });
    });
  }

  private openGarageModal(): void {
    const card = this.showModal(`
      <div class="modal-head"><div><h2>Harbor Auto Garage</h2><div class="modal-sub">Cash: $${Math.floor(this.sim.state.player.cash)}</div></div><button class="btn small" id="m-close">Close</button></div>
      <div class="grid-cards">
        ${this.sim.state.vehicles.map((v) => {
          const arch = this.sim.data.items.vehicles.find((a) => a.id === v.archetypeId)!;
          return `
            <div class="info-card">
              <h4>${arch.name} ${v.owned ? '✓ Owned' : `— $${arch.price}`}</h4>
              <p>Damage: ${Math.round(v.damage)}% · Tuned: ${v.tuned ? 'Yes' : 'No'}</p>
              ${!v.owned && v.id !== 'veh_cruiser' ? `<button class="btn small primary" data-buyveh="${v.id}">Buy</button>` : ''}
              ${v.owned ? `
                <div class="swatch-row">${this.sim.data.items.paintColors.map((c) => `<div class="swatch" style="background:${c.hex}" title="${c.name} ($35)" data-paint="${v.id}|${c.hex}"></div>`).join('')}</div>
                ${!v.tuned ? `<button class="btn small" data-tune="${v.id}">Tune Engine ($110)</button>` : ''}
              ` : ''}
            </div>`;
        }).join('')}
      </div>
    `);
    card.querySelector('#m-close')!.addEventListener('click', () => this.closeModal());
    card.querySelectorAll('[data-buyveh]').forEach((b) => b.addEventListener('click', () => {
      purchaseOrPaintVehicle(this.sim.data, this.sim.state, (b as HTMLElement).dataset.buyveh!, { buy: true });
      this.openGarageModal();
    }));
    card.querySelectorAll('[data-paint]').forEach((b) => b.addEventListener('click', () => {
      const [id, hex] = (b as HTMLElement).dataset.paint!.split('|');
      purchaseOrPaintVehicle(this.sim.data, this.sim.state, id, { paintHex: hex });
      this.openGarageModal();
    }));
    card.querySelectorAll('[data-tune]').forEach((b) => b.addEventListener('click', () => {
      purchaseOrPaintVehicle(this.sim.data, this.sim.state, (b as HTMLElement).dataset.tune!, { tune: true });
      this.openGarageModal();
    }));
  }

  private openWorldEventModal(): void {
    const ev = this.sim.state.activeWorldEvent;
    if (!ev) return;
    const card = this.showModal(`
      <div class="modal-head"><div><h2>${ev.title}</h2><div class="modal-sub">Living World Event</div></div><button class="btn small" id="m-close">Later</button></div>
      <div class="dialogue-box"><p style="margin:0">${ev.description}</p></div>
      <div class="choice-list">
        ${ev.choices.map((c) => `
          <button class="choice-btn" data-ev="${c.id}">
            <span>${c.label}</span>
            ${c.hint ? `<small>${c.hint}</small>` : ''}
          </button>
        `).join('')}
      </div>
    `);
    card.querySelector('#m-close')!.addEventListener('click', () => this.closeModal());
    card.querySelectorAll('[data-ev]').forEach((b) => {
      b.addEventListener('click', () => {
        const reply = this.sim.resolveWorldEvent((b as HTMLElement).dataset.ev!);
        this.openSimpleModal(ev.title, reply);
      });
    });
  }

  private openCustomizeModal(): void {
    const sw = this.sim.data.items.clothingSwatches;
    const ap = this.sim.state.player.appearance;
    const card = this.showModal(`
      <div class="modal-head"><h2>Character Style</h2><button class="btn small" id="m-close">Done</button></div>
      <div class="setting-row"><span>Name</span><input id="cust-name" value="${this.sim.state.player.name}" style="background:#1d2836;color:#fff;border:1px solid #445;padding:6px 10px;border-radius:8px" /></div>
      <div style="font-size:12px;margin-top:8px">Skin Tone</div>
      <div class="swatch-row">${sw.skinTones.map((c) => `<div class="swatch ${ap.skin === c ? 'selected' : ''}" style="background:${c}" data-k="skin" data-v="${c}"></div>`).join('')}</div>
      <div style="font-size:12px">Hair Color</div>
      <div class="swatch-row">${sw.hairColors.map((c) => `<div class="swatch ${ap.hair === c ? 'selected' : ''}" style="background:${c}" data-k="hair" data-v="${c}"></div>`).join('')}</div>
      <div style="font-size:12px">Jacket Color</div>
      <div class="swatch-row">${sw.jacketColors.map((c) => `<div class="swatch ${ap.jacket === c ? 'selected' : ''}" style="background:${c}" data-k="jacket" data-v="${c}"></div>`).join('')}</div>
      <div style="font-size:12px">Shirt Color</div>
      <div class="swatch-row">${sw.shirtColors.map((c) => `<div class="swatch ${ap.shirt === c ? 'selected' : ''}" style="background:${c}" data-k="shirt" data-v="${c}"></div>`).join('')}</div>
      <div style="font-size:12px">Pants Color</div>
      <div class="swatch-row">${sw.pantsColors.map((c) => `<div class="swatch ${ap.pants === c ? 'selected' : ''}" style="background:${c}" data-k="pants" data-v="${c}"></div>`).join('')}</div>
    `);
    card.querySelector('#m-close')!.addEventListener('click', () => {
      const nameVal = (card.querySelector('#cust-name') as HTMLInputElement).value;
      customizeAppearance(this.sim.state, {}, nameVal);
      this.closeModal();
    });
    card.querySelectorAll('.swatch').forEach((s) => s.addEventListener('click', () => {
      const k = (s as HTMLElement).dataset.k!;
      const v = (s as HTMLElement).dataset.v!;
      customizeAppearance(this.sim.state, { [k]: v });
      this.world.playerChar.applyLook({ [k]: v });
      this.openCustomizeModal();
    }));
  }

  private openDossierModal(tab: 'people' | 'story' | 'gossip' | 'log' | 'places' = 'people'): void {
    const s = this.sim.state;
    const inspector = s.settings.inspectorEnabled;
    const rep = computeTownReputation(s);

    let body = '';
    if (tab === 'people') {
      const list = this.sim.data.npcs.npcs.filter((n) => inspector || s.discoveries.metNpcIds.includes(n.id));
      body = list.length === 0
        ? '<p class="modal-sub">You haven\'t introduced yourself to anyone yet. Walk up and press Interact!</p>'
        : `<div class="grid-cards">${list.map((seed) => {
          const rt = s.npcs[seed.id];
          const tier = getRelationTier(rt.playerRelation);
          const knownSecret = inspector || s.discoveries.knownSecrets.includes(seed.id);
          return `<div class="info-card">
            <h4>${seed.name}</h4>
            <p>${seed.occupation} · <b>${tier}</b> (${dominantMood(rt.emotions)})</p>
            <p>Aff ${Math.round(rt.playerRelation.affinity)} · Trust ${Math.round(rt.playerRelation.trust)} · Grudge ${Math.round(rt.playerRelation.grudge)}</p>
            <p>${rt.memories.length} memories recorded</p>
            ${knownSecret ? `<p style="color:#d99bf2">Secret: ${seed.secret}</p>` : ''}
            ${inspector ? `<p style="color:#68b8d6">Bold ${seed.personality.boldness.toFixed(2)} · Forg ${seed.personality.forgiveness.toFixed(2)} · Vind ${seed.personality.vindictiveness.toFixed(2)} · Soc ${seed.personality.sociability.toFixed(2)}</p>` : ''}
          </div>`;
        }).join('')}</div>`;
    } else if (tab === 'story') {
      const ending = s.story.endingId ? this.sim.data.story.endings.find((e) => e.id === s.story.endingId) : null;
      body = `${ending ? `<div class="info-card" style="border-color:#d99bf2;margin-bottom:12px"><h4>🏆 Ending Reached: ${ending.title}</h4><p>${ending.summary}</p><p><em>${ending.epilogue}</em></p></div>` : ''}
      <div class="grid-cards">${this.sim.data.story.arcs.map((arc) => {
        const rt = s.story.arcs[arc.id];
        const stageLabel = arc.stages.find((st) => st.id === rt?.stage)?.label ?? arc.summary;
        return `<div class="info-card">
          <h4>${arc.title} ${rt?.resolved ? '✓' : `· Day ${arc.deadlineDay}`}</h4>
          <p>${stageLabel}</p>
        </div>`;
      }).join('')}</div>`;
    } else if (tab === 'gossip') {
      const rumors = inspector
        ? s.gossipLog.slice(-16).reverse().map((g) => `<div class="info-card"><p>${g.summary}</p><small style="color:#68b8d6">Credibility ${Math.round(g.credibility * 100)}%</small></div>`).join('')
        : s.discoveries.knownRumors.map((r) => `<div class="info-card"><p>${r}</p></div>`).join('');
      body = rumors ? `<div class="grid-cards">${rumors}</div>` : '<p class="modal-sub">No rumors heard yet. Ask residents for town rumors or enable Simulation Inspector in Settings.</p>';
    } else if (tab === 'log') {
      const logs = (s.worldLog ?? []).slice(-20).reverse();
      body = logs.length === 0
        ? '<p class="modal-sub">Life in Alderbrook is just beginning. Events, rivalries, and confrontations appear here.</p>'
        : `<div class="grid-cards">${logs.map((l) => `<div class="info-card"><h4>Day ${l.day} · ${String(l.hour).padStart(2, '0')}:00</h4><p>${l.text}</p></div>`).join('')}</div>`;
    } else {
      body = `<div class="grid-cards">${this.sim.data.world.hiddenLocations.map((loc) => {
        const found = inspector || s.discoveries.locations.includes(loc.id);
        return `<div class="info-card"><h4>${found ? loc.name : 'Undiscovered Landmark'}</h4><p>${found ? loc.description : 'Explore Alderbrook valley to uncover this hidden place.'}</p></div>`;
      }).join('')}</div>`;
    }

    const card = this.showModal(`
      <div class="modal-head">
        <div><h2>World Dossier</h2><div class="modal-sub">Town Reputation: ${rep}/100 · ${inspector ? 'Simulation Inspector ON' : 'Discovery Journal'}</div></div>
        <button class="btn small" id="m-close">Close</button>
      </div>
      <div class="tabs">
        <button class="tab-btn ${tab === 'people' ? 'active' : ''}" data-t="people">People (${s.discoveries.metNpcIds.length}/24)</button>
        <button class="tab-btn ${tab === 'story' ? 'active' : ''}" data-t="story">Story Arcs</button>
        <button class="tab-btn ${tab === 'gossip' ? 'active' : ''}" data-t="gossip">Rumors</button>
        <button class="tab-btn ${tab === 'log' ? 'active' : ''}" data-t="log">Town Log</button>
        <button class="tab-btn ${tab === 'places' ? 'active' : ''}" data-t="places">Landmarks (${s.discoveries.locations.length}/4)</button>
      </div>
      ${body}
    `);
    card.querySelector('#m-close')!.addEventListener('click', () => this.closeModal());
    card.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => {
      this.openDossierModal((b as HTMLElement).dataset.t as 'people' | 'story' | 'gossip' | 'log' | 'places');
    }));
  }

  private openPauseModal(): void {
    const s = this.sim.state.settings;
    const card = this.showModal(`
      <div class="modal-head"><h2>Alderbrook — Menu & Settings</h2><button class="btn primary small" id="m-close">Resume</button></div>
      <div class="setting-row"><span>Graphics Quality</span>
        <select id="set-gfx" style="background:#1d2836;color:#fff;border:1px solid #445;padding:5px 8px;border-radius:8px">
          <option value="low" ${s.graphics === 'low' ? 'selected' : ''}>Low (Battery)</option>
          <option value="medium" ${s.graphics === 'medium' ? 'selected' : ''}>Medium</option>
          <option value="high" ${s.graphics === 'high' ? 'selected' : ''}>High (PBR+)</option>
        </select>
      </div>
      <div class="setting-row"><span>Weather (Live Override)</span>
        <select id="set-wx" style="background:#1d2836;color:#fff;border:1px solid #445;padding:5px 8px;border-radius:8px">
          ${(['clear', 'cloudy', 'fog', 'rain', 'storm'] as WeatherKind[]).map((w) => `<option value="${w}" ${this.sim.state.weather.targetKind === w ? 'selected' : ''}>${w}</option>`).join('')}
        </select>
      </div>
      <div class="setting-row"><span>Master Volume (${Math.round(s.masterVolume * 100)}%)</span><input id="set-vol" type="range" min="0" max="1" step="0.05" value="${s.masterVolume}" /></div>
      <div class="setting-row"><span>Touch Scale (${Math.round(s.controlScale * 100)}%)</span><input id="set-sc" type="range" min="0.75" max="1.25" step="0.05" value="${s.controlScale}" /></div>
      <div class="setting-row"><span>Touch Opacity (${Math.round(s.controlOpacity * 100)}%)</span><input id="set-op" type="range" min="0.3" max="1" step="0.05" value="${s.controlOpacity}" /></div>
      <div class="setting-row"><span>Left-Handed Controls</span><input id="set-lh" type="checkbox" ${s.leftHanded ? 'checked' : ''} /></div>
      <div class="setting-row"><span>Simulation Inspector (show all AI state)</span><input id="set-insp" type="checkbox" ${s.inspectorEnabled ? 'checked' : ''} /></div>
      <div style="margin-top:14px;display:flex;gap:6px;flex-wrap:wrap">
        <button class="btn small primary" data-save="slot_1">Save 1</button>
        <button class="btn small primary" data-save="slot_2">Save 2</button>
        <button class="btn small primary" data-save="slot_3">Save 3</button>
        <button class="btn small" data-load="slot_1">Load 1</button>
        <button class="btn small" data-load="slot_2">Load 2</button>
        <button class="btn small" data-load="slot_3">Load 3</button>
        <button class="btn small" id="s-export">Export JSON</button>
        <button class="btn small" id="s-import">Import JSON</button>
        <button class="btn small" id="s-cust">Customize Player</button>
      </div>
      <textarea id="json-box" placeholder="Exported / imported save JSON appears here..." style="width:100%;height:70px;margin-top:10px;background:#0e1620;color:#cbd5df;border:1px solid #334;border-radius:8px;padding:6px;font-size:11px"></textarea>
      <div id="save-msg" class="modal-sub" style="margin-top:6px"></div>
    `);
    const msg = card.querySelector('#save-msg')!;
    card.querySelector('#m-close')!.addEventListener('click', () => this.closeModal());
    card.querySelector('#set-gfx')!.addEventListener('change', (e) => {
      const val = (e.target as HTMLSelectElement).value as GraphicsPreset;
      s.graphics = val;
      this.world.applyGraphicsPreset(val);
    });
    card.querySelector('#set-wx')!.addEventListener('change', (e) => {
      this.world.setWeather((e.target as HTMLSelectElement).value as WeatherKind);
    });
    card.querySelector('#set-vol')!.addEventListener('input', (e) => {
      s.masterVolume = Number((e.target as HTMLInputElement).value);
      this.audio.setVolumes(s.masterVolume, s.musicVolume, s.sfxVolume);
    });
    card.querySelector('#set-sc')!.addEventListener('input', (e) => {
      s.controlScale = Number((e.target as HTMLInputElement).value);
      this.applyControlSettings();
    });
    card.querySelector('#set-op')!.addEventListener('input', (e) => {
      s.controlOpacity = Number((e.target as HTMLInputElement).value);
      this.applyControlSettings();
    });
    card.querySelector('#set-lh')!.addEventListener('change', (e) => {
      s.leftHanded = (e.target as HTMLInputElement).checked;
      this.applyControlSettings();
    });
    card.querySelector('#set-insp')!.addEventListener('change', (e) => {
      s.inspectorEnabled = (e.target as HTMLInputElement).checked;
    });
    card.querySelectorAll('[data-save]').forEach((b) => b.addEventListener('click', () => {
      const slot = (b as HTMLElement).dataset.save!;
      const res = saveToLocalStorage(this.sim.state, slot);
      backupSaveToFlutter(slot, res.json);
      msg.textContent = res.ok ? `Saved cleanly to ${slot.replace('_', ' ')}!` : 'Storage full — copy Export JSON.';
    }));
    card.querySelectorAll('[data-load]').forEach((b) => b.addEventListener('click', () => {
      const slot = (b as HTMLElement).dataset.load!;
      const res = loadFromLocalStorage(slot);
      if (res.ok) {
        hydrateWorldFromSnapshot(this.sim.state, res.data);
        this.world.playerChar.applyLook(this.sim.state.player.appearance);
        this.applyControlSettings();
        msg.textContent = `Loaded ${slot.replace('_', ' ')}!`;
      } else {
        msg.textContent = res.error;
      }
    }));
    card.querySelector('#s-export')!.addEventListener('click', () => {
      const json = JSON.stringify(serializeWorld(this.sim.state, 'export'));
      (card.querySelector('#json-box') as HTMLTextAreaElement).value = json;
      msg.textContent = 'Save JSON exported above — copy to share across Web / Flutter / Godot.';
    });
    card.querySelector('#s-import')!.addEventListener('click', () => {
      const txt = (card.querySelector('#json-box') as HTMLTextAreaElement).value;
      const parsed = parseSaveJson(txt);
      if (parsed.ok) {
        hydrateWorldFromSnapshot(this.sim.state, parsed.data);
        this.world.playerChar.applyLook(this.sim.state.player.appearance);
        msg.textContent = 'Save imported successfully!';
      } else {
        msg.textContent = `Rejected: ${parsed.error}`;
      }
    });
    card.querySelector('#s-cust')!.addEventListener('click', () => this.openCustomizeModal());
  }
}

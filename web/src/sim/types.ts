export type WeatherKind = 'clear' | 'cloudy' | 'fog' | 'rain' | 'storm';
export type VoiceStyle = 'warm' | 'formal' | 'blunt' | 'timid' | 'guarded' | 'dramatic';
export type RelationTier = 'Hostile' | 'Wary' | 'Stranger' | 'Acquaintance' | 'Trusted' | 'Close Friend';
export type GraphicsPreset = 'low' | 'medium' | 'high';

export interface Vec2 { x: number; z: number; }
export interface Vec3 { x: number; y: number; z: number; }

export interface DistrictDef {
  id: string;
  name: string;
  kind: string;
  center: Vec2;
  radius: number;
  color: string;
  ambience: string;
}

export interface RoadDef {
  id: string;
  axis: 'x' | 'z';
  pos: number;
  from: number;
  to: number;
  width: number;
  kind: 'avenue' | 'highway';
  lanes: number;
}

export interface BusStopDef {
  id: string;
  name: string;
  districtId: string;
  pos: Vec2;
  roadPos: Vec2;
}

export interface WaterBodyDef {
  id: string;
  name: string;
  districtId: string;
  shape: 'ellipse';
  x: number;
  z: number;
  rx: number;
  rz: number;
  level: number;
}

export interface BuildingDef {
  id: string;
  name: string;
  districtId: string;
  kind: string;
  style: string;
  enterable: boolean;
  interiorId?: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  rotY: number;
  wallColor: string;
  roofColor: string;
  trimColor: string;
  doorAnchor?: Vec2;
  signText?: string;
}

export interface InteriorStationDef {
  id: string;
  label: string;
  kind: string;
  shopId?: string;
  jobId?: string;
  pos: Vec2;
}

export interface InteriorDef {
  id: string;
  name: string;
  buildingId: string;
  width: number;
  depth: number;
  height: number;
  wallColor: string;
  floorColor: string;
  accentColor: string;
  exitPos: Vec2;
  stations: InteriorStationDef[];
}

export interface HiddenLocationDef {
  id: string;
  name: string;
  districtId: string;
  pos: Vec2;
  radius: number;
  rewardCash: number;
  storyClue?: string;
  description: string;
}

export interface JobStationDef {
  id: string;
  jobId: string;
  districtId: string;
  startPos: Vec2;
  targetPos: Vec2;
  label: string;
}

export interface ParkedVehicleDef {
  id: string;
  archetypeId: string;
  owned: boolean;
  x: number;
  z: number;
  rotY: number;
  color: string;
}

export interface WorldData {
  schemaVersion: string;
  worldName: string;
  size: number;
  halfSize: number;
  spawnAnchor: { districtId: string; buildingId: string | null; anchorId: string; pos: Vec3 };
  districts: DistrictDef[];
  roads: RoadDef[];
  trafficLoop: Vec2[];
  innerTrafficLoop: Vec2[];
  busStops: BusStopDef[];
  waterBodies: WaterBodyDef[];
  buildings: BuildingDef[];
  interiors: InteriorDef[];
  hiddenLocations: HiddenLocationDef[];
  jobStations: JobStationDef[];
  garageSpot: Vec2;
  parkCenter: Vec2;
  anchors: Record<string, { districtId: string; buildingId: string | null; pos: Vec3 }>;
  parkedVehicles: ParkedVehicleDef[];
}

export interface Personality {
  friendliness: number;
  boldness: number;
  suspicion: number;
  forgiveness: number;
  vindictiveness: number;
  sociability: number;
  empathy: number;
  honesty: number;
}

export interface NpcAppearance {
  skin: string;
  hair: string;
  hairStyle: string;
  jacket: string;
  shirt: string;
  pants: string;
  height: number;
  role: string;
}

export interface ScheduleBlock {
  from: number;
  to: number;
  activity: string;
  pos: Vec2;
  districtId: string;
  indoor: boolean;
}

export interface NpcSeed {
  id: string;
  name: string;
  age: number;
  gender: string;
  occupation: string;
  voice: VoiceStyle;
  homeId: string;
  workplaceId: string;
  cash: number;
  bio: string;
  secret: string;
  goals: string[];
  preferences: string[];
  appearance: NpcAppearance;
  personality: Personality;
  boundaries: { personalSpace: number; insultTolerance: number; physicalTolerance: number };
  ties: Record<string, { relation: string; affinity: number; trust: number }>;
  schedule: ScheduleBlock[];
}

export interface NpcsSeedFile {
  schemaVersion: string;
  npcs: NpcSeed[];
}

export interface StoryArcDef {
  id: string;
  title: string;
  summary: string;
  deadlineDay: number;
  deadlineHour: number;
  keyNpcs: string[];
  stages: { id: string; label: string }[];
}

export interface StoryEndingDef {
  id: string;
  title: string;
  summary: string;
  epilogue: string;
}

export interface StorySeedFile {
  schemaVersion: string;
  storyTitle: string;
  arcs: StoryArcDef[];
  endings: StoryEndingDef[];
}

export interface DialogueTemplates {
  schemaVersion: string;
  greetings: Record<VoiceStyle, Record<RelationTier, string[]>>;
  memoryLines: Record<string, string>;
  weatherRemarks: Record<WeatherKind, string>;
  rumorLines: string[];
}

export interface ItemDef {
  id: string;
  name: string;
  category: 'food' | 'drink' | 'medical' | 'gift';
  price: number;
  hunger: number;
  thirst: number;
  health: number;
  energy: number;
  giftAffinity: number;
  desc: string;
}

export interface ShopDef { id: string; name: string; items: string[]; }

export interface JobDef {
  id: string;
  name: string;
  pay: number;
  energyCost: number;
  hungerCost: number;
  thirstCost: number;
  durationMin: number;
  skill: keyof PlayerSkills;
  xp: number;
  npcOwnerId: string;
}

export interface HomeUpgradeDef { id: string; name: string; price: number; effect: string; }

export interface VehicleArchetype {
  id: string;
  name: string;
  length: number;
  width: number;
  height: number;
  maxSpeed: number;
  accel: number;
  brake: number;
  turnRate: number;
  price: number;
}

export interface ItemsVehiclesFile {
  schemaVersion: string;
  items: ItemDef[];
  shops: ShopDef[];
  jobs: JobDef[];
  homeUpgrades: HomeUpgradeDef[];
  vehicles: VehicleArchetype[];
  paintColors: { name: string; hex: string }[];
  clothingSwatches: {
    skinTones: string[];
    hairColors: string[];
    jacketColors: string[];
    shirtColors: string[];
    pantsColors: string[];
  };
}

export interface GameDataBundle {
  world: WorldData;
  npcs: NpcsSeedFile;
  story: StorySeedFile;
  dialogue: DialogueTemplates;
  items: ItemsVehiclesFile;
}

export interface Emotions {
  anger: number;
  fear: number;
  trust: number;
  joy: number;
  sadness: number;
  stress: number;
}

export interface PlayerRelation {
  affinity: number;
  trust: number;
  respect: number;
  fear: number;
  grudge: number;
  interactionCount: number;
  lastInteractionMin: number;
}

export interface MemoryRecord {
  id: string;
  incidentId: string;
  type: IncidentType;
  actorId: string;
  targetId: string;
  source: 'direct' | 'witnessed' | 'gossip';
  sourceNpcId: string | null;
  hopCount: number;
  credibility: number;
  salience: number;
  severity: number;
  timestampMin: number;
  day: number;
  locationId: string;
  summary: string;
  resolved: boolean;
  context?: string;
}

export type NpcActionState =
  | 'idle'
  | 'walk'
  | 'work'
  | 'socialize'
  | 'shelter'
  | 'sleep'
  | 'flee'
  | 'confront'
  | 'retaliate'
  | 'recovering';

export interface NpcRuntimeState {
  id: string;
  pos: Vec2;
  targetPos: Vec2;
  rotY: number;
  districtId: string;
  indoor: boolean;
  activity: string;
  actionState: NpcActionState;
  stateTimer: number;
  emotions: Emotions;
  playerRelation: PlayerRelation;
  ties: Record<string, { relation: string; affinity: number; trust: number }>;
  memories: MemoryRecord[];
  cash: number;
  lastSocialTickMin: number;
  lastGossipSentAt: Record<string, number>;
  recoverUntilMin: number;
  promiseActive: string | null;
}

export type IncidentType =
  | 'punch'
  | 'bump'
  | 'vehicle_hit'
  | 'insult'
  | 'threat'
  | 'gift'
  | 'help'
  | 'apology'
  | 'promise_kept'
  | 'promise_broken'
  | 'good_deed'
  | 'fine_paid'
  | 'confrontation'
  | 'story_choice';

export interface WorldIncident {
  id: string;
  type: IncidentType;
  actorId: string;
  targetId: string;
  witnessIds: string[];
  locationId: string;
  severity: number;
  timestampMin: number;
  day: number;
  context?: string;
  summary: string;
}

export interface GossipEntry {
  id: string;
  incidentId: string;
  fromNpcId: string;
  toNpcId: string;
  aboutNpcId: string;
  type: IncidentType;
  credibility: number;
  timestampMin: number;
  summary: string;
}

export interface PlayerLocation {
  districtId: string;
  buildingId: string | null;
  anchorId: string | null;
  localPos: Vec3;
  rotY: number;
}

export interface PlayerVitals {
  health: number;
  stamina: number;
  hunger: number;
  thirst: number;
  energy: number;
}

export interface PlayerSkills {
  athletics: number;
  charisma: number;
  driving: number;
  workcraft: number;
}

export interface PlayerAppearance {
  skin: string;
  hair: string;
  hairStyle: 'short' | 'long' | 'bob' | 'bun' | 'cap';
  jacket: string;
  shirt: string;
  pants: string;
}

export interface ActiveJobState {
  jobId: string;
  stage: 'pickup' | 'deliver';
  targetPos: Vec2;
  label: string;
}

export interface PlayerState {
  name: string;
  location: PlayerLocation;
  inVehicleId: string | null;
  vitals: PlayerVitals;
  cash: number;
  finesOwed: number;
  inventory: Record<string, number>;
  skills: PlayerSkills;
  skillXp: PlayerSkills;
  appearance: PlayerAppearance;
  homeUpgrades: string[];
  activeJob: ActiveJobState | null;
}

export interface VehicleState {
  id: string;
  archetypeId: string;
  owned: boolean;
  pos: Vec2;
  rotY: number;
  color: string;
  damage: number;
  tuned: boolean;
}

export interface ArcRuntimeState {
  id: string;
  stage: string;
  resolved: boolean;
  resolvedAtMin: number | null;
  outcome: string | null;
}

export interface StoryState {
  flags: Record<string, boolean | string | number>;
  arcs: Record<string, ArcRuntimeState>;
  ended: boolean;
  endingId: string | null;
}

export interface DiscoveryState {
  locations: string[];
  metNpcIds: string[];
  knownSecrets: string[];
  knownRumors: string[];
}

export interface GameSettings {
  graphics: GraphicsPreset;
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  controlScale: number;
  controlOpacity: number;
  leftHanded: boolean;
  inspectorEnabled: boolean;
  firstPerson: boolean;
  timeScale: number;
}

export interface ClockState {
  day: number;
  hour: number;
  minute: number;
  totalMinutes: number;
}

export interface WeatherState {
  kind: WeatherKind;
  intensity: number;
  targetKind: WeatherKind;
  transition: number;
  nextChangeAt: number;
}

export interface SimToast {
  id: string;
  kind: 'memory' | 'gossip' | 'story' | 'info' | 'warning' | 'law' | 'discovery';
  title: string;
  detail: string;
  createdAtMs: number;
}

export interface ReactionResult {
  npcId: string;
  reaction: 'confront' | 'retaliate' | 'flee' | 'forgive' | 'upset' | 'pleased' | 'grateful' | 'arrest_warn' | 'fine_issued' | 'neutral';
  message: string;
  fineAdded: number;
  gossipIntent: boolean;
  relationshipDelta: number;
}

export interface DialogueChoice {
  id: string;
  label: string;
  kind: 'chat' | 'rumor' | 'apologize' | 'restitution' | 'gift' | 'help' | 'insult' | 'threaten' | 'story' | 'job' | 'shop' | 'leave';
  itemId?: string;
  storyAction?: string;
  jobId?: string;
  disabled?: boolean;
  hint?: string;
}

export interface WorldEventChoice {
  id: string;
  label: string;
  hint?: string;
}

export interface ActiveWorldEvent {
  id: string;
  kind: 'lost_wallet' | 'clinic_drive' | 'market_boom' | 'rival_argument' | 'lantern_evening';
  title: string;
  description: string;
  npcId: string;
  createdAtMin: number;
  choices: WorldEventChoice[];
}

export interface WorldLogEntry {
  id: string;
  day: number;
  hour: number;
  kind: 'social' | 'event' | 'confrontation' | 'law' | 'story';
  text: string;
}

export interface DialogueView {
  npcId: string;
  npcName: string;
  occupation: string;
  tier: RelationTier;
  mood: string;
  affinity: number;
  trust: number;
  grudge: number;
  fear: number;
  lines: string[];
  memoryHighlight: string | null;
  choices: DialogueChoice[];
}

export interface SaveSnapshot {
  schemaVersion: '1.0.0';
  savedAtIso: string;
  slotId: string;
  seed: number;
  clock: ClockState;
  weather: WeatherState;
  player: PlayerState;
  npcs: Record<string, NpcRuntimeState>;
  incidents: WorldIncident[];
  gossipLog: GossipEntry[];
  story: StoryState;
  discoveries: DiscoveryState;
  vehicles: VehicleState[];
  settings: GameSettings;
}

export interface WorldState {
  seed: number;
  clock: ClockState;
  weather: WeatherState;
  player: PlayerState;
  npcs: Record<string, NpcRuntimeState>;
  incidents: WorldIncident[];
  gossipLog: GossipEntry[];
  story: StoryState;
  discoveries: DiscoveryState;
  vehicles: VehicleState[];
  settings: GameSettings;
  toasts: SimToast[];
  nextIdCounter: number;
  lastOffscreenTickMin: number;
  worldLog?: WorldLogEntry[];
  activeWorldEvent?: ActiveWorldEvent | null;
  nextEventAtMin?: number;
  pendingConfrontationNpcId?: string | null;
  lastConfrontationAtMin?: Record<string, number>;
}

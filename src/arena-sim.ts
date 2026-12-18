export const ARENA_WIDTH = 540;
export const ARENA_STRIP_HEIGHT = 216;
export const ARENA_REPLAY_HEIGHT = 270;

const FIXED_DT = 1 / 120;
const GRAVITY = 1370;
const MAX_STEP_DT = 0.05;
const FLOOR_MARGIN = 18;
const TRAIL_LIMIT = 13;
const MAX_SPARKS = 220;

export type FighterSlot = 1 | 2 | 3 | 4;

export type ArenaPhase = 'waiting' | 'countdown' | 'racing' | 'finished';

export type BiomeId = 'glowroot' | 'frost' | 'cinder' | 'vault' | 'spire' | 'hollow';

export type LayoutBias = 'bridge' | 'shelves' | 'tower' | 'shaft';

export type WeaponKind = 'melee' | 'ranged' | 'beam';

export type WeaponId = 'twig' | 'stick' | 'club' | 'knife' | 'sword' | 'pistol' | 'rifle' | 'plasma' | 'railgun' | 'star-cannon';

export interface FactionPalette {
  slot: FighterSlot;
  name: string;
  primary: string;
  light: string;
  dark: string;
  rgb: readonly [number, number, number];
  hat: 'scarf' | 'hood' | 'crest' | 'cowl';
}

export const FACTIONS: readonly FactionPalette[] = [
  { slot: 1, name: 'Lilac', primary: '#c2a2ff', light: '#e7d9ff', dark: '#543c8a', rgb: [194, 162, 255], hat: 'scarf' },
  { slot: 2, name: 'Mint', primary: '#65f3d1', light: '#c3ffef', dark: '#1a6e5b', rgb: [101, 243, 209], hat: 'hood' },
  { slot: 3, name: 'Amber', primary: '#ffaf67', light: '#ffe0bd', dark: '#854a18', rgb: [255, 175, 103], hat: 'crest' },
  { slot: 4, name: 'Rose', primary: '#ff7999', light: '#ffc9d6', dark: '#872844', rgb: [255, 121, 153], hat: 'cowl' },
];

export function factionForSlot(slot: number): FactionPalette {
  const index = Math.max(0, Math.min(FACTIONS.length - 1, Math.round(slot) - 1));

  return FACTIONS[index] ?? FACTIONS[0]!;
}

export interface WeaponSpec {
  tier: number;
  id: WeaponId;
  label: string;
  minWpm: number;
  kind: WeaponKind;
  length: number;
  reach: number;
  projectileSpeed: number;
  burst: number;
  spreadCount: number;
  recoil: number;
  knockback: number;
  reloadMin: number;
  reloadMax: number;
}

export const WEAPONS: readonly WeaponSpec[] = [
  { tier: 0, id: 'twig', label: 'Twig', minWpm: 0, kind: 'melee', length: 11, reach: 24, projectileSpeed: 0, burst: 1, spreadCount: 1, recoil: 0, knockback: 310, reloadMin: 0.34, reloadMax: 0.52 },
  { tier: 1, id: 'stick', label: 'Stick', minWpm: 15, kind: 'melee', length: 14, reach: 28, projectileSpeed: 0, burst: 1, spreadCount: 1, recoil: 0, knockback: 350, reloadMin: 0.31, reloadMax: 0.48 },
  { tier: 2, id: 'club', label: 'Club', minWpm: 30, kind: 'melee', length: 14, reach: 29, projectileSpeed: 0, burst: 1, spreadCount: 1, recoil: 0, knockback: 425, reloadMin: 0.36, reloadMax: 0.54 },
  { tier: 3, id: 'knife', label: 'Knife', minWpm: 50, kind: 'melee', length: 10, reach: 24, projectileSpeed: 0, burst: 1, spreadCount: 1, recoil: 0, knockback: 345, reloadMin: 0.21, reloadMax: 0.34 },
  { tier: 4, id: 'sword', label: 'Sword', minWpm: 70, kind: 'melee', length: 17, reach: 33, projectileSpeed: 0, burst: 1, spreadCount: 1, recoil: 0, knockback: 455, reloadMin: 0.27, reloadMax: 0.43 },
  { tier: 5, id: 'pistol', label: 'Pistol', minWpm: 95, kind: 'ranged', length: 9, reach: 270, projectileSpeed: 515, burst: 1, spreadCount: 1, recoil: 42, knockback: 320, reloadMin: 0.23, reloadMax: 0.36 },
  { tier: 6, id: 'rifle', label: 'Rifle', minWpm: 125, kind: 'ranged', length: 13, reach: 320, projectileSpeed: 645, burst: 3, spreadCount: 1, recoil: 36, knockback: 295, reloadMin: 0.3, reloadMax: 0.44 },
  { tier: 7, id: 'plasma', label: 'Plasma', minWpm: 160, kind: 'ranged', length: 12, reach: 330, projectileSpeed: 475, burst: 1, spreadCount: 1, recoil: 86, knockback: 410, reloadMin: 0.28, reloadMax: 0.42 },
  { tier: 8, id: 'railgun', label: 'Railgun', minWpm: 200, kind: 'beam', length: 17, reach: 390, projectileSpeed: 940, burst: 1, spreadCount: 1, recoil: 112, knockback: 470, reloadMin: 0.42, reloadMax: 0.6 },
  { tier: 9, id: 'star-cannon', label: 'Star Cannon', minWpm: 250, kind: 'ranged', length: 16, reach: 380, projectileSpeed: 430, burst: 1, spreadCount: 3, recoil: 96, knockback: 450, reloadMin: 0.32, reloadMax: 0.48 },
];

export interface BiomePalette {
  id: BiomeId;
  label: string;
  places: readonly string[];
  night: string;
  haze: string;
  light: string;
  stone: string;
  green: string;
  moss: string;
  fire: string;
}

export const BIOMES: readonly BiomePalette[] = [
  { id: 'glowroot', label: 'Glowroot', places: ['Glowroot', 'Grotto', 'Sporeway'], night: '#0f1021', haze: '#493455', light: '#8e607a', stone: '#292237', green: '#35403e', moss: '#85bb85', fire: '#f8bc78' },
  { id: 'frost', label: 'Deep Frost', places: ['Frost', 'Shelf', 'Glacier'], night: '#091626', haze: '#244260', light: '#568ead', stone: '#17283c', green: '#23516a', moss: '#a1e9ee', fire: '#77e1ff' },
  { id: 'cinder', label: 'Cinder Well', places: ['Cinder', 'Furnace', 'Caldera'], night: '#180f20', haze: '#53253b', light: '#ac4933', stone: '#241a30', green: '#69403a', moss: '#f99b5f', fire: '#ff966a' },
  { id: 'vault', label: 'Sunken Vault', places: ['Vault', 'Crypt', 'Basin'], night: '#07161c', haze: '#174343', light: '#4f8371', stone: '#152a34', green: '#405c48', moss: '#bdd275', fire: '#ffdf93' },
  { id: 'spire', label: 'Ash Spire', places: ['Spire', 'Gorge', 'Pass'], night: '#12111d', haze: '#342c4a', light: '#716299', stone: '#221f31', green: '#3a374d', moss: '#b2a6e8', fire: '#f6d298' },
  { id: 'hollow', label: 'Moonlit Hollow', places: ['Hollow', 'Chasm', 'Sanctum'], night: '#0b1220', haze: '#25394f', light: '#5a8194', stone: '#1a2736', green: '#2c4c4b', moss: '#8ed6b8', fire: '#ffe8a8' },
];

const VENUE_KEYS: readonly string[] = [
  'Backspace', 'Home Row', 'Caps Lock', 'Shift', 'Semicolon', 'Tab', 'Qwerty', 'Dvorak',
  'Space Bar', 'Carriage', 'Ribbon', 'Margin', 'Cursor', 'Escape', 'Colemak', 'Return',
];

const LAYOUT_BIASES: readonly LayoutBias[] = ['bridge', 'shelves', 'tower', 'shaft'];

export interface ArenaPlatform {
  x: number;
  y: number;
  w: number;
  isFloor: boolean;
}

export interface ArenaVent {
  x: number;
  y: number;
}

export interface ArenaLayout {
  seed: string;
  seedHash: number;
  biome: BiomePalette;
  bias: LayoutBias;
  venueName: string;
  width: number;
  height: number;
  floorY: number;
  platforms: readonly ArenaPlatform[];
  vents: readonly ArenaVent[];
}

export interface ArenaFighterInput {
  id: string;
  slot: FighterSlot;
  name: string;
  isSelf: boolean;
  connected: boolean;
  ready: boolean;
  finished: boolean;
  left: boolean;
  progress: number;
  wpm: number;
  accuracy: number;
  errorPulse?: number;
}

export interface ArenaTelemetry {
  phase: ArenaPhase;
  countdown?: number;
  elapsedMs: number;
  fighters: readonly ArenaFighterInput[];
  winnerSlots?: readonly number[];
}

export interface TrailPoint {
  x: number;
  y: number;
}

export interface FighterGoal {
  x: number;
  y: number;
  until: number;
}

export interface ArenaFighter {
  id: string;
  slot: FighterSlot;
  name: string;
  isSelf: boolean;
  faction: FactionPalette;
  connected: boolean;
  ready: boolean;
  finished: boolean;
  left: boolean;
  progress: number;
  wpm: number;
  accuracy: number;
  standing: number;
  momentum: number;
  form: number;
  weaponTier: number;
  weaponHold: number;
  swapFlash: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  floorIndex: number;
  dir: 1 | -1;
  angle: number;
  targetSlot: FighterSlot | null;
  goal: FighterGoal | null;
  thinkAt: number;
  jumpAt: number;
  dashAt: number;
  burstUntil: number;
  reloadAt: number;
  dodgeAt: number;
  stunUntil: number;
  dropUntil: number;
  invUntil: number;
  swingUntil: number;
  swingStruck: boolean;
  fireUntil: number;
  burstLeft: number;
  burstNextAt: number;
  burstAngle: number;
  closeAt: number;
  run: number;
  airJumps: number;
  fumbleUntil: number;
  dazed: boolean;
  idleTime: number;
  lastProgress: number;
  lastErrorPulse: number;
  hitFlash: number;
  koLaunched: boolean;
  koHidden: boolean;
  trail: TrailPoint[];
}

export interface ArenaProjectile {
  ownerSlot: FighterSlot;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  tier: number;
  bounced: boolean;
}

export interface ArenaBeam {
  ownerSlot: FighterSlot;
  color: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  life: number;
  maxLife: number;
  width: number;
}

export interface ArenaSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
  size: number;
}

export interface TideWave {
  originX: number;
  originY: number;
  color: string;
  oldColor: string | null;
  oldStrength: number;
  progress: number;
}

export interface ArenaState {
  layout: ArenaLayout;
  phase: ArenaPhase;
  countdown: number;
  clock: number;
  elapsedMs: number;
  fighters: ArenaFighter[];
  projectiles: ArenaProjectile[];
  beams: ArenaBeam[];
  sparks: ArenaSpark[];
  leaderSlot: FighterSlot | null;
  leaderGap: number;
  dominance: number;
  tideWave: TideWave | null;
  shake: number;
  flash: number;
  finisherTriggered: boolean;
  finishClock: number;
  winnerSlots: FighterSlot[];
  hitCount: number;
  statusText: string;
}

export interface ArenaSim {
  readonly state: ArenaState;
  step(telemetry: ArenaTelemetry, dtSeconds: number): ArenaState;
  snapshotStatic(telemetry: ArenaTelemetry): ArenaState;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function hashSeed(seed: string): number {
  let h = 2166136261;

  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }

  return h >>> 0;
}

export function createRng(seed: number): () => number {
  let state = seed >>> 0;

  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;

    return state / 4294967296;
  };
}

export function weaponTierForWpm(wpm: number): number {
  const clean = Number.isFinite(wpm) ? Math.max(0, wpm) : 0;
  let best = 0;

  for (const weapon of WEAPONS) {
    if (clean >= weapon.minWpm) best = weapon.tier;
  }

  return best;
}

export function weaponCapForElapsed(elapsedMs: number): number {
  if (elapsedMs < 1200) return 3;

  if (elapsedMs < 2400) return 5;

  return WEAPONS.length - 1;
}

export function generateArena(seed: string, height = ARENA_STRIP_HEIGHT): ArenaLayout {
  const safeHeight = Math.max(180, Math.round(height));
  const floorY = safeHeight - FLOOR_MARGIN;
  const seedHash = hashSeed(`${seed}:${safeHeight}`);
  const rng = createRng(seedHash);
  const randInt = (min: number, max: number) => Math.floor(min + (max - min) * rng());

  const biome = BIOMES[randInt(0, BIOMES.length)] ?? BIOMES[0]!;
  const bias = LAYOUT_BIASES[randInt(0, LAYOUT_BIASES.length)] ?? 'bridge';
  const keyPrefix = VENUE_KEYS[randInt(0, VENUE_KEYS.length)] ?? 'Backspace';
  const placeSuffix = biome.places[randInt(0, biome.places.length)] ?? biome.label;
  const venueName = `${keyPrefix} ${placeSuffix}`;

  const platforms: ArenaPlatform[] = [];
  const minVertGap = safeHeight < 255 ? 36 : 42;
  const minY = Math.max(46, Math.round(safeHeight * 0.2));
  const maxY = floorY - 36;

  const tryAdd = (x: number, y: number, w: number): boolean => {
    const rx = Math.round(x);
    const ry = Math.round(y);
    const rw = Math.round(w);

    if (rx < 0 || rx + rw > ARENA_WIDTH || ry < minY || ry > maxY) return false;

    for (const existing of platforms) {
      if (Math.abs(existing.y - ry) < minVertGap && rx < existing.x + existing.w + 22 && rx + rw + 22 > existing.x) {
        return false;
      }
    }

    platforms.push({ x: rx, y: ry, w: rw, isFloor: false });

    return true;
  };

  const goalCount = randInt(5, 10);

  if (bias === 'bridge') {
    tryAdd(randInt(ARENA_WIDTH * 0.2, ARENA_WIDTH * 0.38), randInt(safeHeight * 0.42, safeHeight * 0.62), randInt(108, 152));
  } else if (bias === 'shelves') {
    tryAdd(0, Math.round(safeHeight * 0.36), randInt(76, 122));
    tryAdd(ARENA_WIDTH - 96, Math.round(safeHeight * 0.62), 96);
  } else if (bias === 'tower') {
    tryAdd(ARENA_WIDTH / 2 - 30, Math.round(safeHeight * 0.29), 60);
    tryAdd(ARENA_WIDTH / 2 - 52, Math.round(safeHeight * 0.68), 104);
  }

  for (let attempt = 0; attempt < 420 && platforms.length < goalCount; attempt += 1) {
    const w = randInt(38, Math.round(ARENA_WIDTH * 0.28));
    let x = randInt(0, ARENA_WIDTH - w);
    const y = randInt(minY, maxY);

    if (attempt % 5 === 0) x = attempt % 2 === 0 ? 0 : ARENA_WIDTH - w;

    if (bias === 'shaft' && Math.abs(x + w * 0.5 - ARENA_WIDTH * 0.5) < w * 0.5 + 10 && attempt < 110) continue;

    tryAdd(x, y, w);
  }

  platforms.sort((a, b) => a.y - b.y);
  platforms.push({ x: 0, y: floorY, w: ARENA_WIDTH, isFloor: true });

  const vents: ArenaVent[] = [];
  const ventTarget = randInt(1, 4);

  for (let i = 0; i < ventTarget * 3 && vents.length < ventTarget; i += 1) {
    const platform = platforms[randInt(0, platforms.length)]!;

    if (platform.y <= safeHeight * 0.42 || platform.w < 32 || vents.some((vent) => vent.y === platform.y)) continue;
    vents.push({ x: randInt(platform.x + 12, platform.x + platform.w - 12), y: platform.y });
  }

  if (!vents.length) {
    vents.push({ x: randInt(44, ARENA_WIDTH - 44), y: floorY });
  }

  return {
    seed,
    seedHash,
    biome,
    bias,
    venueName,
    width: ARENA_WIDTH,
    height: safeHeight,
    floorY,
    platforms,
    vents,
  };
}

interface SpawnPosition {
  x: number;
  y: number;
  floorIndex: number;
  dir: 1 | -1;
}

function spawnPositionForSlot(layout: ArenaLayout, slot: FighterSlot, total: number): SpawnPosition {
  const fractions = total === 2 ? [0.16, 0.84] : total === 3 ? [0.14, 0.86, 0.5] : [0.13, 0.87, 0.36, 0.64];
  const x = Math.round(layout.width * (fractions[slot - 1] ?? 0.5));
  const preferredY = layout.height * 0.56;
  let bestIndex = layout.platforms.length - 1;
  let bestDist = Infinity;

  for (let i = 0; i < layout.platforms.length; i += 1) {
    const p = layout.platforms[i]!;

    if (x <= p.x + 5 || x >= p.x + p.w - 5) continue;
    const d = Math.abs(p.y - preferredY);

    if (d < bestDist) {
      bestDist = d;
      bestIndex = i;
    }
  }

  const floor = layout.platforms[bestIndex]!;

  return { x, y: floor.y, floorIndex: bestIndex, dir: x < layout.width * 0.5 ? 1 : -1 };
}

function buildStatusText(state: ArenaState): string {
  if (state.phase === 'waiting') return 'Waiting for racers';

  if (state.phase === 'countdown') return state.countdown > 0 ? `Starting in ${state.countdown}` : 'Get ready';

  const active = state.fighters.filter((f) => f.connected && !f.left);

  if (!active.length) return '';

  if (state.phase === 'finished') {
    if (state.winnerSlots.length > 1) return 'Dead heat';
    const winner = active.find((f) => f.slot === state.winnerSlots[0]) ?? active[0]!;

    return winner.isSelf ? 'You win' : `${winner.name} wins`;
  }

  const ordered = [...active].sort((a, b) => b.progress - a.progress || b.wpm - a.wpm || a.slot - b.slot);
  const first = ordered[0]!;
  const second = ordered[1];

  if (!second) return `${Math.round(first.wpm)} wpm`;

  const gapPct = first.progress - second.progress;

  if (gapPct < 0.8) return 'Neck and neck';
  const approxGap = Math.max(1, Math.round(gapPct));

  return first.isSelf ? `You lead by ${approxGap}%` : `${first.name} leads by ${approxGap}%`;
}

export function createArenaSim(seed: string, height = ARENA_STRIP_HEIGHT): ArenaSim {
  const layout = generateArena(seed, height);
  const rng = createRng(layout.seedHash ^ 0x871a4);
  const between = (min: number, max: number) => min + (max - min) * rng();

  const state: ArenaState = {
    layout,
    phase: 'waiting',
    countdown: 0,
    clock: 0,
    elapsedMs: 0,
    fighters: [],
    projectiles: [],
    beams: [],
    sparks: [],
    leaderSlot: null,
    leaderGap: 0,
    dominance: 0,
    tideWave: null,
    shake: 0,
    flash: 0,
    finisherTriggered: false,
    finishClock: -1,
    winnerSlots: [],
    hitCount: 0,
    statusText: 'Waiting for racers',
  };

  let accumulator = 0;

  const emitSparks = (x: number, y: number, color: string, count: number, power: number, gravity = 300, size = 1) => {
    for (let i = 0; i < count; i += 1) {
      if (state.sparks.length >= MAX_SPARKS) state.sparks.shift();
      const angle = between(0, Math.PI * 2);
      const speed = between(0.24, 1) * power;
      const maxLife = between(0.12, 0.38);

      state.sparks.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 20,
        color: i % 4 === 0 ? '#fff8ea' : color,
        life: maxLife,
        maxLife,
        gravity,
        size: i % 5 === 0 ? Math.max(size, 2) : size,
      });
    }
  };

  const dashFighter = (fighter: ArenaFighter, dx: number, dy: number, power: number) => {
    const len = Math.hypot(dx, dy) || 1;
    fighter.vx = (dx / len) * power;
    fighter.vy = (dy / len) * power;
    fighter.floorIndex = -1;
    fighter.dashAt = state.clock + between(0.36, 0.7);
    fighter.burstUntil = state.clock + 0.13;
    emitSparks(fighter.x, fighter.y - 8, fighter.faction.primary, 7, 84, 0);
  };

  const applyHit = (attacker: ArenaFighter, victim: ArenaFighter, dx: number, dy: number, force: number) => {
    if (victim.invUntil > state.clock || state.finisherTriggered) return;
    const len = Math.hypot(dx, dy) || 1;
    victim.vx = (dx / len) * force + victim.vx * 0.14;
    victim.vy = clamp((dy / len) * force - 190, -480, 260);
    victim.floorIndex = -1;
    victim.invUntil = state.clock + 0.16;
    victim.stunUntil = state.clock + between(0.085, 0.14);
    victim.burstUntil = 0;
    victim.swingUntil = 0;
    victim.thinkAt = state.clock;
    victim.hitFlash = 0.11;
    state.hitCount += 1;
    state.shake = Math.max(state.shake, Math.min(2.6, force / 210));
    emitSparks(victim.x, victim.y - 9, attacker.faction.primary, 16, 175);
  };

  const syncRoster = (telemetry: ArenaTelemetry, dt: number) => {
    state.phase = telemetry.phase;
    state.countdown = telemetry.countdown ?? 0;
    state.elapsedMs = telemetry.elapsedMs;

    const total = Math.max(2, telemetry.fighters.length);
    const nextFighters: ArenaFighter[] = [];

    for (const input of telemetry.fighters) {
      let fighter = state.fighters.find((existing) => existing.slot === input.slot);

      if (!fighter) {
        const spawn = spawnPositionForSlot(layout, input.slot, total);
        fighter = {
          id: input.id,
          slot: input.slot,
          name: input.name,
          isSelf: input.isSelf,
          faction: factionForSlot(input.slot),
          connected: input.connected,
          ready: input.ready,
          finished: input.finished,
          left: input.left,
          progress: input.progress,
          wpm: input.wpm,
          accuracy: input.accuracy,
          standing: 0,
          momentum: 0,
          form: 0.5,
          weaponTier: weaponTierForWpm(input.wpm),
          weaponHold: 0,
          swapFlash: 0,
          x: spawn.x,
          y: spawn.y,
          vx: 0,
          vy: 0,
          floorIndex: spawn.floorIndex,
          dir: spawn.dir,
          angle: 0,
          targetSlot: null,
          goal: null,
          thinkAt: 0,
          jumpAt: 0,
          dashAt: between(0.12, 0.42),
          burstUntil: 0,
          reloadAt: between(0.14, 0.35),
          dodgeAt: 0,
          stunUntil: 0,
          dropUntil: 0,
          invUntil: 0,
          swingUntil: 0,
          swingStruck: false,
          fireUntil: 0,
          burstLeft: 0,
          burstNextAt: 0,
          burstAngle: 0,
          closeAt: 0,
          run: 0,
          airJumps: 1,
          fumbleUntil: 0,
          dazed: false,
          idleTime: 0,
          lastProgress: input.progress,
          lastErrorPulse: input.errorPulse ?? 0,
          hitFlash: 0,
          koLaunched: false,
          koHidden: false,
          trail: [],
        };
      } else {
        fighter.id = input.id;
        fighter.name = input.name;
        fighter.isSelf = input.isSelf;
        fighter.connected = input.connected;
        fighter.ready = input.ready;
        fighter.finished = input.finished;
        fighter.left = input.left;
        fighter.progress = input.progress;
        fighter.wpm = input.wpm;
        fighter.accuracy = input.accuracy;
      }

      const incomingErrors = input.errorPulse ?? fighter.lastErrorPulse;

      if (telemetry.phase === 'racing' && incomingErrors > fighter.lastErrorPulse) {
        fighter.fumbleUntil = Math.max(fighter.fumbleUntil, state.clock + 0.38);
        fighter.swingUntil = 0;
        fighter.burstLeft = 0;
        emitSparks(fighter.x, fighter.y - 14, '#ff929f', 6, 75, 220);
      }

      fighter.lastErrorPulse = incomingErrors;

      if (telemetry.phase === 'racing' && !fighter.finished && fighter.connected && !fighter.left) {
        if (Math.abs(fighter.progress - fighter.lastProgress) < 0.01 && fighter.wpm < 3) {
          fighter.idleTime += dt;
        } else {
          fighter.idleTime = 0;
        }

        fighter.dazed = fighter.idleTime > 1.5;
      } else {
        fighter.idleTime = 0;
        fighter.dazed = false;
      }

      fighter.lastProgress = fighter.progress;

      // Weapon progression with start-of-race cap and hysteresis hold so brief dips don't flicker weapons.
      const cap = weaponCapForElapsed(telemetry.elapsedMs);
      const rawTier = Math.min(cap, weaponTierForWpm(fighter.wpm));

      if (telemetry.phase === 'waiting' || telemetry.phase === 'countdown') {
        fighter.weaponTier = Math.min(cap, rawTier);
        fighter.weaponHold = 0;
      } else if (rawTier > fighter.weaponTier) {
        fighter.weaponHold = Math.max(0, fighter.weaponHold) + dt;

        if (fighter.weaponHold >= 0.65) {
          fighter.weaponTier = rawTier;
          fighter.weaponHold = 0;
          fighter.swapFlash = 0.35;
          emitSparks(fighter.x, fighter.y - 10, fighter.faction.primary, 8, 95, 140);
        }
      } else if (rawTier < fighter.weaponTier) {
        const currentFloor = WEAPONS[fighter.weaponTier]?.minWpm ?? 0;

        if (fighter.wpm < currentFloor - 4) {
          fighter.weaponHold = Math.min(0, fighter.weaponHold) - dt;

          if (fighter.weaponHold <= -1.35) {
            fighter.weaponTier = rawTier;
            fighter.weaponHold = 0;
            fighter.swapFlash = 0.25;
          }
        } else {
          fighter.weaponHold = 0;
        }
      } else {
        fighter.weaponHold = 0;
      }

      fighter.swapFlash = Math.max(0, fighter.swapFlash - dt);
      fighter.hitFlash = Math.max(0, fighter.hitFlash - dt);
      nextFighters.push(fighter);
    }

    state.fighters = nextFighters;

    // Derive standing, momentum, form, and leader dominance from live race telemetry.
    const active = state.fighters.filter((f) => f.connected && !f.left);

    if (active.length >= 2) {
      for (const fighter of active) {
        let sumProgress = 0;
        let sumWpm = 0;
        let count = 0;

        for (const other of active) {
          if (other === fighter) continue;
          sumProgress += other.progress;
          sumWpm += other.wpm;
          count += 1;
        }

        const meanProgress = count > 0 ? sumProgress / count : fighter.progress;
        const meanWpm = count > 0 ? sumWpm / count : fighter.wpm;
        fighter.standing = clamp((fighter.progress - meanProgress) / 14, -1, 1);
        fighter.momentum = fighter.finished ? 1 : clamp((fighter.wpm - meanWpm) / 36, -1, 1);
        const baseForm = clamp(0.5 + 0.34 * fighter.standing + 0.18 * fighter.momentum, 0.08, 0.96);
        fighter.form = fighter.dazed ? baseForm * 0.38 : baseForm;
      }

      const ordered = [...active].sort((a, b) => (b.finished ? 1000 : 0) + b.progress - ((a.finished ? 1000 : 0) + a.progress) || b.wpm - a.wpm);
      const top = ordered[0]!;
      const runnerUp = ordered[1]!;
      const gap = Math.max(0, top.progress - runnerUp.progress);
      state.leaderGap = gap;

      const prevLeader = state.leaderSlot;
      let nextLeader: FighterSlot | null = prevLeader;

      if (telemetry.phase === 'finished' && telemetry.winnerSlots && telemetry.winnerSlots.length === 1) {
        const winSlot = telemetry.winnerSlots[0];
        nextLeader = winSlot === 1 || winSlot === 2 || winSlot === 3 || winSlot === 4 ? winSlot : top.slot;
      } else if (telemetry.phase === 'waiting' || telemetry.phase === 'countdown') {
        nextLeader = null;
      } else if (gap >= 0.8 || top.finished) {
        nextLeader = top.slot;
      } else if (gap < 0.35) {
        nextLeader = null;
      }

      if (nextLeader !== null && nextLeader !== prevLeader && telemetry.phase !== 'waiting') {
        const leaderFighter = state.fighters.find((f) => f.slot === nextLeader);
        const newColor = factionForSlot(nextLeader).primary;
        const oldColor = prevLeader !== null ? factionForSlot(prevLeader).primary : null;

        state.tideWave = {
          originX: leaderFighter ? leaderFighter.x : layout.width * 0.5,
          originY: leaderFighter ? leaderFighter.y - 10 : layout.height * 0.5,
          color: newColor,
          oldColor,
          oldStrength: state.dominance,
          progress: 0,
        };
      }

      state.leaderSlot = nextLeader;
      const targetDominance = nextLeader === null ? 0 : telemetry.phase === 'finished' ? 1 : clamp(0.22 + (gap / 14) * 0.78, 0.22, 1);
      state.dominance += (targetDominance - state.dominance) * Math.min(1, dt * 4.5);
    } else if (active.length === 1) {
      state.leaderSlot = telemetry.phase === 'racing' || telemetry.phase === 'finished' ? active[0]!.slot : null;
      state.leaderGap = 0;
      state.dominance = state.leaderSlot ? 0.45 : 0;
    } else {
      state.leaderSlot = null;
      state.leaderGap = 0;
      state.dominance = 0;
    }

    // Trigger finish-only knockout once the race ends.
    if (telemetry.phase === 'finished' && !state.finisherTriggered) {
      state.finisherTriggered = true;
      state.finishClock = state.clock;
      state.projectiles = [];
      state.beams = [];
      state.flash = 0.16;
      state.shake = 3.2;

      const explicitWinners = (telemetry.winnerSlots ?? []).filter((slot): slot is FighterSlot => slot === 1 || slot === 2 || slot === 3 || slot === 4);

      if (explicitWinners.length) {
        state.winnerSlots = explicitWinners;
      } else if (state.leaderSlot) {
        state.winnerSlots = [state.leaderSlot];
      } else if (active.length) {
        state.winnerSlots = [active[0]!.slot];
      }

      for (const fighter of state.fighters) {
        if (state.winnerSlots.includes(fighter.slot)) {
          fighter.vy = -245;
          fighter.vx *= 0.2;
          fighter.floorIndex = -1;
          fighter.swingUntil = 0;
          fighter.fireUntil = 0;
          emitSparks(fighter.x, fighter.y - 12, fighter.faction.primary, 24, 185, 160, 2);
        } else {
          const knockDir = fighter.x < layout.width * 0.5 ? -1 : 1;
          fighter.vx = knockDir * 810;
          fighter.vy = -445;
          fighter.floorIndex = -1;
          fighter.koLaunched = true;
          const winColor = factionForSlot(state.winnerSlots[0] ?? 1).primary;
          emitSparks(fighter.x, fighter.y - 10, winColor, 36, 250, 260, 2);
        }
      }
    } else if (telemetry.phase !== 'finished' && state.finisherTriggered) {
      state.finisherTriggered = false;
      state.finishClock = -1;
      state.winnerSlots = [];

      for (const fighter of state.fighters) {
        fighter.koLaunched = false;
        fighter.koHidden = false;
      }
    }
  };

  const thinkFighter = (fighter: ArenaFighter, activeFighters: readonly ArenaFighter[], keepFinishedInFight: boolean) => {
    const weapon = WEAPONS[fighter.weaponTier] ?? WEAPONS[0]!;
    const ranged = weapon.kind !== 'melee';
    const surging = fighter.momentum > 0.16;
    const skilled = fighter.slot === state.leaderSlot || fighter.form >= 0.56;

    let bestTarget: ArenaFighter | null = null;
    let bestScore = Infinity;

    for (const candidate of activeFighters) {
      if (candidate === fighter || (!keepFinishedInFight && candidate.finished)) continue;
      let score = Math.hypot(candidate.x - fighter.x, candidate.y - fighter.y) * between(0.72, 1.32);

      if (candidate.slot === fighter.targetSlot) score -= 22;

      if (candidate.slot === state.leaderSlot) score -= surging ? 170 : 32;

      if (score < bestScore) {
        bestScore = score;
        bestTarget = candidate;
      }
    }

    fighter.targetSlot = bestTarget ? bestTarget.slot : null;
    fighter.thinkAt = state.clock + between(0.09, 0.21);

    if (!bestTarget) return;

    const dx = bestTarget.x - fighter.x;
    const dy = bestTarget.y - fighter.y;
    const facing: 1 | -1 = dx < 0 ? -1 : dx > 0 ? 1 : fighter.dir;

    if (!ranged && state.clock - fighter.closeAt > 1.0 && fighter.dashAt < state.clock) {
      const leadTime = clamp(Math.hypot(dx, dy) / 765, 0.035, 0.2);

      if (dy > 20 && fighter.floorIndex >= 0) fighter.dropUntil = state.clock + 0.2;
      fighter.invUntil = state.clock + 0.14;
      dashFighter(fighter, dx + bestTarget.vx * leadTime, dy + bestTarget.vy * leadTime * 0.6 - 6, surging ? 790 : 735);

      return;
    }

    if (
      !fighter.goal
      || fighter.goal.until < state.clock
      || (Math.abs(fighter.x - fighter.goal.x) < 10 && Math.abs(fighter.y - fighter.goal.y) < 20)
    ) {
      const wantedX = bestTarget.x - facing * (ranged ? between(96, 196) : between(0, 26));
      let bestGoal: FighterGoal | null = null;
      let bestCost = Infinity;

      for (let idx = 0; idx < layout.platforms.length; idx += 1) {
        const p = layout.platforms[idx]!;
        const px = clamp(wantedX, p.x + 8, p.x + p.w - 8);
        let cost = Math.abs(wantedX - px) + Math.abs(p.y - bestTarget.y + (ranged ? 42 : 0)) * 0.7 + between(-44, 56);

        if (idx === fighter.floorIndex) cost += 54;

        if (cost < bestCost) {
          bestCost = cost;
          bestGoal = { x: px, y: p.y, until: state.clock + between(0.35, 0.92) };
        }
      }

      fighter.goal = bestGoal;
    }

    // Evasive dash against incoming shots or close melee threat (leading/higher-form fighter dodges much better).
    const threat = state.projectiles.find(
      (shot) =>
        shot.ownerSlot !== fighter.slot
        && Math.hypot(fighter.x - shot.x, fighter.y - 8 - shot.y) < 88
        && shot.vx * (fighter.x - shot.x) + shot.vy * (fighter.y - 8 - shot.y) > 0,
    );

    const dodgeChance = fighter.dazed ? 0.06 : clamp(0.18 + fighter.form * 0.72, 0.18, 0.88);

    if (fighter.dodgeAt < state.clock && (threat || (!ranged && Math.abs(dx) < 34 && Math.abs(dy) < 26)) && rng() < dodgeChance) {
      fighter.dodgeAt = state.clock + between(0.42, 0.94);
      fighter.invUntil = state.clock + 0.1;
      const evadeX = fighter.x < 42 ? 1 : fighter.x > layout.width - 42 ? -1 : -facing;
      const evadeY = fighter.y > 70 ? -0.82 : 0.45;
      dashFighter(fighter, evadeX, evadeY, 460);

      return;
    }

    // Drop through elevated ledges to pursue targets below.
    if (fighter.floorIndex >= 0 && fighter.dropUntil < state.clock && dy > 28 && (Math.abs(dx) < 96 || rng() < 0.4)) {
      const currentPlatform = layout.platforms[fighter.floorIndex];

      if (currentPlatform && !currentPlatform.isFloor) {
        fighter.dropUntil = state.clock + 0.14;
        fighter.floorIndex = -1;
        fighter.vy = 145;

        return;
      }
    }

    const canJump = fighter.floorIndex >= 0 || (fighter.airJumps > 0 && fighter.vy > -60);
    const goalY = fighter.goal ? fighter.goal.y : fighter.y;

    if (fighter.jumpAt < state.clock && canJump && fighter.y > 54 && (dy < -22 || goalY < fighter.y - 28 || (fighter.floorIndex >= 0 && rng() < 0.46))) {
      const climb = clamp(Math.max(fighter.y - goalY, -dy) + between(14, 46), 44, 136);

      if (fighter.floorIndex < 0) fighter.airJumps -= 1;
      fighter.vy = -Math.sqrt(2 * GRAVITY * climb);
      fighter.floorIndex = -1;
      fighter.jumpAt = state.clock + between(0.21, 0.48);
      emitSparks(fighter.x, fighter.y, fighter.faction.primary, 5, 48);
    } else if (fighter.dashAt < state.clock && Math.abs(dx) > 64 && rng() < (skilled || surging ? 0.74 : 0.46)) {
      const dashDx = ranged && Math.abs(dx) < 120 && fighter.goal ? fighter.goal.x - fighter.x : dx;
      const dashDy = ranged && fighter.goal ? fighter.goal.y - fighter.y : dy - 12;
      dashFighter(fighter, dashDx, dashDy, skilled || surging ? 668 : 580);
    }
  };

  const fireProjectileVolley = (fighter: ArenaFighter, weapon: WeaponSpec, angle: number) => {
    const ux = Math.cos(angle);
    const uy = Math.sin(angle);
    const muzzleX = fighter.x + ux * 9;
    const muzzleY = fighter.y - 9 + uy * 9;
    fighter.angle = angle;
    fighter.fireUntil = state.clock + 0.11;

    if (weapon.kind === 'beam') {
      // Piercing railgun laser beam traced across the arena.
      const maxLen = weapon.reach;
      const endX = clamp(muzzleX + ux * maxLen, 4, layout.width - 4);
      const endY = clamp(muzzleY + uy * maxLen, 4, layout.floorY);

      state.beams.push({
        ownerSlot: fighter.slot,
        color: fighter.faction.primary,
        x0: muzzleX,
        y0: muzzleY,
        x1: endX,
        y1: endY,
        life: 0.18,
        maxLife: 0.18,
        width: 3,
      });

      const segX = endX - muzzleX;
      const segY = endY - muzzleY;
      const segLenSq = segX * segX + segY * segY || 1;

      for (const victim of state.fighters) {
        if (victim === fighter || victim.invUntil > state.clock || !victim.connected || victim.left) continue;
        const proj = clamp(((victim.x - muzzleX) * segX + (victim.y - 9 - muzzleY) * segY) / segLenSq, 0, 1);
        const nearX = muzzleX + segX * proj;
        const nearY = muzzleY + segY * proj;

        if (Math.hypot(victim.x - nearX, victim.y - 9 - nearY) < 14) {
          applyHit(fighter, victim, ux, uy, weapon.knockback);
        }
      }
    } else {
      const count = weapon.spreadCount;

      for (let i = 0; i < count; i += 1) {
        const offset = count > 1 ? (i - (count - 1) * 0.5) * 0.15 : 0;
        const rad = angle + offset;
        state.projectiles.push({
          ownerSlot: fighter.slot,
          color: fighter.faction.primary,
          x: muzzleX,
          y: muzzleY,
          vx: weapon.projectileSpeed * Math.cos(rad),
          vy: weapon.projectileSpeed * Math.sin(rad),
          age: 0,
          tier: weapon.tier,
          bounced: false,
        });
      }
    }

    fighter.vx -= ux * weapon.recoil;
    fighter.vy -= uy * Math.min(62, weapon.recoil * 0.65);
    emitSparks(muzzleX + ux * 3, muzzleY + uy * 3, fighter.faction.primary, 4, 72, 0);
  };

  const attackFighter = (fighter: ArenaFighter, target: ArenaFighter) => {
    const weapon = WEAPONS[fighter.weaponTier] ?? WEAPONS[0]!;
    const dx = target.x - fighter.x;
    const dy = target.y - fighter.y;
    const distance = Math.hypot(dx, dy);

    if (dx !== 0) fighter.dir = dx < 0 ? -1 : 1;

    if (distance < 36) fighter.closeAt = state.clock;

    if (fighter.burstLeft > 0 && fighter.burstNextAt <= state.clock) {
      fighter.burstLeft -= 1;
      fighter.burstNextAt = state.clock + 0.068;
      const jitter = between(-0.04, 0.04);
      fireProjectileVolley(fighter, weapon, fighter.burstAngle + jitter);

      return;
    }

    if (fighter.reloadAt > state.clock) return;

    const reloadScale = clamp(1.16 - fighter.form * 0.34, 0.78, 1.18);

    if (weapon.kind === 'melee') {
      if (distance < 68) {
        if (distance > 22 && fighter.dashAt < state.clock) dashFighter(fighter, dx, dy, 495);

        if (distance < weapon.reach + 8) {
          fighter.swingUntil = state.clock + 0.135;
          fighter.swingStruck = false;
          fighter.angle = Math.atan2(dy, dx);
          fighter.reloadAt = state.clock + between(weapon.reloadMin, weapon.reloadMax) * reloadScale;
        }
      }

      return;
    }

    if (distance < weapon.reach) {
      const leadWeight = clamp(0.36 + fighter.form * 0.5, 0.36, 0.86);
      const spread = clamp(0.22 - fighter.form * 0.18, 0.04, 0.22);
      const travelTime = weapon.projectileSpeed > 0 ? distance / weapon.projectileSpeed : 0;
      const lead = travelTime * leadWeight;
      const aimAngle = Math.atan2(dy + target.vy * lead * 0.55, dx + target.vx * lead) + between(-spread, spread);

      fireProjectileVolley(fighter, weapon, aimAngle);

      if (weapon.burst > 1) {
        fighter.burstLeft = weapon.burst - 1;
        fighter.burstNextAt = state.clock + 0.068;
        fighter.burstAngle = aimAngle;
      }

      fighter.reloadAt = state.clock + between(weapon.reloadMin, weapon.reloadMax) * reloadScale;
    }
  };

  const integrateFighter = (fighter: ArenaFighter) => {
    const oldY = fighter.y;
    fighter.vy += GRAVITY * FIXED_DT;
    fighter.vx *= fighter.burstUntil > state.clock ? 0.997 : 0.986;
    fighter.x += fighter.vx * FIXED_DT;
    fighter.y += fighter.vy * FIXED_DT;
    fighter.floorIndex = -1;

    if (state.finisherTriggered && fighter.koLaunched) {
      if (fighter.x < -40 || fighter.x > layout.width + 40 || fighter.y > layout.height + 40) {
        fighter.koHidden = true;
      }

      return;
    }

    if (fighter.x < 11 || fighter.x > layout.width - 11) {
      fighter.x = clamp(fighter.x, 11, layout.width - 11);
      fighter.vx *= -0.72;
      fighter.airJumps = 1;
      fighter.thinkAt = state.clock;
    }

    if (fighter.y < 30) {
      fighter.y = 30;
      fighter.vy = Math.abs(fighter.vy) * 0.38;
    }

    if (fighter.vy >= 0) {
      for (let idx = 0; idx < layout.platforms.length; idx += 1) {
        const p = layout.platforms[idx]!;

        if (oldY > p.y + 0.02 || fighter.y < p.y || fighter.x < p.x || fighter.x > p.x + p.w) continue;

        if (!p.isFloor && fighter.dropUntil > state.clock) continue;

        if (fighter.vy > 170) emitSparks(fighter.x, p.y, fighter.faction.primary, 5, 56);
        fighter.floorIndex = idx;
        fighter.y = p.y;
        fighter.vy = 0;
        fighter.airJumps = 1;

        if (
          state.phase === 'racing'
          && !state.finisherTriggered
          && layout.vents.some((vent) => vent.y === p.y && Math.abs(fighter.x - vent.x) < 13)
        ) {
          fighter.vy = -665;
          fighter.floorIndex = -1;
          emitSparks(fighter.x, fighter.y, fighter.faction.primary, 13, 108);
        }

        break;
      }
    }

    fighter.run += Math.abs(fighter.vx) * FIXED_DT;
  };

  const stepPhysics = () => {
    state.clock += FIXED_DT;

    const activeFighters = state.fighters.filter((f) => f.connected && !f.left);
    const canFight = state.phase === 'racing' && !state.finisherTriggered && activeFighters.length >= 2;
    const unfinishedCount = activeFighters.reduce((sum, f) => sum + (f.finished ? 0 : 1), 0);
    const keepFinishedInFight = unfinishedCount < 2;

    for (const fighter of activeFighters) {
      if (fighter.trail.length >= TRAIL_LIMIT) fighter.trail.shift();
      fighter.trail.push({ x: fighter.x, y: fighter.y - 9 });

      if (canFight && (keepFinishedInFight || !fighter.finished) && fighter.stunUntil <= state.clock && fighter.fumbleUntil <= state.clock) {
        if (fighter.dazed) {
          fighter.vx *= 0.92;
        } else {
          if (fighter.thinkAt <= state.clock) thinkFighter(fighter, activeFighters, keepFinishedInFight);

          const target = activeFighters.find((candidate) => candidate.slot === fighter.targetSlot && (keepFinishedInFight || !candidate.finished)) ?? null;

          if (target) {
            const weapon = WEAPONS[fighter.weaponTier] ?? WEAPONS[0]!;
            const ranged = weapon.kind !== 'melee';
            const dx = target.x - fighter.x;
            let goalX = ranged && fighter.goal ? fighter.goal.x : target.x + clamp(target.vx * 0.09, -24, 24);

            if (ranged && (Math.abs(dx) < 78 || Math.abs(dx) > 235)) {
              goalX = target.x - Math.sign(dx || 1) * 148;
            }

            if (ranged && (goalX < 20 || goalX > layout.width - 20) && Math.abs(dx) < 115) {
              goalX = target.x + Math.sign(dx || 1) * 127;

              if (fighter.dashAt < state.clock) {
                dashFighter(fighter, dx, fighter.y > 92 ? -32 : 18, 605);
              }
            }

            if (fighter.burstUntil <= state.clock) {
              const speedCap = 290 + fighter.form * 95;
              const wantVx = clamp((goalX - fighter.x) * 8, -speedCap, speedCap);
              fighter.vx += clamp(wantVx - fighter.vx, -18, 18);
            }

            attackFighter(fighter, target);

            if (fighter.swingUntil > state.clock && !fighter.swingStruck) {
              for (const victim of activeFighters) {
                if (victim === fighter || victim.invUntil > state.clock || (!keepFinishedInFight && victim.finished)) continue;
                const vx = victim.x - fighter.x;
                const vy = victim.y - fighter.y;

                if (Math.hypot(vx, vy) < weapon.reach && vx * fighter.dir > -6) {
                  const meleeForce = weapon.knockback * (0.86 + fighter.form * 0.28);
                  applyHit(fighter, victim, vx, vy, meleeForce);
                  fighter.swingStruck = true;
                  break;
                }
              }
            }
          }
        }
      } else if (state.phase === 'waiting' || state.phase === 'countdown') {
        fighter.vx *= 0.9;
        fighter.swingUntil = 0;
        fighter.fireUntil = 0;

        if (fighter.ready && fighter.floorIndex >= 0 && fighter.jumpAt < state.clock) {
          fighter.vy = -215;
          fighter.floorIndex = -1;
          fighter.jumpAt = state.clock + between(1.3, 2.3);
        }
      } else if (!fighter.koLaunched) {
        fighter.vx *= 0.93;
        fighter.swingUntil = 0;
        fighter.fireUntil = 0;
      }

      integrateFighter(fighter);
    }

    // Fighter-to-fighter elastic separation so sprites never stack on top of each other.
    if (!state.finisherTriggered) {
      for (let i = 0; i < activeFighters.length; i += 1) {
        for (let j = i + 1; j < activeFighters.length; j += 1) {
          const a = activeFighters[i]!;
          const b = activeFighters[j]!;

          if (Math.abs(a.y - b.y) > 15) continue;
          const d = b.x - a.x;

          if (Math.abs(d) > 12) continue;
          const sign = d < 0 ? -1 : 1;
          const sep = (12 - Math.abs(d)) * 0.5 * sign;
          a.x = clamp(a.x - sep, 11, layout.width - 11);
          b.x = clamp(b.x + sep, 11, layout.width - 11);
          const rel = (a.vx - b.vx) * sign;

          if (rel > 0) {
            a.vx -= rel * 0.7 * sign;
            b.vx += rel * 0.7 * sign;
          }
        }
      }
    }

    // Update projectiles with gravity (plasma), ledge bounce/break, and collision hits.
    const nextProjectiles: ArenaProjectile[] = [];

    for (const shot of state.projectiles) {
      const prevY = shot.y;
      shot.x += shot.vx * FIXED_DT;
      shot.y += shot.vy * FIXED_DT;
      shot.age += FIXED_DT;

      if (shot.tier === 7) shot.vy += 235 * FIXED_DT;

      let alive = shot.age < 1.3 && shot.x >= 0 && shot.x < layout.width && shot.y > 0 && shot.y < layout.floorY;

      if (alive && shot.vy > 0 && shot.age > 0.025) {
        for (const p of layout.platforms) {
          if (shot.y < p.y || prevY >= p.y || shot.x < p.x || shot.x > p.x + p.w) continue;
          emitSparks(shot.x, p.y, shot.color, 6, 72);

          if (shot.bounced || shot.tier === 9) {
            alive = false;
          } else {
            shot.bounced = true;
            shot.y = p.y - 0.1;
            shot.vy *= -0.86;
            shot.vx *= 0.88;
          }

          break;
        }
      }

      if (alive) {
        const owner = activeFighters.find((f) => f.slot === shot.ownerSlot);

        for (const victim of activeFighters) {
          if (victim.slot === shot.ownerSlot || victim.invUntil > state.clock || (!keepFinishedInFight && victim.finished)) continue;

          if (Math.hypot(shot.x - victim.x, shot.y - victim.y + 9) < (shot.tier >= 7 ? 13 : 10)) {
            if (owner) {
              const w = WEAPONS[shot.tier] ?? WEAPONS[5]!;
              applyHit(owner, victim, shot.vx, shot.vy, w.knockback);
            }

            alive = false;
            break;
          }
        }
      }

      if (alive) nextProjectiles.push(shot);
    }

    state.projectiles = nextProjectiles;

    // Decay railgun beams and particle sparks.
    const nextBeams: ArenaBeam[] = [];

    for (const beam of state.beams) {
      beam.life -= FIXED_DT;

      if (beam.life > 0) nextBeams.push(beam);
    }

    state.beams = nextBeams;

    const nextSparks: ArenaSpark[] = [];

    for (const spark of state.sparks) {
      spark.x += spark.vx * FIXED_DT;
      spark.y += spark.vy * FIXED_DT;
      spark.vy += spark.gravity * FIXED_DT;
      spark.life -= FIXED_DT;

      if (spark.life > 0 && spark.y < layout.floorY + 2) nextSparks.push(spark);
    }

    state.sparks = nextSparks;

    if (state.tideWave) {
      state.tideWave.progress += FIXED_DT / 0.55;

      if (state.tideWave.progress >= 1) state.tideWave = null;
    }

    state.shake = Math.max(0, state.shake - FIXED_DT * 9);
    state.flash = Math.max(0, state.flash - FIXED_DT);
  };

  return {
    state,
    step(telemetry: ArenaTelemetry, dtSeconds: number): ArenaState {
      const clampedDt = clamp(Number.isFinite(dtSeconds) ? dtSeconds : 0, 0, MAX_STEP_DT);
      syncRoster(telemetry, clampedDt);
      accumulator += clampedDt;

      while (accumulator >= FIXED_DT) {
        stepPhysics();
        accumulator -= FIXED_DT;
      }

      state.statusText = buildStatusText(state);

      return state;
    },
    snapshotStatic(telemetry: ArenaTelemetry): ArenaState {
      syncRoster(telemetry, 0.25);
      state.projectiles = [];
      state.beams = [];
      state.sparks = [];
      state.tideWave = null;
      state.shake = 0;
      state.flash = 0;

      const total = Math.max(2, state.fighters.length);

      for (const fighter of state.fighters) {
        const spawn = spawnPositionForSlot(layout, fighter.slot, total);
        fighter.x = spawn.x;
        fighter.y = spawn.y;
        fighter.vx = 0;
        fighter.vy = 0;
        fighter.floorIndex = spawn.floorIndex;
        fighter.dir = spawn.dir;
        fighter.trail = [];
        fighter.weaponTier = weaponTierForWpm(fighter.wpm);
        fighter.koHidden = state.phase === 'finished' && !state.winnerSlots.includes(fighter.slot);
      }

      state.statusText = buildStatusText(state);

      return state;
    },
  };
}

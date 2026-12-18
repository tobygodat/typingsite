import { createRng } from './arena-sim.js';
import type { CompactTrace, RacePlayer } from './network-race.js';
import type { FighterSlot } from './arena-sim.js';

export type BotArchetype = 'steady' | 'sprinter' | 'closer' | 'streaky' | 'glass-cannon' | 'clutch';

export type BotRole = 'rival' | 'pacesetter' | 'underdog';

export interface BotProfile {
  slot: FighterSlot;
  name: string;
  archetype: BotArchetype;
  role: BotRole;
  targetWpm: number;
  accuracy: number;
  startDelayMs: number;
  burstPeriodMs: number;
  burstPhase: number;
}

export interface BotLiveMetrics {
  slot: FighterSlot;
  name: string;
  archetype: BotArchetype;
  progress: number;
  wpm: number;
  rollingWpm: number;
  accuracy: number;
  keystrokes: number;
  errors: number;
  finished: boolean;
  elapsed: number | null;
  typed: string;
}

export interface BotMatchConfig {
  seed: string;
  passage: string;
  durationMs: number;
  anchorWpm: number;
  botCount?: 1 | 2 | 3;
}

const BOT_NAMES: readonly string[] = [
  'Milo', 'Kestrel', 'Taro', 'Sable', 'Vesper', 'Bram', 'Nori',
  'Wren', 'Cinder', 'Echo', 'Rowan', 'Pip', 'Juno', 'Flint',
];

const QWERTY_NEIGHBORS = new Map<string, string>([
  ['a', 'qwsz'], ['b', 'vghn'], ['c', 'xdfv'], ['d', 'erfcxs'], ['e', 'wsdr'], ['f', 'rtgvcd'],
  ['g', 'tyhbvf'], ['h', 'yujnbg'], ['i', 'ujko'], ['j', 'uikmnh'], ['k', 'iolmj'], ['l', 'opk'],
  ['m', 'njk'], ['n', 'bhjm'], ['o', 'iklp'], ['p', 'ol'], ['q', 'wa'], ['r', 'edft'],
  ['s', 'wedxza'], ['t', 'rfgy'], ['u', 'yhji'], ['v', 'cfgb'], ['w', 'qase'], ['x', 'zsdc'],
  ['y', 'tghu'], ['z', 'asx'],
]);

const FAST_WORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had',
  'her', 'was', 'one', 'our', 'out', 'day', 'get', 'has', 'him', 'his',
  'how', 'man', 'new', 'now', 'old', 'see', 'two', 'way', 'who', 'did',
  'to', 'of', 'in', 'is', 'it', 'on', 'at', 'by', 'as', 'or', 'an', 'be',
]);

const ROLLING_WINDOW_MS = 3500;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function hashString(text: string): number {
  let h = 2166136261;

  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }

  return h >>> 0;
}

export function estimateBotAnchorWpm(options: { recentWpms?: readonly number[]; rating?: number | null }): number {
  const clean = (options.recentWpms ?? []).filter((wpm) => Number.isFinite(wpm) && wpm >= 15 && wpm <= 260);

  if (clean.length) {
    const sorted = [...clean].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) * 0.5;

    return clamp(Math.round(median), 25, 220);
  }

  if (typeof options.rating === 'number' && Number.isFinite(options.rating)) {
    return clamp(Math.round(70 + ((options.rating - 1500) / 100) * 12), 30, 180);
  }

  return 68;
}

function pickFrom<T>(list: readonly T[], rng: () => number): T {
  return list[Math.floor(rng() * list.length)] ?? list[0]!;
}

function toSlot(index: number): FighterSlot {
  if (index === 2) return 2;

  if (index === 3) return 3;

  return 4;
}

export function createBotLobby(seed: string, anchorWpm: number, explicitCount?: 1 | 2 | 3): BotProfile[] {
  const rng = createRng(hashString(`lobby:${seed}`));
  const base = clamp(Math.round(anchorWpm), 22, 230);

  let count: 1 | 2 | 3;

  if (explicitCount) {
    count = explicitCount;
  } else {
    const roll = rng();
    count = roll < 0.25 ? 1 : roll < 0.6 ? 2 : 3;
  }

  const availableNames = [...BOT_NAMES];

  const takeName = (): string => {
    const idx = Math.floor(rng() * availableNames.length);
    const chosen = availableNames.splice(idx, 1)[0] ?? 'Racer';

    return `${chosen} (bot)`;
  };

  const roles: BotRole[] = count === 1
    ? [pickFrom(['rival', 'pacesetter', 'underdog'] as const, rng)]
    : count === 2
      ? ['rival', rng() < 0.55 ? 'pacesetter' : 'underdog']
      : ['rival', 'pacesetter', 'underdog'];

  const usedArchetypes = new Set<BotArchetype>();

  const pickArchetype = (pool: readonly BotArchetype[]): BotArchetype => {
    const fresh = pool.filter((item) => !usedArchetypes.has(item));
    const chosen = pickFrom(fresh.length ? fresh : pool, rng);
    usedArchetypes.add(chosen);

    return chosen;
  };

  const profiles: BotProfile[] = [];

  for (let i = 0; i < count; i += 1) {
    const role = roles[i] ?? 'rival';
    let archetype: BotArchetype;
    let factor: number;
    let accuracy: number;

    if (role === 'rival') {
      archetype = pickArchetype(['clutch', 'steady', 'streaky', 'closer']);
      factor = 0.96 + rng() * 0.09;
      accuracy = 95 + rng() * 3.6;
    } else if (role === 'pacesetter') {
      archetype = pickArchetype(['sprinter', 'glass-cannon', 'streaky', 'clutch']);
      factor = 1.04 + rng() * 0.13;
      accuracy = archetype === 'glass-cannon' ? 90.5 + rng() * 3.5 : 94 + rng() * 4;
    } else {
      archetype = pickArchetype(['closer', 'streaky', 'steady', 'clutch']);
      factor = 0.84 + rng() * 0.13;
      accuracy = 94.5 + rng() * 4;
    }

    profiles.push({
      slot: toSlot(i + 2),
      name: takeName(),
      archetype,
      role,
      targetWpm: clamp(Math.round(base * factor), 18, 245),
      accuracy: Math.round(accuracy * 10) / 10,
      startDelayMs: Math.round(190 + rng() * 340),
      burstPeriodMs: Math.round(3200 + rng() * 3400),
      burstPhase: rng() * Math.PI * 2,
    });
  }

  return profiles;
}

interface PendingKey {
  char: string;
  isError: boolean;
  isBackspace: boolean;
  delayMs: number;
}

interface BotRuntime {
  profile: BotProfile;
  rng: () => number;
  nextEventMs: number;
  lastKeyMs: number;
  cursor: number;
  typed: string;
  keystrokes: number;
  errors: number;
  finished: boolean;
  elapsed: number | null;
  ouDrift: number;
  pending: PendingKey[];
  keys: string[];
  steps: number[];
  correctTimes: number[];
}

function typoCharFor(expected: string, rng: () => number): string {
  const lower = expected.toLowerCase();
  const neighbors = QWERTY_NEIGHBORS.get(lower);

  if (!neighbors || !neighbors.length) return expected === ' ' ? 'n' : 'e';
  const picked = neighbors[Math.floor(rng() * neighbors.length)] ?? 'e';

  return expected !== lower ? picked.toUpperCase() : picked;
}

function wordAt(passage: string, index: number): string {
  let start = index;

  while (start > 0 && passage[start - 1] !== ' ') start -= 1;
  let end = index;

  while (end < passage.length && passage[end] !== ' ') end += 1;

  return passage.slice(start, end).toLowerCase();
}

function archetypeMultiplier(profile: BotProfile, progressFrac: number, elapsedMs: number, playerGapPct: number): number {
  switch (profile.archetype) {
    case 'steady':
      return 1 + Math.sin(elapsedMs / profile.burstPeriodMs + profile.burstPhase) * 0.05;
    case 'sprinter':
      return progressFrac < 0.35 ? 1.17 - progressFrac * 0.14 : 1.12 - (progressFrac - 0.35) * 0.34;
    case 'closer':
      return progressFrac < 0.55 ? 0.9 + progressFrac * 0.16 : 0.99 + (progressFrac - 0.55) * 0.52;
    case 'streaky':
      return 1 + Math.sin((elapsedMs / profile.burstPeriodMs) * Math.PI * 2 + profile.burstPhase) * 0.17;
    case 'glass-cannon':
      return 1.1 + Math.sin((elapsedMs / profile.burstPeriodMs) * Math.PI * 2 + profile.burstPhase) * 0.09;
    case 'clutch': {
      // Gently responds to gap against the human racer without feeling artificial or rubber-banded.
      const pressure = clamp(playerGapPct / 18, -1, 1) * 0.085;

      return 1 + pressure + Math.sin(elapsedMs / profile.burstPeriodMs + profile.burstPhase) * 0.06;
    }
  }
}

export function createBotMatchRunner(config: BotMatchConfig) {
  const passage = config.passage;
  const durationMs = Math.max(5000, config.durationMs);
  const profiles = createBotLobby(config.seed, config.anchorWpm, config.botCount);

  const runtimes: BotRuntime[] = profiles.map((profile) => ({
    profile,
    rng: createRng(hashString(`bot:${config.seed}:${profile.slot}`)),
    nextEventMs: profile.startDelayMs,
    lastKeyMs: 0,
    cursor: 0,
    typed: '',
    keystrokes: 0,
    errors: 0,
    finished: false,
    elapsed: null,
    ouDrift: 0,
    pending: [],
    keys: [],
    steps: [],
    correctTimes: [],
  }));

  const scheduleNextKey = (bot: BotRuntime, elapsedMs: number, playerProgressPct: number) => {
    if (bot.pending.length > 0 || bot.cursor >= passage.length) return;

    const expected = passage[bot.cursor]!;
    const timeFrac = clamp(elapsedMs / durationMs, 0, 1);
    const botProgressPct = passage.length > 0 ? (bot.cursor / passage.length) * 100 : 0;
    const playerGapPct = playerProgressPct - botProgressPct;

    // Mean-reverting Ornstein-Uhlenbeck pace wave so WPM fluctuates organically.
    const noise = (bot.rng() + bot.rng() - 1) * 0.08;
    bot.ouDrift = clamp(bot.ouDrift * 0.88 + noise, -0.18, 0.18);

    const mult = archetypeMultiplier(bot.profile, timeFrac, elapsedMs, playerGapPct) * (1 + bot.ouDrift);
    const liveWpm = clamp(bot.profile.targetWpm * mult, 14, 285);
    const baseMs = 60000 / (5 * liveWpm);

    // Word-level rhythm: short common words fly faster, word starts pause briefly.
    let rhythm = 1;
    const isWordStart = bot.cursor === 0 || passage[bot.cursor - 1] === ' ';

    if (expected === ' ') {
      rhythm = 1.08 + bot.rng() * 0.22;
    } else if (isWordStart) {
      const currentWord = wordAt(passage, bot.cursor);
      rhythm = FAST_WORDS.has(currentWord) ? 0.94 + bot.rng() * 0.16 : 1.15 + bot.rng() * 0.28;
    } else {
      const currentWord = wordAt(passage, bot.cursor);
      rhythm = FAST_WORDS.has(currentWord) ? 0.84 + bot.rng() * 0.18 : 0.9 + bot.rng() * 0.24;
    }

    if (bot.cursor > 0 && passage[bot.cursor - 1] === expected) rhythm *= 1.12;

    const jitter = 0.78 + (bot.rng() + bot.rng()) * 0.24;
    const keyDelay = clamp(Math.round(baseMs * rhythm * jitter), 28, 820);

    // Occasional realistic QWERTY typo followed by human error recognition, backspace, and retype.
    const errorRate = clamp((100 - bot.profile.accuracy) / 100, 0.008, 0.12);

    if (expected !== ' ' && bot.rng() < errorRate) {
      const wrong = typoCharFor(expected, bot.rng);
      const noticePause = Math.round(115 + bot.rng() * 145);
      const recoverDelay = clamp(Math.round(baseMs * (0.9 + bot.rng() * 0.35)), 34, 420);

      bot.pending.push(
        { char: wrong, isError: true, isBackspace: false, delayMs: keyDelay },
        { char: '\b', isError: false, isBackspace: true, delayMs: noticePause },
        { char: expected, isError: false, isBackspace: false, delayMs: recoverDelay },
      );

      return;
    }

    bot.pending.push({ char: expected, isError: false, isBackspace: false, delayMs: keyDelay });
  };

  const advanceBot = (bot: BotRuntime, targetMs: number, playerProgressPct: number) => {
    const limitMs = Math.min(targetMs, durationMs);
    let safety = 0;

    while (!bot.finished && bot.nextEventMs <= limitMs && safety < 200) {
      safety += 1;

      if (!bot.pending.length) scheduleNextKey(bot, bot.nextEventMs, playerProgressPct);
      const action = bot.pending.shift();

      if (!action) break;

      const at = Math.round(bot.nextEventMs);
      const delta = Math.max(0, at - bot.lastKeyMs);
      bot.lastKeyMs = at;
      bot.keys.push(action.char);
      bot.steps.push(delta);

      if (action.isBackspace) {
        bot.typed = bot.typed.slice(0, -1);
      } else {
        bot.keystrokes += 1;
        bot.typed += action.char;

        if (action.isError) {
          bot.errors += 1;
        } else {
          bot.cursor += 1;
          bot.correctTimes.push(at);

          if (bot.cursor >= passage.length) {
            bot.finished = true;
            bot.elapsed = at;
            break;
          }
        }
      }

      if (!bot.pending.length) scheduleNextKey(bot, at, playerProgressPct);
      const nextQueued = bot.pending[0];
      bot.nextEventMs = at + (nextQueued ? nextQueued.delayMs : 120);
    }

    if (!bot.finished && targetMs >= durationMs) {
      bot.finished = true;
      bot.elapsed = durationMs;
    }
  };

  const metricsOf = (bot: BotRuntime, elapsedMs: number): BotLiveMetrics => {
    const cleanMs = Math.min(Math.max(0, elapsedMs), bot.elapsed ?? durationMs);
    const correctChars = bot.cursor;
    const progress = passage.length > 0 ? clamp((correctChars / passage.length) * 100, 0, 100) : 0;
    const overallWpm = cleanMs >= 350 ? Math.round((correctChars / 5) / (cleanMs / 60000)) : 0;

    let rollingWpm = overallWpm;

    if (cleanMs >= 350) {
      const windowStart = Math.max(0, cleanMs - ROLLING_WINDOW_MS);
      const spanMs = Math.max(500, cleanMs - windowStart);
      let recentCorrect = 0;

      for (let i = bot.correctTimes.length - 1; i >= 0; i -= 1) {
        if (bot.correctTimes[i]! < windowStart) break;
        recentCorrect += 1;
      }

      const recent = (recentCorrect / 5) / (spanMs / 60000);
      rollingWpm = Math.max(0, Math.round(cleanMs < ROLLING_WINDOW_MS ? overallWpm * 0.65 + recent * 0.35 : recent * 0.78 + overallWpm * 0.22));
    }

    const accuracy = bot.keystrokes > 0
      ? clamp(Math.round(((bot.keystrokes - bot.errors) / bot.keystrokes) * 100), 0, 100)
      : 100;

    return {
      slot: bot.profile.slot,
      name: bot.profile.name,
      archetype: bot.profile.archetype,
      progress,
      wpm: overallWpm,
      rollingWpm,
      accuracy,
      keystrokes: bot.keystrokes,
      errors: bot.errors,
      finished: bot.finished,
      elapsed: bot.elapsed,
      typed: bot.typed,
    };
  };

  return {
    profiles,
    step(elapsedMs: number, playerProgressPct: number): BotLiveMetrics[] {
      const clamped = Math.max(0, elapsedMs);

      for (const bot of runtimes) {
        advanceBot(bot, clamped, playerProgressPct);
      }

      return runtimes.map((bot) => metricsOf(bot, clamped));
    },
    toRacePlayers(elapsedMs: number, playerProgressPct: number): RacePlayer[] {
      const metrics = this.step(elapsedMs, playerProgressPct);

      return metrics.map((m) => ({
        slot: m.slot,
        name: m.name,
        ready: true,
        finished: m.finished,
        connected: true,
        rematch: false,
        left: false,
        account: false,
        friend: false,
        typed: m.typed,
        progress: m.progress,
        elapsed: m.elapsed,
        wpm: m.wpm,
        accuracy: m.accuracy,
        keystrokes: m.keystrokes,
        errors: m.errors,
        checked: true,
      }));
    },
    liveMetrics(elapsedMs: number): BotLiveMetrics[] {
      const clamped = Math.max(0, elapsedMs);

      return runtimes.map((bot) => metricsOf(bot, clamped));
    },
    traceFor(slot: FighterSlot): CompactTrace | null {
      const bot = runtimes.find((entry) => entry.profile.slot === slot);

      if (!bot || !bot.keys.length) return null;

      return {
        v: 1,
        k: bot.keys.join(''),
        t: [...bot.steps],
        e: Math.round(bot.elapsed ?? durationMs),
      };
    },
  };
}

export type BotMatchRunner = ReturnType<typeof createBotMatchRunner>;

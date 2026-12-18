import { replayAttempt } from './typing.js';
import type { Attempt, AttemptEvent } from './typing.js';
import type { RaceRoom } from './multiplayer.js';
import type { ArenaFighterInput, ArenaPhase, ArenaTelemetry, FighterSlot } from './arena-sim.js';
import type { BotLiveMetrics } from './quick-match-bots.js';

const ROLLING_WINDOW_MS = 3500;

function toSlot(value: number): FighterSlot {
  if (value === 1 || value === 2 || value === 3 || value === 4) return value;

  return 1;
}

export interface LiveAttemptMetrics {
  progress: number;
  wpm: number;
  accuracy: number;
  mistakes: number;
}

export function rollingAttemptMetrics(attempt: Attempt | null, elapsedMs: number): LiveAttemptMetrics {
  if (!attempt || !attempt.text.length) return { progress: 0, wpm: 0, accuracy: 100, mistakes: 0 };

  const replay = replayAttempt(attempt);
  const progress = Math.max(0, Math.min(100, (replay.typed.length / attempt.text.length) * 100));
  const accuracy = replay.insertions > 0 ? Math.max(0, Math.min(100, Math.round(((replay.insertions - replay.mistakes) / replay.insertions) * 100))) : 100;

  if (elapsedMs <= 250) {
    return { progress, wpm: 0, accuracy, mistakes: replay.mistakes };
  }

  const windowStart = Math.max(0, elapsedMs - ROLLING_WINDOW_MS);
  const spanMs = Math.max(500, elapsedMs - windowStart);
  let recentCorrectChars = 0;

  for (let i = attempt.events.length - 1; i >= 0; i -= 1) {
    const event = attempt.events[i]!;

    if (event.offsetMs < windowStart) break;

    if (event.type === 'insert' && event.accepted) {
      recentCorrectChars += event.text.length;
    }
  }

  const recentWpm = (recentCorrectChars / 5) / (spanMs / 60000);
  const overallWpm = (replay.typed.length / 5) / (Math.max(500, elapsedMs) / 60000);
  const wpm = elapsedMs < ROLLING_WINDOW_MS ? overallWpm * 0.65 + recentWpm * 0.35 : recentWpm * 0.78 + overallWpm * 0.22;

  return { progress, wpm: Math.max(0, Math.round(wpm)), accuracy, mistakes: replay.mistakes };
}

export function ghostPointsMetrics(
  points: readonly (readonly [number, number])[],
  passageLength: number,
  elapsedMs: number,
  fallbackAccuracy = 100,
): LiveAttemptMetrics {
  if (!points.length || passageLength <= 0 || elapsedMs <= 0) {
    return { progress: 0, wpm: 0, accuracy: fallbackAccuracy, mistakes: 0 };
  }

  const positionAt = (ms: number): number => {
    if (ms <= 0) return 0;

    let lastPos = 0;
    let lastTime = 0;

    for (const point of points) {
      const time = point[0];
      const pos = point[1];

      if (time >= ms) {
        const span = time - lastTime;

        return span > 0 ? lastPos + (pos - lastPos) * Math.min(1, (ms - lastTime) / span) : pos;
      }

      lastTime = time;
      lastPos = pos;
    }

    return lastPos;
  };

  const nowPos = positionAt(elapsedMs);
  const prevTime = Math.max(0, elapsedMs - ROLLING_WINDOW_MS);
  const prevPos = positionAt(prevTime);
  const spanMs = Math.max(600, elapsedMs - prevTime);
  const recentWpm = ((nowPos - prevPos) / 5) / (spanMs / 60000);
  const overallWpm = (nowPos / 5) / (Math.max(600, elapsedMs) / 60000);
  const finishedTime = points.at(-1)?.[0] ?? 0;
  const wpm = elapsedMs > finishedTime + 400 ? overallWpm : recentWpm * 0.75 + overallWpm * 0.25;

  return {
    progress: Math.max(0, Math.min(100, (nowPos / passageLength) * 100)),
    wpm: Math.max(0, Math.round(wpm)),
    accuracy: fallbackAccuracy,
    mistakes: 0,
  };
}

export function onlineRaceTelemetry(
  room: RaceRoom | null,
  attempt: Attempt | null,
  startPerf: number | null,
  now: number,
  botLive?: readonly BotLiveMetrics[],
): ArenaTelemetry {
  if (!room) return { phase: 'waiting', elapsedMs: 0, fighters: [] };

  const status = room.status;

  const phase: ArenaPhase = status === 'countdown' ? 'countdown'
    : status === 'racing' ? 'racing'
      : status === 'finished' ? 'finished'
        : 'waiting';

  const delta = startPerf !== null ? now - startPerf : 0;
  const elapsedMs = phase === 'racing' || phase === 'finished' ? Math.max(0, delta) : 0;
  const countdown = phase === 'countdown' && delta < 0 ? Math.ceil(-delta / 1000) : 0;
  const selfSlot = room.selfSlot ?? 1;
  const players = room.players ?? [];
  const seatCount = Math.min(4, Math.max(2, players.reduce((max, p) => Math.max(max, p.slot), 2)));
  const localMetrics = phase === 'racing' ? rollingAttemptMetrics(attempt, elapsedMs) : null;

  const fighters: ArenaFighterInput[] = [];

  for (let s = 1; s <= seatCount; s += 1) {
    const slot = toSlot(s);
    const player = players.find((p) => p.slot === slot);
    const isSelf = slot === selfSlot;

    if (!player) {
      fighters.push({
        id: `slot-${slot}`,
        slot,
        name: `P${slot}`,
        isSelf,
        connected: false,
        ready: false,
        finished: false,
        left: false,
        progress: 0,
        wpm: 0,
        accuracy: 100,
      });
      continue;
    }

    const useLocal = isSelf && localMetrics !== null && !player.finished;
    const bot = !isSelf ? botLive?.find((entry) => entry.slot === slot) : undefined;
    fighters.push({
      id: `slot-${slot}`,
      slot,
      name: isSelf ? 'You' : (player.name || `P${slot}`),
      isSelf,
      connected: player.connected !== false,
      ready: Boolean(player.ready),
      finished: Boolean(player.finished),
      left: Boolean(player.left),
      progress: useLocal ? Math.max(localMetrics.progress, player.progress ?? 0) : (bot?.progress ?? player.progress ?? 0),
      wpm: useLocal ? localMetrics.wpm : (bot?.rollingWpm ?? player.wpm ?? 0),
      accuracy: useLocal ? localMetrics.accuracy : (bot?.accuracy ?? player.accuracy ?? 100),
      errorPulse: useLocal ? localMetrics.mistakes : (bot?.errors ?? player.errors ?? 0),
    });
  }

  let winnerSlots: number[] | undefined;

  if (phase === 'finished') {
    const won: number[] = [];
    const tied: number[] = [];
    let topWpm = -1;

    for (const player of players) {
      if (player.outcome === 'won') won.push(player.slot);
      else if (player.outcome === 'tied') tied.push(player.slot);

      if (!player.left) topWpm = Math.max(topWpm, player.wpm ?? 0);
    }

    if (won.length) {
      winnerSlots = won;
    } else if (tied.length) {
      winnerSlots = tied;
    } else {
      const leaders: number[] = [];

      for (const player of players) {
        if (!player.left && (player.wpm ?? 0) === topWpm) leaders.push(player.slot);
      }

      winnerSlots = leaders;
    }
  }

  return { phase, countdown, elapsedMs, fighters, winnerSlots };
}

export interface TraceReplaySource {
  text: string;
  events: readonly AttemptEvent[];
}

export function traceMetricsAt(attempt: TraceReplaySource, positionMs: number): LiveAttemptMetrics {
  if (!attempt.text.length || positionMs <= 0) return { progress: 0, wpm: 0, accuracy: 100, mistakes: 0 };

  let typedLen = 0;
  let totalIns = 0;
  let totalMistakes = 0;
  let recentIns = 0;
  const windowStart = Math.max(0, positionMs - ROLLING_WINDOW_MS);

  for (const event of attempt.events) {
    if (event.offsetMs > positionMs) break;

    if (event.type === 'insert') {
      totalIns += event.text.length;

      if (!event.accepted) totalMistakes += event.text.length;
      else if (event.offsetMs >= windowStart) recentIns += event.text.length;

      typedLen += event.text.length;
    } else if (event.type === 'delete') {
      typedLen = Math.max(0, typedLen - Math.max(1, event.count || 1));
    }
  }

  const progress = Math.max(0, Math.min(100, (typedLen / attempt.text.length) * 100));
  const accuracy = totalIns > 0 ? Math.max(0, Math.min(100, Math.round(((totalIns - totalMistakes) / totalIns) * 100))) : 100;
  const spanMs = Math.max(500, positionMs - windowStart);
  const recentWpm = (recentIns / 5) / (spanMs / 60000);
  const overallWpm = (typedLen / 5) / (Math.max(500, positionMs) / 60000);
  const wpm = positionMs < ROLLING_WINDOW_MS ? overallWpm * 0.65 + recentWpm * 0.35 : recentWpm * 0.78 + overallWpm * 0.22;

  return { progress, wpm: Math.max(0, Math.round(wpm)), accuracy, mistakes: totalMistakes };
}

export function replayArenaTelemetry(
  mineAttempt: TraceReplaySource,
  theirsAttempt: TraceReplaySource,
  opponentName: string,
  positionMs: number,
  totalMs: number,
): ArenaTelemetry {
  const finished = totalMs > 0 && positionMs >= totalMs;
  const mine = traceMetricsAt(mineAttempt, positionMs);
  const theirs = traceMetricsAt(theirsAttempt, positionMs);
  const phase: ArenaPhase = finished ? 'finished' : positionMs <= 0 ? 'countdown' : 'racing';
  let winnerSlots: number[] | undefined;

  if (finished) {
    if (mine.progress > theirs.progress || (mine.progress === theirs.progress && mine.wpm > theirs.wpm)) winnerSlots = [1];
    else if (theirs.progress > mine.progress || (theirs.progress === mine.progress && theirs.wpm > mine.wpm)) winnerSlots = [2];
    else winnerSlots = [1, 2];
  }

  return {
    phase,
    elapsedMs: positionMs,
    fighters: [
      { id: 'slot-1', slot: 1, name: 'You', isSelf: true, connected: true, ready: true, finished: finished || mine.progress >= 100, left: false, progress: mine.progress, wpm: mine.wpm, accuracy: mine.accuracy, errorPulse: mine.mistakes },
      { id: 'slot-2', slot: 2, name: opponentName || 'Opponent', isSelf: false, connected: true, ready: true, finished: finished || theirs.progress >= 100, left: false, progress: theirs.progress, wpm: theirs.wpm, accuracy: theirs.accuracy, errorPulse: theirs.mistakes },
    ],
    winnerSlots,
  };
}

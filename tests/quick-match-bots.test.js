import test from 'node:test';
import assert from 'node:assert/strict';
import { createBotLobby, createBotMatchRunner, estimateBotAnchorWpm } from '../src/quick-match-bots.js';
import { LONELY_MS, QUEUE_IDLE, queueStep } from '../src/quick-match.js';
import { scoreTrace, validTrace } from '../src/ghost-race.js';
import { onlineRaceTelemetry } from '../src/arena-telemetry.js';

const SAMPLE_PASSAGE = 'the quick brown fox jumps over the lazy dog while another steady typist moves through short common words and longer phrases across the page with natural rhythm and speed until the thirty second timer reaches its end and every racer settles cleanly on the board';

test('estimateBotAnchorWpm adapts to recent typing speeds, falls back to Elo rating, then default', () => {
  assert.equal(estimateBotAnchorWpm({ recentWpms: [82, 96, 88, 90, 84] }), 88);
  assert.equal(estimateBotAnchorWpm({ recentWpms: [], rating: 1500 }), 70);
  assert.equal(estimateBotAnchorWpm({ recentWpms: [], rating: 1800 }), 106);
  assert.equal(estimateBotAnchorWpm({}), 68);
});

test('createBotLobby produces stochastic lobby sizes, distinct names, archetypes, and speed spread around anchor', () => {
  const seenCounts = new Set();
  const seenArchetypes = new Set();
  const seenNames = new Set();

  for (let i = 0; i < 60; i += 1) {
    const lobby = createBotLobby(`seed-${i}`, 90);
    seenCounts.add(lobby.length);
    assert.ok(lobby.length >= 1 && lobby.length <= 3);

    const namesInLobby = new Set(lobby.map((b) => b.name));
    assert.equal(namesInLobby.size, lobby.length);

    for (const bot of lobby) {
      seenArchetypes.add(bot.archetype);
      seenNames.add(bot.name);
      assert.ok(bot.name.endsWith('(bot)'));
      assert.ok(bot.targetWpm >= 60 && bot.targetWpm <= 125);
      assert.ok(bot.startDelayMs >= 190 && bot.startDelayMs <= 530);
    }
  }

  assert.equal(seenCounts.size, 3);
  assert.ok(seenArchetypes.size >= 5);
  assert.ok(seenNames.size >= 10);
});

test('bot runner synthesizes valid human-like traces with organic pace variation and typos', () => {
  const runner = createBotMatchRunner({
    seed: 'bot-race-alpha',
    passage: SAMPLE_PASSAGE,
    durationMs: 30_000,
    anchorWpm: 92,
    botCount: 3,
  });

  const midSnapshots = [];

  for (let ms = 1000; ms <= 30_000; ms += 1000) {
    const players = runner.toRacePlayers(ms, (ms / 30_000) * 65);
    assert.equal(players.length, 3);

    if (ms === 10_000 || ms === 20_000 || ms === 30_000) midSnapshots.push(players);
  }

  const finalPlayers = midSnapshots.at(-1);
  assert.ok(finalPlayers);
  let totalErrors = 0;

  for (const player of finalPlayers) {
    assert.equal(player.finished, true);
    assert.ok((player.wpm ?? 0) > 40);
    assert.ok((player.progress ?? 0) > 20);
    totalErrors += player.errors ?? 0;

    const slot = player.slot === 2 || player.slot === 3 || player.slot === 4 ? player.slot : 2;
    const trace = runner.traceFor(slot);
    assert.ok(trace && validTrace(trace));
    const scored = scoreTrace(trace, SAMPLE_PASSAGE);
    assert.ok(scored.correct > 40);
  }

  assert.ok(totalErrors > 0, 'expected at least one realistic bot typo across 3 bots over 30s');
});

test('bot live telemetry exposes rolling WPM and error pulses for Arena Mode', () => {
  const runner = createBotMatchRunner({
    seed: 'arena-bot-sync',
    passage: SAMPLE_PASSAGE,
    durationMs: 30_000,
    anchorWpm: 105,
    botCount: 2,
  });

  const botPlayers = runner.toRacePlayers(12_000, 42);
  const botLive = runner.liveMetrics(12_000);

  const telemetry = onlineRaceTelemetry(
    {
      id: 'bot-test-1',
      passage: { id: 'p1', text: SAMPLE_PASSAGE },
      status: 'racing',
      selfSlot: 1,
      players: [
        { slot: 1, name: 'You', connected: true, ready: true, progress: 42, wpm: 100, accuracy: 98 },
        ...botPlayers,
      ],
    },
    null,
    0,
    12_000,
    botLive,
  );

  assert.equal(telemetry.fighters.length, 3);
  assert.equal(telemetry.fighters[1].wpm, botLive[0].rollingWpm);
  assert.equal(telemetry.fighters[1].errorPulse, botLive[0].errors);
  assert.equal(telemetry.fighters[2].wpm, botLive[1].rollingWpm);
});

test('quick match queue transitions cleanly to race-bots from both idle and lonely states', () => {
  const fromIdle = queueStep(QUEUE_IDLE, { type: 'race-bots' });
  assert.equal(fromIdle.state.phase, 'idle');
  assert.deepEqual(fromIdle.effects, [{ raceBots: true }]);

  const joining = queueStep(QUEUE_IDLE, { type: 'press' }).state;
  const waiting = queueStep(joining, { type: 'reply', ticket: joining.ticket, result: { state: 'waiting' }, now: 100 }).state;
  const lonely = queueStep(waiting, { type: 'tick', now: 100 + LONELY_MS }).state;
  assert.equal(lonely.phase, 'lonely');

  const fromLonely = queueStep(lonely, { type: 'race-bots' });
  assert.equal(fromLonely.state.phase, 'idle');
  assert.deepEqual(fromLonely.effects, [{ send: 'unqueue', ticket: lonely.ticket + 1 }, { raceBots: true }]);
});

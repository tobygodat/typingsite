import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BIOMES,
  FACTIONS,
  WEAPONS,
  createArenaSim,
  generateArena,
  weaponCapForElapsed,
  weaponTierForWpm,
} from '../src/arena-sim.js';
import { ghostPointsMetrics, onlineRaceTelemetry, replayArenaTelemetry, rollingAttemptMetrics } from '../src/arena-telemetry.js';
import { createAttempt } from '../src/typing.js';
import { normalizeProfile, preferencesInUse } from '../src/profile.js';

test('stochastic arena generation is deterministic per seed and varies biomes, biases, counts, and vents', () => {
  const first = generateArena('room-42');
  const repeat = generateArena('room-42');
  assert.deepEqual(first, repeat);

  const seenBiomes = new Set();
  const seenBiases = new Set();
  const seenCounts = new Set();
  const seenVenues = new Set();

  for (let i = 0; i < 80; i += 1) {
    const generated = generateArena(`cavern-seed-${i}`);
    seenBiomes.add(generated.biome.id);
    seenBiases.add(generated.bias);
    seenCounts.add(generated.platforms.length);
    seenVenues.add(generated.venueName);
    assert.ok(generated.platforms.length >= 4);
    assert.ok(generated.vents.length >= 1);
    assert.equal(generated.platforms.at(-1)?.isFloor, true);
  }

  assert.equal(seenBiomes.size, BIOMES.length);
  assert.equal(seenBiases.size, 4);
  assert.ok(seenCounts.size >= 4);
  assert.ok(seenVenues.size >= 20);
});

test('10-tier weapon ladder spans twigs at slow WPM through star cannon at 250+ with hysteresis', () => {
  assert.equal(WEAPONS[weaponTierForWpm(8)]?.id, 'twig');
  assert.equal(WEAPONS[weaponTierForWpm(18)]?.id, 'stick');
  assert.equal(WEAPONS[weaponTierForWpm(34)]?.id, 'club');
  assert.equal(WEAPONS[weaponTierForWpm(54)]?.id, 'knife');
  assert.equal(WEAPONS[weaponTierForWpm(76)]?.id, 'sword');
  assert.equal(WEAPONS[weaponTierForWpm(102)]?.id, 'pistol');
  assert.equal(WEAPONS[weaponTierForWpm(132)]?.id, 'rifle');
  assert.equal(WEAPONS[weaponTierForWpm(168)]?.id, 'plasma');
  assert.equal(WEAPONS[weaponTierForWpm(212)]?.id, 'railgun');
  assert.equal(WEAPONS[weaponTierForWpm(265)]?.id, 'star-cannon');

  assert.equal(weaponCapForElapsed(400), 3);
  assert.equal(weaponCapForElapsed(1800), 5);
  assert.equal(weaponCapForElapsed(3000), WEAPONS.length - 1);

  // Brief WPM dip should not immediately downgrade an equipped weapon.
  const sim = createArenaSim('hysteresis-check');

  const fast = {
    phase: 'racing',
    elapsedMs: 5000,
    fighters: [
      { id: '1', slot: 1, name: 'You', isSelf: true, connected: true, ready: true, finished: false, left: false, progress: 40, wpm: 110, accuracy: 99 },
      { id: '2', slot: 2, name: 'Kai', isSelf: false, connected: true, ready: true, finished: false, left: false, progress: 35, wpm: 90, accuracy: 96 },
    ],
  };

  for (let i = 0; i < 30; i += 1) sim.step(fast, 0.04);
  assert.equal(WEAPONS[sim.state.fighters[0].weaponTier]?.id, 'pistol');

  const briefDip = {
    ...fast,
    elapsedMs: 6500,
    fighters: [
      { ...fast.fighters[0], wpm: 72 },
      fast.fighters[1],
    ],
  };

  for (let i = 0; i < 10; i += 1) sim.step(briefDip, 0.04);
  assert.equal(WEAPONS[sim.state.fighters[0].weaponTier]?.id, 'pistol');
});

test('physics combat produces real engagement across stochastic layouts and 2-4 racer lobbies', () => {
  for (const count of [2, 3, 4]) {
    let totalHits = 0;

    for (let s = 0; s < 6; s += 1) {
      const sim = createArenaSim(`physics-${count}-${s}`);
      const wpms = [115, 78, 52, 19];

      const fighters = Array.from({ length: count }, (_v, idx) => ({
        id: `slot-${idx + 1}`,
        slot: idx + 1,
        name: `P${idx + 1}`,
        isSelf: idx === 0,
        connected: true,
        ready: true,
        finished: false,
        left: false,
        progress: 50 - idx * 6,
        wpm: wpms[idx] ?? 60,
        accuracy: 96 - idx * 2,
      }));

      for (let step = 0; step < 220; step += 1) {
        sim.step({ phase: 'racing', elapsedMs: 4000 + step * 40, fighters }, 0.04);
      }

      totalHits += sim.state.hitCount;

      for (const fighter of sim.state.fighters) {
        assert.ok(fighter.x >= 0 && fighter.x <= sim.state.layout.width);
        assert.ok(fighter.y >= 0 && fighter.y <= sim.state.layout.floorY + 1);
      }
    }

    assert.ok(totalHits > 0, `expected physics hits for ${count}-racer matches`);
  }
});

test('lead changes fire radial tide-turn waves, typos trigger fumbles, and finish triggers KO launch', () => {
  const sim = createArenaSim('duel-tide');

  const p1Lead = {
    phase: 'racing',
    elapsedMs: 5000,
    fighters: [
      { id: '1', slot: 1, name: 'You', isSelf: true, connected: true, ready: true, finished: false, left: false, progress: 44, wpm: 112, accuracy: 98, errorPulse: 0 },
      { id: '2', slot: 2, name: 'Kai', isSelf: false, connected: true, ready: true, finished: false, left: false, progress: 30, wpm: 82, accuracy: 94, errorPulse: 0 },
    ],
  };

  for (let i = 0; i < 40; i += 1) sim.step(p1Lead, 0.04);
  assert.equal(sim.state.leaderSlot, 1);
  assert.ok(sim.state.dominance > 0.5);

  // Trigger typo fumble on slot 1
  const withTypo = {
    ...p1Lead,
    elapsedMs: 6800,
    fighters: [
      { ...p1Lead.fighters[0], errorPulse: 1 },
      p1Lead.fighters[1],
    ],
  };

  sim.step(withTypo, 0.02);
  assert.ok(sim.state.fighters[0].fumbleUntil > sim.state.clock);

  // Slot 2 overtakes slot 1 -> tide-turn color sweep wave!
  const p2Lead = {
    phase: 'racing',
    elapsedMs: 9000,
    fighters: [
      { ...p1Lead.fighters[0], progress: 52, wpm: 75, errorPulse: 1 },
      { ...p1Lead.fighters[1], progress: 60, wpm: 160 },
    ],
  };

  sim.step(p2Lead, 0.04);
  assert.equal(sim.state.leaderSlot, 2);
  assert.ok(sim.state.tideWave !== null);
  assert.equal(sim.state.tideWave.color, FACTIONS[1].primary);

  // Finish race with slot 2 winning -> slot 1 gets KO launched, slot 2 stays triumphant.
  sim.step({ phase: 'finished', elapsedMs: 12000, fighters: p2Lead.fighters, winnerSlots: [2] }, 0.04);
  assert.equal(sim.state.finisherTriggered, true);
  assert.deepEqual(sim.state.winnerSlots, [2]);
  assert.equal(sim.state.fighters[0].koLaunched, true);
  assert.equal(sim.state.fighters[1].koLaunched, false);
});

test('reduced motion snapshot keeps diorama calm with zero projectiles, beams, or sparks', () => {
  const sim = createArenaSim('calm-arena');

  const snapshot = sim.snapshotStatic({
    phase: 'racing',
    elapsedMs: 8000,
    fighters: [
      { id: '1', slot: 1, name: 'You', isSelf: true, connected: true, ready: true, finished: false, left: false, progress: 70, wpm: 120, accuracy: 99 },
      { id: '2', slot: 2, name: 'Ghost', isSelf: false, connected: true, ready: true, finished: false, left: false, progress: 55, wpm: 90, accuracy: 96 },
    ],
  });

  assert.equal(snapshot.projectiles.length, 0);
  assert.equal(snapshot.beams.length, 0);
  assert.equal(snapshot.sparks.length, 0);
  assert.equal(snapshot.leaderSlot, 1);
  assert.equal(snapshot.fighters[0].weaponTier, weaponTierForWpm(120));
});

test('telemetry helpers compute rolling WPM, ghost cursor metrics, online 4-seat rooms, and replay state', () => {
  const attempt = createAttempt({ id: 'a1', text: 'the quick brown fox jumps over the lazy dog', textId: 't1', kind: 'race' });

  for (let i = 0; i < 20; i += 1) {
    attempt.events.push({ type: 'insert', text: attempt.text[i], accepted: true, offsetMs: i * 100 });
  }

  const live = rollingAttemptMetrics(attempt, 2000);
  assert.ok(live.progress > 40);
  assert.ok(live.wpm >= 100);
  assert.equal(live.accuracy, 100);

  const ghost = ghostPointsMetrics([[1000, 10], [2000, 20], [3000, 30]], 60, 2500, 97);
  assert.ok(ghost.progress > 40 && ghost.progress < 45);
  assert.ok(ghost.wpm >= 100);
  assert.equal(ghost.accuracy, 97);

  const roomTelemetry = onlineRaceTelemetry({
    id: 'r1',
    passage: { id: 'p1', text: 'hello world' },
    status: 'racing',
    selfSlot: 1,
    players: [
      { slot: 1, name: 'You', connected: true, ready: true, progress: 40, wpm: 95, accuracy: 99 },
      { slot: 2, name: 'Sam', connected: true, ready: true, progress: 35, wpm: 88, accuracy: 96 },
      { slot: 3, name: 'Lou', connected: true, ready: true, progress: 20, wpm: 60, accuracy: 92 },
    ],
  }, null, 0, 4000);

  assert.equal(roomTelemetry.fighters.length, 3);
  assert.equal(roomTelemetry.phase, 'racing');

  const replay = replayArenaTelemetry(attempt, attempt, 'Sam', 2000, 2000);
  assert.equal(replay.phase, 'finished');
  assert.deepEqual(replay.winnerSlots, [1, 2]);
});

test('arenaMode preference defaults to false, stays absent when unchosen, and normalizes booleans', () => {
  assert.equal(preferencesInUse({}).arenaMode, false);
  assert.equal(preferencesInUse({ arenaMode: true }).arenaMode, true);
  assert.equal(preferencesInUse({ arenaMode: 'yes' }).arenaMode, false);
  assert.equal(Object.hasOwn(normalizeProfile({ version: 2, preferences: {} }).preferences, 'arenaMode'), false);
  assert.equal(normalizeProfile({ version: 2, preferences: { arenaMode: true } }).preferences.arenaMode, true);
});

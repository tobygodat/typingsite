import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync, inflateSync } from 'node:zlib';
import { DUEL_PREFIX, ghostLink, readGhostLink } from '../src/ghost-link.js';
import { ghostPoints, scoreTrace } from '../src/ghost-race.js';
import { capHistory, mergeSynced } from '../src/account.js';
import { retainTraces } from '../src/insights.js';
import { normalizeProfile } from '../src/profile.js';

const passage = 'quick brown fox';
const conditions = { mode: 'words', count: 3, inputClass: 'physical-keyboard', correctionPolicy: 'mandatory' };
const k = 'qZ\buick brown fox';
const trace = { v: 1, k, t: [...k].map((_, i) => i * 12), e: 1850 };
const sample = { passage, trace, conditions: { ...conditions, textId: 'private' }, duration: null };
const base = 'https://stilltype.test/?code=private#access_token=private';

test('a guest link keeps the race but omits account details, text ids and mistyped keys', async () => {
  const link = new URL(await ghostLink(sample, base));
  assert.equal(link.search, '');
  assert.equal(link.pathname, '/');
  assert.ok(link.hash.startsWith(DUEL_PREFIX));
  const wire = inflateSync(Buffer.from(link.hash.slice(DUEL_PREFIX.length), 'base64url')).toString();
  assert.doesNotMatch(wire, /private|Z|access_token|wpm/);
  const ghost = await readGhostLink(link.hash);
  assert.equal(ghost.passage, passage);
  assert.deepEqual(ghost.conditions, conditions);
  assert.deepEqual(ghost.score, scoreTrace(trace, passage));
  assert.deepEqual(ghostPoints(ghost.trace, passage.length), ghostPoints(trace, passage.length));
  assert.equal(ghost.trace.k, k.replace('Z', '~'));
});

test('a timed recording keeps the clock and incomplete text, even when the sender stopped early', async () => {
  const timed = { ...sample, trace: { ...trace, k: 'quick', t: trace.t.slice(0, 5), e: 30000 }, duration: 30,
    conditions: { ...conditions, mode: 'time', duration: 30, count: null } };

  const ghost = await readGhostLink(new URL(await ghostLink(timed, base)).hash);
  assert.equal(ghost.duration, 30);
  assert.equal(ghost.score.correct, 5);
  assert.equal(ghost.score.elapsedMs, 30000);
  assert.equal(await ghostLink({ ...timed, trace }, base), null);
});

test('reject truncated, oversized, incompatible and incomplete challenges', async () => {
  const data = { v: 1, rules: conditions, steps: Array(passage.length).fill(300), text: passage, end: 1500 };
  const encode = (patch) => DUEL_PREFIX + deflateSync(JSON.stringify({ ...data, ...patch })).toString('base64url');
  assert.equal((await readGhostLink(encode({}))).score.correct, passage.length);

  for (const hash of ['#access_token=secret', '#duel=invalid', '#duel=' + 'a'.repeat(17000), encode({}).slice(0, -3),
    encode({ v: 2 }), encode({ text: 'x'.repeat(70000) }), encode({ text: 'x'.repeat(4096) }), encode({ steps: [1, 2, 0] }),
    encode({ steps: [2, ...data.steps] }), encode({ steps: Array(6001).fill(0) }), encode({ end: 30 }),
    encode({ rules: { ...conditions, textId: 'spoof' } }), encode({ rules: { ...conditions, unknown: 'x' } }),
    encode({ rules: { ...conditions, mode: 'custom' } }), encode({ rules: { ...conditions, duration: 15 } })]) {
    assert.equal(await readGhostLink(hash), null);
  }
});

test('recent personal bests survive the rolling replay cap through save, merge and reload', () => {
  const attempts = Array.from({ length: 40 }, (_, i) => ({ id: 'a' + i, at: new Date(i * 1000).toISOString(), kind: 'test',
    text: passage, events: [], conditions, status: 'complete' }));

  const bests = Object.fromEntries(attempts.slice(0, 8).map(({ id }) => [id, { attemptId: id, wpm: 65 }]));
  const expected = [...attempts.slice(2, 8), ...attempts.slice(-18)].map((run) => run.id);

  for (const profile of [capHistory({ attempts, bests }), mergeSynced({ attempts }, { bests }), normalizeProfile({ version: 2, attempts, bests })]) {
    assert.deepEqual(profile.attempts.map((run) => run.id), expected);
  }

  const huge = { ...attempts[2], text: 'x'.repeat(600) };
  const recent = attempts.at(-1);
  const small = retainTraces([huge, recent], { budget: 900, bests });
  assert.deepEqual(small, [recent]);
});

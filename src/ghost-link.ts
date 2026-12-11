import { Schema } from 'effect';
import { ConditionsSchema } from './network-race.js';
import { challengeConditions, MAX_TRACE_KEYS, scoreTrace, standIn, validTrace } from './ghost-race.js';
import type { challengePayload, CompactTrace } from './ghost-race.js';

export type PlayableGhost = NonNullable<ReturnType<typeof challengePayload>>;

export const DUEL_PREFIX = '#duel=';
const MAX_FRAGMENT = 16000;
const MAX_BYTES = 65536;

// A friend gets the passage and cadence, never what was actually mistyped.
// Each number packs milliseconds and one of three operations: hit, miss, undo.
function stepsOf(trace: CompactTrace, text: string) {
  let position = 0;

  return trace.t.map((delta, i) => {
    const key = trace.k[i];
    const operation = key === '\b' ? 2 : key === text[position] ? 0 : 1;
    position = operation === 2 ? Math.max(0, position - 1) : Math.min(text.length, position + 1);

    return delta * 3 + operation;
  });
}

const LinkData = Schema.Struct({
  v: Schema.Number, text: Schema.String, rules: ConditionsSchema, steps: Schema.Array(Schema.Number), end: Schema.Number,
});

function unpack(value: typeof LinkData.Type): PlayableGhost | null {
  if (value.v !== 1) return null;
  const { rules, text, steps, end } = value;
  const duration = typeof rules.duration === 'number' ? rules.duration : null;
  const conditions = challengeConditions(rules, duration);

  if (!conditions?.mode || !conditions.inputClass || !conditions.correctionPolicy || conditions.textId !== undefined
    || !/^[ -~]{10,4000}$/.test(text) || !text.trim()
    || steps.length > MAX_TRACE_KEYS || end <= 0 || end > 3600000
    || (duration && end !== duration * 1000)) return null;
  const trace = { v: 1, k: '', t: new Array<number>(), e: end };
  let position = 0;

  for (const step of steps) {
    if (!Number.isSafeInteger(step) || step < 0) return null;
    const op = step % 3;
    const expected = text[position];

    if (op === 2 ? !position : !expected) return null;
    trace.k += op === 2 ? '\b' : op === 1 ? standIn(expected) : expected;
    trace.t.push(Math.floor(step / 3));
    position += op === 2 ? -1 : 1;
  }

  if (!validTrace(trace)) return null;
  const score = scoreTrace(trace, text, { relaxed: conditions.correctionPolicy === 'relaxed' });

  if (!duration && !score.finished) return null;

  return { passage: text, trace, score, duration, conditions };
}

export async function ghostLink(ghost: Omit<PlayableGhost, 'score'>, href: string) {
  if (typeof ghost.passage !== 'string') return null;
  const rules = { ...ghost.conditions };
  delete rules.textId;
  const data = { v: 1, text: ghost.passage, rules, steps: stepsOf(ghost.trace, ghost.passage), end: ghost.trace.e };

  if (!Schema.is(LinkData)(data) || !unpack(data)) return null;
  const stream = new Blob([JSON.stringify(data)]).stream().pipeThrough(new CompressionStream('deflate'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  const encoded = btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');

  if (encoded.length > MAX_FRAGMENT) return null;
  const url = new URL('/', href);
  url.hash = DUEL_PREFIX + encoded;

  return url.href;
}

export async function readGhostLink(hash: string) {
  const encoded = hash.slice(DUEL_PREFIX.length);

  if (!hash.startsWith(DUEL_PREFIX) || encoded.length > MAX_FRAGMENT || !/^[\w-]+$/.test(encoded)) return null;

  try {
    const bytes = Uint8Array.from(atob(encoded.replaceAll('-', '+').replaceAll('_', '/')), (char) => char.charCodeAt(0));
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
    const buffer = new Uint8Array(MAX_BYTES);
    let length = 0;

    while (true) {
      const { value, done } = await reader.read();

      if (done) break;

      if (length + value.length > MAX_BYTES) {
        await reader.cancel();

        return null;
      }

      buffer.set(value, length);
      length += value.length;
    }

    const data: unknown = JSON.parse(new TextDecoder().decode(buffer.subarray(0, length)));

    return Schema.is(LinkData)(data) ? unpack(data) : null;
  } catch {
    return null;
  }
}

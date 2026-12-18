import { allowsBackspace, awaitingSubmit, blocksOnError, carriedKey, failureFor, fluidWords, refusesSpace, replayFlow } from './typing.js';
import type { Attempt, AttemptEvent } from './typing.js';
import { applyWordFlowDelete, applyWordFlowDeleteWord, applyWordFlowKey, createWordFlow, linearWordDeleteCount } from './word-flow.js';
import type { WordFlowResult, WordFlowState, WordFlowStep } from './word-flow.js';
import { KEY_OUTCOME } from './sound.js';
import type { KeyOutcome } from './sound.js';
import { createTypingHost } from './typing-host.js';
import type { InputSurface, OnlineTypingLease, OnlineTypingSurface } from './typing-host.js';
import { NOTICES } from './input-notices.js';

export type InputBlock = false | 'unresolved' | 'submit' | 'space';

interface InsertChange { previousLength: number; blocked: InputBlock; submit?: true; correct?: boolean; failed?: string | null }

interface FlowEntry {
  cursor: ReturnType<typeof replayFlow>;
  state: WordFlowState;
  appliedLength: number;
  fluid: boolean;
  blocks: boolean;
  strictSpace: boolean;
}

const EMPTY_FLOW = createWordFlow('');

interface InputOwner {
  attempt(type: Exclude<InputSurface, 'online'>): Attempt | null;
  origin(type: Exclude<InputSurface, 'online'>): number | null;
  durationMs(): number | null;
  start(attempt: Attempt, type: InputSurface, stamp: number): void;
  finish(type: InputSurface, elapsed?: number | null): void;
  refresh(type: InputSurface, previousLength: number, blocked?: InputBlock, at?: number): void;
  notice(type: InputSurface, message: string, options?: { sticky?: boolean; speak?: boolean }): void;
  play(outcome: KeyOutcome, key?: string): void;
}

// Scoring, timing and native composition share one attempt identity for each input surface.
export function createInputController(owner: InputOwner) {
  let online: OnlineTypingSurface | null = null;
  const cursors = new WeakMap<Attempt, FlowEntry>();
  let cachedAttempt: Attempt | null = null;
  let cachedEntry: FlowEntry | null = null;
  const now = () => performance.now();
  const attempt = (type: InputSurface) => type === 'online' ? online?.attempt ?? null : owner.attempt(type);

  function entryOf(current: Attempt): FlowEntry {
    if (current === cachedAttempt && cachedEntry) return cachedEntry;
    let entry = cursors.get(current);

    if (!entry) {
      const cursor = replayFlow(current);
      entry = {
        cursor,
        state: cursor(Infinity),
        appliedLength: current.events.length,
        fluid: fluidWords(current.conditions),
        blocks: blocksOnError(current.conditions.correctionPolicy),
        strictSpace: current.conditions.strictSpace === true,
      };
      cursors.set(current, entry);
    }

    cachedAttempt = current;
    cachedEntry = entry;

    return entry;
  }

  function flowOf(current: Attempt) {
    const entry = entryOf(current);

    // Live attempts append events. The cursor consumes all new events since the previous read.
    if (current.events.length !== entry.appliedLength) {
      entry.state = entry.cursor(Infinity);
      entry.appliedLength = current.events.length;
    }

    return entry.state;
  }

  function flow(type: InputSurface): WordFlowState {
    const current = attempt(type);

    return current ? flowOf(current) : EMPTY_FLOW;
  }

  const typed = (type: InputSurface) => flow(type).typed;

  function record(current: Attempt, { steps }: WordFlowResult, offsetMs: number) {
    for (let i = 0; i < steps.length; i += 1) {
      const step = steps[i];

      if (step) current.events.push(stepEvent(step, offsetMs));
    }

    return steps;
  }

  function required(type: InputSurface) { const current = attempt(type);

 if (!current) throw new Error(`No ${type} typing attempt`);

 return current; }

  function offsetFor(type: InputSurface = 'primary', at = now()) {
    const origin = type === 'online' ? online?.origin ?? null : owner.origin(type);

    return origin === null ? 0 : Math.max(0, at - origin);
  }

  const timeUp = (at = now()) => {
    const origin = owner.origin('primary');
    const duration = owner.durationMs();

    return origin !== null && Boolean(duration) && at - origin >= (duration ?? 0);
  };

  function accepting(type: InputSurface, at = now()) {
    const current = attempt(type);

    if (!current || current.status === 'complete' || current.status === 'interrupted') return false;

    if (type === 'online') return online?.accepting(at) ?? false;

    if (type === 'primary' && timeUp(at)) {
      owner.finish('primary', owner.durationMs());

      return false;
    }

    return true;
  }

  function finishIfTimeUp(at = now()) {
    if (attempt('primary')?.status === 'running' && timeUp(at) && !host.pending('primary')) {
      owner.finish('primary', owner.durationMs());
    }
  }

  function pushInsert(char: string, type: InputSurface, at: number, carried: boolean, current: Attempt, entry: FlowEntry): InsertChange {
    const state = flowOf(current);
    const prefix = state.typed;
    const position = prefix.length;
    // Past the passage end a key is scored as in a linear run: an accent commit's carried key included.
    const flowed = entry.fluid && position < current.text.length ? applyWordFlowKey(state, char) : null;

    // A key fluid word flow ignores (a space at a word's start, a letter past the extras' limit) starts nothing.
    if (flowed && !flowed.steps.length) return { previousLength: position, blocked: false };
    owner.start(current, type, at);
    const offsetMs = offsetFor(type, at);
    const unresolved = entry.blocks && position > 0 && prefix[position - 1] !== current.text[position - 1];

    if (unresolved) { current.events.push({ type: 'blocked-insert', text: char, position: position - 1, offsetMs });

 return { previousLength: position, blocked: 'unresolved' }; }

    if (awaitingSubmit(current, prefix)) {
      if (char !== ' ') return { previousLength: position, blocked: 'submit' };
      current.events.push({ type: 'submit', offsetMs });

      return { previousLength: position, blocked: false, submit: true };
    }

    if (flowed) {
      const [step] = record(current, flowed, offsetMs);
      // A space that skips the rest of the last word ends the run as it stands, as a submit would.
      const change: InsertChange = { previousLength: position, blocked: false, correct: step ? step.type === 'insert' && char === current.text[position] : undefined };

      if (step?.type === 'skip' && awaitingSubmit(current, flowOf(current).typed)) {
        current.events.push({ type: 'submit', offsetMs });
        change.submit = true;
      }

      return change;
    }

    if (entry.strictSpace && refusesSpace(current.conditions, current.text, position, char)) {
      current.events.push({ type: 'insert', text: char, position, accepted: false, offsetMs });

      return { previousLength: position, blocked: 'space', correct: false, failed: failureFor(current.conditions.correctionPolicy, current.text, prefix, char) };
    }

    let event: AttemptEvent | null = { type: 'insert', text: char, position, accepted: true, offsetMs };

    if (carried && position >= current.text.length) event = carriedKey(current, char, offsetMs);

    if (event) current.events.push(event);
    const correct = !event || ('accepted' in event && event.accepted === true && char === current.text[position]);

    return { previousLength: position, blocked: false, correct, failed: failureFor(current.conditions.correctionPolicy, current.text, prefix, char) };
  }

  function typeKey(char: string, type: InputSurface, at = now()) {
    const current = attempt(type);

    if (!current || current.status === 'complete' || current.status === 'interrupted') return;

    if (type === 'online') {
      if (!(online?.accepting(at) ?? false)) return;
    } else if (type === 'primary' && timeUp(at)) {
      owner.finish('primary', owner.durationMs());

      return;
    }

    const entry = entryOf(current);
    const state = flowOf(current);
    const prefix = state.typed;
    const position = prefix.length;
    const text = current.text;

    if (entry.fluid && position < text.length) {
      const expected = text[position];

      if ((char !== ' ' && expected !== ' ') || (char === ' ' && expected === ' ')) {
        owner.start(current, type, at);
        const offsetMs = offsetFor(type, at);
        current.events.push({ type: 'insert', text: char, position, accepted: true, offsetMs });
        owner.play(char === expected ? KEY_OUTCOME.correct : KEY_OUTCOME.wrong, char);
        owner.refresh(type, position, false, at);

        return;
      }

      if (char === ' ' && (position === 0 || text[position - 1] === ' ')) {
        owner.play(KEY_OUTCOME.correct, char);
        owner.refresh(type, position, false, at);

        return;
      }
    }

    const change = pushInsert(char, type, at, false, current, entry);
    owner.play(change.correct === false ? KEY_OUTCOME.wrong : change.blocked ? KEY_OUTCOME.blocked : KEY_OUTCOME.correct, char);

    if (change.submit) {
      owner.finish(type);

      return;
    }

    if (change.failed) { current.interrupted = true; current.failed = change.failed; }

    owner.refresh(type, change.previousLength, change.blocked, at);

    if (change.failed && current.status === 'running') owner.finish(type);
  }

  function typeKeys(keys: string[], type: InputSurface, at = now()) {
    if (!keys.length) return;

    if (keys.length === 1) {
      const firstKey = keys[0];

      if (firstKey !== undefined) typeKey(firstKey, type, at);

      return;
    }

    if (!accepting(type, at)) return;
    const current = required(type);
    const entry = entryOf(current);
    const room = current.text.length - flowOf(current).typed.length;
    let firstPreviousLength = -1;
    let lastBlocked: InputBlock = false;
    let anyWrong = false;
    let allBlocked = true;
    let anySubmit = false;
    let failure: string | null | undefined;

    for (let index = 0; index < keys.length; index += 1) {
      const key = keys[index];

      if (key === undefined) continue;
      const change = pushInsert(key, type, at, room > 0 && index >= room, current, entry);

      if (firstPreviousLength === -1) firstPreviousLength = change.previousLength;
      lastBlocked = change.blocked;

      if (change.correct === false) anyWrong = true;

      if (!change.blocked) allBlocked = false;

      if (change.submit) anySubmit = true;

      if (!failure && change.failed) failure = change.failed;
    }

    owner.play(anyWrong ? KEY_OUTCOME.wrong : allBlocked ? KEY_OUTCOME.blocked : KEY_OUTCOME.correct, keys.at(-1));

    if (anySubmit) { owner.finish(type);

 return; }

    if (failure) { current.interrupted = true; current.failed = failure; }

    if (firstPreviousLength !== -1) owner.refresh(type, firstPreviousLength, lastBlocked, at);

    if (failure && current.status === 'running') owner.finish(type);
  }

  const host = createTypingHost<Attempt>({
    attempt,
    typed,
    accepting,
    inTime: (type, at) => type === 'online' ? online?.accepting(at) ?? false : !timeUp(at),
    typeKey,
    typeKeys,
    deleteKey(type) {
      const current = required(type);

      if (!allowsBackspace(current.conditions.correctionPolicy)) return;
      const entry = entryOf(current);
      const state = flowOf(current);
      const length = state.typed.length;

      if (entry.fluid) record(current, applyWordFlowDelete(state), offsetFor(type));
      else if (length) current.events.push({ type: 'delete', count: 1, offsetMs: offsetFor(type) });
      owner.play(KEY_OUTCOME.delete);
      owner.refresh(type, length);
    },
    // Option+Backspace or Ctrl+Backspace. An online race keeps its one-letter delete.
    deleteWord(type) {
      const current = required(type);

      if (!allowsBackspace(current.conditions.correctionPolicy)) return;
      const entry = entryOf(current);
      const state = flowOf(current);
      const length = state.typed.length;

      if (entry.fluid) record(current, applyWordFlowDeleteWord(state), offsetFor(type));
      else if (length) current.events.push({ type: 'delete', count: type === 'online' ? 1 : linearWordDeleteCount(state.typed), offsetMs: offsetFor(type) });
      owner.play(KEY_OUTCOME.delete);
      owner.refresh(type, length);
    },
    refuseComposition(type) {
      if (type === 'online') { owner.notice(type, NOTICES.onlineComposition);

 return; }

      const current = required(type);

      if (type === 'primary' && current.status === 'ready') owner.start(current, type, now());
      current.unsupportedInput = true;
      current.interrupted = true;
      current.events.push({ type: 'composition', offsetMs: offsetFor(type) });
      owner.notice(type, NOTICES.composition, { sticky: true });
    },
    unsupported(type) {
      const current = required(type);
      current.unsupportedInput = true;
      current.interrupted = true;
      owner.notice(type, NOTICES.multiCharacter, { sticky: true });
    },
    refusePaste: (type) => owner.notice(type, NOTICES.paste),
    showRepeat: (type) => owner.notice(type, NOTICES.repeat, { speak: false }),
    finishIfTimeUp,
  });

  return {
    attach: host.attach, forget: host.forget, clearFor: host.clearFor, pending: host.pending, keydown: host.keydown,
    get accentCompositionActive() { return host.accentCompositionActive; },
    attempt, typed, flow, offsetFor, timeUp, accepting, finishIfTimeUp,
    get online() { return online; },
    wireOnlineTyping(input: HTMLTextAreaElement, surface: OnlineTypingSurface): OnlineTypingLease {
      online = surface;
      const detach = host.attach(input, 'online');

      return { pending: () => host.pending('online'), keydown: (event) => host.keydown(event, 'online', input), dispose() { detach();

 if (online === surface) online = null; } };
    },
    dispose() {
      host.dispose();
      online = null;
    },
  };
}

function stepEvent(step: WordFlowStep, offsetMs: number): AttemptEvent {
  if (step.type === 'insert') return { type: 'insert', text: step.text, position: step.position, accepted: true, offsetMs };

  if (step.type === 'delete') return { type: 'delete', count: step.count, offsetMs };

  return { ...step, offsetMs };
}

export type InputController = ReturnType<typeof createInputController>;

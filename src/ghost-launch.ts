import { accountLifetime } from './async-runtime.js';
import { challengeConditions, challengePayload, getChallenge, ghostPoints, validTrace } from './ghost-race.js';
import type { PlayableGhost } from './ghost-link.js';
import { bestRun } from './insights.js';
import type { SealedRun } from './practice-session.js';
import { conditionKey, CORPUS_VERSION } from './typing.js';
import { DEFAULT_WORD_LIST } from './words.js';
import { isRecord } from './domain-values.js';
import type { LearningStore } from './learning-store.js';
import type { AccountSession } from './account-session.js';
import type { InboxController } from './inbox.js';
import type { OnlineRaceController } from './online-race.js';
import type { TrainingMemory } from './training-memory.js';
import type { createGhostResult } from './ghost-result.js';

interface LaunchPorts {
  context(): string;
  running(): boolean;
  beforeStart(): void;
  reset(): void;
  practice(): void;
  notice(message: string): void;
}

export function createGhostLaunch(accounts: AccountSession, online: OnlineRaceController, inbox: InboxController,
  training: TrainingMemory, result: ReturnType<typeof createGhostResult>, learning: LearningStore, ports: LaunchPorts) {
  let request: object | null = null;
  let heldError = '';
  let disposed = false;

  function onlineRoomFirst() {
    if (!online.liveRoomId) return false;
    ports.notice('Leave your online race before starting a ghost race.');

    return true;
  }

  async function start(id: string) {
    if (disposed || onlineRoomFirst()) return;
    heldError = '';
    const current = request = { id, context: ports.context() };
    const owner = accountLifetime();
    let view: Awaited<ReturnType<typeof getChallenge>> | null = null;
    let failure: Error | null = null;

    try { view = await getChallenge(accounts.session, id); }
    catch (error) { failure = error instanceof Error ? error : new Error(String(error)); }

    if (disposed || owner !== accountLifetime() || request !== current) return;
    request = null;
    const here = ports.context() === current.context && !online.pending;
    let conditions;

    try {
      if (failure) throw failure;

      if (!view || view.role !== 'received' || view.status !== 'open' || typeof view.passage !== 'string' || !validTrace(view.trace)) {
        throw new Error(view?.status === 'done' ? 'You have already raced this run.'
          : view?.status === 'expired' ? 'This ghost race has expired.' : 'That ghost race is unavailable.');
      }

      conditions = challengeConditions(view.conditions, view.duration ?? null);

      if (!conditions) throw new Error('This ghost race was recorded with settings this app can’t reproduce, so it can’t be raced fairly.');
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);

      if (here) ports.notice(reason);
      else {
        const message = `${view?.name ? `${view.name}’s race` : 'The ghost race'} didn’t start. ${reason}`;

        if (ports.running()) heldError = message;
        else ports.notice(message);
      }

      return;
    }

    if (!here) { inbox.offer(`challenge:${id}`, `${view.name}’s race is ready.`);

      return; }

    ports.beforeStart();
    result.race = { id, name: view.name, passage: view.passage, conditions, duration: view.duration ?? null,
      points: ghostPoints(view.trace, view.passage.length), sender: view.sender, result: null, run: null, state: 'ready' };
    training.baseline = null;
    training.context = null;
    inbox.settle(`challenge:${id}`);
    ports.reset();
  }

  function ownBest() {
    let best: ReturnType<typeof challengePayload> = null;

    for (const run of learning.profile.attempts) {
      const conditions = run.conditions;

      if (!isRecord(conditions) || run.adaptive || conditions.mode !== 'time' || conditions.duration !== 30 || conditions.punctuation || conditions.numbers
        || (conditions.wordList || DEFAULT_WORD_LIST) !== '200' || (conditions.inputClass === 'touch' ? 'touch' : 'physical-keyboard') !== 'physical-keyboard'
        || (conditions.corpus || CORPUS_VERSION) !== CORPUS_VERSION) continue;
      const payload = challengePayload(run);

      if (payload && (!best || payload.score.wpm > best.score.wpm)) best = payload;
    }

    return best;
  }

  function bestFor(completed: SealedRun, current?: PlayableGhost | null) {
    if (!bestRun(completed) || completed.adaptive) return null;
    const key = conditionKey(completed.conditions);
    const best = learning.profile.bests[key];

    if (!best?.attemptId) return null;
    const run = learning.profile.attempts.find((item) => item.id === best.attemptId);

    if (!run || !bestRun(run) || run.adaptive || !isRecord(run.conditions) || conditionKey(run.conditions) !== key) return null;
    const ghost = run.id === completed.id && current !== undefined ? current : challengePayload(run);

    if (!ghost || best.wpm <= 0) return null;

    if (ghost.score.wpm === best.wpm) return ghost;
    // Ghost clocks round to whole milliseconds. A short test can round across
    // a WPM boundary even with the exact recording that set the saved best.
    const summary = run.summary;

    if (!isRecord(summary) || !isRecord(summary.score) || summary.score.wpm !== best.wpm
      || typeof summary.elapsedMs !== 'number' || Math.round(summary.elapsedMs) !== ghost.score.elapsedMs) return null;

    return { ...ghost, score: { ...ghost.score, wpm: best.wpm } };
  }

  function local(ghost: PlayableGhost, opponent: 'best' | 'friend') {
    if (disposed || onlineRoomFirst() || typeof ghost.passage !== 'string') return;
    request = null;
    ports.beforeStart();
    result.race = { id: null, local: opponent, name: opponent === 'best' ? 'Your best run' : 'Your friend',
      passage: ghost.passage, conditions: ghost.conditions, duration: ghost.duration,
      points: ghostPoints(ghost.trace, ghost.passage.length), sender: ghost.score, result: null, run: null, state: 'ready' };
    training.baseline = null;
    training.context = null;
    ports.reset();
  }

  function own() {
    const best = ownBest();

    if (!best || disposed || onlineRoomFirst()) return;
    ports.practice();
    local(best, 'best');
  }

  return {
    start, own, ownBest, bestFor, local,
    runChanged() {
      if (disposed || !heldError || ports.running()) return;
      const message = heldError;
      heldError = '';
      ports.notice(message);
    },
    dispose() { disposed = true; request = null; heldError = ''; },
  };
}

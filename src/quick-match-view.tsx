import { Icon } from './icon.js';
import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { GAUGE_SEGMENTS, QUEUE_IDLE, queueStep, queued, quickConditions, ratingChangeLine, ratingGauge, ratingLine } from './quick-match.js';
import type { QueueEvent as DomainQueueEvent, QueueState, Rating, RatingGauge } from './quick-match.js';
import { raceSetupText } from './race-options.js';
import { quickMatch } from './multiplayer.js';
import type { QuickMatchReply } from './multiplayer.js';
import type { Session } from './network.js';
import { createStore } from './store.js';

const TOLD = 'stilltype-quick-match-told:';
const SEEN = 'stilltype-quick-match-seen:';

type PairedRoomReply = Extract<QuickMatchReply, { state: 'paired' }>;

type QueueEvent = DomainQueueEvent<PairedRoomReply>;

type LastRating = Extract<QuickMatchReply, { last?: object }>;

type DisplayRating = Rating & { last?: LastRating['last'] };

// `mine` is the signed-in racer's own rating, never another racer's (docs/adr/0016-race-rank.md).
interface QuickMatchView { label: string; status: string; rating: string; gauge: RatingGauge | null; mine: Rating | null; searching: boolean; lonely: boolean; best: boolean; signedIn: boolean }

interface QuickMatchOptions {
  getSession(): Session | null;
  signIn(): void;
  racerName(): string;
  enterRoom(result: PairedRoomReply): void;
  busyElsewhere(): boolean;
  ownBest(): boolean;
  raceOwnBest(): void;
  raceBots?(): void;
}

type TimedEvent = Extract<QueueEvent, { now: number }>;

type DispatchEvent = Exclude<QueueEvent, TimedEvent> | Omit<Extract<QueueEvent, { type: 'reply' }>, 'now'> | { type: 'tick' | 'keep-waiting' };

export function createQuickMatch() {
  const view = createStore<QuickMatchView>({ label: 'Find a race', status: '', rating: '', gauge: null, mine: null, searching: false, lonely: false, best: false, signedIn: false });
  let options: QuickMatchOptions | null = null;
  let state: QueueState = QUEUE_IDLE;
  let requests = Promise.resolve();
  let pollTimer = 0;
  let tickTimer = 0;
  let rating: DisplayRating | null = null;
  let notice = '';
  let disposed = false;
  // Set when another tab signs the account out: this tab keeps its session until it reloads, but shows no rating.
  let signedOutElsewhere = false;
  const getSession = () => options?.getSession() ?? null;

  const sessionIdentity = () => { const session = getSession();

 return session ? `${session.user.id}:${session.signInId || ''}` : null; };

  const seenKey = () => `${SEEN}${getSession()?.user.id}`;

  function markSeen(roomId: string) {
    try { localStorage.setItem(seenKey(), roomId); } catch {}
  }

  function lastResult() {
    const last = rating?.last;

    if (!last?.roomId || !getSession()) return '';

    try { if (localStorage.getItem(seenKey()) === last.roomId) return ''; } catch {}

    return ratingChangeLine(last);
  }

  function render() {
    if (disposed) return;
    const searching = queued(state);
    const best = state.phase === 'lonely' && Boolean(options?.ownBest());
    let status = '';

    switch (state.phase) {
      case 'joining': case 'waiting': status = notice || 'Looking for a racer near your rating.'; break;
      case 'lonely': status = best ? 'Nobody else is looking right now.' : 'Nobody else is looking right now, and this device has no 30-second run of yours to race.'; break;
      case 'unavailable': case 'failed': status = state.message; break;
      case 'idle': status = lastResult(); break;
    }

    const mine = !signedOutElsewhere && getSession() && rating ? { rating: rating.rating, races: rating.races } : null;
    flushSync(() => view.publish({ label: searching ? 'Stop looking' : 'Find a race', status, rating: getSession() ? ratingLine(rating) : '', gauge: getSession() ? ratingGauge(rating) : null,
      mine, searching, lonely: state.phase === 'lonely', best, signedIn: Boolean(getSession()) }));

    if (searching && !tickTimer) tickTimer = window.setInterval(() => dispatch({ type: 'tick' }), 1000);
    else if (!searching && tickTimer) { clearInterval(tickTimer); tickTimer = 0; }
  }

  // Queue requests settle in order; Stop reaches the service after the poll it overtook.
  function send(type: 'queue' | 'unqueue', ticket: number) {
    const session = getSession();
    const identity = sessionIdentity();
    const data = type === 'queue' ? { displayName: options?.racerName() ?? 'Racer' } : {};
    requests = requests.then(async () => {
      if (disposed) return;

      try {
        const result = await quickMatch(session, type, data);

        if (disposed || sessionIdentity() !== identity) return;

        if ('state' in result && result.state === 'waiting') rating = { rating: result.rating, races: result.races };

        if (type === 'queue') dispatch({ type: 'reply', ticket, result: 'state' in result && result.state !== 'idle' ? result : undefined });
      } catch (error) {
        if (disposed || sessionIdentity() !== identity || type !== 'queue') return;
        dispatch({ type: 'fail', ticket, message: error instanceof Error && error.message ? error.message : 'The race service is unavailable. Try again.', unavailable: error instanceof Error && 'unavailable' in error && Boolean(error.unavailable) });
      }
    });
  }

  function dispatch(event: DispatchEvent) {
    if (disposed) return;
    const timed = { now: Date.now(), ...event };
    const step = queueStep<PairedRoomReply>(state, timed);
    state = step.state;

    for (const effect of step.effects) {
      if ('send' in effect) send(effect.send, effect.ticket);

      if ('poll' in effect) {
        clearTimeout(pollTimer);
        pollTimer = window.setTimeout(() => { if (queued(state) && state.ticket === effect.ticket) send('queue', effect.ticket); }, effect.poll);
      }

      if ('enter' in effect) { options?.enterRoom(effect.enter); state = queueStep(state, { type: 'entered' }).state; }

      if ('raceBest' in effect) options?.raceOwnBest();

      if ('raceBots' in effect) options?.raceBots?.();
    }

    if (!queued(state)) notice = '';
    render();
  }

  function press(action: 'toggle' | 'keep' | 'best' | 'bots') {
    if (!options || disposed) return;

    if (action === 'keep') { dispatch({ type: 'keep-waiting' });

 return; }

    if (action === 'best') { dispatch({ type: 'race-best' });

 return; }

    if (action === 'bots') {
      if (options.busyElsewhere()) {
        flushSync(() => view.publish({ ...view.getSnapshot(), status: 'Leave your current race first.' }));

        return;
      }

      dispatch({ type: 'race-bots' });

      return;
    }

    if (!getSession()) { options.signIn();

 return; }

    if (!queued(state) && options.busyElsewhere()) {
      flushSync(() => view.publish({ ...view.getSnapshot(), status: 'Leave your current race first.' }));

      return;
    }

    if (!queued(state)) {
      const key = `${TOLD}${getSession()?.user.id}`;
      let told = false;

      try { told = Boolean(localStorage.getItem(key));

 if (!told) localStorage.setItem(key, '1'); } catch {}

      if (!told) notice = `The other racer sees your race name, ${options.racerName()}, and your keystroke timing in this race.`;

      if (rating?.last?.roomId) markSeen(rating.last.roomId);
    }

    dispatch({ type: 'press' });
  }

  return {
    view, press, render,
    configure(next: QuickMatchOptions) { options = next; disposed = false; render(); },
    leave() { dispatch({ type: 'leave' }); },
    get searching() { return queued(state); },
    seen: markSeen,
    signOutElsewhere() { signedOutElsewhere = true; rating = null; render(); },
    async refresh() {
      const session = getSession();
      const identity = sessionIdentity();

      if (!session || signedOutElsewhere) { rating = null; render();

 return; }

      try {
        const result = await quickMatch(session, 'rating');

        if (disposed || sessionIdentity() !== identity) return;
        rating = 'rating' in result ? result : null;
      } catch { if (disposed || sessionIdentity() !== identity) return; rating = null; }

      render();
    },
    dispose() { disposed = true; clearTimeout(pollTimer); clearInterval(tickTimer); tickTimer = 0; },
  };
}

export type QuickMatchController = ReturnType<typeof createQuickMatch>;

const STANDARD_SETUP = raceSetupText(quickConditions());

// The rating as a figure, then the gauge. A screen reader hears the rating line instead, which says the same.
function Gauge({ gauge }: { gauge: RatingGauge }) {
  return <div className="quick-gauge" aria-hidden="true">
    <p className="quick-figure num">{gauge.rating}</p>
    <p className="quick-figure-label">rating · {gauge.rank ?? 'provisional'}</p>
    <div className="gauge" data-quick-part="gauge" data-lit={gauge.lit}>{Array.from({ length: GAUGE_SEGMENTS }, (_, index) => <i key={index} className={index < gauge.lit ? 'is-lit' : undefined}></i>)}</div>
    {gauge.note && <p className="quick-gauge-note">{gauge.note}</p>}
  </div>;
}

export function QuickMatch({ controller }: { controller: QuickMatchController }) {
  const view = useSyncExternalStore(controller.view.subscribe, controller.view.getSnapshot, controller.view.getSnapshot);

  return <section id="quick-match" className="panel quick-match" aria-labelledby="quick-match-heading">
    <header className="panel-head"><h2 id="quick-match-heading" className="panel-title" tabIndex={-1}><Icon name="flag" />Quick match</h2></header>
    <p className="sr-only" data-quick-part="rating" hidden={!view.rating}>{view.rating}</p>
    {view.gauge && <Gauge gauge={view.gauge} />}
    {!view.signedIn && <p className="quick-match-rating">Online races and saved friends</p>}
    <p className="quick-match-setup" data-quick-part="setup">{STANDARD_SETUP}</p>
    <div className="quick-match-actions">
      <button className={`btn ${view.searching || !view.signedIn ? 'btn-secondary' : 'btn-primary'} quick-match-go`} type="button" data-quick="toggle" data-quick-part="toggle" onClick={() => controller.press('toggle')}>{view.signedIn ? view.label : 'Sign in'}</button>
      <button className="btn btn-ghost btn-sm quick-match-bots" type="button" data-quick="bots-now" hidden={view.searching} onClick={() => controller.press('bots')}>Race bots</button>
    </div>
    <p className="online-copy quick-match-status" role="status" data-quick-part="status">{view.status}</p>
    <div className="online-actions quick-match-lonely" data-quick-part="lonely" hidden={!view.lonely}><button className="btn btn-primary btn-sm" type="button" data-quick="bots" onClick={() => controller.press('bots')}>Race bots</button><button className="btn btn-ghost btn-sm" type="button" data-quick="keep" onClick={() => controller.press('keep')}>Keep waiting</button><button className="btn btn-ghost btn-sm" type="button" data-quick="best" data-quick-part="best" hidden={!view.best} onClick={() => controller.press('best')}>Race your best run</button></div>
  </section>;
}

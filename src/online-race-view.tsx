import type { PracticeSession } from './practice-session.js';
import { ChallengeLink, Copy } from './results-card.js';
import { Icon } from './icon.js';
import { raceSetupText } from './race-options.js';
import { Component, createRef, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import type { OnlineRaceController } from './online-race.js';
import { isBotRoom, roomStatus } from './online-race.js';
import type { Friend, RacePlayer, RaceRoom } from './multiplayer.js';
import { QuickMatch } from './quick-match-view.js';
import { ChallengePeople } from './challenge-people-view.js';
import { RankCard } from './rank-card.js';
import { RaceReview } from './race-review.js';
import { cardOutcome, ratingResult } from './quick-match.js';
import { raceOutcome, rematchControls, tallyView } from './race-result.js';
import { formatSpeed, unitText } from './units.js';
import { LENGTHS } from './lengths.js';
import { ArenaStage } from './arena-stage.js';

interface Props { controller: OnlineRaceController }

const useOnline = (controller: OnlineRaceController) => useSyncExternalStore(controller.subscribeView, controller.getSnapshot, controller.getSnapshot);

export function preventChallengeRepeat(event: KeyboardEvent<HTMLElement>) {
  if (event.repeat && (event.key === 'Enter' || event.key === ' ') && event.target instanceof Element
    && event.target.closest('button, a[href], summary')) event.preventDefault();
}

export function OnlineRaceError({ controller }: Props) {
  const view = useOnline(controller);

  return <p id="online-error" className="field-error" role="alert">{view.error}</p>;
}

function GuestRace({ practice }: { practice: PracticeSession }) {
  const result = useSyncExternalStore(practice.result.subscribe, practice.result.getSnapshot, practice.result.getSnapshot);

  return <section className="guest-race" aria-labelledby="guest-race-heading">
    <h2 id="guest-race-heading">Race a friend</h2>
    {result?.canShare && <div className="guest-run">
      <p>Your last run{result.wpm !== null && <><span className="guest-separator"> · </span><Copy parts={[{ kind: 'speed', wpm: result.wpm }]} /></>}</p>
      <ChallengeLink variant="guest" key={result.id} create={practice.commands.challengeLink} />
    </div>}
  </section>;
}

export function OnlineRacePeople({ controller, practice, children }: Props & { practice: PracticeSession; children: ReactNode }) {
  const view = useOnline(controller);
  const quick = view.controllers && <QuickMatch controller={view.controllers.quick} />;

  return <div id="challenge-people" className="people" hidden={view.mode !== 'people' || Boolean(view.room || view.joining)} onKeyDown={preventChallengeRepeat}>
    {view.signedIn ? <div className="challenge-panels">
      <section className="panel people-panel" aria-labelledby="people-heading">
        <header className="panel-head"><h2 id="people-heading" className="panel-title"><Icon name="friends" />Friends</h2>
          <div className="people-tools">
            <button id="people-setup" className="panel-select" type="button" onClick={() => controller.show('setup', { focus: true })}><span className="panel-select-label"><span className="sr-only">Race </span>setup</span> <span id="people-setup-conditions" className="people-conditions">{view.setupText}</span><Chevron /></button>
            <button id="people-add" className="people-add" type="button" onClick={() => controller.show('add', { focus: true })}><Plus />Add a friend</button>
          </div>
        </header>
        {view.controllers && <ChallengePeople controller={view.controllers.people} />}
        <p id="people-status" className="online-copy people-status" role="status">{view.peopleStatus}</p>
      </section>
      {quick}
    </div> : <GuestRace practice={practice} />}
    {children}
    {!view.signedIn && quick}
  </div>;
}

const Chevron = () => <svg className="panel-select-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 6.5 3.5 3.5 3.5-3.5" /></svg>;
const Plus = () => <svg className="people-add-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9" /></svg>;

export function OnlineRaceBack({ controller }: Props) {
  return <button className="btn btn-ghost btn-sm challenge-back" type="button" data-challenge-back="" aria-label="Back to challenge" onClick={() => controller.show('people', { focus: true })}>Back</button>;
}

export function OnlineRaceAddFriend({ controller }: Props) {
  const view = useOnline(controller);
  const email = useRef<HTMLInputElement>(null);

  return <section id="people-add-view" className="challenge-view" aria-labelledby="people-add-heading" hidden={view.mode !== 'add'} onKeyDown={preventChallengeRepeat}>
    <OnlineRaceBack controller={controller} /><div className="panel">
    <header className="panel-head"><h2 id="people-add-heading" className="panel-title" tabIndex={-1}>add a friend</h2></header>
    <form id="online-setup" className="online-setup" onSubmit={(event) => { event.preventDefault(); void controller.addFriend(); }}>
      <div className="player-field"><label htmlFor="online-invite-email">Their account email</label><input ref={email} id="online-invite-email" className="input" type="email" maxLength={254} required autoComplete="off" placeholder="name@example.com" value={view.email} onChange={(event) => controller.setEmail(event.target.value)} /></div>
      <div className="online-setup-actions"><button id="add-friend" className="btn btn-primary" type="submit" aria-disabled={view.changingFriends || undefined}>Add friend</button><button id="create-online-race" className="btn btn-ghost" type="button" aria-disabled={view.busy || undefined} onClick={() => { if (email.current?.reportValidity()) controller.raceOnce(); }}>Race once</button></div>
    </form>
    <FriendList controller={controller} friends={view.friends} busy={view.changingFriends} />
    </div>
  </section>;
}

interface FriendsProps extends Props { friends: readonly Friend[]; busy: boolean }

interface FriendFocus { id: string | undefined; visible: boolean }

class FriendList extends Component<FriendsProps, { unused?: never }, FriendFocus | null> {
  list = createRef<HTMLUListElement>();
  getSnapshotBeforeUpdate(): FriendFocus | null {
    const focused = document.activeElement;

    return focused instanceof HTMLButtonElement && this.list.current?.contains(focused)
      ? { id: focused.dataset.removeFriend, visible: focused.matches(':focus-visible') } : null;
  }
  componentDidUpdate(_props: Readonly<FriendsProps>, _state: Readonly<{ unused?: never }>, previous: FriendFocus | null) {
    if (!previous || this.list.current?.contains(document.activeElement)) return;
    const same = [...(this.list.current?.querySelectorAll<HTMLButtonElement>('[data-remove-friend]') ?? [])].find((button) => button.dataset.removeFriend === previous.id);
    const options = { preventScroll: true, focusVisible: previous.visible };
    (same ?? document.getElementById('online-invite-email'))?.focus(options);
  }
  render() {
    const { controller, friends, busy } = this.props;

    return <ul ref={this.list} id="online-friend-list" className="online-friend-list" aria-label="Your friends">{friends.map((friend) => <li key={friend.id} className="online-friend-row">
      <div className="online-friend-name"><strong>{friend.name}</strong>{friend.email && <span>{friend.email}</span>}</div>
      <button type="button" className="btn btn-ghost btn-sm" data-remove-friend={friend.id} aria-label={`Remove ${friend.name} from friends`} aria-disabled={busy || undefined} onClick={() => { void controller.removeFriend(friend.id); }}>Remove</button>
    </li>)}</ul>;
  }
}

export function OnlineRaceSetup({ controller }: Props) {
  const view = useOnline(controller);
  const modes = useRef<HTMLDivElement>(null);
  const lengths = useRef<HTMLDivElement>(null);
  const setup = view.setup;
  const spec = setup.mode === 'quote' ? null : LENGTHS[setup.mode];
  useLayoutEffect(() => {
    if (modes.current) controller.updateGlide(modes.current);

    if (spec && lengths.current) controller.updateGlide(lengths.current);
  }, [controller, setup, spec]);

  return <section id="people-setup-view" className="challenge-view" aria-labelledby="people-setup-heading" hidden={view.mode !== 'setup'} onKeyDown={preventChallengeRepeat}>
    <OnlineRaceBack controller={controller} /><div className="panel">
    <header className="panel-head"><h2 id="people-setup-heading" className="panel-title" tabIndex={-1}>race setup</h2></header>
    <div className="player-field online-name-field"><label htmlFor="online-name">Your race name</label><input id="online-name" className="input" type="text" maxLength={24} autoComplete="nickname" placeholder="Name" value={view.name} onChange={(event) => controller.setName(event.target.value)} /></div>
    <div id="online-options" className="online-options" role="group" aria-label="Race options">
      <div ref={modes} className="segmented glide mode-options" role="group" aria-label="Race mode" data-race-modes="" data-glide="pressed"><span className="glide-pill" aria-hidden="true"></span>{(['time', 'words', 'quote'] satisfies Array<typeof setup.mode>).map((mode) => <button key={mode} type="button" className={setup.mode === mode ? 'is-active' : undefined} data-mode={mode} aria-pressed={setup.mode === mode} onClick={() => controller.setMode(mode)}>{mode}</button>)}</div>
      <div ref={lengths} className="segmented compact glide" role="group" aria-label="Race length" data-race-lengths="" hidden={!spec} data-glide="pressed"><span className="glide-pill" aria-hidden="true"></span>{spec?.presets.map((length) => <button key={length} type="button" data-length={length} className={setup[spec.key] === length ? 'is-active' : undefined} aria-label={`${length} ${spec.unit}`} aria-pressed={setup[spec.key] === length} onClick={() => controller.setLength(length)}>{length}</button>)}</div>
      <label className="compact-switch" data-race-punctuation="" hidden={setup.mode === 'quote'}><input className="switch" type="checkbox" checked={Boolean(setup.punctuation)} onChange={(event) => controller.setPunctuation(event.target.checked)} /><span>punctuation</span></label>
    </div>
    <div className="online-actions"><button id="online-setup-done" className="btn btn-primary" type="button" onClick={() => controller.show('people', { focus: true })}>Done</button><button id="online-customize-reset" className="btn btn-ghost" type="button" hidden={!view.resetSetup} onClick={controller.matchPractice}>Use practice setup</button></div>
    </div>
  </section>;
}

interface ProgressStyle extends CSSProperties { '--progress': number }

function PlayerRow({ room, slot }: { room: RaceRoom; slot: number }) {
  const player = room.players?.find((value) => value.slot === slot);
  const progress = Math.max(0, Math.min(100, player?.progress || 0));
  const style: ProgressStyle = { '--progress': progress / 100 };

  const state = !player ? 'not joined' : player.left ? 'left' : player.finished ? 'finished' : room.status === 'waiting'
    ? player.ready ? 'ready' : room.rematchOf && !player.connected && slot !== room.selfSlot ? 'invited' : 'not ready' : `${Math.round(player.progress || 0)}% complete`;

  return <div className="online-player-row" data-player-slot={slot} data-self={slot === room.selfSlot ? '' : undefined}><strong>{player ? `${player.name}${slot === room.selfSlot ? ' (you)' : ''}` : 'Waiting for a player'}</strong><span>{state}</span><div className="progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)} aria-label={`${player?.name || `Player ${slot}`} race progress`}><span style={style}></span></div></div>;
}

function Score({ player, outcome, mine, children }: { player: RacePlayer; outcome: string; mine?: boolean; children: React.ReactNode }) {
  return <div id={mine ? 'online-duel-mine' : 'online-duel-theirs'} className="duel-side" data-outcome={outcome}>
    <h3 className="duel-name">{mine ? 'You' : player.name}</h3><p className="duel-speed"><strong className="duel-wpm num" data-bare="" data-wpm={player.wpm || 0}>{formatSpeed(player.wpm || 0, { bare: true })}</strong><span className="duel-unit" data-speed-unit="">{unitText('{unit}')}</span></p>
    <p className="duel-accuracy num">{outcome !== 'unchecked' ? `${player.accuracy ?? 100}%` : player.left ? 'left' : 'not checked'}</p><div className="duel-choice">{children}</div>
  </div>;
}

const Check = () => <svg className="duel-check" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg>;

const PLACE_LABELS = ['1st', '2nd', '3rd', '4th'];

function Results({ controller, room }: Props & { room: RaceRoom }) {
  const view = useOnline(controller);
  const players = room.players ?? [];
  const me = players.find((player) => player.slot === room.selfSlot);
  const opponent = players.find((player) => player.slot !== room.selfSlot);

  if (!me || !opponent) return <section id="online-results" className="race-duel" hidden aria-label="Race results" />;

  if (players.length > 2) {
    const standings = [...players].sort((a, b) => (b.wpm ?? 0) - (a.wpm ?? 0) || (b.accuracy ?? 0) - (a.accuracy ?? 0) || a.slot - b.slot);

    return <section id="online-results" className="race-duel race-standings" hidden={room.status !== 'finished'} aria-label="Race results">
      <ol className="standings-list">
        {standings.map((player, index) => {
          const isMe = player.slot === room.selfSlot;

          return <li key={player.slot} className="standings-row" data-self={isMe ? '' : undefined} data-outcome={player.outcome || undefined}>
            <span className="standings-place num">{PLACE_LABELS[index] ?? `${index + 1}th`}</span>
            <strong className="standings-name">{isMe ? 'You' : player.name}</strong>
            <span className="standings-speed num"><strong>{formatSpeed(player.wpm || 0, { bare: true })}</strong> <span className="standings-unit">{unitText('{unit}')}</span></span>
            <span className="standings-acc num">{player.accuracy ?? 100}%</span>
          </li>;
        })}
      </ol>
      <div className="standings-actions"><button id="online-rematch" className="btn btn-primary" type="button" onClick={controller.rematch}>New bot race</button></div>
      {view.controllers && <RaceReview controller={view.controllers.review} />}
    </section>;
  }

  const botMatch = isBotRoom(room);
  const mine = room.quick ? cardOutcome(me) : raceOutcome(me, opponent);
  const theirs = room.quick ? cardOutcome(opponent) : raceOutcome(opponent, me);
  const tally = !botMatch && me.account && opponent.account ? tallyView(room.tally, mine === 'won' ? 'won' : theirs === 'won' ? 'lost' : 'tied') : null;
  const controls = botMatch ? { mine: 'ready', theirs: 'waiting', starting: false } : rematchControls(me, opponent);

  return <section id="online-results" className="race-duel" hidden={room.status !== 'finished'} aria-label="Race results">
    <div className="duel-scores"><Score player={me} outcome={mine} mine><button id="online-rematch" className="btn btn-primary duel-rematch" type="button" data-state={controls.mine} aria-pressed={controls.mine === 'chosen'} aria-disabled={view.busy || controls.mine === 'inactive' || undefined} onClick={controller.rematch}><Check />{botMatch ? 'New bot race' : 'Rematch'}</button></Score>
      <div className="duel-middle"><p id="online-tally" className="duel-tally num" hidden={!tally} aria-label={tally ? `You ${tally.mine}, ${opponent.name} ${tally.theirs}` : undefined}><span className={tally?.raised === 'mine' ? 'is-raised' : undefined}>{tally?.mine}</span><span aria-hidden="true">–</span><span className={tally?.raised === 'theirs' ? 'is-raised' : undefined}>{tally?.theirs}</span></p><p id="online-starting" className="duel-starting" role="status" hidden={!controls.starting}>Starting</p></div>
      <Score player={opponent} outcome={theirs}>{!botMatch && <p id="online-their-rematch" className="duel-their-rematch" role="status" data-state={controls.theirs} aria-label={controls.theirs === 'left' ? `${opponent.name} left` : `${opponent.name} ${controls.theirs === 'chosen' ? 'picked' : 'hasn’t picked'} Rematch`}><Check /><span>{controls.theirs === 'left' ? 'left' : 'Rematch'}</span></p>}</Score>
    </div>
    {view.controllers && <RaceReview controller={view.controllers.review} />}
    <div id="online-review-wait" className="duel-review duel-review-wait" hidden={!view.reviewNote} data-state={view.reviewState}><p id="online-review-note" className="duel-review-note">{view.reviewNote}</p></div>
  </section>;
}

export function OnlineRaceRoom({ controller }: Props) {
  const view = useOnline(controller);
  const input = useRef<HTMLTextAreaElement>(null);
  const display = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (input.current && display.current && wrap.current) return controller.attach({ input: input.current, display: display.current, wrap: wrap.current });
  }, [controller]);
  const room = view.room;
  const me = room?.players?.find((player) => player.slot === room.selfSlot);
  const opponent = room?.players?.find((player) => player.slot !== room.selfSlot);
  const closed = Boolean(room && (room.status === 'finished' || room.status === 'cancelled' || room.status === 'expired'));
  const result = room?.quick ? ratingResult(room.rating, opponent?.name) : null;
  const carded = Boolean(result && result.kind !== 'unrated');

  const canAdd = closed && Boolean(opponent && view.signedIn && opponent.account && !opponent.friend && !view.befriended)
    && !(room?.selfSlot === 1 && room.inviteKind === 'account' && !room.quick);

  const showArena = Boolean(view.arenaMode && room && !closed);
  const seatCount = Math.min(4, Math.max(2, room?.players?.reduce((max, player) => Math.max(max, player.slot), 2) ?? 2));
  const seats = Array.from({ length: seatCount }, (_value, index) => index + 1);
  const arenaRevision = (room?.players?.reduce((sum, player) => sum + Math.round(player.progress ?? 0) + (player.ready ? 1000 : 0) + (player.connected ? 10000 : 0), 0) ?? 0) + (room?.status === 'racing' ? 100000 : room?.status === 'countdown' ? 50000 : 0);

  return <div id="online-challenge" hidden={view.mode !== 'people' || !(room || view.joining)} onKeyDown={preventChallengeRepeat}>
    <form id="online-guest-join" className="online-join" hidden={!view.joining} onSubmit={(event) => { event.preventDefault(); controller.joinGuest(); }}>
      <h2>You’re invited to race.</h2><div className="player-field"><label htmlFor="online-guest-name">Your race name</label><input id="online-guest-name" className="input" type="text" maxLength={24} required autoComplete="nickname" placeholder="Name" value={view.guestName} onChange={(event) => controller.setGuestName(event.target.value)} /></div>
      <div className="online-actions"><button id="join-online-race" className="btn btn-primary" type="submit" aria-disabled={view.busy || undefined}>Join race</button><button id="dismiss-race-invite" className="btn btn-ghost" type="button" onClick={controller.dismissGuest}>Cancel</button></div>
    </form>
    <section id="online-room" className="panel online-room" aria-labelledby="online-room-heading" hidden={!room}>
      <div className="panel-head"><h2 id="online-room-heading" className="panel-title">your race</h2><button id="online-leave" className="btn btn-ghost btn-sm" type="button" aria-disabled={view.busy || undefined} onClick={controller.close}>{closed ? 'Close race' : 'Leave race'}</button></div>
      <p id="online-room-conditions" className="condition-copy">{room?.conditions?.mode ? raceSetupText(room.conditions) : ''}</p><p id="online-room-status" className="online-copy" role="status">{room ? roomStatus(room, view.finishRequested, view.uncounted) : ''}</p>
      <p id="online-rating-change" className={`online-copy${carded ? ' sr-only' : ''}`} role="status" hidden={!result}>{result?.sentence || ''}</p>
      {view.controllers && <RankCard controller={view.controllers.rankCard} />}
      <p id="online-connection" className="online-copy" role="status">{view.connection}</p><p id="online-account-invite-status" className="online-copy" role="status" hidden={!view.accountInvite}>{view.accountInvite}</p>
      <div id="online-share" className="online-share" hidden={!view.shareLink}><label htmlFor="online-guest-link">Race link</label><div className="online-link-row"><input id="online-guest-link" className="input" type="text" readOnly value={view.shareLink} /><button id="copy-race-link" className="btn btn-secondary" type="button" onClick={() => { void controller.copyLink(); }}>Copy link</button></div><p id="online-invite-sent" className="online-copy">{view.inviteSent}</p></div>
      {showArena && room && <ArenaStage seed={room.id} variant="strip" readTelemetry={controller.readArenaTelemetry} active={view.mode === 'people'} revision={arenaRevision} />}
      <div id="online-players" className={showArena ? 'online-players sr-only' : 'online-players'} hidden={room?.status === 'finished'}>{room && seats.map((slot) => <PlayerRow key={slot} room={room} slot={slot} />)}</div>
      <button id="online-ready" className="btn btn-primary" type="button" hidden={room?.status !== 'waiting'} aria-disabled={view.busy || undefined} onClick={controller.ready}>{me?.ready ? 'Not ready' : 'Ready to race'}</button>
      <div id="online-stage" hidden={room?.status !== 'countdown' && room?.status !== 'racing'}><p id="online-countdown" className="online-countdown num" role="status">{view.countdown}</p><p id="online-timer" className="panel-label num">{view.timer}</p>
        <div ref={wrap} className="online-typing-wrap"><div ref={display} id="online-text-display" aria-hidden="true"></div><textarea ref={input} id="online-input" aria-label="Online race typing input" aria-describedby="online-help online-accessible-passage" rows={1} spellCheck={false} autoCapitalize="off" autoComplete="off" autoCorrect="off" disabled></textarea><span id="online-accessible-passage" className="sr-only">{view.passage}</span></div>
        <p id="online-help" className="online-copy">{view.help}</p>
      </div>
      {room && <Results controller={controller} room={room} />}
      <div id="online-after" className="online-after" hidden={!canAdd}><div className="online-actions"><button id="online-befriend" className="btn btn-ghost" type="button" hidden={!canAdd} aria-disabled={view.changingFriends || undefined} onClick={() => { void controller.befriend(); }}>Add {opponent?.name} to friends</button></div></div>
    </section>
  </div>;
}


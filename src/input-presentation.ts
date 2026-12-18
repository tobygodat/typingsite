import { RATE_FLOOR_MS, atRunEnd, awaitingSubmit, createLiveReplay, minimumStop, passageComplete } from './typing.js';
import type { Attempt, MinimumFailure } from './typing.js';
import type { InputSurface } from './typing-host.js';
import type { InputBlock, InputController } from './input.js';
import type { PracticeSession } from './practice-session.js';
import type { PracticeRun } from './practice-run.js';
import type { LearningStore } from './learning-store.js';
import type { LocalRaceController } from './local-race.js';
import type { PassageView, renderText } from './passage-view.js';
import { updateCharacterStates } from './passage-view.js';
import type { createTypingFx } from './motion.js';
import { bindingLabel } from './keybindings.js';
import { NOTICES } from './input-notices.js';
import { setText } from './native-copy.js';
import { showSpeed } from './units.js';

export interface NativeTypingView {
  input: HTMLTextAreaElement; characters: HTMLSpanElement[]; textView: ReturnType<typeof renderText> | null; fx: ReturnType<typeof createTypingFx>;
}

interface LiveElements { help: HTMLElement; wpm: HTMLElement; accuracy: HTMLElement; timer: HTMLElement; timerUnit: HTMLElement; timerLabel: HTMLElement; progressBar: HTMLElement; progressTrack: HTMLElement }

interface PresentationPorts {
  durationMs(): number | null; surface(type: 'primary' | 'race'): NativeTypingView;
  setRunning(on: boolean): void; announce(message: string): void;
  finishPrimary(elapsed?: number | null, options?: { stop?: MinimumFailure }): void;
}

function countWords(text: string) {
  let count = 1;

  for (let i = 0; i < text.length; i += 1) if (text.charCodeAt(i) === 32) count += 1;

  return count;
}

export function createInputPresentation({ practice, learning, run, local, input, elements, ports }: {
  practice: PracticeSession; learning: LearningStore; run: PracticeRun; local: LocalRaceController;
  input: InputController; elements: LiveElements; ports: PresentationPorts;
}) {
  let primaryNotice = '';
  let shownHelp: string | null = null;
  let liveSecond = -1;
  let liveAttempt: Attempt | null = null;
  let liveReplay: ReturnType<typeof createLiveReplay> | null = null;
  let liveWordTotal = 0;
  let lastTimer = '';
  let lastTimerUnit = '';
  let lastTimerLabel = '';
  let lastProgress = '';
  let lastAriaNow = '';
  let lastAriaText = '';
  const extrasShown = new WeakSet<PassageView>();
  const race = local.state;
  const now = () => performance.now();

  function liveTrackerFor(current: Attempt) {
    if (current !== liveAttempt || !liveReplay) {
      liveAttempt = current;
      liveReplay = createLiveReplay(current);
      liveWordTotal = countWords(current.text);
    }

    return liveReplay;
  }

function startAttempt(targetAttempt: Attempt, type: InputSurface = 'primary', stamp = now()) {
  if (type === 'primary') {
    run.start(stamp);
  } else if (type === 'online') {
    // The race clock started at the shared start.
    targetAttempt.status = 'running';
  } else {
    local.startTyping(stamp);
  }
}

function showInputNotice(type: InputSurface, message: string, { sticky = false, speak = true } = {}) {
  if (learning.preferences.keybindings.restart !== 'Escape') {
    const hint = learning.preferences.keybindings.restart ? `${bindingLabel(learning.preferences.keybindings.restart)} to restart` : 'Restart shortcut is disabled';
    message = message.replace('Esc to restart', hint);
  }

  if (type === 'primary') {
    shownHelp = message;
    elements.help.textContent = message;

    if (sticky) primaryNotice = message;
  } else if (type === 'online') input.online?.notice(message);
  else {
    local.message(message);

    if (sticky) race.notice = message;
  }

  if (speak) ports.announce(message);
}

function withRule(sticky: string, rule: string) {
  return sticky ? `${sticky} ${rule}` : rule;
}

function refreshAfterInput(type: InputSurface, previousLength: number, blocked: InputBlock = false, at = now()) {
  const isPrimary = type === 'primary';
  const targetAttempt = input.attempt(type);

  if (!targetAttempt) throw new Error('No typing attempt to paint');
  const currentFlow = input.flow(type);
  const { typed, extras } = currentFlow;
  const online = input.online;
  const view = type === 'online' ? online?.view : ports.surface(type);

  if (!view || !view.textView) return;
  const { characters, textView, fx } = view;

  const length = typed.length;
  textView.ensureAhead(length);
  updateCharacterStates(characters, typed, targetAttempt.text, previousLength);

  if (extras.size > 0) {
    extrasShown.add(textView);
    textView.showExtras(extras);
  } else if (extrasShown.has(textView)) {
    extrasShown.delete(textView);
    textView.showExtras(extras);
  }

  const lastCorrect = length > 0 && typed[length - 1] === targetAttempt.text[length - 1];
  let outcome = 'delete';

  if (blocked) outcome = 'blocked';
  else if (length > previousLength) outcome = lastCorrect ? 'correct' : 'wrong';

  // A refused space is a miss at the letter it skipped: that letter is tinted until the next key,
  // so the coral caret always sits beside a tinted letter.
  if (blocked === 'space') {
    const skipped = characters[length];

    if (!skipped) throw new Error('Strict-space position is outside the rendered passage');
    skipped.className = 'char wrong';
  }

  fx.update(length, outcome, (length > 0 && !lastCorrect) || blocked === 'space' || (extras.size > 0 && extras.has(length)));
  textView.trimBehind(length);

  const atOrPastEnd = length >= targetAttempt.text.length;
  const waiting = atOrPastEnd && awaitingSubmit(targetAttempt, typed);
  const rule = blocked === 'space' ? NOTICES.strictSpace : waiting ? NOTICES.submit : '';

  // Said once when the space is refused or the run starts waiting, and again if a key is ignored.
  if (blocked === 'space' || (waiting && (length > previousLength || blocked === 'submit'))) ports.announce(rule);

  if (isPrimary) {
    // A backspace before the first letter starts nothing. Once the run has started, every key marks it as
    // under way, which restores the mark after leaving the screen mid-run.
    if (practice.startTime !== null && document.body.dataset.running !== 'true') ports.setRunning(true);
    const nextHelp = rule ? withRule(primaryNotice, rule) : blocked ? NOTICES.blocked : primaryNotice;

    if (nextHelp !== shownHelp) {
      shownHelp = nextHelp;
      elements.help.textContent = nextHelp;
    }

    updateLive(false, at, true, length);

    if (atOrPastEnd && ports.durationMs() === null && passageComplete(targetAttempt, typed)) ports.finishPrimary();
  } else if (type === 'online') {
    if (!online) return;
    online.notice(rule || (blocked ? NOTICES.onlineBlocked : ''));
    online.changed();

    if (atOrPastEnd && passageComplete(targetAttempt, typed)) online.finish();
  } else {
    const help = local.view.getSnapshot().help;

    if (rule) local.message(withRule(race.notice, rule));
    else if ([NOTICES.strictSpace, NOTICES.submit].some((notice) => help.endsWith(notice))) {
      if (race.notice) local.message(race.notice);
      else local.restartHint();
    }

    local.progress(length);

    if (atOrPastEnd && passageComplete(targetAttempt, typed)) local.finish();
  }
}

function updateLive(reset = false, at = now(), fromKey = false, typedLength?: number) {
  const attempt = practice.attempt;

  if (!attempt) return;
  const duration = ports.durationMs();
  const elapsed = practice.startTime === null ? 0 : now() - practice.startTime;
  const boundedElapsed = duration ? Math.min(elapsed, duration) : elapsed;
  // A rate over the first second is mostly noise (one key in 5 ms reads as thousands of wpm),
  // and a number that changes every keystroke pulls the eye off the text: update once a second.
  const second = practice.startTime === null ? -1 : Math.floor(boundedElapsed / 1000);

  if (reset) {
    shownHelp = elements.help.textContent;
    lastTimer = '';
    lastTimerUnit = '';
    lastTimerLabel = '';
    lastProgress = '';
    lastAriaNow = '';
    lastAriaText = '';
  }

  // In time mode, mid-second keystrokes don't change the second, timer, or WPM; the 100ms ticker drives the bar.
  if (!reset && fromKey && duration && second === liveSecond) {
    if (elapsed >= duration) input.finishIfTimeUp(at);

    return;
  }

  const tracker = liveTrackerFor(attempt);

  if (reset || second !== liveSecond) {
    liveSecond = second;
    const live = second >= 0 && boundedElapsed >= RATE_FLOOR_MS ? tracker.snapshot(boundedElapsed) : null;
    const score = live?.score;
    showSpeed(elements.wpm, score ? score.wpm : null);
    setText(elements.accuracy, score ? score.accuracy : '—');

    // Minimums are judged on this once-a-second tick, after the grace period, never per keystroke.
    // At the run's end (its duration, or its last character) this live check stands aside: the
    // end-of-run check in finishPrimary judges it.
    if (!reset && live && attempt.minimums && attempt.status === 'running' && !attempt.interrupted && !attempt.unsupportedInput) {
      const position = run.position(live, boundedElapsed, live.submitted);
      const stop = atRunEnd(position) ? null : minimumStop(attempt.minimums, live, position);

      if (stop) {
        ports.finishPrimary(boundedElapsed, { stop });

        return;
      }
    }
  }

  let progress;

  if (duration) {
    const remaining = String(Math.max(0, Math.ceil((duration - boundedElapsed) / 1000)));

    if (remaining !== lastTimer) {
      lastTimer = remaining;
      setText(elements.timer, remaining);
    }

    if (lastTimerUnit !== 's') {
      lastTimerUnit = 's';
      setText(elements.timerUnit, 's');
    }

    if (lastTimerLabel !== 'time') {
      lastTimerLabel = 'time';
      setText(elements.timerLabel, 'time');
    }

    progress = boundedElapsed / duration;
  } else {
    const length = typedLength ?? input.typed('primary').length;
    const wordCount = String(length === attempt.text.length ? liveWordTotal : tracker.spaces());
    const unit = `/${liveWordTotal}`;

    if (wordCount !== lastTimer) {
      lastTimer = wordCount;
      setText(elements.timer, wordCount);
    }

    if (unit !== lastTimerUnit) {
      lastTimerUnit = unit;
      setText(elements.timerUnit, unit);
    }

    if (lastTimerLabel !== 'words') {
      lastTimerLabel = 'words';
      setText(elements.timerLabel, 'words');
    }

    progress = length / attempt.text.length;
  }

  const percent = Math.max(0, Math.min(100, progress * 100));
  const progressValue = String(percent / 100);

  if (progressValue !== lastProgress) {
    lastProgress = progressValue;
    elements.progressBar.style.setProperty('--progress', progressValue);
  }

  const rounded = String(Math.round(percent));

  if (rounded !== lastAriaNow) {
    lastAriaNow = rounded;
    elements.progressTrack.setAttribute('aria-valuenow', rounded);
  }

  const ariaText = reset ? 'Not started' : `${rounded} percent complete`;

  if (ariaText !== lastAriaText) {
    lastAriaText = ariaText;
    elements.progressTrack.setAttribute('aria-valuetext', ariaText);
  }

  if (duration && elapsed >= duration) input.finishIfTimeUp(at);
}

return { start: startAttempt, notice: showInputNotice, refresh: refreshAfterInput, live: updateLive,
  get noticeText() { return primaryNotice; }, set noticeText(value: string) { primaryNotice = value; shownHelp = value; } };
}

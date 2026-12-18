import { flushSync } from 'react-dom';
import { createPracticeKeyboard } from './practice-keyboard.js';
import { createReplayView } from './replay-view.js';
import type { Attempt, Replay } from './typing.js';
import type { Preferences } from './profile-types.js';
import { createStore, isBatchingStores } from './store.js';

export function sameCopy(a: readonly CopyPart[], b: readonly CopyPart[]) {
  if (a === b) return true;

  if (a.length !== b.length) return false;

  for (let i = 0; i < a.length; i += 1) {
    const left = a[i];
    const right = b[i];

    if (left === right) continue;

    if (typeof left === 'string' || typeof right === 'string' || !left || !right) return false;

    if (left.wpm !== right.wpm || left.bare !== right.bare || left.signed !== right.signed || left.whole !== right.whole) return false;
  }

  return true;
}

const sameStanding = (a: Standing, b: Standing) => a.average === b.average && a.best === b.best && a.target === b.target;
const syncPublish = (fn: () => void) => { if (isBatchingStores()) fn(); else flushSync(fn); };

export type SessionKind = 'practice' | 'custom' | 'drill' | 'retest' | 'daily' | 'lesson' | 'challenge' | 'missed';

export type SealedRun = Omit<Attempt, 'status'> & { status: 'complete' | 'interrupted'; summary: Replay };

export interface SpeedPart {
  kind: 'speed';
  wpm: number;
  bare?: boolean;
  signed?: boolean;
  whole?: boolean;
}

export type CopyPart = string | SpeedPart;

export interface ResultWord {
  word: string;
  wrong: boolean;
  wpm: number | null;
}

export interface ResultView {
  id: string;
  counted: boolean;
  bestWpm: number | null;
  personalBest: boolean;
  canShare: boolean;
  wpm: number | null;
  accuracy: number;
  seconds: string;
  consistency: number | null;
  accuracyTitle: string;
  // This run's wpm against the average before it, at its conditions: none without an earlier run.
  versus: { change: number; average: number } | null;
  // The trace's slowest and fastest point, a display figure only.
  range: { low: number; high: number } | null;
  headline: CopyPart[];
  conditions: CopyPart[];
  note: CopyPart[];
  words: ResultWord[];
  practiceWords: string[];
  drillLabel: string;
  againLabel: string;
  replay: boolean;
  graph: boolean;
}

// The average and best at the conditions on screen, in wpm: Practice's readout before a run.
export interface Standing { average: number | null; best: number | null; target?: number }

interface PracticeIntroView {
  kind: SessionKind; kicker: string; title: string; description: string; conditions: CopyPart[];
  best: CopyPart[]; standing: Standing; caps: boolean | null; pace: CopyPart[]; paceVisible: boolean; egg: CopyPart[];
}

export interface PracticeControlsView {
  visible: boolean;
  minimums: CopyPart[];
  minimumVisible: boolean;
  bookPage: number;
  mode: unknown;
  lengthMode: 'time' | 'words';
  lengthValue: unknown;
  duration: unknown;
  count: unknown;
  punctuation: boolean;
  adaptive: boolean;
  custom: boolean;
  customOpen: boolean;
  manualOpen: boolean;
  composing: boolean;
  codeLanguage: unknown;
  standardRecipe: string;
}

export interface PracticeCommands {
  chooseMode(mode: Preferences['mode']): void;
  chooseLength(length: number): void;
  chooseLanguage(language: string): void;
  punctuation(on: boolean): void;
  adaptive(on: boolean): void;
  compose(): void;
  custom(): void;
  manual(): void;
  lessons(): void;
}

export interface ResultCommands {
  runAgain(): void;
  raceBest(): void;
  challengeLink(): Promise<string | null>;
  drill(): void;
  practiceWords(): void;
  watchReplay(): void;
  resultKeyDown(event: KeyboardEvent): void;
  resultKeyUp(event: KeyboardEvent): void;
  headingKeyDown(event: KeyboardEvent): void;
}

interface NativePolicy { attach(input: HTMLTextAreaElement, type: 'primary'): () => void }

export function createPracticeSession() {
  let nativePolicy: NativePolicy | null = null;
  let nativeInput: HTMLTextAreaElement | null = null;
  let detachNative: (() => void) | null = null;
  let current: Attempt | null = null;
  let origin: number | null = null;
  let purpose: SessionKind = 'practice';
  let displayed: SealedRun | null = null;
  const intro = createStore<PracticeIntroView>({ kind: 'practice', kicker: 'open practice', title: 'Practice', description: '', conditions: ['english · common words · 30 s'], best: ['No best yet'], standing: { average: null, best: null }, caps: null, pace: [], paceVisible: false, egg: [] });

  const presentIntro = (patch: Partial<Omit<PracticeIntroView, 'kind'>>) => {
    const snap = intro.getSnapshot();

    const changed = (patch.kicker !== undefined && patch.kicker !== snap.kicker)
      || (patch.title !== undefined && patch.title !== snap.title)
      || (patch.description !== undefined && patch.description !== snap.description)
      || (patch.conditions !== undefined && !sameCopy(patch.conditions, snap.conditions))
      || (patch.best !== undefined && !sameCopy(patch.best, snap.best))
      || (patch.standing !== undefined && !sameStanding(patch.standing, snap.standing))
      || (patch.caps !== undefined && patch.caps !== snap.caps)
      || (patch.pace !== undefined && !sameCopy(patch.pace, snap.pace))
      || (patch.paceVisible !== undefined && patch.paceVisible !== snap.paceVisible)
      || (patch.egg !== undefined && !sameCopy(patch.egg, snap.egg));

    if (!changed) return;
    syncPublish(() => intro.publish({ ...snap, ...patch }));
  };

  const result = createStore<ResultView | null>(null);
  const controls = createStore<PracticeControlsView>({ visible: true, minimums: [], minimumVisible: false, bookPage: 1, mode: 'time', lengthMode: 'time', lengthValue: 30, duration: 30, count: 25, punctuation: false, adaptive: false, custom: false, customOpen: false, manualOpen: false, composing: false, codeLanguage: 'js', standardRecipe: '' });

  const presentControls = (patch: Partial<PracticeControlsView>) => {
    const snap = controls.getSnapshot();

    const changed = (patch.visible !== undefined && patch.visible !== snap.visible)
      || (patch.minimums !== undefined && !sameCopy(patch.minimums, snap.minimums))
      || (patch.minimumVisible !== undefined && patch.minimumVisible !== snap.minimumVisible)
      || (patch.bookPage !== undefined && patch.bookPage !== snap.bookPage)
      || (patch.mode !== undefined && patch.mode !== snap.mode)
      || (patch.lengthMode !== undefined && patch.lengthMode !== snap.lengthMode)
      || (patch.lengthValue !== undefined && patch.lengthValue !== snap.lengthValue)
      || (patch.duration !== undefined && patch.duration !== snap.duration)
      || (patch.count !== undefined && patch.count !== snap.count)
      || (patch.punctuation !== undefined && patch.punctuation !== snap.punctuation)
      || (patch.adaptive !== undefined && patch.adaptive !== snap.adaptive)
      || (patch.custom !== undefined && patch.custom !== snap.custom)
      || (patch.customOpen !== undefined && patch.customOpen !== snap.customOpen)
      || (patch.manualOpen !== undefined && patch.manualOpen !== snap.manualOpen)
      || (patch.composing !== undefined && patch.composing !== snap.composing)
      || (patch.codeLanguage !== undefined && patch.codeLanguage !== snap.codeLanguage)
      || (patch.standardRecipe !== undefined && patch.standardRecipe !== snap.standardRecipe);

    if (!changed) return;
    syncPublish(() => controls.publish({ ...snap, ...patch }));
  };

  const choices: PracticeCommands = { chooseMode() {}, chooseLength() {}, chooseLanguage() {}, punctuation() {}, adaptive() {}, compose() {}, custom() {}, manual() {}, lessons() {} };

  const commands: ResultCommands = {
    runAgain() {}, raceBest() {}, async challengeLink() { return null; }, drill() {}, practiceWords() {}, watchReplay() {},
    resultKeyDown() {}, resultKeyUp() {}, headingKeyDown() {},
  };

  return {
    result, intro, presentIntro,
    keyboard: createPracticeKeyboard(),
    replay: createReplayView(),
    attachPrimary(input: HTMLTextAreaElement) {
      detachNative?.();
      nativeInput = input;
      detachNative = nativePolicy?.attach(input, 'primary') ?? null;

      return () => {
        if (nativeInput !== input) return;
        detachNative?.();
        detachNative = null;
        nativeInput = null;
      };
    },
    connectNative(policy: NativePolicy) {
      detachNative?.();
      nativePolicy = policy;
      detachNative = nativeInput ? policy.attach(nativeInput, 'primary') : null;
    },
    controls, presentControls,
    commands,
    choices,
    get attempt() { return current; },
    set attempt(run: Attempt | null) { current = run; },
    get startTime() { return origin; },
    set startTime(value: number | null) { origin = value; },
    get sessionKind() { return purpose; },
    set sessionKind(value: SessionKind) {
      if (purpose === value) return;
      purpose = value;
      syncPublish(() => intro.publish({ ...intro.getSnapshot(), kind: value }));
    },
    get shownResult() { return displayed; },
    set shownResult(run: SealedRun | null) { displayed = run; },
  };
}

export type PracticeSession = ReturnType<typeof createPracticeSession>;

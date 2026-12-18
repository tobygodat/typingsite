import { Icon } from './icon.js';
import { PracticeIntro, PracticeBest, PracticeEgg } from './practice-intro.js';
import { GhostResult } from './ghost-result.js';
import { GhostOffer } from './ghost-offer.js';
import { GhostArena } from './ghost-arena.js';
import { memo, useSyncExternalStore } from 'react';
import { bindingLabel, ariaShortcuts } from './keybindings.js';
import { CustomTextEditor, ManualTargetEditor } from './practice-editors.js';
import { PracticeKeyboard } from './practice-keyboard.js';
import { HistoryClearDialog, HistoryToast } from './history-clear.js';
import { ImportDialog } from './import-dialog.js';
import { SuggestionDialog, SuggestionToast } from './suggestion-dialog.js';
import { Inbox, ChallengeToast } from './inbox-view.js';
import { DeleteAccountDialog } from './account-deletion.js';
import type { Application } from './application.js';
import { AccountMenu, AccountDialog, AccountGuestNote, AccountToast } from './account-view.js';
import { ReplayDialog } from './replay-view.js';
import { ComposeSurface } from './compose-view.js';
import { Palette } from './palette.js';
import { RankPill } from './rank-pill.js';
import { TrainScreen } from './train-screen.js';
import { LearnScreen } from './learn-screen.js';
import { ProgressScreen } from './progress-screen.js';
import { ChallengeScreen } from './challenge-screen.js';
import { ReleaseDialog } from './release-dialog.js';
import { SettingsDialog } from './settings-dialog.js';
import { PracticeControls } from './practice-controls.js';
import { TypingSurface } from './typing-surface.js';
import { ResultsCard } from './results-card.js';

function Wordmark() {
  return <><svg className="brand-mark" aria-hidden="true" width="34" height="33" viewBox="0 0 34 33" fill="currentColor"><g transform="translate(8 0) skewX(-16)"><rect x="0" y="13" width="6.5" height="16" rx="2.5"/><rect x="9.5" y="4" width="6.5" height="25" rx="2.5"/><rect x="19" y="8" width="6.5" height="21" rx="2.5"/></g></svg><span className="brand-word">stilltype</span></>;
}

const MemoCustomTextEditor = memo(CustomTextEditor);
const MemoManualTargetEditor = memo(ManualTargetEditor);
const MemoTypingSurface = memo(TypingSurface);
const MemoPracticeKeyboard = memo(PracticeKeyboard);
const MemoAccountMenu = memo(AccountMenu);
const MemoInbox = memo(Inbox);

const MemoPracticeControls = memo(function MemoPracticeControls({ practice, quoteFilters, lengthEditor, displayedUnits }: Pick<Application, 'practice' | 'quoteFilters' | 'lengthEditor' | 'displayedUnits'>) {
  useSyncExternalStore(displayedUnits.view.subscribe, displayedUnits.view.getSnapshot, displayedUnits.view.getSnapshot);

  return <PracticeControls practice={practice} quoteFilters={quoteFilters} lengthEditor={lengthEditor} />;
});

const MemoPracticeIntro = memo(function MemoPracticeIntro({ practice, displayedUnits }: Pick<Application, 'practice' | 'displayedUnits'>) {
  useSyncExternalStore(displayedUnits.view.subscribe, displayedUnits.view.getSnapshot, displayedUnits.view.getSnapshot);

  return <PracticeIntro practice={practice} />;
});

const MemoPracticeResult = memo(function MemoPracticeResult({ practice, ghostResult, ghostOffer, displayedUnits }: Pick<Application, 'practice' | 'ghostResult' | 'ghostOffer' | 'displayedUnits'>) {
  useSyncExternalStore(displayedUnits.view.subscribe, displayedUnits.view.getSnapshot, displayedUnits.view.getSnapshot);

  return <div id="practice-result" className="results-layout practice-result">
    <GhostResult controller={ghostResult} />
    <ResultsCard practice={practice} />

    <div id="result-more" className="result-more">
      <GhostOffer controller={ghostOffer} />
    </div>
  </div>;
});

const MemoComposeSurface = memo(function MemoComposeSurface({ compose, visible, displayedUnits }: Pick<Application, 'compose' | 'displayedUnits'> & { visible: boolean }) {
  useSyncExternalStore(displayedUnits.view.subscribe, displayedUnits.view.getSnapshot, displayedUnits.view.getSnapshot);

  return <ComposeSurface compose={compose} visible={visible} />;
});

const AppScreens = memo(function AppScreens({ shown, practice, learning, onlineRace, friendsBoard, challenge, displayedUnits }: Pick<Application, 'practice' | 'learning' | 'onlineRace' | 'friendsBoard' | 'challenge' | 'displayedUnits'> & { shown: string }) {
  useSyncExternalStore(displayedUnits.view.subscribe, displayedUnits.view.getSnapshot, displayedUnits.view.getSnapshot);

  return <>
    <TrainScreen learning={learning} visible={shown === 'train'} />

    <LearnScreen keyboard={practice.keyboard} learning={learning} visible={shown === 'learn'} />

    <ProgressScreen learning={learning} visible={shown === 'progress'} />

    <ChallengeScreen practice={practice} onlineRace={onlineRace} friendsBoard={friendsBoard} local={challenge.local} daily={challenge.daily} visible={shown === 'compete'} />
  </>;
});

const AppDialogs = memo(function AppDialogs({ practice, palette, settings, themeEditor, wallpaper, accounts, deletion, inbox, suggestion, importing, release, historyClear, displayedUnits }: Pick<Application, 'practice' | 'palette' | 'settings' | 'themeEditor' | 'wallpaper' | 'accounts' | 'deletion' | 'inbox' | 'suggestion' | 'importing' | 'release' | 'historyClear' | 'displayedUnits'>) {
  useSyncExternalStore(displayedUnits.view.subscribe, displayedUnits.view.getSnapshot, displayedUnits.view.getSnapshot);

  return <>
    <Palette palette={palette} />

    <ReplayDialog controller={practice.replay} />

    <HistoryClearDialog controller={historyClear} />

    <DeleteAccountDialog controller={deletion} />

    <AccountDialog controller={accounts} />

    <SuggestionDialog controller={suggestion} />

    <ReleaseDialog controller={release} />

    <SettingsDialog controller={settings} themeEditor={themeEditor} wallpaper={wallpaper} accounts={accounts} importing={importing} />

    <ImportDialog controller={importing} />

    <HistoryToast controller={historyClear} />

    <AccountToast controller={accounts} />

    <div id="egg-toast" className="toast egg-toast" role="status" hidden>
      <span className="ghost-mark" aria-hidden="true"></span>
      <PracticeEgg practice={practice} />
    </div>

    <SuggestionToast controller={suggestion} />

    <ChallengeToast controller={inbox} />
  </>;
});

export function App({ practice, learning, palette, settings, compose, quoteFilters, themeEditor, wallpaper, accounts, deletion, inbox, friendsBoard, suggestion, importing, release, historyClear, onlineRace, editors, lengthEditor, challenge, navigation, ghostOffer, ghostResult, ghostArena, displayedUnits }: Application) {
  useSyncExternalStore(displayedUnits.view.subscribe, displayedUnits.view.getSnapshot, displayedUnits.view.getSnapshot);
  const kind = useSyncExternalStore(practice.intro.subscribe, () => practice.intro.getSnapshot().kind, () => practice.intro.getSnapshot().kind);
  const controls = useSyncExternalStore(practice.controls.subscribe, practice.controls.getSnapshot, practice.controls.getSnapshot);
  const { composing } = controls;
  const selectedList = () => settings.view.getSnapshot().selected['word-list'];
  const wordList = useSyncExternalStore(settings.view.subscribe, selectedList, selectedList);
  const view = useSyncExternalStore(navigation.view.subscribe, navigation.view.getSnapshot, navigation.view.getSnapshot);
  const shown = view.screen === 'results' ? 'practice' : view.screen;

  const showWordList = view.screen === 'practice' && kind === 'practice' && !controls.custom && !composing && (controls.mode === 'time' || controls.mode === 'words');
  const restartLabel = bindingLabel(view.keys.restart);

  // The footer sits where it is seen, so the tab order follows the eye: at the foot of the side bar, or of the page.
  const footerInSideBar = view.placement === 'side' && view.wide;

  const footer = <footer className="site-footer">
    {showWordList && wordList && <button className="word-list-trigger" type="button" aria-haspopup="dialog" aria-controls="settings-dialog" onClick={(event) => settings.open('practice', event.currentTarget)}><Icon name="globe" size={17} />English {wordList}</button>}
    <PracticeBest practice={practice} />
    {view.screen === 'practice' && !composing && <span className="command-hint key-hint" aria-hidden="true"><kbd className="command-key">{bindingLabel(view.keys.commands)}</kbd> Commands</span>}
    <AccountGuestNote controller={accounts} />
    <span className="footer-links">
      <button id="suggest-trigger" className="footer-link" type="button" aria-haspopup="dialog" aria-controls="suggest-dialog" onClick={() => suggestion.open()}>suggest a feature</button>
      <button id="release-trigger" className="footer-link" type="button" aria-haspopup="dialog" aria-controls="release-dialog" aria-label="What’s new in v0.5.0" onClick={() => release.open()}>v0.5.0</button>
    </span>
  </footer>;

  return <>
  <a className="skip-link" href="#typing-input" onClick={(event) => { event.preventDefault(); navigation.skip(); }}>Skip to typing</a>
  <div id="wallpaper" className="wallpaper" hidden></div>

  <div className="app-shell">
    <div id="side-bar" className="dock-zone">
      <span className="phone-brand" aria-hidden="true"><Wordmark /></span>
      <nav className="dock" aria-label="Main navigation">
        <a className={shown === 'practice' ? 'brand is-active' : 'brand'} href="#practice" data-nav="practice" aria-label="Stilltype practice" aria-current={shown === 'practice' ? 'page' : undefined} onClick={(event) => { event.preventDefault(); navigation.go('practice'); }}><Wordmark /></a>

        <button id="side-bar-toggle" className="side-toggle" type="button" aria-controls="side-bar" aria-expanded={!view.sideHidden} aria-label={view.sideHidden ? 'Show side bar' : 'Hide side bar'} onClick={() => navigation.toggleSideBar()}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2.6" /><path d="M5.75 5.5v5" /></svg>
        </button>

        <div className="dock-nav glide" data-glide="current">
          <span className="glide-pill" aria-hidden="true"></span>
          <button className={shown === 'practice' ? 'nav-item is-active' : 'nav-item'} type="button" data-nav="practice" aria-current={shown === 'practice' ? 'page' : undefined} onClick={() => navigation.go('practice')}><Icon name="keyboard" /><span className="nav-label-short">type</span> <span className="nav-label-full">practice</span></button>
          <button className={shown === 'train' ? 'nav-item is-active' : 'nav-item'} type="button" data-nav="train" aria-current={shown === 'train' ? 'page' : undefined} onClick={() => navigation.go('train')}><Icon name="training" />train</button>
          <button className={shown === 'progress' ? 'nav-item is-active' : 'nav-item'} type="button" data-nav="progress" aria-current={shown === 'progress' ? 'page' : undefined} onClick={() => navigation.go('progress')}><Icon name="progress" /><span className="nav-label-short">track</span> <span className="nav-label-full">progress</span></button>
          <button className={shown === 'compete' ? 'nav-item is-active' : 'nav-item'} type="button" data-nav="compete" aria-current={shown === 'compete' ? 'page' : undefined} onClick={() => navigation.go('compete')}><Icon name="flag" /><span className="nav-label-short">race</span> <span className="nav-label-full">challenge</span></button>
        </div>

        <span className="dock-sep" aria-hidden="true"></span>

        <button id="palette-trigger" className="dock-command" type="button" aria-label="Commands" aria-haspopup="dialog" aria-controls="palette" aria-keyshortcuts={ariaShortcuts(view.keys.commands) || undefined} onClick={() => palette.open()}>
          <Icon name="command" />
          <span className="dock-label" aria-hidden="true">commands</span>
          <kbd className="dock-key key-hint" aria-hidden="true">{bindingLabel(view.keys.commands)}</kbd>
        </button>

        <button id="settings-trigger" onClick={() => settings.open()} className="dock-command dock-settings" type="button" aria-label="Settings" aria-haspopup="dialog" aria-controls="settings-dialog">
          <Icon name="gear" />
          <span className="dock-label" aria-hidden="true">settings</span>
        </button>
      </nav>

      <div className="corner">
        <RankPill controller={challenge.quick} onChallenge={() => { navigation.go('compete'); document.getElementById('quick-match-heading')?.focus(); }} />
        <MemoInbox controller={inbox} />
        <MemoAccountMenu controller={accounts} />
      </div>

      {footerInSideBar && footer}
    </div>

    <main id="main-content">
      <section id="typing-screen" className="screen typing-screen" data-screen="practice" data-session={kind} aria-labelledby="session-title" hidden={shown !== 'practice'}>
        <MemoPracticeControls practice={practice} quoteFilters={quoteFilters} lengthEditor={lengthEditor} displayedUnits={displayedUnits} />

        <MemoCustomTextEditor controller={editors} />
        <MemoManualTargetEditor controller={editors} />

        <form id="typing-form" className="typing-form" autoComplete="off" hidden={composing}>
          <div className="measure-row">
            <MemoPracticeIntro practice={practice} displayedUnits={displayedUnits} />
          </div>

          <GhostArena controller={ghostArena} />

          <MemoTypingSurface practice={practice} />

          <div id="progress-track" className="progress-line" role="progressbar" aria-label="Test progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={0} aria-valuetext="Not started">
            <span id="progress-bar"></span>
          </div>

          <MemoPracticeKeyboard controller={practice.keyboard} />

          <div className="typing-footer">
            <div className="input-help-slot">
              <p id="input-help"></p>
              <span id="input-help-reserve" aria-hidden="true"></span>
            </div>
            <div className="typing-actions">
              <button id="restart-button" className="icon-control" type="button" title={view.keys.restart ? `Restart test (${restartLabel})` : 'Restart test'} aria-label="Restart test" aria-keyshortcuts={ariaShortcuts(view.keys.restart) || undefined} onClick={() => navigation.restart()}>
                <Icon name="restart" />Restart
                {view.keys.restart && <kbd id="restart-key-hint" className="restart-key-hint key-hint" aria-hidden="true">{restartLabel}</kbd>}
              </button>
            </div>
          </div>
        </form>

        <MemoPracticeResult practice={practice} ghostResult={ghostResult} ghostOffer={ghostOffer} displayedUnits={displayedUnits} />

        <MemoComposeSurface compose={compose} visible={composing} displayedUnits={displayedUnits} />

        <div className="shortcut-row key-hint" aria-hidden="true">
          <span className="compose-shortcut"><kbd className="mod-key">{view.mac ? '⌘' : 'ctrl'}</kbd><kbd>enter</kbd> done</span>
          <span className="compose-shortcut"><kbd className="restart-key-hint">{restartLabel}</kbd> start over</span>
          <span className="compose-shortcut"><kbd className="command-key">{bindingLabel(view.keys.commands)}</kbd> commands</span>
        </div>
      </section>

      <AppScreens shown={shown} practice={practice} learning={learning} onlineRace={onlineRace} friendsBoard={friendsBoard} challenge={challenge} displayedUnits={displayedUnits} />
    </main>

    {!footerInSideBar && footer}
  </div>

  <button id="exit-focus" className="btn btn-secondary exit-focus" type="button" onClick={() => navigation.exitFocus()} aria-keyshortcuts={ariaShortcuts(view.keys.exitFocus) || undefined}><kbd id="exit-focus-hint" className="key-hint">{bindingLabel(view.keys.exitFocus)}</kbd> exit focus</button>

  <AppDialogs practice={practice} palette={palette} settings={settings} themeEditor={themeEditor} wallpaper={wallpaper} accounts={accounts} deletion={deletion} inbox={inbox} suggestion={suggestion} importing={importing} release={release} historyClear={historyClear} displayedUnits={displayedUnits} />

  <div id="announcement" className="sr-only" role="status" aria-live="polite"></div>

  </>;
}

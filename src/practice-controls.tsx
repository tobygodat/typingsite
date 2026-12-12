import { Icon } from './icon.js';
import { Copy } from './results-card.js';
import { CustomLengthField, CustomLengthError } from './custom-length.js';
import type { CustomLengthController } from './custom-length.js';
import { QuoteFilters } from './quote-filters.js';
import type { QuoteFiltersController } from './quote-filters.js';
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import type { PracticeControlsView, PracticeSession } from './practice-session.js';
import type { Preferences } from './profile-types.js';
import { LENGTHS } from './lengths.js';

function ModeButton({ mode, view, practice }: { mode: Preferences['mode']; view: PracticeControlsView; practice: PracticeSession }) {
  const selected = !view.custom && !view.composing && mode === view.mode;

  return <button id={`mode-${mode}`} type="button" data-mode={mode} aria-pressed={selected} className={selected ? 'is-active' : ''} onClick={() => practice.choices.chooseMode(mode)}>{mode}</button>;
}

export function PracticeControls({ practice, quoteFilters, lengthEditor }: { practice: PracticeSession; quoteFilters: QuoteFiltersController; lengthEditor: CustomLengthController }) {
  const view = useSyncExternalStore(practice.controls.subscribe, practice.controls.getSnapshot, practice.controls.getSnapshot);
  const length = useSyncExternalStore(lengthEditor.view.subscribe, lengthEditor.view.getSnapshot, lengthEditor.view.getSnapshot);
  const mode = typeof view.mode === 'string' ? view.mode : '';
  const spec = LENGTHS[view.lengthMode];
  const hasLength = view.mode === 'time' || view.mode === 'words';
  const current = view.lengthValue;
  const rail = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const dismiss = (event: Event) => {
      const menu = rail.current?.querySelector<HTMLDetailsElement>('details[open]');

      if (menu && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
    };

    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);

    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
    };
  }, []);
  const special = view.custom || view.composing;
  const label = view.composing ? 'compose' : view.custom ? 'custom' : mode;
  const icon = label === 'time' ? 'clock' : label === 'words' ? 'words' : label === 'quote' ? 'quote' : 'keyboard';

  return (
        <div className="practice-controls" aria-label="Practice setup" hidden={!view.visible} data-editing={length.open ? 'true' : undefined} onPointerDown={(event) => lengthEditor.pointer(event.target)} onPointerCancel={() => lengthEditor.cancelPointer()}>
          <div className="practice-rail" ref={rail}>
            <div className="segmented mode-options" role="group" aria-label="Practice mode">
              <details id="mode-more" name="practice-menu" onClick={(event) => { if (event.target instanceof Element && event.target.closest('button')) event.currentTarget.open = false; }} onToggle={(event) => { if (event.currentTarget.open) quoteFilters.dismiss(); }} className="mode-more">
                <summary id="mode-more-label"><Icon name={icon} />{label}</summary>
                <div className="mode-more-menu" role="group" aria-label="Practice modes">
                  <ModeButton mode="time" view={view} practice={practice} />
                  <ModeButton mode="words" view={view} practice={practice} />
                  <ModeButton mode="quote" view={view} practice={practice} />
                  <ModeButton mode="code" view={view} practice={practice} />
                  <ModeButton mode="standard" view={view} practice={practice} />
                  <ModeButton mode="book" view={view} practice={practice} />
                  <button id="mode-compose" type="button" data-compose="" aria-pressed={view.composing} className={view.composing ? 'is-active' : ''} onClick={() => practice.choices.compose()}>compose</button>
                  <button id="mode-custom" type="button" aria-pressed={view.custom} aria-controls="custom-options" aria-expanded={view.customOpen} className={view.custom ? 'is-active' : ''} onClick={() => practice.choices.custom()}>custom</button>
                  <button id="mode-drill" type="button" aria-pressed="false" aria-controls="manual-target" aria-expanded={view.manualOpen} onClick={() => practice.choices.manual()}>drill</button>
                  <button id="open-lessons" className="mode-more-lessons" type="button" data-action="open-lessons" onClick={() => practice.choices.lessons()}>learn to type</button>
                </div>
              </details>
            </div>
            <div className="practice-options">
              <div id="standard-options" className="standard-options" hidden={special || view.mode !== 'standard'}>
                <p id="standard-recipe" className="condition-copy">{view.standardRecipe}</p>
              </div>
              <div id="duration-options" className="segmented compact glide" role="group" aria-label="Test length" data-glide="pressed" hidden={special || !hasLength}>
                <span className="glide-ink" aria-hidden="true"></span>
                {spec.presets.map((preset, index) => <button key={index} type="button" data-length={preset} aria-pressed={preset === current} aria-label={`${preset} ${spec.unit}`} className={preset === current ? 'is-active' : ''} onClick={() => practice.choices.chooseLength(preset)}>{preset}{preset === current && view.mode === 'time' ? 's' : ''}</button>)}
                <CustomLengthField controller={lengthEditor} mode={view.lengthMode} current={current} />
              </div>
              <div id="quote-options" className="segmented quote-options" role="group" aria-label="Quote filters" hidden={special || view.mode !== 'quote'}>
                <QuoteFilters controller={quoteFilters} />
              </div>
              <div id="book-options" className="segmented quote-options book-options" role="group" aria-label="Book" hidden={special || view.mode !== 'book'}>
                <QuoteFilters controller={quoteFilters} books />
                <span id="book-page" className="book-page">page {view.bookPage}</span>
              </div>
              <div id="code-options" className="segmented compact glide" role="group" aria-label="Code language" data-glide="pressed" hidden={special || view.mode !== 'code'}>
                <span className="glide-ink" aria-hidden="true"></span>
                {['js', 'python', 'go', 'rust'].map((language) => <button key={language} type="button" data-language={language} aria-pressed={view.codeLanguage === language} className={view.codeLanguage === language ? 'is-active' : ''} onClick={() => practice.choices.chooseLanguage(language)}>{language}</button>)}
              </div>
            </div>
            <details className="mode-more test-options" name="practice-menu" hidden={special || !hasLength}>
              <summary id="test-options-label"><Icon name="tune" size={18} />Options</summary>
              <div className="test-options-menu" role="group" aria-label="Test options">
                <label id="punctuation-switch" className="compact-switch" htmlFor="punctuation-toggle">
                  <input id="punctuation-toggle" className="switch" type="checkbox" checked={view.mode === 'standard' || view.punctuation} disabled={!hasLength} onChange={(event) => practice.choices.punctuation(event.currentTarget.checked)} />
                  <span>punctuation</span>
                </label>
                <label id="adaptive-switch" className="compact-switch" htmlFor="adaptive-toggle">
                  <input id="adaptive-toggle" className="switch" type="checkbox" checked={view.adaptive} onChange={(event) => practice.choices.adaptive(event.currentTarget.checked)} />
                  <span>adaptive</span>
                </label>
              </div>
            </details>
          </div>
          <CustomLengthError controller={lengthEditor} />
          <span id="minimum-note" className="minimum-note" hidden={!view.minimumVisible}><Copy parts={view.minimums} /></span>
        </div>

  );
}

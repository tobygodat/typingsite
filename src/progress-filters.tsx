import { useSyncExternalStore } from 'react';
import { Icon } from './icon.js';
import { createStore } from './store.js';
import type { ProgressSections } from './progress-sections.js';

export type ProgressPeriod = '7' | '30' | 'all';

export type ProgressDetail = '' | 'runs' | 'trends' | 'calendar' | 'compose' | 'fixed';

interface FilterView {
  tests: { id: string; text: string; label?: string; key: string; selected: boolean }[];
  variants: { key: string; label: string }[];
  key: string; conditions: string; period: ProgressPeriod;
}

export function createProgressFilters() {
  return {
    view: createStore<FilterView>({ tests: [], variants: [], key: '', conditions: '', period: '30' }),
    open: createStore(false),
    commands: { choose(choice: { key?: string; period?: ProgressPeriod }) { void choice; } },
  };
}

export function ProgressFilters({ progress }: { progress: ProgressSections }) {
  const view = useSyncExternalStore(progress.filters.view.subscribe, progress.filters.view.getSnapshot, progress.filters.view.getSnapshot);
  const open = useSyncExternalStore(progress.filters.open.subscribe, progress.filters.open.getSnapshot, progress.filters.open.getSnapshot);

  const current = view.tests.find((test) => test.selected);
  const variant = view.variants.find((item) => item.key === view.key);

  return (
    <details id="progress-filters" className="conditions-disclosure" hidden={!current} open={open}
      onToggle={(event) => progress.filters.open.publish(event.currentTarget.open)}>
      <summary title={view.conditions} aria-describedby="progress-conditions">
        <Icon name="tune" size={17} />
        <span className="sr-only">Run settings </span>
        <span className="conditions-choice">
          <span className="conditions-name">{current?.text}</span>
          {variant?.label && <span className="conditions-variant">{variant.label}</span>}
        </span>
      </summary>
      <div className="conditions-panel">
        <div id="progress-tests" role="group" aria-label="Test" hidden={view.tests.length < 2}>
          {view.tests.map((test) => (
            <button key={test.id} type="button" data-shape={test.id} aria-pressed={test.selected} aria-label={test.label}
              onClick={() => progress.filters.commands.choose({ key: test.key })}>{test.text}</button>
          ))}
        </div>
        {view.variants.length > 1 && (
          <select id="progress-variants" className="select variant-select" aria-label="Conditions" value={view.key}
            onChange={(event) => progress.filters.commands.choose({ key: event.currentTarget.value })}>
            {view.variants.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
          </select>
        )}
        <p id="progress-conditions" className="progress-conditions">{view.conditions}</p>
      </div>
    </details>
  );
}

export function ProgressPeriodControl({ progress }: { progress: ProgressSections }) {
  const view = useSyncExternalStore(progress.filters.view.subscribe, progress.filters.view.getSnapshot, progress.filters.view.getSnapshot);

  return (
    <div id="progress-period" className="period-row" role="group" aria-label="Period">
      {(['7', '30', 'all'] satisfies ProgressPeriod[]).map((period) => (
        <button key={period} className="period-option" type="button" data-period={period} aria-pressed={view.period === period}
          aria-label={period === 'all' ? 'all' : `${period} days`} onClick={() => progress.filters.commands.choose({ period })}>
          {period === 'all' ? 'all' : <>{period}<span> days</span></>}
        </button>
      ))}
    </div>
  );
}

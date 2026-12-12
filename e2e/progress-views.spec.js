// Progress, "What changed" (TOB-420): the lead, what moved it, the small charts, and every view one step away.
import { CORPUS_VERSION, METRIC_VERSION } from '../src/typing.js';
import { englishFrequency } from '../src/learner.js';
import { test, expect, openApp, openView, openProgressDetail, openProgressView, signInWithEmail, completePassage, chooseWords, passageText, storageKeys, typeInto } from './fixtures.js';

// A Saturday afternoon: this week is Oct 11 to 17, the week before Oct 4 to 10.
const NOW = new Date('2026-10-17T15:00:00');
const daysAgo = (days, hour = 12) => new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - days, hour).toISOString();

const conditions = (extra = {}) => ({ mode: 'words', count: 25, duration: null, punctuation: false, numbers: false, quoteLength: null, difficulty: null,
  wordList: '1k', inputClass: 'physical-keyboard', correctionPolicy: 'relaxed', corpus: CORPUS_VERSION, metricVersion: METRIC_VERSION, ...extra });

// Common pairs at the run's pace, one in three missed once in ten tries, then the rows given.
const BACKGROUND = [...englishFrequency().pairs].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([pair]) => pair);
const patterns = (rows) => [...BACKGROUND.filter((pair) => !rows.some((row) => row[0] === pair)).map((pair, i) => [pair, 10, i % 3 ? 0 : 1, 10, 200, 0]), ...rows];

let n = 0;

const run = (days, wpm, accuracy, extra, rows = null) => ({ id: `run-${n += 1}`, at: daysAgo(days, 9 + (n % 8)), kind: 'test', status: 'complete', interrupted: false, fresh: true,
  conditions: conditions(extra), textId: `text-${n}`, score: { wpm, accuracy }, elapsedMs: 20000, errors: 1, target: null, challengeDate: null,
  patterns: rows ? patterns(rows) : [], keys: [], keysVersion: 0 });

// Plain 25 words is the most used set and the newest run; punctuation and 15 s each sit apart from it.
const runs = [
  run(40, 40, 90),
  run(20, 50, 91),
  run(10, 30, 99, { punctuation: true }),
  run(3, 60, 92),
  run(2, 31, 99, { punctuation: true }),
  run(1, 32, 99, { punctuation: true }),
  run(1, 100, 97, { mode: 'time', count: null, duration: 15 }),
  run(0, 80, 94),
  run(0, 70, 96),
];

// Two weeks at plain 25 words, faster this week (medians 73 then 78): five pairs missed once a run before, clean in
// more tries since, so all five are fixed.
const FIXED = ['qu', 'ex', 'ox', 'ux', 'ix'];

const weekRuns = (before = [70, 72, 74, 73, 75, 71, 74], after = [76, 78, 77, 79, 78, 80], pairs = FIXED) => [
  ...before.map((wpm, i) => run(13 - i, wpm, 95, {}, pairs.map((pair) => [pair, 8, 1, 8, 200, 0]))),
  ...after.map((wpm, i) => run(5 - i, wpm, 96, {}, pairs.map((pair) => [pair, 15, 0, 15, 200, 0]))),
];

const profileOf = (list, extra = {}) => ({ version: 2, preferences: {}, attempts: [], runs: list, loops: [], seenTextIds: list.map((r) => r.textId), bests: {},
  updatedAt: list.at(-1)?.at || NOW.toISOString(), ...extra });

async function openProgress(page, supabase, list = runs, { width = 1280, height = 900, extra = {}, time = NOW } = {}) {
  await page.clock.install({ time });
  await page.setViewportSize({ width, height });
  const user = supabase.addUser('views@stilltype.test');
  supabase.profiles.set(user.id, { data: profileOf(list, extra) });
  await openApp(page);
  await signInWithEmail(page, user.email);
  await openView(page, 'Progress');
}

// Signing out reloads the page, and the page as served already reads guest, before app.js has wired the account's
// buttons. So "guest" alone can be the half-loaded page, where a press on Sign in opens nothing; the reload's load
// event comes only after the app's script has run (TOB-448).
async function signOut(page) {
  await page.keyboard.press('Control+k');
  await page.keyboard.type('sign out');
  await Promise.all([page.waitForEvent('load'), page.keyboard.press('Enter')]);
  await expect(page.locator('#account')).toHaveAttribute('data-state', 'guest');
}

const lead = (page) => ({ number: page.locator('#lead-figure .lead-number'), change: page.locator('#lead-note .lead-change'), spoken: page.locator('#lead-note .sr-only'),
  sentence: page.locator('#lead-sentence'), sample: page.locator('#lead-sample'), note: page.locator('#lead-note'), label: page.locator('#lead-label') });

const cell = (page, id) => ({ figure: page.locator(`#lead-${id} .cell-figure`), note: page.locator(`#lead-${id} .cell-note`) });

const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const shot = (testInfo, name) => (process.env.SCREENSHOTS ? `docs/screenshots/progress/${name}` : testInfo.outputPath(name));

const resolved = (page, token) => page.evaluate((name) => {
  const probe = document.createElement('span');
  probe.style.color = `var(${name})`;
  document.body.append(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();

  return color;
}, token);

test('the lead is this week’s median against the week before’s, with its accuracy, runs and conditions, and no page heading', async ({ page, supabase }) => {
  await openProgress(page, supabase, weekRuns());
  const { number, change, spoken, sentence, sample, label } = lead(page);
  await expect(label).toHaveText('wpm · this week');
  await expect(number).toHaveText('78');
  await expect(change).toHaveText('+5');
  await expect(lead(page).note).toContainText('+5 vs last week');
  await expect(spoken).toHaveText('5 wpm faster than the week before.');
  await expect(page.locator('#week-lead')).toHaveAttribute('data-tone', 'gain');
  await expect(change).toHaveCSS('color', await resolved(page, '--accent'));
  await expect(sentence).toHaveText('78 this week, 73 the week before, medians of 6 and 7 runs');
  await expect(sample).toHaveText('medians of 6 and 7 runs');
  // The week's median accuracy, against the week before's.
  await expect(cell(page, 'accuracy').figure).toHaveText('96');
  await expect(cell(page, 'accuracy').note).toHaveText('+1 vs last week');
  await expect(page.locator('#progress-conditions')).toHaveText('english 1k · 25 words · plain · physical keyboard · continue on error');
  // The dock names the page; the one page heading is for assistive technology, and the panels are titled.
  await expect(page.getByRole('heading', { name: 'Progress', level: 1 })).toHaveClass(/sr-only/);
  await expect(page.locator('#progress-screen h1:not(.sr-only):visible')).toHaveCount(0);
  await expect(page.locator('#progress-overview .panel-title:visible')).toHaveText(['wpm', 'accuracy %', 'calendar', 'runs']);
});

test('a drop reads as a drop in coral, and a week without change as none', async ({ page, supabase }) => {
  await openProgress(page, supabase, weekRuns([80, 82, 81, 80, 79, 83, 81], [76, 75, 77, 74, 76, 75]));
  await expect(lead(page).number).toHaveText('76');
  await expect(lead(page).change).toHaveText('−5');
  await expect(lead(page).spoken).toHaveText('5 wpm slower than the week before.');
  await expect(page.locator('#week-lead')).toHaveAttribute('data-tone', 'drop');
  await expect(lead(page).change).toHaveCSS('color', await resolved(page, '--danger'));
  await expect(lead(page).sentence).toContainText('76 this week, 81 the week before');

  const user = supabase.addUser('flat@stilltype.test');
  supabase.profiles.set(user.id, { data: profileOf(weekRuns([75, 76, 74, 75, 75, 77, 74], [75, 74, 76, 75, 75, 76])) });
  await signOut(page);
  await signInWithEmail(page, user.email);
  await openView(page, 'Progress');
  await expect(lead(page).change).toHaveText('0');
  await expect(lead(page).spoken).toHaveText('The same as the week before.');
  await expect(page.locator('#week-lead')).toHaveAttribute('data-tone', 'flat');
  await expect(lead(page).change).toHaveCSS('color', await resolved(page, '--muted'));
});

test('one week of history: the lead is this week so far, and predicts nothing', async ({ page, supabase }) => {
  // Five runs from Tuesday on, none the week before: there is nothing to say about a week with no runs.
  await openProgress(page, supabase, [72, 75, 74, 77, 76].map((wpm, i) => run(4 - i, wpm, 95)));
  const { number, sentence, sample, note } = lead(page);
  await expect(page.locator('#week-lead')).toHaveAttribute('data-state', 'this-week');
  await expect(number).toHaveText('75');
  await expect(sentence).toHaveText('this week so far, median of 5 runs');
  await expect(sample).toHaveText('median of 5 runs');
  await expect(note).toBeHidden();
  await expect(cell(page, 'practice').figure).toHaveText('1');
  await expect(cell(page, 'practice').note).toHaveText('0 min last week · 5 days in a row');
});

test('one run so far: the lead shows that run and what a week’s median takes', async ({ page, supabase }) => {
  await openProgress(page, supabase, [run(0, 64, 95)]);
  await expect(page.locator('#week-lead')).toHaveAttribute('data-state', 'thin');
  await expect(lead(page).label).toHaveText('wpm · latest run');
  await expect(lead(page).number).toHaveText('64');
  await expect(cell(page, 'accuracy').figure).toHaveText('95');
  await expect(lead(page).sentence).toContainText('your latest run');
  await expect(lead(page).sample).toHaveText('1 run this week');
  await expect(lead(page).note).toHaveText('A week has a median from 3 runs.');
});

test('the run selector keeps the period beside it and exposes recorded lengths at 320px @compat', async ({ page, supabase }) => {
  const custom = [10, 40, 50, 100, 125].map((count) => run(4, 50, 98, { count }));
  await openProgress(page, supabase, [...custom, ...runs], { width: 320, height: 640 });
  const summary = page.locator('.conditions-disclosure > summary');
  const period = page.locator('#progress-period');
  const details = page.locator('#progress-conditions');
  await expect(summary).toContainText('25 words');
  await expect(details).toBeHidden();
  const initial = await period.boundingBox();
  expect(initial.y).toBe((await summary.boundingBox()).y);
  await summary.click();
  await expect(details).toBeVisible();
  await expect(page.locator('#progress-tests button')).toHaveCount(7);
  expect(await page.locator('#progress-tests').evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
  await page.locator('#progress-variants').selectOption({ label: 'punctuation' });
  await page.getByRole('button', { name: '25 words', exact: true }).click();
  await expect(summary).toContainText('punctuation');
  expect(await period.boundingBox()).toEqual(initial);
  await page.getByRole('button', { name: '40 words', exact: true }).click();
  await expect(summary).toContainText('40 words');
  await expect(page.locator('#progress-variants')).toBeHidden();
  await summary.click();
  await expect(details).toBeHidden();
  expect(await overflow(page)).toBe(0);
});

test('the run selector: lengths and condition sets change the lead and the lists, and sets never mix', async ({ page, supabase }) => {
  await openProgress(page, supabase);
  const tests = page.getByRole('group', { name: 'Test' });
  const variants = page.getByRole('combobox', { name: 'Conditions', exact: true });
  await expect(tests).toBeHidden();
  await page.locator('.conditions-disclosure > summary').click();

  // The newest run's length opens, on its most used condition set.
  await expect(tests.getByRole('button', { name: '25 words' })).toHaveAttribute('aria-pressed', 'true');
  await expect(variants.locator('option')).toHaveText(['plain', 'punctuation']);
  await expect(variants.locator('option:checked')).toHaveText('plain');
  await expect(tests.getByRole('button')).toHaveCount(2);
  await expect(tests.getByRole('button', { name: '15 seconds' })).toBeEnabled();
  await expect(lead(page).sentence).toContainText('this week so far');
  await expect(lead(page).sample).toHaveText('median of 3 runs');

  // Punctuation is its own set: its runs, none of the plain ones.
  await variants.selectOption({ label: 'punctuation' });
  await expect(page.locator('#progress-conditions')).toContainText('25 words · punctuation');
  await expect(lead(page).sample).toHaveText('2 runs this week');
  await openProgressDetail(page, 'runs');
  await page.getByRole('group', { name: 'Period' }).getByRole('button', { name: 'All' }).click();
  await expect(page.locator('#run-history .run-row')).toHaveCount(3);
  await expect(page.locator('#run-history')).not.toContainText(/\b(40|50|60|70|80) wpm/);

  // The control, still open, came along to the runs. Another length: no condition choice to make, and only its run.
  await tests.getByRole('button', { name: '15 seconds' }).click();
  await expect(tests.getByRole('button', { name: '15 seconds' })).toHaveAttribute('aria-pressed', 'true');
  await expect(variants).toBeHidden();
  await expect(page.locator('#run-history .run-row')).toHaveCount(1);
  await expect(page.locator('#run-history')).toContainText('100 wpm');
});

test('what moved it: the fixed cell counts the pairs fixed this week and opens them, with their evidence, three at a time', async ({ page, supabase }) => {
  await openProgress(page, supabase, weekRuns());
  // Ranked by the time each saved: the cell names the first three.
  await expect(cell(page, 'fixed').figure).toHaveText('5');
  await expect(cell(page, 'fixed').note).toHaveText('ex · qu · ix +2');
  // Two minutes each week, a plain fact, in the practice cell.
  await expect(cell(page, 'practice').figure).toHaveText('2');
  await expect(cell(page, 'practice').note).toHaveText('2 min last week · 6 days in a row');
  await page.locator('#lead-fixed').click();
  await expect(page.locator('#progress-screen')).toHaveAttribute('data-detail', 'fixed');
  await expect(page.locator('#progress-detail-heading')).toHaveText('Fixed');
  const rows = page.locator('#week-movers > li');
  await expect(page.locator('#week-movers')).toHaveAccessibleName('What changed since last week');
  await expect(rows.filter({ visible: true }).locator('.mover-unit')).toHaveText(['ex', 'qu', 'ix']);
  const unit = (name) => rows.filter({ has: page.locator('.mover-unit', { hasText: new RegExp(`^${name}$`) }) });
  await expect(unit('ex').locator('.mover-change')).toHaveText('7 of 56 → to 0 of 90 missed');
  await expect(unit('ex').locator('.status')).toHaveText('fixed');
  await expect(unit('ex').locator('.mover-after')).toHaveCSS('color', await resolved(page, '--accent'));
  await expect(unit('ex').locator('.mover-change')).toHaveAttribute('title', '56 tries in 7 runs before this week, 90 tries in 6 runs this week');
  // A fixed row is a fact, with nothing to press.
  await expect(rows.filter({ visible: true }).locator('.status')).toHaveText(['fixed', 'fixed', 'fixed']);
  await expect(rows.locator('button')).toHaveCount(0);

  await expect(page.locator('#more-movers')).toHaveText('2 more');
  await page.locator('#more-movers').click();
  await expect(page.locator('#more-movers')).toHaveAttribute('aria-expanded', 'true');
  await expect(rows.filter({ visible: true }).locator('.mover-unit')).toHaveText(['ex', 'qu', 'ix', 'ox', 'ux']);
  await page.locator('#more-movers').click();
  await expect(rows.filter({ visible: true })).toHaveCount(3);
  await page.locator('#progress-back').click();
  await expect(page.locator('#lead-fixed')).toBeFocused();
});

// The list holds only what there is: no "more" under a short list, a practice row alone, and no list at all.
test('exactly three fixed pairs all show, with no control for more', async ({ page, supabase }) => {
  await openProgress(page, supabase, weekRuns(undefined, undefined, ['qu', 'ex', 'ox']));
  await expect(cell(page, 'fixed').note).toHaveText('ex · qu · ox');
  await openProgressDetail(page, 'fixed');
  await expect(page.locator('#week-movers > li:visible .mover-unit')).toHaveCount(3);
  await expect(page.locator('#more-movers')).toBeHidden();
  await expect(page.locator('#more-movers')).toHaveText('');
});

test('one fixed pair lists alone, a week with nothing fixed opens no list, and old runs leave the week empty', async ({ page, supabase }) => {
  await openProgress(page, supabase, weekRuns(undefined, undefined, ['qu']));
  const units = page.locator('#week-movers > li .mover-unit');
  await openProgressDetail(page, 'fixed');
  await expect(units).toHaveText(['qu']);
  await expect(page.locator('#more-movers')).toBeHidden();

  const signInAs = async (email, list) => {
    const user = supabase.addUser(email);
    supabase.profiles.set(user.id, { data: profileOf(list) });
    await signOut(page);
    await signInWithEmail(page, email);
    await openView(page, 'Progress');
  };

  await signInAs('practice-only@stilltype.test', weekRuns(undefined, undefined, []));
  await expect(cell(page, 'fixed').figure).toHaveText('0');
  await expect(page.locator('#lead-fixed')).not.toHaveAttribute('data-progress-open');
  await expect(cell(page, 'practice').figure).toHaveText('2');

  // Runs a month old: a lead that says so, no list and no rule left over, and the links to everything else.
  await signInAs('old@stilltype.test', [run(30, 60, 95), run(29, 62, 95), run(28, 61, 95)]);
  await expect(page.locator('#week-lead')).toHaveAttribute('data-state', 'none');
  await expect(lead(page).note).toHaveText('No runs at these conditions in the last two weeks.');
  await expect(page.locator('#week-movers > li')).toHaveCount(0);
  await expect(page.locator('#progress-more')).toBeVisible();
});

test('the calendar’s streaks link opens the practice view, with its goal, streaks and runs started, and Progress goes back to it', async ({ page, supabase }) => {
  await openProgress(page, supabase, weekRuns(), { extra: { preferences: { dailyGoal: 5 } } });
  // No day met the 5-minute goal, so no streak is claimed.
  await expect(cell(page, 'practice').note).toHaveText('2 min last week');
  await expect(page.locator('#practice-goal')).toBeVisible();
  await page.locator('#open-practice').click();
  await expect(page.locator('#progress-screen')).toHaveAttribute('data-detail', 'calendar');
  await expect(page.locator('#progress-detail-heading')).toBeFocused();
  await expect(page.locator('#progress-detail-heading')).toHaveText('Practice');
  await expect(page.locator('#practice-stats')).toContainText('Active days');
  await expect(page.locator('#practice-stats')).toContainText('Runs started');
  await expect(page.locator('#practice-runs svg')).toHaveAttribute('aria-label', /^Runs per day from .+: 13 runs on 13 days, at most 1 in a day\.$/);
  await page.locator('#progress-back').click();
  await expect(page.locator('#open-practice')).toBeFocused();
});

test('practice notes count in the singular for one run, and in the plural otherwise', async ({ page, supabase }) => {
  await openProgress(page, supabase, [run(0, 60, 95)]);
  await openProgressView(page, 'Practice');
  const note = page.locator('#practice-stats .progress-figure').filter({ has: page.locator('dt', { hasText: /^Active days$/ }) }).locator('.figure-note');
  await expect(note).toHaveText('1 run a day when you practise');
  await expect(page.locator('#goal-calendar')).toHaveAttribute('aria-label', /: 1 day with practice\./);
});

test('two small charts, a line of daily medians over a dot for each run, open their full charts, whose tabs move by arrow keys', async ({ page, supabase }) => {
  await openProgress(page, supabase);
  const speed = page.locator('#week-speed button');
  await expect(speed).toHaveAccessibleName('Speed by day, Sep 18 to today: 3 days, 4 runs, from 50 to 75 wpm. 75 wpm today, the median of 2 runs. Open the speed chart.');
  // A dot for each run under the line of daily medians, and the runs counted over the panel.
  await expect(page.locator('#week-speed .week-chart-runs circle')).toHaveCount(4);
  await expect(page.locator('#week-speed-runs')).toHaveText('4 runs');
  await expect(page.locator('#week-accuracy button')).toHaveAccessibleName(/95% today, the median of 2 runs\. Open the accuracy chart\.$/);
  await expect(page.locator('#week-speed .trend-label').last()).toHaveText('today');

  await speed.click();
  await expect(page.locator('#progress-screen')).toHaveAttribute('data-detail', 'trends');
  const tablist = page.getByRole('tablist', { name: 'Chart' });
  const tab = (name) => tablist.getByRole('tab', { name, exact: true });
  const shown = () => page.evaluate(() => ['speed', 'accuracy', 'consistency'].filter((id) => !document.getElementById(`view-${id}`).hidden));
  await expect(tab('Speed')).toHaveAttribute('aria-selected', 'true');
  expect(await shown()).toEqual(['speed']);
  await expect(page.getByRole('tabpanel')).toHaveAccessibleName('Speed');
  await tab('Speed').focus();
  await page.keyboard.press('ArrowRight');
  await expect(tab('Accuracy')).toBeFocused();
  expect(await shown()).toEqual(['accuracy']);
  await expect(page.locator('#accuracy-trend figcaption')).toHaveText('Accuracy by day');
  await page.keyboard.press('End');
  await expect(tab('Consistency')).toBeFocused();
  await expect(page.locator('#progress-spread')).toContainText('Half your runs fall between 58 and 73 wpm.');
  await page.keyboard.press('ArrowRight');
  await expect(tab('Speed')).toBeFocused();

  // A point opens its day's latest run among the runs; back is the overview.
  const point = page.locator('#progress-trend .trend-dot').first();
  await point.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#progress-screen')).toHaveAttribute('data-detail', 'runs');
  await expect(page.locator('#run-history details[open]')).toHaveCount(1);
  await page.locator('#progress-back').click();
  await expect(page.locator('#progress-screen')).toHaveAttribute('data-detail', '');

  // The accuracy chart opens its own tab, and back returns focus to it.
  await page.locator('#week-accuracy button').click();
  await expect(tab('Accuracy')).toHaveAttribute('aria-selected', 'true');
  await page.locator('#progress-back').click();
  await expect(page.locator('#week-accuracy button')).toBeFocused();
});

// The figures the old page stood in a row, where the charts they summarise are: the period's median speed and
// accuracy, its fastest run with the day, and the runs counted.
test('under the full charts, the period in figures: median speed and accuracy, the best run and its day, and the runs counted', async ({ page, supabase }) => {
  await openProgress(page, supabase);
  const figures = page.locator('#trend-figures');
  const screen = page.locator('#progress-screen');
  await page.locator('#week-speed button').click();
  await expect(figures).toBeVisible();
  await expect(figures).toHaveText('median 65 wpm · 93% accuracy · best run 80 wpm on Oct 17 · 4 runs');
  await expect(figures.locator('data')).toHaveCount(2);
  await expect(figures.locator('data').first()).toHaveAttribute('value', '65');

  // The view's own filters keep it open: a period, then a condition set, each with focus kept on its control.
  const week = page.getByRole('group', { name: 'Period' }).getByRole('button', { name: '7 days' });
  await week.click();
  await expect(screen).toHaveAttribute('data-detail', 'trends');
  await expect(week).toBeFocused();
  await expect(figures).toBeVisible();
  await expect(figures).toHaveText('median 70 wpm · 94% accuracy · best run 80 wpm on Oct 17 · 3 runs');
  await expect(page.locator('#progress-trend svg')).toBeVisible();
  expect(await overflow(page)).toBe(0);

  // Another set, another sample: the figures never mix conditions.
  await page.locator('.conditions-disclosure > summary').click();
  const variants = page.getByRole('combobox', { name: 'Conditions', exact: true });
  await variants.selectOption({ label: 'punctuation' });
  await expect(screen).toHaveAttribute('data-detail', 'trends');
  await expect(figures).toBeVisible();
  await expect(figures).toHaveText('median 32 wpm · 99% accuracy · best run 32 wpm on Oct 16 · 2 runs');

  // Another length, with its one run, and the way back still leads to the overview.
  await variants.selectOption({ label: 'plain' });
  const seconds = page.getByRole('group', { name: 'Test' }).getByRole('button', { name: '15 seconds' });
  await seconds.click();
  await expect(screen).toHaveAttribute('data-detail', 'trends');
  await expect(seconds).toBeFocused();
  await expect(figures).toBeVisible();
  await expect(figures).toHaveText('median 100 wpm · 97% accuracy · best run 100 wpm on Oct 16 · 1 run');
  await page.locator('#progress-back').click();
  await expect(screen).toHaveAttribute('data-detail', '');
});

// The full charts, their figures and their note are drawn together. A run from another device reaches all three at
// once; with focus on a chart point, which a redraw would drop, all three wait for the view's next drawing.
test('a run from another device reaches the full chart, its figures and its note together', async ({ page, supabase }) => {
  await openProgress(page, supabase);
  const figures = page.locator('#trend-figures');
  const points = page.locator('#progress-trend .trend-dot');
  await page.locator('#week-speed button').click();
  await expect(figures).toHaveText('median 65 wpm · 93% accuracy · best run 80 wpm on Oct 17 · 4 runs');
  const before = await points.count();

  const user = [...supabase.profiles.keys()][0];

  const arrive = async (added) => {
    const row = supabase.profiles.get(user);
    supabase.profiles.set(user, { ...row, data: { ...row.data, runs: [...row.data.runs, added], updatedAt: new Date(Date.parse(row.data.updatedAt) + 1000).toISOString() } });
    await page.evaluate(() => dispatchEvent(new Event('online')));
  };

  await arrive(run(5, 120, 99));
  await expect(figures).toHaveText('median 70 wpm · 94% accuracy · best run 120 wpm on Oct 12 · 5 runs');
  await expect(points).toHaveCount(before + 1);
  await expect(page.locator('#progress-screen')).toHaveAttribute('data-detail', 'trends');

  // Focus on a point of the chart: the next run waits, chart and figures alike, and focus stays.
  const point = page.locator('#progress-trend .trend-dot').first();
  await point.focus();
  await arrive(run(4, 130, 99));
  // The overview behind the view has the run (its sample line is the tell), and the view has not been drawn again.
  await expect(page.locator('#lead-sample')).toHaveText('median of 5 runs');
  await expect(figures).toHaveText('median 70 wpm · 94% accuracy · best run 120 wpm on Oct 12 · 5 runs');
  await expect(points).toHaveCount(before + 1);
  await expect(point).toBeFocused();

  await page.getByRole('group', { name: 'Period' }).getByRole('button', { name: 'All' }).click();
  await expect(figures).toHaveText('median 70 wpm · 94% accuracy · best run 130 wpm on Oct 13 · 7 runs');
  await expect(points).toHaveCount(before + 3);
});

test('an empty period fills when a run arrives from another device, and is never left blank', async ({ page, supabase }) => {
  await openProgress(page, supabase, [run(20, 60, 95), run(18, 64, 95), run(16, 62, 95)]);
  const note = page.locator('#progress-trend-note');
  await page.locator('#week-speed button').click();
  await page.getByRole('group', { name: 'Period' }).getByRole('button', { name: '7 days' }).click();
  await expect(note).toHaveText('No runs in this period.');
  await expect(page.locator('#trend-figures')).toBeHidden();

  const user = [...supabase.profiles.keys()][0];
  const row = supabase.profiles.get(user);
  supabase.profiles.set(user, { ...row, data: { ...row.data, runs: [...row.data.runs, run(0, 70, 96)], updatedAt: new Date(NOW.getTime() + 1000).toISOString() } });
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await expect(page.locator('#trend-figures')).toHaveText('median 70 wpm · 96% accuracy · best run 70 wpm on Oct 17 · 1 run');
  await expect(page.locator('#progress-trend .trend-dot')).toHaveCount(1);
  await expect(note).toHaveText('');
  await expect(page.locator('#progress-screen')).toHaveAttribute('data-detail', 'trends');
});

test('the best run is the newest of a tie', async ({ page, supabase }) => {
  await openProgress(page, supabase, [run(6, 80, 95), run(2, 80, 96), run(1, 70, 94)]);
  await page.locator('#week-speed button').click();
  await expect(page.locator('#trend-figures')).toHaveText('median 80 wpm · 95% accuracy · best run 80 wpm on Oct 15 · 3 runs');
});

test('a period with no runs keeps the full charts open without figures, and a best run with no date says so', async ({ page, supabase }) => {
  await openProgress(page, supabase, [run(20, 60, 95), { ...run(0, 99, 97), at: null }]);
  const figures = page.locator('#trend-figures');
  const period = (name) => page.getByRole('group', { name: 'Period' }).getByRole('button', { name });
  await page.locator('#week-speed button').click();
  await expect(figures).toHaveText('median 60 wpm · 95% accuracy · best run 60 wpm on Sep 27 · 1 run');
  await period('7 days').click();
  await expect(page.locator('#progress-screen')).toHaveAttribute('data-detail', 'trends');
  await expect(figures).toBeHidden();
  await expect(page.locator('#progress-trend-note')).toHaveText('No runs in this period.');
  await period('All').click();
  await expect(figures).toBeVisible();
  await expect(figures).toHaveText('median 80 wpm · 96% accuracy · best run 99 wpm, date unavailable · 2 runs');
});

test('a guest with no runs sees no tagline, and a thin week states its counts and predicts nothing', async ({ page, supabase }) => {
  await openApp(page);
  await openView(page, 'Progress');
  await expect(page.locator('#progress-empty-title')).toHaveText('Nothing to compare yet');
  await expect(page.locator('#progress-empty > :not(.empty-actions, .first-run-learn)')).toHaveCount(1);
  await expect(page.locator('#week-cells')).toBeHidden();
  await expect(page.locator('#progress-runs')).toBeHidden();

  // Two runs the week before and four this week: the count is the evidence, and no date is promised.
  await openProgress(page, supabase, [run(9, 70, 95), run(8, 71, 95), run(3, 72, 95), run(2, 75, 95), run(1, 74, 95), run(0, 77, 95)]);
  await expect(page.locator('#week-lead')).toHaveAttribute('data-state', 'this-week');
  await expect(lead(page).note).toHaveText('2 runs last week');
});

test('undoing a clear comes back to the conditions that were showing', async ({ page, supabase }) => {
  await openProgress(page, supabase);
  await page.locator('.conditions-disclosure > summary').click();
  await page.getByRole('combobox', { name: 'Conditions', exact: true }).selectOption({ label: 'punctuation' });
  await expect(page.locator('#progress-conditions')).toContainText('25 words · punctuation');
  await page.locator('#clear-history').click();
  await page.locator('#confirm-clear-input').fill('clear');
  await page.locator('#confirm-clear').click();
  await expect(page.locator('#progress-empty')).toBeVisible();
  await page.locator('#undo-clear').click();
  await expect(page.locator('#progress-conditions')).toContainText('25 words · punctuation');
  await expect(lead(page).sample).toHaveText('2 runs this week');
});

test('every quiet link and the fixed cell open their views, named and focused, and Progress goes back; the palette opens them too', async ({ page, supabase }) => {
  await openProgress(page, supabase, weekRuns());
  await expect(page.locator('#progress-more [data-progress-open]:visible')).toHaveText(['13 runs']);
  await expect(page.locator('#clear-history')).toBeVisible();

  for (const [name, heading, content] of [['runs', 'Runs', '#run-history'], ['calendar', 'Practice', '#practice-stats'], ['fixed', 'Fixed', '#week-movers']]) {
    const link = page.locator(`[data-progress-open="${name}"]`);
    await link.click();
    await expect(page.locator('#progress-detail-heading')).toHaveText(heading);
    await expect(page.locator('#progress-detail-heading')).toBeFocused();
    await expect(page.locator(content)).toBeVisible();
    await expect(page.locator('#progress-overview')).toBeHidden();
    await page.locator('#progress-back').click();
    await expect(link).toBeFocused();
  }

  for (const [label, name] of [['runs and drills', 'runs'], ['practice calendar', 'calendar']]) {
    await page.keyboard.press('Control+k');
    await page.keyboard.type(label);
    await expect(page.locator('#palette-list [aria-selected="true"]')).toContainText(label);
    await page.keyboard.press('Enter');
    await expect(page.locator('#progress-screen')).toHaveAttribute('data-detail', name);
  }
});

test('the runs table lists the newest runs at these conditions, speed first, with a crown on each that was a best when typed', async ({ page, supabase }) => {
  await openProgress(page, supabase, [run(6, 60, 95), run(5, 58, 95), run(4, 64, 96), run(3, 64, 97), { ...run(2, 99, 99), fresh: false },
    { ...run(1, 70, 98.25), kind: 'retest' }, run(0, 90, 99, { punctuation: true })]);
  const panel = page.locator('#progress-runs');
  const rows = panel.locator('#runs-table tbody tr');
  await expect(panel.locator('.panel-head')).toContainText('runs');
  await expect(panel.locator('#clear-history')).toBeVisible();
  await expect(panel.locator('#runs-table th')).toHaveText(['wpm', 'accuracy', 'when', 'kind']);
  // Newest first. A tie with the best so far and repeated text are no new best; the punctuation set keeps its own.
  await expect(rows.locator('td:first-child data')).toHaveText(['70', '99', '64', '64', '58', '60']);
  await expect(rows.locator('td:nth-child(4)')).toHaveText(['retest', 'repeated', 'test', 'test', 'test', 'test']);
  await expect(rows.first().locator('td')).toHaveText(['70, personal best', '98.3%', 'Oct 16', 'retest']);
  const crowned = await rows.evaluateAll((list) => list.map((row) => Boolean(row.querySelector('.pb'))));
  expect(crowned).toEqual([true, false, false, true, false, true]);
  await expect(rows.first().locator('.pb')).toHaveAttribute('title', 'A personal best when you typed it');
  await expect(rows.first().locator('.pb .sr-only')).toHaveText(', personal best');

  // The table follows the speed unit.
  await page.keyboard.press('Control+k');
  await page.keyboard.type('speed unit · cpm');
  await page.keyboard.press('Enter');
  await expect(panel.locator('#runs-table th').first()).toHaveText('cpm');
  await expect(rows.first().locator('td:first-child data')).toHaveText('350');
});

test('a month starting in the final calendar column fits its full name', async ({ page, supabase }) => {
  await openProgress(page, supabase, weekRuns(), { time: new Date(2026, 11, 12, 12) });
  const label = page.locator('#goal-months > span:last-child');
  await expect(label).toHaveText('Dec');
  await expect(label).toBeVisible();

  const remaining = await label.evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);

    return node.closest('.goal-scroll').getBoundingClientRect().right - range.getBoundingClientRect().right;
  });

  expect(remaining).toBeGreaterThanOrEqual(0);
});

test('the calendar shows a year of weeks, and its tip names a day’s runs and best by hover and by keyboard, at once', async ({ page, supabase }) => {
  await openProgress(page, supabase, [...weekRuns(), run(0, 84, 95, { mode: 'time', count: null, duration: 15 })]);
  const days = page.locator('#goal-calendar .goal-day');
  const tip = page.locator('.calendar-tip');
  // A Saturday: 53 full week columns, Sunday first, a month name over each column that starts a month.
  await expect(days).toHaveCount(53 * 7);
  await expect(page.locator('#goal-months > span')).toHaveCount(53);
  await expect(days.first()).toHaveAttribute('aria-label', /^Sunday, /);
  await expect(page.locator('#calendar-summary')).toHaveText('14 runs · 13 days');
  await expect(tip).toBeHidden();

  await days.last().hover();
  await expect(tip).toBeVisible();
  await expect(tip.locator('.tip-runs')).toHaveText('2 runs · best 84 wpm');
  await expect(page.locator('#goal-caption')).toHaveText('Sat, Oct 17 · <1 min');
  // A day before the oldest kept run has its minutes only.
  await days.nth((await days.count()) - 1 - 20).hover();
  await expect(tip.locator('.tip-runs')).toHaveCount(0);
  await expect(page.locator('#goal-caption')).toHaveText('Sun, Sep 27 · 0 min');
  await page.mouse.move(5, 5);
  await expect(tip).toBeHidden();

  // From the keyboard: one tab stop, arrows move a week; the tip follows focus and never animates.
  await days.last().focus();
  await page.keyboard.press('ArrowLeft');
  await expect(days.nth((await days.count()) - 8)).toBeFocused();
  await expect(tip.locator('.tip-runs')).toHaveText('1 run · best 74 wpm');
  await expect(page.locator('#goal-caption')).toHaveText('Sat, Oct 10 · <1 min');
  expect(await tip.evaluate((node) => ({ animations: node.getAnimations().length, transition: getComputedStyle(node).transitionDuration }))).toEqual({ animations: 0, transition: '0s' });
  const [cell, box] = await Promise.all([days.nth((await days.count()) - 8).boundingBox(), tip.boundingBox()]);
  expect(box.y + box.height, 'the tip stands over its day').toBeLessThanOrEqual(cell.y);

  // The best is in the unit the person reads speeds in.
  await page.keyboard.press('Control+k');
  await page.keyboard.type('speed unit · cpm');
  await page.keyboard.press('Enter');
  await days.last().hover();
  await expect(tip.locator('.tip-runs')).toHaveText('2 runs · best 420 cpm');
});

test('the run list opens on the newest ten, and one button lists every run', async ({ page, supabase }) => {
  const many = Array.from({ length: 14 }, (_, i) => run(14 - i, 50 + i, 95));
  await openProgress(page, supabase, many);
  await openProgressDetail(page, 'runs');
  const rows = page.locator('#run-history .run-row');
  const showAll = page.getByRole('button', { name: 'Show all 14 runs' });
  await expect(rows).toHaveCount(10);
  await expect(rows.first()).toContainText('63 wpm');
  await showAll.click();
  await expect(rows.filter({ visible: true })).toHaveCount(14);
  await expect(showAll).toBeHidden();
  await expect(rows.nth(10).locator('summary')).toBeFocused();
  await rows.last().locator('summary').click();
  await expect(rows.last()).toHaveAttribute('open', '');
  await expect(rows.last()).toContainText('50 wpm');
});

test('in cpm the lead, the small chart and the full chart’s point each round their converted median once', async ({ page, supabase }) => {
  await openProgress(page, supabase, [run(10, 60, 95), run(9, 61, 95), run(8, 60, 95), run(1, 66, 95), run(0, 65, 95), run(0, 66, 95)]);
  await page.keyboard.press('Control+k');
  await page.keyboard.type('speed unit · cpm');
  await expect(page.locator('#palette-list [aria-selected="true"]')).toContainText('speed unit · cpm');
  await page.keyboard.press('Enter');
  // Medians of 66 and 60 wpm: 330 and 300 cpm, and the change printed is their difference.
  await expect(lead(page).sentence).toContainText('330 this week, 300 the week before');
  await expect(lead(page).number).toHaveText('330');
  await expect(lead(page).change).toHaveText('+30');
  await expect(lead(page).label).toHaveText('cpm · this week');
  await expect(page.locator('#week-speed-title')).toHaveText('cpm');
  await expect(lead(page).spoken).toHaveText('30 cpm faster than the week before.');
  // Today's median, 65.5 wpm, is 327.5 cpm, printed 328.
  await expect(page.locator('#week-speed button')).toHaveAccessibleName(/ 328 cpm today, the median of 2 runs\./);
  await openProgressView(page, 'Speed');
  await expect(page.locator('#progress-trend .trend-callout').first()).toHaveText(/^328 today/);
  await expect(page.locator('#progress-trend .trend-dot').last()).toHaveAttribute('aria-label', /: median 328 cpm over 2 runs/);
});

test('Show all lasts until the period, test or condition set changes', async ({ page, supabase }) => {
  const many = [run(15, 48, 97, { count: 10 }), ...Array.from({ length: 14 }, (_, i) => run(14 - i, 50 + i, 95)), ...Array.from({ length: 12 }, (_, i) => run(14 - i, 40, 99, { punctuation: true })), run(0, 64, 95)];
  await openProgress(page, supabase, many);
  await openProgressDetail(page, 'runs');
  const rows = page.locator('#run-history .run-row');
  const showAll = page.locator('#show-all-runs');
  const period = page.getByRole('group', { name: 'Period' });
  const variants = page.getByRole('combobox', { name: 'Conditions', exact: true });

  await showAll.click();
  await expect(rows).toHaveCount(15);
  await period.getByRole('button', { name: 'All' }).click();
  await expect(rows).toHaveCount(10);
  await expect(showAll).toHaveText('Show all 15 runs');

  await showAll.click();
  await page.locator('.conditions-disclosure > summary').click();
  await variants.selectOption({ label: 'punctuation' });
  await expect(rows).toHaveCount(10);
  await expect(showAll).toHaveText('Show all 12 runs');

  await showAll.click();
  await expect(rows).toHaveCount(12);
  await page.getByRole('group', { name: 'Test' }).getByRole('button', { name: '10 words' }).click();
  await expect(rows).toHaveCount(1);
  await page.getByRole('group', { name: 'Test' }).getByRole('button', { name: '25 words' }).click();
  await expect(rows).toHaveCount(10);
});

test('Clear history and Undo: the overview follows both at once, and a merge from another device redraws it', async ({ page, supabase }) => {
  await openProgress(page, supabase, weekRuns());
  await expect(lead(page).sentence).toContainText('78 this week, 73 the week before');
  await page.locator('#clear-history').click();
  await expect(page.locator('#confirm-clear')).toBeDisabled();
  await page.locator('#confirm-clear-input').fill('clear');
  await page.locator('#confirm-clear').click();
  await expect(page.locator('#progress-empty')).toBeVisible();
  await expect(page.locator('#week-lead')).toBeHidden();
  await expect(page.locator('#week-moved')).toBeHidden();
  await expect(page.locator('#week-charts')).toBeHidden();
  await page.locator('#undo-clear').click();
  await expect(lead(page).sentence).toContainText('78 this week, 73 the week before');
  await expect(page.locator('#week-movers .mover-unit').first()).toHaveText('ex');

  // Another device saves three faster runs today: this tab pulls them and the lead moves.
  const user = [...supabase.profiles.keys()][0];
  const row = supabase.profiles.get(user);
  supabase.profiles.set(user, { ...row, data: { ...row.data, runs: [...row.data.runs, run(0, 99, 99), run(0, 99, 99), run(0, 99, 99)], updatedAt: new Date(NOW.getTime() + 1000).toISOString() } });
  await page.evaluate(() => { document.activeElement?.blur(); dispatchEvent(new Event('online')); });
  await expect(lead(page).sentence).toContainText('79 this week, 73 the week before');
  await expect(lead(page).sample).toHaveText('medians of 9 and 7 runs');
});

// Two tabs of one account share the device cache, so each hears the other's saves (followHistory).
test('in another tab, a run, a clear and its undo reach the overview at once, and an open row and keyboard focus stay', async ({ page, context, supabase }) => {
  await openProgress(page, supabase, weekRuns(), { extra: { preferences: { mode: 'words', count: 25, wordList: '1k' } } });
  const other = await context.newPage();
  await other.clock.install({ time: NOW });
  await supabase.attach(other);
  await openApp(other);
  await expect(other.locator('#account')).toHaveAttribute('data-sync', 'synced');
  const practice = page.locator('#lead-fixed');
  await practice.focus();

  // A run typed in the other tab: the lead counts it, and focus stays on the fixed cell.
  await completePassage(other);
  await expect(other.locator('body')).toHaveAttribute('data-view', 'results');
  await expect(lead(page).sample).toHaveText('medians of 7 and 7 runs');
  await expect(practice).toBeFocused();

  // A run row open in the runs view stays open, with focus, while the other tab clears and undoes.
  await openProgressDetail(page, 'runs');
  const row = page.locator('#run-history .run-row').first();
  await row.locator('summary').click();
  await openView(other, 'Progress');
  await other.locator('#clear-history').click();
  await other.locator('#confirm-clear-input').fill('clear');
  await other.locator('#confirm-clear').click();
  await expect(page.locator('#progress-empty')).toBeAttached();
  await expect.poll(() => page.locator('#week-lead').isHidden()).toBe(true);
  await expect(row).toHaveAttribute('open', '');
  await expect(row.locator('summary')).toBeFocused();
  // Back on the overview, the cleared history shows.
  await page.locator('#progress-back').click();
  await expect(page.locator('#progress-empty')).toBeVisible();
  await other.locator('#undo-clear').click();
  await expect(lead(page).sample).toHaveText('medians of 7 and 7 runs');
  await expect(page.locator('#week-movers .mover-unit').first()).toHaveText('ex');
});

// Something on Progress holds focus while the other tab clears. The redraw for an empty history hides or disables
// it, and focus lands where a sighted keyboard user sees it (TOB-448): on the overview, the empty state's heading; in
// the runs view, which stays until it is left, the view's own heading. Never the page's body, and never the page's
// heading, which only a screen reader can see.
const HOLDERS = {
  'a length pill': async (page) => {
    await page.locator('.conditions-disclosure > summary').click();

    return page.getByRole('group', { name: 'Test' }).getByRole('button', { name: '25 words' });
  },
  'the condition-set select': async (page) => {
    await page.locator('.conditions-disclosure > summary').click();

    return page.getByRole('combobox', { name: 'Conditions', exact: true });
  },
  'a period pill': async (page) => page.getByRole('group', { name: 'Period' }).getByRole('button', { name: '7 days' }),
  'the fixed cell': async (page) => page.locator('#lead-fixed'),
  'the runs link': async (page) => page.locator('#open-runs'),
  'Clear history': async (page) => page.locator('#clear-history'),
};

const VIEWS = { 'a length pill': ['overview', 'trends', 'runs'], 'the condition-set select': ['overview', 'runs'] };

async function clearElsewhere(page, context, supabase) {
  const other = await context.newPage();
  await other.clock.install({ time: NOW });
  await supabase.attach(other);
  await openApp(other);
  await expect(other.locator('#account')).toHaveAttribute('data-sync', 'synced');

  return async () => {
    await openView(other, 'Progress');
    await other.locator('#clear-history').click();
    await other.locator('#confirm-clear-input').fill('clear');
    await other.locator('#confirm-clear').click();
    // The overview has redrawn for an empty history, whether or not a view covers it.
    await expect(page.locator('#clear-history')).toHaveAttribute('hidden', '');

    return other;
  };
}

// WebKit on macOS uses Option+Tab to include buttons in keyboard traversal.
const tabKey = (browserName) => process.platform === 'darwin' && browserName === 'webkit' ? 'Alt+Tab' : 'Tab';

for (const [name, holder] of Object.entries(HOLDERS)) {
  for (const where of VIEWS[name] || ['overview']) {
    test(`a clear in another tab moves focus from ${name} to where it can be seen, on the ${where}`, async ({ page, context, supabase, browserName }) => {
      // Two condition sets at 25 words, so the select has a choice to offer.
      await openProgress(page, supabase, [...weekRuns(), run(2, 70, 95, { count: 10 }), run(1, 60, 95, { punctuation: true })].sort((a, b) => (a.at < b.at ? -1 : 1)),
        { extra: { preferences: { mode: 'words', count: 25, wordList: '1k' } } });
      const clear = await clearElsewhere(page, context, supabase);

      if (where === 'trends') await openProgressView(page, 'Speed');

      if (where === 'runs') await openProgressDetail(page, 'runs');
      const control = await holder(page);
      await control.focus();
      // A keyboard user reaches it with Tab: back past it and on to it again.
      await page.keyboard.press(`Shift+${tabKey(browserName)}`);
      await page.keyboard.press(tabKey(browserName));
      await expect(control).toBeFocused();
      await clear();
      const landing = page.locator(where === 'runs' ? '#progress-detail-heading' : '#progress-empty-title');
      await expect(landing).toBeFocused();
      await expect(landing).toBeVisible();
      await expect(landing).toHaveCSS('outline-style', 'solid');

      if (where === 'runs') await expect(landing).toHaveText('Runs');
    });
  }
}

// Focus the page moves for someone using a mouse lands in the same place without a ring: the ring follows the last
// input, a key or a pointer, the same in every engine (TOB-448).
test('after a click, focus moved by a clear in another tab lands without a ring', async ({ page, context, supabase }) => {
  await openProgress(page, supabase, weekRuns(), { extra: { preferences: { mode: 'words', count: 25, wordList: '1k' } } });
  const clear = await clearElsewhere(page, context, supabase);
  const pill = page.getByRole('group', { name: 'Period' }).getByRole('button', { name: '7 days' });
  await pill.click();
  await expect(pill).toBeFocused();

  // A modifier on its own, as when a shortcut is half pressed, is no keyboard use.
  for (const key of ['Shift', 'Control', 'Alt', 'Meta']) await page.keyboard.press(key);

  await clear();
  await expect(page.locator('#progress-empty-title')).toBeFocused();
  await expect(page.locator('#progress-empty-title')).toHaveCSS('outline-style', 'none');
});

// Focus that wasn't on Progress stays where it was when another tab clears or undoes: a redraw never pulls focus onto
// the page, from the dock or from nothing at all (TOB-448).
test('a clear in another tab leaves focus that was elsewhere where it was', async ({ page, context, supabase }) => {
  await openProgress(page, supabase, weekRuns(), { extra: { preferences: { mode: 'words', count: 25, wordList: '1k' } } });
  const clear = await clearElsewhere(page, context, supabase);
  const dock = page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Progress' });
  await dock.focus();
  const other = await clear();
  await expect(dock).toBeFocused();

  await page.evaluate(() => document.activeElement.blur());
  await other.locator('#undo-clear').click();
  await expect(lead(page).sample).toHaveText('medians of 6 and 7 runs');
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
});

// The full charts keep no rows. A clear from another tab closes them whole, and never leaves blank charts under
// figures of runs that are gone.
test('a clear in another tab closes the full charts onto the empty overview, and its undo brings the week back', async ({ page, context, supabase }) => {
  await openProgress(page, supabase, weekRuns(), { extra: { preferences: { mode: 'words', count: 25, wordList: '1k' } } });
  const other = await context.newPage();
  await other.clock.install({ time: NOW });
  await supabase.attach(other);
  await openApp(other);
  await expect(other.locator('#account')).toHaveAttribute('data-sync', 'synced');
  const screen = page.locator('#progress-screen');
  await page.locator('#week-speed button').click();
  await expect(page.locator('#trend-figures')).toHaveText(/^median .* · 13 runs$/);
  const pill = page.getByRole('group', { name: 'Period' }).getByRole('button', { name: '30 days' });
  await pill.focus();

  await openView(other, 'Progress');
  await other.locator('#clear-history').click();
  await other.locator('#confirm-clear-input').fill('clear');
  await other.locator('#confirm-clear').click();
  await expect(screen).toHaveAttribute('data-detail', '');
  await expect(page.locator('#progress-empty')).toBeVisible();
  await expect(page.locator('#progress-detail')).toBeHidden();
  await expect(page.locator('#progress-empty-title')).toBeFocused();

  await other.locator('#undo-clear').click();
  await expect(lead(page).sample).toHaveText('medians of 6 and 7 runs');
  await expect(page.locator('#week-speed svg')).toBeVisible();
  await page.locator('#week-speed button').click();
  await expect(screen).toHaveAttribute('data-detail', 'trends');
  await expect(page.locator('#progress-trend .trend-dot').first()).toBeVisible();
  await expect(page.locator('#trend-figures')).toHaveText(/^median .* · 13 runs$/);
});

test('quote sets that differ only by the punctuation setting say so on the conditions line, as their options do', async ({ page, supabase }) => {
  const quote = { mode: 'quote', count: null, quoteLength: 'short', difficulty: 'any', wordList: null };
  await openProgress(page, supabase, [run(2, 50, 95, quote), run(1, 55, 95, quote), run(0, 60, 95, { ...quote, punctuation: true })]);
  await page.locator('.conditions-disclosure > summary').click();
  const variants = page.getByRole('combobox', { name: 'Conditions', exact: true });
  await expect(variants.locator('option')).toHaveText(['punctuation setting off', 'punctuation setting on']);
  await expect(page.locator('#progress-conditions')).toContainText('any · punctuation setting off · physical keyboard');
  await variants.selectOption({ label: 'punctuation setting on' });
  await expect(page.locator('#progress-conditions')).toContainText('any · punctuation setting on · physical keyboard');
});

test('changing a period, test or condition keeps focus on its control', async ({ page, supabase, browserName }) => {
  await openProgress(page, supabase);

  const focused = () => page.evaluate(() => {
    const node = document.activeElement;

    return { text: node.textContent, group: node.parentElement?.getAttribute('aria-label') || '', pressed: node.getAttribute('aria-pressed') };
  });

  await page.getByRole('group', { name: 'Period' }).getByRole('button', { name: '7 days' }).focus();
  await page.keyboard.press('Enter');
  expect(await focused()).toEqual({ text: '7 days', group: 'Period', pressed: 'true' });
  const disclosure = page.locator('.conditions-disclosure > summary');
  await disclosure.focus();
  await page.keyboard.press('Enter');
  const variants = page.getByRole('combobox', { name: 'Conditions', exact: true });
  await variants.focus();

  if (process.platform === 'darwin') await page.keyboard.type('pu');
  else {
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
  }

  await expect(variants).toBeFocused();
  await expect(variants.locator('option:checked')).toHaveText('punctuation');
  await expect(page.locator('#progress-conditions')).toContainText('25 words · punctuation');
  await page.getByRole('group', { name: 'Test' }).getByRole('button', { name: '15 seconds' }).focus();
  await page.keyboard.press('Space');
  expect(await focused()).toEqual({ text: '15 s', group: 'Test', pressed: 'true' });
  await page.keyboard.press(`Shift+${tabKey(browserName)}`);
  await page.keyboard.press('Enter');
  expect(await focused()).toEqual({ text: '25 words', group: 'Test', pressed: 'true' });
});

test('the runs-per-day strip follows the calendar across midnight', async ({ page, supabase }) => {
  await openProgress(page, supabase);
  await page.getByRole('group', { name: 'Period' }).getByRole('button', { name: '7 days' }).click();
  await openProgressView(page, 'Practice');
  const strip = page.locator('#practice-runs svg');
  await expect(strip).toHaveAttribute('aria-label', /^Runs per day from Oct 11 to Oct 17:/);
  await page.clock.fastForward('09:01:00');
  await expect(strip).toHaveAttribute('aria-label', /^Runs per day from Oct 12 to Oct 18:/);
});

test('across midnight, the lead, the small chart and the full chart move to the new day together', async ({ page, supabase }) => {
  await openProgress(page, supabase, [run(6, 50, 95), run(3, 60, 95), run(0, 70, 95)]);
  await page.getByRole('group', { name: 'Period' }).getByRole('button', { name: '7 days' }).click();
  await expect(lead(page).sample).toHaveText('median of 3 runs');
  await expect(page.locator('#week-speed button')).toHaveAccessibleName(/: 3 days, 3 runs,/);
  await page.clock.fastForward('09:01:00');
  // Saturday Oct 11 is now the week before's: two runs left this week.
  await expect(lead(page).sample).toHaveText('2 runs this week');
  await expect(page.locator('#week-speed button')).toHaveAccessibleName(/: 2 days, 2 runs,/);
  await openProgressView(page, 'Speed');
  await expect(page.locator('#progress-trend .trend-dot')).toHaveCount(2);
  const drawn = await page.locator('#progress-trend svg').getAttribute('viewBox');
  await page.setViewportSize({ width: 1000, height: 900 });
  await expect(page.locator('#progress-trend svg')).not.toHaveAttribute('viewBox', drawn);

  const outside = await page.locator('#progress-trend svg').evaluate((svg) => {
    const rule = svg.querySelector('.trend-rule');
    const [left, right] = [Number(rule.getAttribute('x1')), Number(rule.getAttribute('x2'))];

    return [...svg.querySelectorAll('.trend-runs circle')].flatMap((dot) => {
      const x = Number(dot.getAttribute('cx'));

      return x < left || x > right ? [x] : [];
    });
  });

  expect(outside).toEqual([]);
});

test('past midnight, crossing the narrow breakpoint first still moves the lead to the new week', async ({ page, supabase }) => {
  await openProgress(page, supabase, [run(6, 50, 95), run(3, 60, 95), run(0, 70, 95)]);
  await expect(lead(page).sample).toHaveText('median of 3 runs');
  await page.clock.setSystemTime(new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + 1, 0, 1));
  await page.setViewportSize({ width: 700, height: 900 });
  await page.clock.runFor(30000);
  await expect(lead(page).sample).toHaveText('2 runs this week');
});

test('All runs from the first run to today, like 7 and 30 days', async ({ page, supabase }) => {
  await openProgress(page, supabase, [run(12, 50, 95), run(6, 60, 95), run(3, 70, 95)]);
  await page.getByRole('group', { name: 'Period' }).getByRole('button', { name: 'All' }).click();
  await openProgressView(page, 'Speed');
  await expect(page.locator('#progress-trend .trend-dot')).toHaveCount(3);

  const share = await page.locator('#progress-trend svg').evaluate((svg) => {
    const rule = svg.querySelector('.trend-rule');
    const [left, right] = [Number(rule.getAttribute('x1')), Number(rule.getAttribute('x2'))];
    const xs = [...svg.querySelectorAll('.trend-runs circle')].map((dot) => Number(dot.getAttribute('cx')));

    return (Math.max(...xs) - left) / (right - left);
  });

  expect(share).toBeCloseTo(9 / 12, 2);
});

test('with only drills to show, the empty state stands with the calendar and Clear history, and a clear empties the page', async ({ page, supabase }) => {
  await openProgress(page, supabase, [{ ...run(1, 50, 95), kind: 'drill' }, { ...run(0, 50, 95), kind: 'drill' }]);
  await expect(page.locator('#progress-empty')).toBeVisible();
  await expect(page.locator('#practice-goal')).toBeVisible();
  await expect(page.locator('[data-progress-open="runs"]')).toBeHidden();
  await expect(page.locator('#clear-history')).toBeVisible();
  // The practice view is a command away.
  await page.keyboard.press('Control+k');
  await page.keyboard.type('practice calendar');
  await page.keyboard.press('Enter');
  await expect(page.locator('#progress-screen')).toHaveAttribute('data-detail', 'calendar');
  // The practice figures read the period, so it moves there.
  const period = page.getByRole('group', { name: 'Period' });
  await period.getByRole('button', { name: 'all', exact: true }).click();
  await expect(period.getByRole('button', { name: 'all', exact: true })).toBeFocused();
  await page.locator('#progress-back').click();
  await page.locator('#clear-history').click();
  await page.locator('#confirm-clear-input').fill('clear');
  await page.locator('#confirm-clear').click();
  await expect(page.locator('#progress-empty')).toBeVisible();
  await expect(page.locator('#progress-runs')).toBeHidden();
  await expect(page.locator('#practice-goal')).toBeHidden();
});

for (const [width, height] of [[1440, 900], [1280, 800], [390, 844], [320, 640]]) {
  test(`the overview holds at ${width}px: at a laptop size the cells and the charts fit the first screen, and nothing scrolls sideways`, async ({ page, supabase }, testInfo) => {
    await openProgress(page, supabase, weekRuns(), { width, height });

    for (const theme of ['dark', 'light']) {
      await page.emulateMedia({ colorScheme: theme });
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      expect(await overflow(page), `${theme} at ${width}`).toBeLessThanOrEqual(0);

      if (width >= 1280) {
        const charts = await page.locator('#week-charts').boundingBox();
        expect(charts.y + charts.height, 'the cells and both charts end above the fold').toBeLessThanOrEqual(height);
      }

      await page.locator('.conditions-disclosure > summary').click();
      expect(await overflow(page), `${theme} at ${width}, conditions open`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: shot(testInfo, `progress-${width}-${theme}-conditions.png`) });
      await page.locator('.conditions-disclosure > summary').click();
      await page.screenshot({ path: shot(testInfo, `progress-${width}-${theme}.png`), fullPage: true });
    }
  });
}

// The palette's "progress" goes to Progress's overview, as the dock does from another screen, even from one of its
// own detail views (TOB-448): it never leaves a view open behind a focused page heading.
test('the palette’s progress shows the overview from a detail view', async ({ page, supabase }) => {
  await openProgress(page, supabase, weekRuns());

  for (const name of ['runs', 'trends']) {
    if (name === 'trends') await page.locator('#week-speed button').click();
    else await openProgressDetail(page, name);
    await expect(page.locator('#progress-screen')).toHaveAttribute('data-detail', name);
    await page.keyboard.press('Control+k');
    await page.locator('#palette-input').fill('progress');
    await expect(page.locator('#palette-list [aria-selected="true"] .opt-label')).toHaveText('progress');
    await page.keyboard.press('Enter');
    await expect(page.locator('#progress-screen')).toHaveAttribute('data-detail', '');
    await expect(page.locator('#progress-overview')).toBeVisible();
    await expect(page.locator('#progress-detail')).toBeHidden();
    await expect(page.locator('#week-speed svg')).toBeVisible();
    await expect(page.locator('#progress-heading')).toBeFocused();
  }
});

// Under forced colours the charts draw in system colours (TOB-448): a line kept in the theme's green could vanish into
// a high-contrast ground. Each line and its end take the text colour the system forces, on the small charts and the full.
test('under forced colours the small and full charts draw their lines in system colours', async ({ page, supabase }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await openProgress(page, supabase, weekRuns());
  expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true);

  // The colour the system forces for text, and each mark's stroke as drawn (a redraw for the synced history can
  // replace a chart while it is read, so each read is retried until it reads a drawn mark).
  const system = await page.evaluate(() => {
    const probe = document.createElement('span');
    probe.style.color = 'CanvasText';
    document.body.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();

    return color;
  });

  const stroke = (selector) => page.locator(selector).first().evaluate((node) => (node.isConnected ? getComputedStyle(node).stroke : ''));

  for (const selector of ['#week-speed .trend-line', '#week-speed .week-chart-end', '#week-accuracy .trend-line']) {
    await expect.poll(() => stroke(selector), selector).toBe(system);
  }

  await page.locator('#week-speed button').click();
  await expect.poll(() => stroke('#progress-trend .trend-line')).toBe(system);
});

test('an id-less historical chart point opens its retained row without inventing a run id', async ({ page, supabase }) => {
  const historical = run(0, 60, 95);
  delete historical.id;
  await openProgress(page, supabase, [historical]);
  await page.locator('#week-speed button').click();
  await page.locator('#progress-trend .trend-dot').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#progress-screen')).toHaveAttribute('data-detail', 'runs');
  const row = page.locator('#run-history > details[open]');
  await expect(row).toHaveCount(1);
  expect(await row.getAttribute('data-run-id')).toBeNull();
  await expect(row.locator('summary')).toBeFocused();
});

test('retained loop comparisons keep absent speed and raw timing-count arithmetic', async ({ page, supabase }) => {
  const loops = [
    { id: 'older-comparison', at: NOW.toISOString(), conditions: conditions(), target: null, comparison: { state: 'not-comparable', reason: 'Legacy comparison summary.' } },
    { id: 'string-counts', at: NOW.toISOString(), conditions: conditions(), target: 'qu', targetTiming: { target: 'qu', beforeCount: '2', afterCount: 1, deltaMs: '5' }, comparison: { state: 'steady', wpmDelta: 0, accuracyDelta: 0, reason: 'String timing values.' } },
    { id: 'negative-concat', at: NOW.toISOString(), conditions: conditions(), target: 'ex', targetTiming: { target: 'ex', beforeCount: '-1', afterCount: 2, deltaMs: null }, comparison: { state: 'steady', wpmDelta: 0, accuracyDelta: 0, reason: 'Negative concatenated timing count.' } },
  ];

  await openProgress(page, supabase, runs, { extra: { loops } });
  await openProgressDetail(page, 'runs');
  const rows = page.locator('#history-list > details');
  const older = rows.filter({ hasText: 'Legacy comparison summary.' });
  await expect(older.locator('.history-timing data')).toHaveText('—');
  expect(await older.locator('.history-timing data').getAttribute('data-wpm')).toBeNull();
  const counts = rows.filter({ hasText: 'String timing values.' });
  await expect(counts.locator('.history-conditions')).toContainText('qu · 2 before · 1 after');
  await counts.locator('summary').click();
  await expect(counts).toContainText('“qu” clean intervals: 2 before / 1 after. +5 ms median timing change.');
  await expect(rows.filter({ hasText: 'Negative concatenated timing count.' }).locator('.history-conditions')).not.toContainText('before');
});

test('each id-less retained loop practices the target of its own row', async ({ page, supabase }) => {
  const loops = [
    { at: NOW.toISOString(), conditions: conditions(), target: 'qu', comparison: { state: 'steady', wpmDelta: 0, accuracyDelta: 0, reason: 'First retained loop.' } },
    { at: NOW.toISOString(), conditions: conditions(), target: 'ex', comparison: { state: 'steady', wpmDelta: 0, accuracyDelta: 0, reason: 'Second retained loop.' } },
  ];

  await openProgress(page, supabase, runs, { extra: { loops } });

  for (const [index, target] of ['qu', 'ex'].entries()) {
    if (index) await openView(page, 'Progress');
    await openProgressDetail(page, 'runs');
    const name = target === 'qu' ? 'First retained loop.' : 'Second retained loop.';
    const row = page.locator('#history-list > details').filter({ hasText: name });
    await row.locator('summary').click();
    await row.getByRole('button', { name: `Practice “${target}” again` }).click();
    await expect(page.locator('#session-title')).toHaveText(`Practice “${target}”`);
  }
});

// Clearing history: an Undo timer left from an earlier clear never hides the confirmation of a newer one.
test('an earlier Undo timeout never hides a new clear confirmation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page);
  await chooseWords(page, 10);
  await completePassage(page);
  await page.clock.install({ time: new Date('2026-10-15T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-10-15T12:00:01Z'));

  const clear = async () => {
    await openView(page, 'Progress');
    await page.locator('#clear-history').click();
    await page.locator('#confirm-clear-input').fill('clear');
    await page.locator('#confirm-clear').click();
    await expect(page.locator('#undo-clear')).toBeVisible();
  };

  await clear();
  await page.locator('#undo-clear').click();
  await clear();
  await page.clock.runFor(1601);
  await expect(page.locator('#undo-clear')).toBeVisible();
  await page.locator('#undo-clear').click();
  await expect(page.locator('#history-feedback')).toHaveText('History restored.');
});

// Runs started on Practice's stats: every first key counts a start, and only a finish counts a finish.
const figure = (page, label) => page.locator('#practice-stats .progress-figure').filter({ has: page.locator('dt', { hasText: new RegExp(`^${label}$`) }) });

const totals = (counts) => Object.values(counts || {}).flatMap(Object.values)
  .reduce((sum, [started, finished]) => ({ started: sum.started + started, finished: sum.finished + finished }), { started: 0, finished: 0 });

// The first key starts a run; Escape restarts it before it ends.
async function startRun(page) {
  await typeInto(page, (await passageText(page)).slice(0, 6));
  await expect(page.locator('body')).toHaveAttribute('data-running', 'true');
}

async function restartRun(page) {
  await startRun(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('body')).toHaveAttribute('data-running', 'false');
}

test('a restarted and an abandoned run count as started, and only the finished one as finished', async ({ page }) => {
  await openApp(page);
  await chooseWords(page, 10);
  await completePassage(page);
  await page.keyboard.press('Enter');
  await expect(page.locator('body')).toHaveAttribute('data-view', 'practice');
  await restartRun(page);
  await startRun(page);
  await openView(page, 'Progress');
  await openProgressView(page, 'Practice');

  await expect(figure(page, 'Runs started').locator('.figure-value')).toHaveText('3 1 finished');
  expect(await storageKeys(page), 'a guest writes nothing').toEqual([]);
});

test('two tabs of an account count their own starts, and a restart is saved without a finish', async ({ page, supabase }) => {
  const user = supabase.addUser('starts@stilltype.test');
  await openApp(page);
  await signInWithEmail(page, user.email);
  const other = await page.context().newPage();
  await supabase.attach(other);
  await openApp(other);
  await expect(other.locator('#account')).toHaveAttribute('data-state', 'member');

  await chooseWords(page, 10);
  await completePassage(page);
  await chooseWords(other, 10);
  await restartRun(other);
  await expect.poll(() => totals(supabase.profileFor(user.email)?.runCounts)).toEqual({ started: 2, finished: 1 });
  expect(Object.keys(supabase.profileFor(user.email).runCounts), 'one counter per tab').toHaveLength(2);

  await page.keyboard.press('Enter');
  await restartRun(page);
  await expect.poll(() => totals(supabase.profileFor(user.email)?.runCounts)).toEqual({ started: 3, finished: 1 });

  await other.reload();
  await expect(other.locator('#account')).toHaveAttribute('data-sync', 'synced');
  await openView(other, 'Progress');
  await openProgressView(other, 'Practice');
  await expect(figure(other, 'Runs started').locator('.figure-value')).toHaveText('3 1 finished');
});

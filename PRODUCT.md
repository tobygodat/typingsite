# Product and domain rules

## Core loop and honesty

- **Loop:** play -> identify weak patterns -> targeted drill -> retest on unseen text under matching conditions.
- **Show evidence or say nothing:** every recommendation cites observed counts or timing; insufficient data yields a general drill, never a confident guess.
- **Keep audiences open:** primary users are physical-keyboard touch typists; beginners are a committed second audience. Never build architecture or progress models that would have to be torn out for beginners.
- **Typing surface is sacred:** never shift passage geometry during a run, and keep detailed analytics after the run.

## Measurement and condition keys

- **Never compare incomparable runs.** Any setting that changes what a typist must type or how input behaves is a **test condition** and must enter `conditionKey` in `src/typing.ts` **only away from its default**, so existing keys stay byte-for-byte identical.
- **Display preferences and minimums never enter `conditionKey`** and toggling a display preference must never restart an active or waiting run (add it to `DISPLAY_PREFERENCES`).
- **Speeds store, score, compare, and key in WPM.** CPM is display-only.
- **Metric versions:** change a metric or corpus definition only by bumping `METRIC_VERSION` / `CORPUS_VERSION`.
- **Separate scores:** personal skill progress, quote difficulty, and multiplayer rating never mix. Drills, repeated text, challenges, interrupted runs, and touch runs never enter physical-keyboard personal bests or trends.
- **Deterministic replay:** scoring derives from recorded keystrokes; presentational visuals never alter scoring.

## Data and sync

- **Guests** keep state only in memory for the tab.
- **Signed-in sync merges copies** (`mergeSynced` in `src/account.ts`), never replaces them. Every new preference needs `unknown`-safe normalization in `src/profile.ts`, default omission in `storedPreferences`, timestamped preference merge support, and a sync test.
- **Device-only data:** keystroke recordings (`attempts`) and background images stay on the device and never sync to Supabase.

## Design and voice

- **No binding visual system:** hold the test-enforced floors (WCAG AA contrast across all 11 built-in themes, `--motion-scale` reduced motion, 44px touch targets, typed letter in view, no 320px horizontal scroll, scoring clear of presentational code). Every new colour token must be defined in every built-in theme block in `src/styles.css`.
- **Voice:** plain and direct, second person, present tense. Buttons are verbs. Chrome labels (dock, settings, command palette) are lowercase; headings and buttons use sentence case. No emoji or exclamation marks.

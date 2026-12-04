// Mechanically enforced repository invariants formerly carried only in prose (AGENTS.md, DESIGN.md,
// docs/CONVENTIONS.md, and ADRs 0003–0017). Any failure here points straight to the rule and offending file.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, posix, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rowCopy, storedCopy } from '../src/profile-copy.js';
import { defaultPreferences, emptyProfile, validPreferences } from '../src/profile.js';
import { mergeSynced } from '../src/account.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CODE_DIRS = ['src', 'tests', 'e2e', 'scripts', 'supabase'];
const CODE_EXT = /\.(?:[cm]?js|tsx?)$/;

function walkFiles(dir, predicate = () => true) {
  const out = [];

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
    const full = join(dir, entry.name);

    if (entry.isDirectory()) out.push(...walkFiles(full, predicate));
    else if (entry.isFile() && predicate(full)) out.push(full);
  }

  return out;
}

const rel = (abs) => relative(ROOT, abs).replaceAll('\\', '/');

// ── 1. Scoring and pure domain modules never transitively reach presentation or React ──

const PURE_DOMAIN_MODULES = [
  'src/typing.ts', 'src/insights.ts', 'src/learner.ts', 'src/word-flow.ts',
  'src/quick-match.ts', 'src/train-path.ts', 'src/train-cost.ts', 'src/week-change.ts',
  'src/compose.ts', 'src/lessons.ts', 'src/ghost-race.ts', 'src/race-result.ts',
  'src/challenge-people.ts', 'src/progress-records.ts',
  'src/run-counts.ts', 'src/lengths.ts', 'src/units.ts', 'src/words.ts',
  'src/corpus.ts', 'src/code-snippets.ts', 'src/books.ts', 'src/layouts.ts',
  'src/keybindings.ts', 'src/race-options.ts', 'src/rematch-conditions.ts',
  'src/recorded-text.ts',
];

const FORBIDDEN_DOMAIN_TARGETS = new Set([
  'src/motion.ts', 'src/graph.ts', 'src/rank-card.tsx', 'src/caret-glide.ts',
  'src/tape.ts', 'src/control-glide.ts', 'src/wallpaper-layer.ts', 'src/compose-caret.ts',
  'react', 'react-dom',
]);

const ALL_IMPORT = /\b(?:import|export)\s+(?:type\s+)?(?:[^;'"]*?\s+from\s+)?['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
const RUNTIME_IMPORT = /\b(?:import|export)\s+(?!type\b)(?:[^;'"]*?\s+from\s+)?['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)(?!\s*\.)/g;

function extractSpecifiers(_filePath, source, runtimeOnly = false) {
  const stripped = source.replaceAll(/\/\*[\s\S]*?\*\//g, '').replaceAll(/^\s*\/\/.*$/gm, '');
  const pattern = runtimeOnly ? RUNTIME_IMPORT : ALL_IMPORT;

  return [...stripped.matchAll(pattern)].map((match) => match[1] ?? match[2]);
}

function resolveSrcModule(fromRel, specifier, srcSet) {
  if (!specifier.startsWith('.')) return specifier;
  const joined = posix.normalize(posix.join(posix.dirname(fromRel), specifier.replace(/\?.*$/, '')));

  return [joined, joined.replace(/\.js$/, '.ts'), joined.replace(/\.js$/, '.tsx')].find((candidate) => srcSet.has(candidate)) ?? joined;
}

test('scoring and pure domain modules never transitively import presentational modules or React', () => {
  const srcFiles = walkFiles(join(ROOT, 'src'), (file) => /\.(?:ts|tsx)$/.test(file)).map(rel);
  const srcSet = new Set(srcFiles);
  const violations = [];

  for (const entry of PURE_DOMAIN_MODULES) {
    assert.ok(srcSet.has(entry), `expected domain module ${entry} to exist`);
    const visited = new Set();
    const stack = [[entry, [entry]]];

    while (stack.length) {
      const [current, chain] = stack.pop();

      if (visited.has(current)) continue;
      visited.add(current);

      if (!srcSet.has(current)) continue;
      const source = readFileSync(join(ROOT, current), 'utf8');

      for (const spec of extractSpecifiers(current, source, true)) {
        const target = resolveSrcModule(current, spec, srcSet);

        if (FORBIDDEN_DOMAIN_TARGETS.has(target)) {
          violations.push(`${[...chain, target].join(' -> ')}`);
        } else if (srcSet.has(target) && !visited.has(target)) {
          stack.push([target, [...chain, target]]);
        }
      }
    }
  }

  assert.deepEqual(violations, []);
});

// ── 2. No inline oxlint/eslint suppressions; .oxlintrc.json disables require a comment ──

test('no code file silences oxlint or eslint rules inline', () => {
  const directive = new RegExp(`(?://|/\\*)\\s*(?:oxlint|eslint)-disable\\b`);
  const hits = [];

  for (const dir of CODE_DIRS) {
    for (const file of walkFiles(join(ROOT, dir), (p) => CODE_EXT.test(p))) {
      const lines = readFileSync(file, 'utf8').split('\n');

      lines.forEach((line, index) => {
        if (directive.test(line)) hits.push(`${rel(file)}:${index + 1}: ${line.trim()}`);
      });
    }
  }

  assert.deepEqual(hits, [], 'Fix the code or disable the rule in .oxlintrc.json with a one-line reason.');
});

test('every rule turned off in .oxlintrc.json has an explaining comment above its block', () => {
  const lines = readFileSync(join(ROOT, '.oxlintrc.json'), 'utf8').split('\n');
  const undocumented = [];

  for (let i = 0; i < lines.length; i += 1) {
    if (!/"[^"]+"\s*:\s*"off"/.test(lines[i])) continue;
    let cursor = i - 1;

    while (cursor >= 0 && /"[^"]+"\s*:\s*"off"/.test(lines[cursor])) cursor -= 1;
    const header = (lines[cursor] ?? '').trim();

    if (!header.startsWith('//')) {
      undocumented.push(`.oxlintrc.json:${i + 1}: ${lines[i].trim()}`);
    }
  }

  assert.deepEqual(undocumented, [], 'Document every disabled rule in .oxlintrc.json with a // comment.');
});

// ── 3. Source naming, TypeScript-only src/, .js relative specifiers, no design/ imports ──

test('src/ contains only kebab-case TypeScript/CSS files and uses .js relative import specifiers', () => {
  const srcFiles = walkFiles(join(ROOT, 'src'), (file) => !rel(file).startsWith('src/fonts/'));
  const badNames = [];
  const badSpecifiers = [];
  const designImports = [];

  for (const file of srcFiles) {
    const fileRel = rel(file);
    const base = posix.basename(fileRel);

    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*\.(?:ts|tsx|d\.ts|css)$/.test(base)) {
      badNames.push(fileRel);
    }

    if (!/\.(?:ts|tsx)$/.test(base)) continue;
    const source = readFileSync(file, 'utf8');

    for (const spec of extractSpecifiers(fileRel, source, false)) {
      if (spec.includes('design/')) designImports.push(`${fileRel}: ${spec}`);

      if (spec.startsWith('.') && !spec.endsWith('.js') && !spec.endsWith('.css')) {
        badSpecifiers.push(`${fileRel}: ${spec}`);
      }
    }
  }

  assert.deepEqual(badNames, [], 'Keep src/ modules kebab-case and TypeScript (.ts/.tsx) only.');
  assert.deepEqual(badSpecifiers, [], 'Use .js extensions on relative imports in src/ so Vite and tsx resolve identically.');
  assert.deepEqual(designImports, [], 'Never import historical design/ references into src/.');
});

// ── 4. Reduced motion floor in CSS and JS ─────────────────────────────────

test('src/styles.css scales all motion to 0 under prefers-reduced-motion without bare durations', () => {
  const css = readFileSync(join(ROOT, 'src/styles.css'), 'utf8');
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?--motion-scale:\s*0\b/);

  const lines = css.split('\n');
  let reduceDepth = 0;
  let inReduceMedia = false;
  const bareDurations = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

    if (!inReduceMedia && /@media\s*\(prefers-reduced-motion:\s*reduce\)/.test(line)) {
      inReduceMedia = true;
      reduceDepth = 0;
    }

    if (inReduceMedia) {
      reduceDepth += (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length;

      if (reduceDepth <= 0 && line.includes('}')) inReduceMedia = false;
      continue;
    }

    if (/(?:transition|animation)(?:-duration)?\s*:/.test(line)) {
      const withoutScaled = line.replaceAll(/calc\([^;]*var\(--motion-scale\)[^;]*\)/g, '');

      if (/\b(?:[1-9]\d*|0?\.\d+)(?:ms|s)\b/.test(withoutScaled)) {
        bareDurations.push(`src/styles.css:${i + 1}: ${line.trim()}`);
      }
    }
  }

  assert.deepEqual(bareDurations, [], 'Multiply CSS motion durations by --motion-scale or use --dur-* tokens.');
});

test('visual requestAnimationFrame loops in src/ respect prefers-reduced-motion', () => {
  const NON_ANIMATED_SCHEDULERS = new Set([
    'src/application-lifetime.ts',
    'src/sound.ts',
    'src/palette.tsx',
  ]);

  const missing = [];

  for (const file of walkFiles(join(ROOT, 'src'), (p) => /\.(?:ts|tsx)$/.test(p))) {
    const fileRel = rel(file);

    if (NON_ANIMATED_SCHEDULERS.has(fileRel)) continue;
    const source = readFileSync(file, 'utf8');

    if (/\brequestAnimationFrame\b/.test(source) && !source.includes('prefers-reduced-motion')) {
      missing.push(fileRel);
    }
  }

  assert.deepEqual(missing, [], 'Every JS animation loop using requestAnimationFrame must check prefers-reduced-motion.');
});

// ── 5. Data & database invariants (ADRs 0006, 0008, test isolation) ───────

test('every foreign key to auth.users in supabase/migrations/ cascades on delete', () => {
  const migrations = walkFiles(join(ROOT, 'supabase/migrations'), (p) => p.endsWith('.sql')).sort();
  assert.ok(migrations.length > 0);
  const nonCascading = [];

  for (const file of migrations) {
    const sql = readFileSync(file, 'utf8').replaceAll(/--.*$/gm, '');

    for (const match of sql.matchAll(/\breferences\s+auth\.users(?:\s*\([^)]*\))?[^,;\n]*/gi)) {
      if (!/\bon\s+delete\s+cascade\b/i.test(match[0])) {
        nonCascading.push(`${rel(file)}: ${match[0].trim()}`);
      }
    }
  }

  assert.deepEqual(nonCascading, [], 'Every foreign key to auth.users must specify ON DELETE CASCADE (ADR 0008).');
});

test('rowCopy strips keystroke recordings while storedCopy keeps them on the device', () => {
  const profile = {
    ...emptyProfile(),
    attempts: [{ id: 'a1', events: [{ t: 0, type: 'insert', value: 'a' }] }],
  };

  const synced = rowCopy(profile);
  const local = storedCopy(profile);

  assert.equal('attempts' in synced, false, 'rowCopy must omit keystroke recordings');
  assert.equal(Array.isArray(local.attempts), true, 'storedCopy keeps recordings on the device');
  assert.equal(local.attempts.length, 1);
});

test('unit tests and e2e specs never reference the production Supabase project', () => {
  const prodRef = ['bicbylj', 'exprkae', 'dakofa'].join('');
  const hits = [];

  for (const dir of ['tests', 'e2e']) {
    for (const file of walkFiles(join(ROOT, dir), (p) => CODE_EXT.test(p))) {
      if (readFileSync(file, 'utf8').includes(prodRef)) hits.push(rel(file));
    }
  }

  assert.deepEqual(hits, [], 'Tests and e2e specs must use fake Supabase, never the production project ref.');
});

// ── 6. Every declared preference normalizes safely, omits untouched defaults, and sync-merges ──

test('validPreferences coerces malformed values for normalized boolean preferences and storedCopy omits untouched defaults', () => {
  const normalizedBooleans = ['strictSpace', 'quickEnd', 'wordHighlightSlide', 'tape', 'adaptive', 'repeatQuotes', 'fingerMap', 'retest'];
  const malformed = Object.fromEntries(normalizedBooleans.map((key) => [key, 'yes']));
  const normalized = validPreferences(malformed);

  for (const key of normalizedBooleans) {
    assert.equal(typeof normalized[key], 'boolean', `validPreferences must coerce ${key} to boolean`);
    assert.equal(normalized[key], defaultPreferences[key], `validPreferences must fall back to default for malformed ${key}`);
  }

  const stored = storedCopy(emptyProfile());
  assert.deepEqual(Object.keys(stored.preferences ?? {}), [], 'storedCopy(emptyProfile()) must not store default preferences');
});

test('mergeSynced preserves every boolean preference commutatively by preferencesAt timestamp', () => {
  const boolKeys = Object.entries(defaultPreferences).filter(([, value]) => typeof value === 'boolean').map(([key]) => key);
  const tOld = '2026-11-01T10:00:00.000Z';
  const tNew = '2026-11-01T11:00:00.000Z';
  const localPrefs = {};
  const remotePrefs = {};
  const localAt = {};
  const remoteAt = {};

  boolKeys.forEach((key, index) => {
    const localWins = index % 2 === 0;
    localPrefs[key] = localWins;
    remotePrefs[key] = !localWins;
    localAt[key] = localWins ? tNew : tOld;
    remoteAt[key] = localWins ? tOld : tNew;
  });

  const local = { ...emptyProfile(), preferences: localPrefs, preferencesAt: localAt };
  const remote = { ...emptyProfile(), preferences: remotePrefs, preferencesAt: remoteAt };
  const lr = mergeSynced(local, remote);
  const rl = mergeSynced(remote, local);

  for (const key of boolKeys) {
    assert.equal(lr.preferences[key], true, `newer timestamp must win for ${key}`);
    assert.equal(rl.preferences[key], lr.preferences[key], `mergeSynced must be commutative for ${key}`);
  }
});

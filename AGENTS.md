# Stilltype

Typing-practice web app: type a test, identify weak letter pairs, drill them, and retest on fresh text under identical conditions.

- Linear: https://linear.app/tobygodat/project/stilltype-6e4e58731700
- Read `PRODUCT.md` for domain contracts, measurement rules, and voice/design judgment calls.
- Architectural, contrast, reduced-motion, naming, sync, and database invariants are enforced by `oxlint`, `tsc`, and `tests/`.

## Commands

- `bun install --frozen-lockfile`
- `bun run lint`
- `bun run typecheck`
- `bun run test` (not `bun test`, which runs Bun's built-in test runner)
- `bun run build`
- `bun run verify -- --no-e2e` (or `-- --quick` for core browser specs; set `CHROMIUM` and `E2E_PORT` on shared machines)

## Pull requests and deploy

- Push a branch and open a PR with `gh pr create --title "<title> (TOB-n)"`.
- Required checks (`Build`, `Unit and build checks`, `Browser e2e`) run on GitHub Actions; do not run the full `test:e2e` suite locally.
- For input, layout, motion, or engine-specific changes, trigger Firefox/WebKit checks once when ready: `gh workflow run ci.yml --ref <branch> -f browsers=compat`.
- Show Toby a mockup or screenshot before shipping visible UI changes.
- Production Supabase migrations (`bicbyljexprkaedakofa`) apply individually via `supabase db query --remote=bicbyljexprkaedakofa --yes -f <file>` (never `db push`) before deploying the frontend.
- Track remaining work and flakes in Linear, never as notes in the repo. Treat `entire brain remember` as public.

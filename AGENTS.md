# Stilltype

Linear: [Stilltype](https://linear.app/tobygodat/project/stilltype-6e4e58731700), team `TOB`. Planned and multi-session work starts from an issue there.

## Commands

- `bun run lint`
- `bun run test` also typechecks and builds. Don't use `bun test`, which runs Bun's built-in test runner.

## Workflow

- Repo invariants (contrast, reduced motion, condition keys, sync merges, scoring purity, lints, SQL cascades) are enforced by `oxlint`, `tsc`, and `tests/`.
- Open PRs via `gh pr create --title "<title> (TOB-n)"`. Let GitHub Actions run full Chromium shards; trigger `gh workflow run ci.yml --ref <branch> -f browsers=compat` once for input/layout/motion changes.
- Attach screenshots for visible UI changes.
- Comments cite ADRs, `DESIGN.md`, `PRODUCT.md` and other docs removed in `3daa1df2`. Read one with `git show 3daa1df2^:<path>`.

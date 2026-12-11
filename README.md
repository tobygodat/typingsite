# Stilltype

Typing-practice web app built around one loop: type a test, identify weak letter pairs, drill them, and retest on fresh text under the same conditions.

## Racing a recording

After an eligible test, choose **Race your best** to chase your fastest recording under the same settings. **Challenge a friend** copies a playable link. Your friend can race without an account and send a **rematch link** back. Press Enter on **Race again** to retry the same passage. Replays never replace a fresh-text best.

The link contains the passage, rules, timing and correction pattern in its URL fragment. Mistyped characters are masked. Anyone with the link can replay it. These races are unranked and work independently of the signed-in inbox.

Best scores sync across devices. Recordings stay on the device that made them, and guests keep them only for the current session. The 24-recording cache protects the newest recording and reserves up to six additional places for recent bests within the existing size limit.

## Development

Requires Bun 1.4+ and Node.js 24+.

```sh
bun install --frozen-lockfile
bun run dev        # build and serve at http://localhost:5173
bun run lint       # oxlint --deny-warnings
bun run typecheck  # strict client and worker checks
bun run test       # build and run unit tests (not `bun test`)
bun run test:e2e   # Playwright browser tests
```

Built with React, TypeScript, Effect, and Vite. Hosted on Cloudflare Workers with Supabase for accounts, sync, and online races.

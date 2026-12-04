# Stilltype

Typing-practice web app built around one loop: type a test, identify weak letter pairs, drill them, and retest on fresh text under the same conditions.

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

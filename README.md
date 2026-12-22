# Stilltype

Typing-practice web app built around one loop: type a test, identify weak letter pairs, drill them, and retest on fresh text under the same conditions.

A recorded-race link carries the passage, timing and correction pattern in its URL fragment, with mistyped characters masked. Anyone with the link can replay it.

## Development

Requires Bun 1.4+ and Node.js 24+.

```sh
bun install --frozen-lockfile
bun run dev   # build and serve at http://localhost:5173
```

`package.json` lists the other scripts. Run unit tests with `bun run test`, not `bun test`.

Built with React, TypeScript, Effect, and Vite. Hosted on Cloudflare Workers with Supabase for accounts, sync, and online races.

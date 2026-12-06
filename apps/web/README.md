<img src="https://raw.githubusercontent.com/kiranojhanp/yeti/main/assets/banners/web.png" alt="Yeti web" width="100%" />

# Yeti web

The Yeti marketing site and the browser playground.

- Production: <https://kiranojhanp.github.io/yeti/>
- Playground: <https://kiranojhanp.github.io/yeti/playground/>

## What is here

| Path                          | Purpose                                                |
| ----------------------------- | ------------------------------------------------------ |
| `src/app/page.tsx`            | Landing page                                           |
| `src/app/playground/page.tsx` | Playground page                                        |
| `src/components/playground`   | Monaco editor, live compiler, diagnostics, share links |
| `src/content/site-content.ts` | Copy and links for the landing page                    |
| `src/components`              | Landing page sections                                  |

The playground uses the real `@yeti/parse`, `@yeti/validate`, and generator
packages. It does not call a server. Monaco and its workers load from jsDelivr.

## Development

Install from the repository root, then run the web app:

```bash
bun install
cd apps/web
bun run dev
```

Open <http://localhost:3000/playground>.

`next.config.ts` sets `basePath: "/yeti"` in production and no base path in
development. The production site is a static export, so there are no server
routes or API handlers.

## Checks

```bash
bun run test     # playground compiler tests
bun run lint
bun run build    # static export to out/
```

The compiler tests cover all four dialects, parse errors, and generator
failures.

## Deployment

`.github/workflows/ci.yml` builds the workspace and deploys `apps/web/out` to
GitHub Pages on every push to `main`. Pages serves the site under `/yeti`, and
`trailingSlash: true` makes routes export as `<route>/index.html` so
`/yeti/playground/` resolves reliably.

## Editing copy

Most landing-page text lives in `src/content/site-content.ts`. Keep claims
concrete and current: the supported dialects, package names, and limitations
should match the root [README](../../README.md) and [docs](../../docs/README.md).

# @caroline/ascent

The **Caroline Ascent** landing experience — a scroll-driven, three-depth parallax site documenting the zero-to-one development journey of the Ambient Scribe.

## Quickstart

```bash
# From the monorepo root:
pnpm dev                    # starts ascent on http://localhost:5070

# Or scoped to just ascent:
pnpm --filter @caroline/ascent dev
```

## Scripts

| Command | Description |
|---------|------------|
| `pnpm dev` | Vite dev server (port 5070) |
| `pnpm build` | Typecheck + Vite production build → `dist/` |
| `pnpm preview` | Vite preview of production build |
| `pnpm deploy` | Build + deploy to Firebase Hosting |
| `pnpm test` | Vitest in watch mode |

## Deploy

```bash
# One-time setup: configure .firebaserc with your project ID
cp .firebaserc.example .firebaserc
# Edit .firebaserc with your Firebase project ID

# Deploy to Firebase Hosting:
./scripts/deploy.sh
# or:
pnpm deploy
```

## Docker

```bash
# From monorepo root:
docker compose build ascent
docker compose up ascent     # serves on http://localhost:5080
```

## Architecture

- **Framework**: React 19 + TypeScript, Vite 8
- **Routing**: React Router 7 (single route: `/`)
- **Styling**: CSS custom properties (3 depth palettes), CSS Modules
- **Deployment**: Firebase Hosting (GCP CDN) + Docker/nginx (local)
- **Testing**: Vitest + React Testing Library + jsdom

Three depth sections form the visual narrative:
- **Depth 03** — The Deep Foundation (Sodium Vapor Sepia)
- **Depth 02** — The Industrial Mid-Levels (Crane Red-Orange)
- **Depth 01** — The Surface Level (Halogen Cyan)

## Docs

- [Epic Overview](../../Docs/epics/v1.2-ascent-landing/epic-overview.md)
- [Sprint Plans](../../Docs/epics/v1.2-ascent-landing/phase-1/)
- [Caroline Ascent Manifesto](../../Caroline%20Ascent%20Manifesto.md)
- [GCP Deployment Protocol](../../GCP%20Deployment%20Protocol.md)

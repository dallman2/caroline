# Multi-stage build for Caroline services
FROM node:20-slim AS base
RUN corepack enable
ENV CI=true

FROM base AS build
# Install build dependencies for native modules
RUN apt-get update && apt-get install -y \
    python3 \
    make \
    g++ \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /usr/src/app

# Copy root monorepo metadata
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./

# Copy package metadata for all workspaces to satisfy pnpm install
COPY apps/backend/package.json ./apps/backend/
COPY apps/audio-worker/package.json ./apps/audio-worker/
COPY apps/web/package.json ./apps/web/
COPY apps/ascent/package.json ./apps/ascent/
COPY packages/shared/package.json ./packages/shared/
COPY packages/testing/package.json ./packages/testing/

# Install ALL dependencies for building
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm config set confirmModulesPurge false && \
    pnpm install --frozen-lockfile

# Copy source code
COPY . .

# Build the project
RUN pnpm run --filter @caroline/backend... build

FROM base AS runtime
# Install runtime-only dependencies (ffmpeg if needed)
WORKDIR /usr/src/app

# Copy production node_modules and built assets from build stage
# Note: Keeping full node_modules for build speed during development
COPY --from=build /usr/src/app/node_modules ./node_modules
COPY --from=build /usr/src/app/package.json ./
COPY --from=build /usr/src/app/pnpm-workspace.yaml ./
COPY --from=build /usr/src/app/apps/backend/package.json ./apps/backend/
COPY --from=build /usr/src/app/apps/backend/dist ./apps/backend/dist
COPY --from=build /usr/src/app/apps/backend/drizzle.config.ts ./apps/backend/
COPY --from=build /usr/src/app/apps/backend/drizzle ./apps/backend/drizzle
COPY --from=build /usr/src/app/apps/backend/src/db/schema.ts ./apps/backend/src/db/schema.ts
COPY --from=build /usr/src/app/packages/shared/dist ./packages/shared/dist

ENV SERVICE_NAME=caroline-backend

ARG GITHUB_REPOSITORY=unknown
ARG GIT_SHA=unknown

LABEL org.opencontainers.image.source="https://github.com/${GITHUB_REPOSITORY}"
LABEL org.opencontainers.image.revision="${GIT_SHA}"

EXPOSE 4050
CMD ["node", "apps/backend/dist/index.js"]

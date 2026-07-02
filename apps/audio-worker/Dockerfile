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
RUN pnpm run --filter @caroline/audio-worker... build

FROM base AS runtime
WORKDIR /usr/src/app

# Copy production node_modules and built assets from build stage
COPY --from=build /usr/src/app/node_modules ./node_modules
COPY --from=build /usr/src/app/apps/audio-worker/dist ./apps/audio-worker/dist
COPY --from=build /usr/src/app/packages/shared/dist ./packages/shared/dist

ENV SERVICE_NAME=caroline-audio-worker

ARG GITHUB_REPOSITORY=unknown
ARG GIT_SHA=unknown

LABEL org.opencontainers.image.source="https://github.com/${GITHUB_REPOSITORY}"
LABEL org.opencontainers.image.revision="${GIT_SHA}"

EXPOSE 4060
CMD ["node", "apps/audio-worker/dist/index.js"]

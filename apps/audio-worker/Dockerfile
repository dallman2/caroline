# Multi-stage build for Caroline services
FROM node:20-slim AS base
RUN corepack enable
ENV CI=true
# Install build dependencies for mediasoup
RUN apt-get update && apt-get install -y \
    python3 \
    make \
    g++ \
    && rm -rf /var/lib/apt/lists/*

FROM base AS build
COPY . /usr/src/app
WORKDIR /usr/src/app
# Install ALL dependencies for building
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm config set confirmModulesPurge false && \
    pnpm install --frozen-lockfile
RUN pnpm run --filter @caroline/audio-worker... build

FROM base AS runtime
WORKDIR /usr/src/app

# Copy lockfile and workspace config
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/audio-worker/package.json ./apps/audio-worker/
COPY packages/shared/package.json ./packages/shared/

# Install PRODUCTION dependencies only, using hoisted linker for a flat node_modules
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --prod --frozen-lockfile --filter @caroline/audio-worker --node-linker=hoisted

# Copy built assets from build stage
COPY --from=build /usr/src/app/apps/audio-worker/dist ./apps/audio-worker/dist
COPY --from=build /usr/src/app/packages/shared/dist ./packages/shared/dist

ENV SERVICE_NAME=caroline-audio-worker
EXPOSE 4060
# Since we used hoisted linker, node_modules will be at the root
CMD ["node", "apps/audio-worker/dist/index.js"]

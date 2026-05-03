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

COPY . /usr/src/app
WORKDIR /usr/src/app

# Install ALL dependencies for building
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm config set confirmModulesPurge false && \
    pnpm install --frozen-lockfile

# Build the project
RUN pnpm run --filter @caroline/backend... build

# Prune dev dependencies to leave only production modules
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --prod --frozen-lockfile --filter @caroline/backend --node-linker=hoisted

FROM base AS runtime
# Install runtime-only dependencies (ffmpeg if needed)
# Backend currently doesn't strictly need ffmpeg anymore since we delegated to audio-worker
# but we'll leave it out to keep the image slim.
WORKDIR /usr/src/app

# Copy production node_modules and built assets from build stage
COPY --from=build /usr/src/app/node_modules ./node_modules
COPY --from=build /usr/src/app/apps/backend/dist ./apps/backend/dist
COPY --from=build /usr/src/app/packages/shared/dist ./packages/shared/dist

ENV SERVICE_NAME=caroline-backend
EXPOSE 3000
CMD ["node", "apps/backend/dist/index.js"]

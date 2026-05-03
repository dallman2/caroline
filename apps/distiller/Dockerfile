# Multi-stage build for Caroline distiller
FROM node:20-slim AS base
ENV CI=true
RUN corepack enable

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
RUN pnpm run --filter @caroline/distiller... build

# Prune dev dependencies to leave only production modules
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --prod --frozen-lockfile --filter @caroline/distiller --node-linker=hoisted

FROM base AS runtime
WORKDIR /usr/src/app

# Copy production node_modules and built assets from build stage
COPY --from=build /usr/src/app/node_modules ./node_modules
COPY --from=build /usr/src/app/apps/distiller/dist ./apps/distiller/dist
COPY --from=build /usr/src/app/packages/shared/dist ./packages/shared/dist

ENV SERVICE_NAME=caroline-distiller
CMD ["node", "apps/distiller/dist/index.js"]

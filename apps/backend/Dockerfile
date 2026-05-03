# Multi-stage build for Caroline services
FROM node:20-slim AS base
RUN corepack enable
ENV CI=true
# Install build dependencies for mediasoup and runtime ffmpeg
RUN apt-get update && apt-get install -y \
    python3 \
    make \
    g++ \
    ffmpeg \
    && rm -rf /var/lib/apt/lists/*

FROM base AS build
COPY . /usr/src/app
WORKDIR /usr/src/app
# Install ALL dependencies for building
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm config set confirmModulesPurge false && \
    pnpm install --frozen-lockfile
RUN pnpm run --filter @caroline/backend... build

FROM base AS runtime
WORKDIR /usr/src/app

# Copy lockfile and workspace config
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/backend/package.json ./apps/backend/
COPY packages/shared/package.json ./packages/shared/

# Install PRODUCTION dependencies only, using hoisted linker for a flat node_modules
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --prod --frozen-lockfile --filter @caroline/backend --node-linker=hoisted

# Copy built assets from build stage
COPY --from=build /usr/src/app/apps/backend/dist ./apps/backend/dist
COPY --from=build /usr/src/app/packages/shared/dist ./packages/shared/dist

ENV SERVICE_NAME=caroline-backend
EXPOSE 3000
# Since we used hoisted linker, node_modules will be at the root
CMD ["node", "apps/backend/dist/index.js"]

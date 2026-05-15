# Multi-stage build for Caroline Ascent (landing page)
FROM node:20-slim AS base
ENV CI=true
RUN corepack enable

FROM base AS build
# Install build dependencies for native modules (needed by other workspace packages during install)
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
COPY apps/distiller/package.json ./apps/distiller/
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

# Build the ascent app (and its dependencies)
RUN pnpm run --filter @caroline/ascent... build

FROM nginx:alpine AS runtime
COPY --from=build /usr/src/app/apps/ascent/dist /usr/share/nginx/html
COPY apps/ascent/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]

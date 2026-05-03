# Multi-stage build for Caroline Web
FROM node:20-slim AS base
ENV CI=true
RUN corepack enable

FROM base AS build
# Install build dependencies for native modules (e.g. @discordjs/opus if present in monorepo)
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
RUN pnpm run --filter @caroline/web... build

FROM nginx:alpine AS runtime
COPY --from=build /usr/src/app/apps/web/dist /usr/share/nginx/html
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]

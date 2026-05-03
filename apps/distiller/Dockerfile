# Multi-stage build for Caroline distiller
FROM node:20-slim AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
ENV CI=true
RUN corepack enable
RUN apt-get update && apt-get install -y \
    python3 \
    make \
    g++ \
    && rm -rf /var/lib/apt/lists/*

FROM base AS build
COPY . /usr/src/app
WORKDIR /usr/src/app
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
RUN pnpm run --filter @caroline/distiller... build

FROM base AS runtime
WORKDIR /usr/src/app
COPY --from=build /usr/src/app/node_modules ./node_modules
COPY --from=build /usr/src/app/apps/distiller/package.json ./apps/distiller/
COPY --from=build /usr/src/app/apps/distiller/dist ./apps/distiller/dist
COPY --from=build /usr/src/app/packages/shared/package.json ./packages/shared/
COPY --from=build /usr/src/app/packages/shared/dist ./packages/shared/dist

ENV SERVICE_NAME=caroline-distiller
CMD ["node", "apps/distiller/dist/index.js"]

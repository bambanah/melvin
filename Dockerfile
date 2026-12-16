ARG NODE_VERSION=24-alpine

FROM node:${NODE_VERSION} AS base

RUN apk add --no-cache \
	python3 \
	make \
	g++ \
  libc6-compat

WORKDIR /app

# ============================================
# Stage 1: Install Dependencies
# ============================================
#
FROM base AS deps

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/
COPY packages/core/package.json ./packages/core/
COPY packages/contract/package.json ./packages/contract/
COPY packages/db/package.json ./packages/db/
COPY packages/domain/package.json ./packages/domain/
RUN --mount=type=cache,target=/root/.local/share/pnpm/store corepack enable pnpm && pnpm i --frozen-lockfile

# ============================================
# Stage 2: Build the SPA
# ============================================

FROM base AS builder

COPY --from=deps /app ./

COPY . .

ENV NODE_ENV=production

RUN corepack enable pnpm && pnpm build && pnpm --filter @melvin/db build:migrate

# ============================================
# Stage 3: Run the Hono server
# ============================================

FROM base AS runner

ENV NODE_ENV=production
ENV HOSTNAME="0.0.0.0"
ENV PORT=3000

COPY --from=builder --chown=node:node /app ./

USER node

EXPOSE 3000

WORKDIR /app/apps/api

CMD ["sh", "-c", "node ../../packages/db/dist/migrate.mjs && exec node --import tsx src/index.ts"]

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
COPY apps/web/package.json ./apps/web/
COPY packages/api/package.json ./packages/api/
COPY packages/contract/package.json ./packages/contract/
COPY packages/db/package.json ./packages/db/
COPY packages/domain/package.json ./packages/domain/
RUN --mount=type=cache,target=/root/.local/share/pnpm/store corepack enable pnpm && pnpm i --frozen-lockfile

# ============================================
# Stage 2: Build Next.js application in standalone mode
# ============================================

FROM base AS builder

COPY --from=deps /app ./

COPY . .

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN corepack enable pnpm && pnpm build && pnpm --filter @melvin/db build:migrate

# ============================================
# Stage 3: Run Next.js application
# ============================================

FROM base AS runner

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME="0.0.0.0"

COPY --from=builder --chown=node:node /app/apps/web/public ./apps/web/public

# Set the correct permission for prerender cache
RUN mkdir -p apps/web/.next
RUN chown node:node apps/web/.next

# Automatically leverage output traces to reduce image size
# https://nextjs.org/docs/advanced-features/output-file-tracing
COPY --from=builder --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=builder --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder --chown=node:node /app/packages/db/dist ./packages/db/dist
COPY --from=builder --chown=node:node /app/packages/db/migrations ./packages/db/migrations

USER node

EXPOSE 3000

# Apply pending migrations, then start the next.js standalone server
CMD ["sh", "-c", "node packages/db/dist/migrate.mjs && exec node apps/web/server.js"]

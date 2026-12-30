# syntax=docker/dockerfile:1.7
# API image (NestJS) built from the monorepo root:  docker build -f apps/api/Dockerfile -t arya-hms-api .
# Targets: "runtime" (the API, default) and "migrate" (one-off: prisma migrate deploy / seed).

FROM node:24-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /repo

FROM base AS build
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
# prisma generate reads DATABASE_URL from prisma.config.ts but never connects: a placeholder is enough here.
RUN pnpm --filter @arya-hms/shared build \
 && DATABASE_URL=postgresql://build:build@localhost:5432/build pnpm --filter @arya-hms/db build \
 && pnpm --filter @arya-hms/api build
# A self-contained copy of the API with production dependencies only (workspace packages included).
RUN pnpm --filter @arya-hms/api deploy --prod --legacy /out

# Runs migrations as a deploy step — never automatically from the app (Part E).
FROM build AS migrate
WORKDIR /repo/packages/db
CMD ["pnpm", "migrate:deploy"]

FROM node:24-bookworm-slim AS runtime
# Chromium renders the server-side PDFs (prescriptions, receipts, reports); fonts-noto covers Latin text,
# Vazirmatn for Dari/Pashto comes embedded from the web app's own pages.
# Retries and a longer timeout so a slow or flaky mirror does not fail the whole build.
RUN echo 'Acquire::Retries "5"; Acquire::http::Timeout "120";' > /etc/apt/apt.conf.d/80-retries \
 && apt-get update \
 && apt-get install -y --no-install-recommends chromium fonts-noto-core ca-certificates tini \
 && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production CHROME_PATH=/usr/bin/chromium API_PORT=4000
WORKDIR /app
COPY --from=build --chown=node:node /out ./
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.API_PORT||4000)+'/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "dist/main.js"]

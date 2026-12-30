# syntax=docker/dockerfile:1.7
# Web image (Next.js, standalone server) built from the monorepo root:
#   docker build -f apps/web/Dockerfile --build-arg API_URL=http://api:4000 \
#     --build-arg PUBLIC_MEDIA_BASE_URL=https://clinic.example/api/v1/public/media -t arya-hms-web .
# API_URL and PUBLIC_MEDIA_BASE_URL are read when the app is built (rewrites and image hosts), so pass them here.

FROM node:24-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /repo

FROM base AS build
ARG API_URL=http://api:4000
ARG PUBLIC_MEDIA_BASE_URL=http://localhost/api/v1/public/media
ARG SITE_URL=http://localhost
ENV API_URL=$API_URL PUBLIC_MEDIA_BASE_URL=$PUBLIC_MEDIA_BASE_URL SITE_URL=$SITE_URL NEXT_PUBLIC_SITE_URL=$SITE_URL NEXT_OUTPUT=standalone
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
RUN pnpm --filter @arya-hms/shared build && pnpm --filter @arya-hms/web build

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /repo/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/fa').then(r=>process.exit(r.status<500?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/web/server.js"]

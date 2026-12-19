FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.34.9 --activate
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
RUN pnpm install --frozen-lockfile

FROM base AS build
COPY backend ./backend
RUN pnpm --filter @delflow/backend db:generate \
 && pnpm --filter @delflow/backend build

FROM node:22-alpine AS runner
ENV NODE_ENV=production
WORKDIR /app
RUN addgroup -S nodejs && adduser -S delflow -G nodejs \
  && mkdir -p /var/lib/delflow/uploads \
  && chown -R delflow:nodejs /var/lib/delflow
COPY --from=build --chown=delflow:nodejs /app/node_modules ./node_modules
COPY --from=build --chown=delflow:nodejs /app/backend/node_modules ./backend/node_modules
COPY --from=build --chown=delflow:nodejs /app/backend/dist ./backend/dist
COPY --from=build --chown=delflow:nodejs /app/backend/prisma ./backend/prisma
COPY --from=build --chown=delflow:nodejs /app/backend/package.json ./backend/package.json
USER delflow
WORKDIR /app/backend
EXPOSE 4000
HEALTHCHECK --interval=20s --timeout=5s --retries=5 --start-period=30s CMD ["node", "-e", "fetch('http://localhost:4000/api/v1/health/ready').then(async r=>{const b=await r.json();process.exit(r.ok && b.status==='ok'?0:1)}).catch(()=>process.exit(1))"]
CMD ["node", "dist/main.js"]

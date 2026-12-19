FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.34.9 --activate
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
RUN pnpm install --frozen-lockfile

FROM base AS build
ARG NEXT_PUBLIC_API_URL=http://localhost:4000/api/v1
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
ENV NEXT_STANDALONE=true
COPY frontend ./frontend
RUN pnpm --filter @delflow/frontend build

FROM node:22-alpine AS runner
ENV NODE_ENV=production
WORKDIR /app
RUN addgroup -S nodejs && adduser -S delflow -G nodejs
COPY --from=build --chown=delflow:nodejs /app/frontend/.next/standalone ./standalone
COPY --from=build --chown=delflow:nodejs /app/frontend/.next/static ./standalone/frontend/.next/static
COPY --from=build --chown=delflow:nodejs /app/frontend/public ./standalone/frontend/public
USER delflow
EXPOSE 3000
HEALTHCHECK --interval=20s --timeout=5s --retries=5 --start-period=30s CMD ["node", "-e", "fetch('http://localhost:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "standalone/frontend/server.js"]

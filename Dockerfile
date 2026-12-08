FROM oven/bun:1 AS build

WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build && bun run typecheck

FROM oven/bun:1 AS runtime

WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV MATHQUEST_DB=/data/mathquest.db

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production
COPY src/server ./src/server
COPY src/shared ./src/shared
COPY --from=build /app/public ./public

EXPOSE 3000
CMD ["bun", "run", "src/server/index.ts"]

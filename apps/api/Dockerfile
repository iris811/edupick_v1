# Prisma binaryTargets(debian-openssl-3.0.x)에 맞춰 Debian 기반 이미지 사용
FROM node:20-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && corepack enable && corepack prepare pnpm@9 --activate
WORKDIR /app

# ── Dependencies ──
FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile

# ── Build ──
FROM deps AS build
COPY apps/api apps/api
COPY packages/shared packages/shared
COPY tsconfig.base.json ./
RUN pnpm --filter @edupick/api exec prisma generate && pnpm --filter @edupick/api build

# ── Production ──
# pnpm node_modules는 루트 .pnpm 저장소를 가리키는 심볼릭 링크라 작업 폴더 전체를 복사한다
FROM base AS runner
ENV NODE_ENV=production
COPY --from=build /app /app
WORKDIR /app/apps/api

EXPOSE 4000
# 시작할 때 마이그레이션 적용 후 서버 기동
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && node dist/main"]

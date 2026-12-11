FROM node:22-alpine AS build

WORKDIR /app

# build context = itss-steeltech-front/（本目录 .dockerignore 生效）
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
# 分步输出 + 心跳：BuildKit 默认会折叠 RUN 日志，需配合 --progress=plain 才能实时看到
# vue-tsc 类型检查往往最久且几乎无输出，用后台心跳避免长时间“假死”
RUN set -e; \
    echo "==> [1/2] vue-tsc typecheck ..."; \
    ( while true; do sleep 20; echo "  ... still typechecking $(date -u +%H:%M:%S UTC)"; done ) & \
    hb=$!; \
    npx vue-tsc --noEmit; \
    kill "$hb" 2>/dev/null || true; wait "$hb" 2>/dev/null || true; \
    echo "==> [2/2] vite build ..."; \
    npx vite build; \
    echo "==> frontend build done"

FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

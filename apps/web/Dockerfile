# syntax=docker/dockerfile:1
# Image SPA @cinema/web – build context là GỐC REPO:
#   docker compose build web
#   docker build -f apps/web/Dockerfile -t cinema-web .

# ---- Build bundle tĩnh bằng Vite ----
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared-schemas/package.json packages/shared-schemas/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace=@cinema/web --ignore-scripts --no-audit --no-fund

COPY packages/shared-schemas ./packages/shared-schemas
COPY apps/web ./apps/web

# Biến VITE_* được nhúng vào bundle lúc build – CHỈ chứa URL công khai, không chứa bí mật
ARG VITE_CORE_API_URL=http://localhost:3000/api/v1
ARG VITE_PAYMENT_PUBLIC_URL=http://localhost:3001
ARG VITE_GOOGLE_CLIENT_ID=
ENV VITE_CORE_API_URL=$VITE_CORE_API_URL \
    VITE_PAYMENT_PUBLIC_URL=$VITE_PAYMENT_PUBLIC_URL \
    VITE_GOOGLE_CLIENT_ID=$VITE_GOOGLE_CLIENT_ID

# Khi apps/web chưa có script build (trước Task #5) thì tạo trang tạm để container vẫn chạy được
RUN npm run build --workspace=@cinema/web --if-present \
 && if [ ! -f apps/web/dist/index.html ]; then \
      mkdir -p apps/web/dist \
      && printf '%s\n' '<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Cinema Booking</title></head>' \
           '<body><h1>Cinema Booking SPA</h1><p>Giao diện React sẽ được dựng ở Task #5.</p></body></html>' \
           > apps/web/dist/index.html; \
    fi

# ---- Phục vụ file tĩnh bằng Nginx ----
FROM nginx:stable-alpine AS runtime
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80

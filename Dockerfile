# ==============================================================================
# Stage 1: Cài đặt dependencies, chạy patch-package và loại bỏ devDependencies
# ==============================================================================
FROM node:22-alpine AS deps

WORKDIR /app

# Copy package manifests và thư mục patches trước để tận dụng Docker layer cache
# (postinstall sẽ tự động chạy patch-package lên connect-flash)
COPY package.json package-lock.json ./
COPY patches ./patches

RUN npm ci && npm prune --omit=dev && npm cache clean --force

# ==============================================================================
# Stage 2: Production runtime gọn nhẹ, bảo mật (non-root)
# ==============================================================================
FROM node:22-alpine AS runner

# Cài tzdata để múi giờ Asia/Ho_Chi_Minh hoạt động chính xác cho VNPAY/VietQR/moment
RUN apk add --no-cache tzdata

ENV NODE_ENV=production \
    TZ=Asia/Ho_Chi_Minh \
    PORT=3000

WORKDIR /app

# Copy node_modules đã patch & loại bỏ devDependencies từ Stage 1
COPY --from=deps --chown=node:node /app/node_modules ./node_modules

# Copy mã nguồn ứng dụng với quyền sở hữu của user không phải root (node)
COPY --chown=node:node . .

# Chạy bằng user non-root có sẵn trong image node:alpine
USER node

EXPOSE 3000

# Healthcheck trỏ vào /health (không đi qua middleware tạo Cart rác)
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "index.js"]

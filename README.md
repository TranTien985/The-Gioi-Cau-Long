# Thế Giới Cầu Lông (`product-management`)

[![CI-CD Pipeline](https://github.com/TranTien985/The-Gioi-Cau-Long/actions/workflows/ci-cd.yml/badge.svg)](https://github.com/TranTien985/The-Gioi-Cau-Long/actions/workflows/ci-cd.yml)

Hệ thống thương mại điện tử và quản lý bán hàng **Thế Giới Cầu Lông**, xây dựng theo kiến trúc MVC trên nền tảng Node.js/Express, hỗ trợ đầy đủ luồng mua sắm cho khách hàng (Client) và trang quản trị phân quyền chi tiết (Admin).

## Công nghệ sử dụng (Tech Stack)

- **Runtime & Framework:** Node.js 22, Express 5 (`express` ^5.1.0), Pug
- **Database:** MongoDB (Mongoose ^8.15.1)
- **Lưu trữ & Media:** Cloudinary
- **Thanh toán & Xác thực:** VNPAY, VietQR + SePay Webhook, Google OAuth 2.0
- **Hạ tầng & Triển khai:** Docker (multi-stage build `node:22-alpine`, non-root user), Docker Compose, Render, GitHub Actions

## Kiến trúc & Bảo mật nổi bật

- **Phân quyền & Chống truy cập trái phép (RBAC & Anti-IDOR):**
  - Áp dụng middleware `requirePermission` kiểm tra quyền trên toàn bộ các route quản trị `/admin/*`.
  - Áp dụng **Row-Level Security** (anti-IDOR) để ngăn người dùng truy cập hoặc thao tác trái phép lên tài nguyên không thuộc quyền sở hữu.
- **Giới hạn tần suất (Rate Limiting):**
  - Trả về mã `429 Too Many Requests` khi vượt ngưỡng trên các endpoint nhạy cảm: `/user/login`, `/user/password/*`, và `/webhook/sepay`.
- **Tối ưu hiệu năng:**
  - Bộ nhớ đệm in-memory với cơ chế **coalesced TTL cache** (chống thundering herd).
  - Xử lý truy vấn song song với `Promise.all`, tối ưu truy vấn Mongoose bằng `.lean()`, `.select()`, cập nhật hàng loạt với `bulkWrite`, và nén HTTP response bằng `compression`.

## Cài đặt & Chạy ứng dụng

### 1. Chạy trên môi trường local

Chuẩn bị file `.env` ở thư mục gốc với các biến môi trường cần thiết (MongoDB URI, Cloudinary, VNPAY, SePay, Google OAuth, Session secret, `PORT`, v.v.), sau đó chạy:

```bash
# Cài đặt dependencies (tự động chạy postinstall patch-package)
npm install

# Chạy môi trường development (nodemon --inspect)
npm start

# Hoặc chạy môi trường production (node index.js)
npm run prod
```

### 2. Chạy bằng Docker

Image sử dụng multi-stage build, chạy dưới quyền user `node` (non-root), thiết lập múi giờ `Asia/Ho_Chi_Minh` và tích hợp `HEALTHCHECK` tại endpoint `/health`:

```bash
docker compose up -d --build
```

## Kiểm thử & Đảm bảo chất lượng (Testing & QA)

```bash
# Chạy toàn bộ 38 test (Unit + Integration)
npm test

# Chạy Unit tests (5 suites, 30 unit tests)
npm run test:unit

# Chạy Integration tests (2 suites, 8 integration tests với Supertest + MongoMemoryServer/test DB cô lập)
npm run test:integration

# Tạo báo cáo độ phủ mã nguồn (Code Coverage)
npm run test:coverage

# Kiểm thử tải (Load testing) với k6
k6 run tests/load/k6-smoke.js
```

- **Postman Collection:** Tài liệu kiểm thử API chuẩn Postman Collection v2.1.0 nằm tại [`docs/postman-collection.json`](./docs/postman-collection.json).

## Quy trình CI/CD (`.github/workflows/ci-cd.yml`)

Pipeline tự động kích hoạt khi `push` hoặc tạo `pull_request` vào nhánh `main` (cũng hỗ trợ chạy thủ công qua `workflow_dispatch`):

1. **Job `ci` (CI - Lint, Build Check & Tests):**
   - Thiết lập Node.js 22 và cài đặt dependencies bằng `npm ci`.
   - Kiểm tra cú pháp JavaScript (`node -c index.js`) và biên dịch kiểm tra toàn bộ template trong `views/` bằng `pug.compileFile`.
   - Chạy `npm run test:coverage` với `NODE_ENV=test`.
2. **Job `cd-docker` (CD - Build Docker Image & Trigger Deploy):**
   - Phụ thuộc vào job `ci` (`needs: ci`) và chỉ chạy khi `push` lên nhánh `main`.
   - Kiểm chứng build Docker image (`the-gioi-cau-long:latest`) với GitHub Actions cache.
   - Tùy chọn đăng nhập & đẩy image lên Docker Hub và kích hoạt deploy lên Render khi cấu hình đầy đủ GitHub Secrets (`DOCKERHUB_USERNAME`, `DOCKERHUB_TOKEN`, `RENDER_DEPLOY_HOOK_URL`).

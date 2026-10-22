# Thế Giới Cầu Lông

Ứng dụng Express, Pug và MongoDB gồm trang khách hàng và trang quản trị sản phẩm/danh mục.

## Cài đặt và chạy

```bash
npm install
npm start
```

Chế độ phát triển tự khởi động lại khi sửa file:

```bash
npm run dev
```

Mặc định ứng dụng chạy tại `http://localhost:3000`.

## Biến môi trường

Tạo file `.env` với các biến cần thiết:

```env
PORT=3000
MONGODB_URI=mongodb+srv://...
MONGODB_DNS_SERVERS=1.1.1.1,8.8.8.8
SESSION_SECRET=thay-bang-chuoi-bi-mat
CLOUD_NAME=...
CLOUD_KEY=...
CLOUD_SECRET=...
```

Server vẫn khởi động khi MongoDB tạm thời không truy cập được, nhưng các trang cần dữ liệu sẽ trả lỗi cho tới khi kết nối được khôi phục.

## Route chính

- Trang chủ: `http://localhost:3000/`
- Sản phẩm: `http://localhost:3000/products`
- Quản trị: `http://localhost:3000/admin`
- Danh mục: `http://localhost:3000/admin/products-category`

Trang admin mặc định dùng quyền local vì module đăng nhập chưa được xây dựng. Chỉ đặt `ADMIN_AUTH_ENABLED=true` sau khi đã bổ sung route đăng nhập và dữ liệu role/account.

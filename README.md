# The Gioi Cau Long

Project skeleton cho ứng dụng thương mại điện tử với 2 phần chính:

- Client: trang chủ hiển thị sản phẩm nổi bật
- Admin: trang quản lý sản phẩm

## Chạy dự án

```bash
npm install
npm start
```

## Routes mẫu

- Trang chủ: http://localhost:3000/
- Admin: http://localhost:3000/admin
- Danh sách sản phẩm admin: http://localhost:3000/admin/products

## Cấu trúc thư mục chính

- `app.js` - khởi tạo server
- `routes/` - định nghĩa route
- `controllers/` - xử lý logic render
- `views/` - giao diện Pug
- `public/` - CSS, JS static

const express = require("express");
const router = express.Router();

const controller = require("../../controllers/client/checkout.controller");
const validate = require("../../validates/client/order.validate");

// Trang thanh toán & đặt hàng
router.get("/", controller.index);

// Proxy danh sách Tỉnh/Thành phố & Xã/Phường (tránh lỗi CORS từ cas.so)
router.get("/communes", controller.communes);

// Xử lý tạo đơn hàng
router.post("/order", validate.order, controller.order);

// Xử lý kết quả trả về từ VNPAY (User browser redirect)
router.get("/vnpay/return", controller.vnpayReturn);

// Webhook IPN từ VNPAY (Server-to-Server)
router.get("/vnpay/vnpay_ipn", controller.vnpayIpn);

// Thanh toán lại cho đơn hàng chưa thanh toán
router.get("/vnpay/pay/:orderId", controller.retryPayment);

// Trình duyệt kiểm tra định kỳ trạng thái thanh toán VietQR (polling)
router.get("/vietqr/status/:orderId", controller.vietqrStatus);

// Khách chủ động hủy thanh toán VietQR và quay lại giỏ hàng
router.post("/vietqr/cancel/:orderId", controller.cancelVietqrAndReturnCart);

// Trang quét mã VietQR chuyển khoản trực tiếp
router.get("/vietqr/:orderId", controller.vietqr);

// Trang thông báo đặt hàng thành công
router.get("/success/:orderId", controller.success);

module.exports = router;

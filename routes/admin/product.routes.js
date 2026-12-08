const express = require("express");
const router = express.Router();

// dùng cho việc upload ảnh từ máy lên
const multer = require("multer");
const upload = multer(); // đường dẫn lưu ảnh khi upload ảnh lên dự án (tạm thời)

const controller = require("../../controllers/admin/product.controller");
const validate = require("../../validates/admin/product.validate");

const uploadCloud = require("../../middlewares/admin/uploadCloud.middlewares");
const authMiddlewares = require("../../middlewares/admin/auth.middlewares");

router.get("/", authMiddlewares.requirePermission("products_view"), controller.index);

router.patch("/change-status/:status/:id", authMiddlewares.requirePermission("products_edit"), controller.changeStatus);
// :status dùng để truyền data động vào url
// router này sử dụng phương thức patch

router.patch("/change-multi", authMiddlewares.requirePermission("products_edit"), controller.changeMulti);

router.delete("/delete/:id", authMiddlewares.requirePermission("products_delete"), controller.deleteItem);

router.get("/create", authMiddlewares.requirePermission("products_create"), controller.create);
// router này để hiển thị trang thêm sản phẩm

router.post(
  "/create",
  authMiddlewares.requirePermission("products_create"),
  upload.single("thumbnail"),
  uploadCloud.upload,
  validate.createPost,
  controller.createPost
);
// router này thực hiện phương thức post khi muốn gửi dữ liệu sản phẩm

router.get("/edit/:id", authMiddlewares.requirePermission("products_edit"), controller.edit);

router.patch(
  "/edit/:id",
  authMiddlewares.requirePermission("products_edit"),
  upload.single("thumbnail"),
  uploadCloud.upload,
  validate.createPost,
  controller.editPatch
);

router.get("/detail/:id", authMiddlewares.requirePermission("products_view"), controller.detail);

module.exports = router;

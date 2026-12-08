const express = require("express");
const router = express.Router();

// dùng cho việc upload ảnh từ máy lên
const multer = require("multer");
const upload = multer(); // đường dẫn lưu ảnh khi upload ảnh lên dự án (tạm thời)

const controller = require("../../controllers/admin/products-category.controller");
const validate = require("../../validates/admin/product-category.validate");

const uploadCloud = require("../../middlewares/admin/uploadCloud.middlewares");
const authMiddlewares = require("../../middlewares/admin/auth.middlewares");


router.get("/", authMiddlewares.requirePermission("products-category_view"), controller.index);

router.patch("/change-status/:status/:id", authMiddlewares.requirePermission("products-category_edit"), controller.changeStatus);
// :status dùng để truyền data động vào url
// router này sử dụng phương thức patch

router.patch("/change-multi", authMiddlewares.requirePermission("products-category_edit"), controller.changeMulti);

router.delete("/delete/:id", authMiddlewares.requirePermission("products-category_delete"), controller.deleteItem);

router.get("/create", authMiddlewares.requirePermission("products-category_create"), controller.create);

router.post(
  "/create",
  authMiddlewares.requirePermission("products-category_create"),
  upload.single("thumbnail"),
  uploadCloud.upload,
  validate.createPost,
  controller.createPost
);

router.get("/edit/:id", authMiddlewares.requirePermission("products-category_edit"), controller.edit);

router.patch(
  "/edit/:id",
  authMiddlewares.requirePermission("products-category_edit"),
  upload.single("thumbnail"),
  uploadCloud.upload,
  validate.createPost,
  controller.editPatch
);

module.exports = router;

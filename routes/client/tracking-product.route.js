const express = require('express')
const router = express.Router();
const multer = require("multer");
const upload = multer({
  limits: {
    files: 5,
    fileSize: 50 * 1024 * 1024,
  },
  fileFilter: (req, file, callback) => {
    if (file.mimetype.startsWith("image/") || file.mimetype.startsWith("video/")) {
      return callback(null, true);
    }
    callback(new Error("Chỉ chấp nhận tệp ảnh hoặc video."));
  }
});

const controller = require("../../controllers/client/tracking-product.controller")
const authMiddlewares = require("../../middlewares/clients/auth.middlewares");
const uploadCloud = require("../../middlewares/admin/uploadCloud.middlewares");

router.get('/', controller.index);

router.post(
  '/cancel/:orderId',
  authMiddlewares.requireAuth,
  controller.cancelOrder
);

router.post(
  '/reorder/:orderId',
  authMiddlewares.requireAuth,
  controller.reorder
);

router.post(
  '/reorder/:orderId/:productId',
  authMiddlewares.requireAuth,
  controller.reorder
);

router.get(
  '/review/:orderId/:productId',
  authMiddlewares.requireAuth,
  controller.review
);

router.post(
  '/review/:orderId/:productId',
  authMiddlewares.requireAuth,
  (req, res, next) => {
    upload.array("media", 5)(req, res, (error) => {
      if (!error) return next();

      req.flash("error", "Chỉ được tải tối đa 5 ảnh/video, mỗi tệp không vượt quá 50 MB.");
      res.redirect(req.get("Referer") || "/tracking-product");
    });
  },
  uploadCloud.uploadMultiple,
  controller.reviewPost
);

module.exports = router;

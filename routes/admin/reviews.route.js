const express = require('express')
const router = express.Router();

const controller = require("../../controllers/admin/reviews.controller")
const authMiddlewares = require("../../middlewares/admin/auth.middlewares");


router.get('/', authMiddlewares.requirePermission("reviews_view"), controller.index);

router.patch("/change-status/:status/:id", authMiddlewares.requirePermission(["reviews_edit", "reviews_delete"]), controller.changeStatus);

router.delete("/delete/:id", authMiddlewares.requirePermission("reviews_delete"), controller.deleteItem);

router.patch("/change-multi", authMiddlewares.requirePermission(["reviews_edit", "reviews_delete"]), controller.changeMulti);

module.exports = router;

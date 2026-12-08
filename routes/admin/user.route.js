const express = require("express");
const router = express.Router();

const controller = require("../../controllers/admin/user.controller");
const authMiddlewares = require("../../middlewares/admin/auth.middlewares");

router.get("/", authMiddlewares.requirePermission("user_view"), controller.index);

router.patch("/change-status/:status/:id", authMiddlewares.requirePermission(["user_edit", "user_delete"]), controller.changeStatus);

router.delete("/delete/:id", authMiddlewares.requirePermission("user_delete"), controller.deleteItem);

router.patch("/change-multi", authMiddlewares.requirePermission(["user_edit", "user_delete"]), controller.changeMulti);

module.exports = router;
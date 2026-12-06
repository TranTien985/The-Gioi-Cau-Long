const express = require('express');
const router = express.Router();

const controller = require("../../controllers/admin/orders.controller");
const authMiddlewares = require("../../middlewares/admin/auth.middlewares");

router.get(
  '/',
  authMiddlewares.requirePermission("orders_view"),
  controller.index
);

router.patch(
  "/change-multi",
  authMiddlewares.requirePermission(["orders_edit", "orders_delete"]),
  controller.changeMulti
);

router.patch(
  "/change-status/:id",
  authMiddlewares.requirePermission(["orders_edit", "orders_delete"]),
  controller.changeStatus
);

router.patch(
  "/confirm-payment/:id",
  authMiddlewares.requirePermission(["orders_edit", "orders_delete"]),
  controller.confirmPayment
);

router.get(
  "/detail/:id",
  authMiddlewares.requirePermission("orders_view"),
  controller.detail
);

module.exports = router;

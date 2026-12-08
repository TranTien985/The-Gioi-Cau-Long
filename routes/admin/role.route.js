const express = require('express')
const router = express.Router();

const controller = require("../../controllers/admin/roles.controller")
const authMiddlewares = require("../../middlewares/admin/auth.middlewares");


router.get('/', authMiddlewares.requirePermission("roles_view"), controller.index);

router.get('/create', authMiddlewares.requirePermission("roles_create"), controller.create);

router.post('/create', authMiddlewares.requirePermission("roles_create"), controller.createPost);

router.get('/edit/:id', authMiddlewares.requirePermission("roles_edit"), controller.edit);

router.patch(
  "/edit/:id",
  authMiddlewares.requirePermission("roles_edit"),
  controller.editPatch
);

router.get('/permission', authMiddlewares.requirePermission("roles_permission"), controller.permission);

router.patch('/permission', authMiddlewares.requirePermission("roles_permission"), controller.permissionPatch);

module.exports = router;

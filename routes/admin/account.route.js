const express = require('express')
const router = express.Router();

const multer = require("multer");
const upload = multer();

const controller = require("../../controllers/admin/account.controller")

const validate = require("../../validates/admin/account.validate");
const uploadCloud = require("../../middlewares/admin/uploadCloud.middlewares");
const authMiddlewares = require("../../middlewares/admin/auth.middlewares");

router.get('/', authMiddlewares.requirePermission("account_view"), controller.index);

router.patch('/change-status/:status/:id', authMiddlewares.requirePermission("account_edit"), controller.changeStatus);

router.delete('/delete/:id', authMiddlewares.requirePermission(["account_delete", "account_edit"]), controller.deleteItem);

router.get('/create', authMiddlewares.requirePermission("account_create"), controller.create);

router.post(
  '/create',
  authMiddlewares.requirePermission("account_create"),
  upload.single("avatar"),
  uploadCloud.upload,
  validate.createPost,
  controller.createPost);

router.get('/edit/:id', authMiddlewares.requirePermission("account_edit"), controller.edit);

router.patch(
  '/edit/:id',
  authMiddlewares.requirePermission("account_edit"),
  upload.single("avatar"),
  uploadCloud.upload,
  validate.editPatch,
  controller.editPatch);

module.exports = router;

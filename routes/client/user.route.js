const express = require('express')
const router = express.Router();

const controller = require("../../controllers/client/user.controller")
const validate = require("../../validates/client/user.validate")
const authMiddlewares = require("../../middlewares/clients/auth.middlewares")
const rateLimitMiddleware = require("../../middlewares/clients/rateLimit.middleware")
router.get('/register', controller.register);

router.post('/register', validate.registerPost, controller.registerPost);

router.get('/login', controller.login);

router.post('/login', rateLimitMiddleware.authLimiter, validate.loginPost, controller.loginPost);

router.get('/auth/google', controller.googleAuth);

router.get('/auth/google/callback', controller.googleAuthCallback);

router.get('/logout', controller.logout);

router.get('/password/forgot', controller.forgotPassword);

router.post('/password/forgot', rateLimitMiddleware.authLimiter, validate.forgotPassword, controller.forgotPasswordPost);

router.get('/password/otp', controller.otpPassword);

router.post('/password/otp', rateLimitMiddleware.authLimiter, controller.otpPasswordPost);

router.get('/password/reset', controller.resetPassword);

router.post('/password/reset',validate.resetPasswordPost, controller.resetPasswordPost);

router.get('/info', authMiddlewares.requireAuth, controller.info);

router.patch('/info/edit/:id', authMiddlewares.requireAuth, controller.infoEdit);

module.exports = router;

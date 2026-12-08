const rateLimit = require("express-rate-limit");

// Chống brute-force đăng nhập / gửi OTP (15 lần / 15 phút mỗi IP)
module.exports.authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.AUTH_RATE_LIMIT_MAX) || 15,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    const wantsJson =
      req.xhr || (req.headers.accept && req.headers.accept.includes("application/json"));
    if (wantsJson) {
      return res.status(429).json({
        code: 429,
        message: "Quá nhiều yêu cầu. Vui lòng thử lại sau ít phút.",
      });
    }
    req.flash("error", "Bạn thao tác quá nhiều lần. Vui lòng thử lại sau ít phút!");
    return res.status(429).redirect(req.get("Referer") || "/user/login");
  },
});

// Chống spam webhook (60 request / phút mỗi IP)
module.exports.webhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: Number(process.env.WEBHOOK_RATE_LIMIT_MAX) || 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many requests" },
});

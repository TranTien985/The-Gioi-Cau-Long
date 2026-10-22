module.exports.createPost = (req, res, next) => {
  if (!req.body.title || !req.body.title.trim()) {
    req.flash("error", "Vui lòng nhập tiêu đề danh mục");
    return res.redirect(req.get("Referer") || "/admin/products-category");
  }

  next();
};

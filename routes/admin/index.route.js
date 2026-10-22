// muốn import file routes vào file index thì phải export nó ra trước
const dashboardRouter = require("./dashboard.route");
const productRouter = require("./product.routes");
const productCategoryRouter = require("./products-category.route");
const newsRouter = require("./news.route");
const newsCategoryRouter = require("./news-category.route");

const systemConfig = require("../../config/system");
const authMiddlewares = require("../../middlewares/admin/auth.middlewares");

const permissions = [
  "products_view",
  "products_create",
  "products_edit",
  "products_delete",
  "products-category_view",
  "products-category_create",
  "products-category_edit",
  "products-category_delete",
];

// Dự án chưa có module đăng nhập. Mặc định cho phép chạy trang
// quản trị ở chế độ local; có thể bật auth khi module login đã sẵn sàng.
const localAdmin = (req, res, next) => {
  res.locals.user = { id: null, fullName: "Local Admin" };
  res.locals.role = { title: "Administrator", permissions };
  next();
};

module.exports = (app) => {
  const PATH_ADMIN = systemConfig.prefixAdmin;
  const adminAccess =
    process.env.ADMIN_AUTH_ENABLED === "true"
      ? authMiddlewares.requireAuth
      : localAdmin;

  app.get(PATH_ADMIN, (req, res) => {
    res.redirect(`${PATH_ADMIN}/dashboard`);
  });

  app.use(PATH_ADMIN + "/dashboard", adminAccess, dashboardRouter);

  app.use(PATH_ADMIN + "/products", adminAccess, productRouter);

  app.use(
    PATH_ADMIN + "/products-category",
    adminAccess,
    productCategoryRouter,
  );

  app.use(PATH_ADMIN + "/news", adminAccess, newsRouter);

  app.use(PATH_ADMIN + "/news-category", adminAccess, newsCategoryRouter);
};

const categoryMiddlewares = require("../../middlewares/clients/category.middlewares");
const cartMiddlewares = require("../../middlewares/clients/cart.middleware");
const userMiddlewares = require("../../middlewares/clients/user.middlewares")
const settingMiddlewares = require("../../middlewares/clients/setting.middleware")

// muốn import file routes vào file index thì phải export nó ra trước
const homeRouter = require("./home.route");
const productRouter = require("./products.routes");
const searchRouter = require("./search.route");
const cartRouter = require("./cart.route");
const checkoutRouter = require("./checkout.route");
const userRouter = require("./user.route");
const newsRouter = require("./news.route");
const storeRouter = require("./store.route");
const trackingProductRouter = require("./tracking-product.route");
const policyRouter = require("./policy.route");

const runMiddleware = (fn, req, res) =>
  new Promise((resolve, reject) => {
    fn(req, res, (err) => (err ? reject(err) : resolve()));
  });

module.exports = (app) => {
  // Chạy song song toàn bộ middleware dùng chung để giảm độ trễ nối tiếp (waterfall)
  app.use(async (req, res, next) => {
    try {
      await Promise.all([
        runMiddleware(categoryMiddlewares.category, req, res),
        runMiddleware(settingMiddlewares.settingGeneral, req, res),
        runMiddleware(cartMiddlewares.cartId, req, res),
        runMiddleware(userMiddlewares.infoUser, req, res),
      ]);
      next();
    } catch (err) {
      next(err);
    }
  });

  // trong file home cả product đã có get rồi nên ở đây chỉ cần use là dc
  app.use("/",  homeRouter);

  app.use("/products",  productRouter);

  app.use("/search",  searchRouter);

  app.use("/cart",  cartRouter);

  app.use("/checkout",  checkoutRouter);

  app.use("/user",  userRouter);

  app.use("/news",  newsRouter);

  app.use("/store",  storeRouter);

  app.use("/tracking-product",  trackingProductRouter);

  app.use("/policy",  policyRouter);
};

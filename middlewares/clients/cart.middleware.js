const mongoose = require("mongoose");
const Cart = require("../../models/cart.model");
const Product = require("../../models/product.model");

module.exports.cartId = async (req, res, next) => {
  if (!req.cookies.cartId) {
    // tạo giỏ hàng
    const cart = new Cart();
    await cart.save();

    const expiresCookies = 30 * 24 * 60 * 60 * 1000;

    // lưu cartId trong cookie
    res.cookie("cartId", cart.id, {
      expires: new Date(Date.now() + expiresCookies), // xét thời gian hết hạn cho cookie
    });

    cart.totalQuantity = 0;
    res.locals.miniCart = cart;
  } else {
    const cart = await Cart.findOne({
      _id: req.cookies.cartId,
    });

    if (!cart) {
      const newCart = new Cart();
      await newCart.save();

      const expiresCookies = 30 * 24 * 60 * 60 * 1000;

      res.cookie("cartId", newCart.id, {
        expires: new Date(Date.now() + expiresCookies),
      });

      newCart.totalQuantity = 0;
      res.locals.miniCart = newCart;
    } else {
      // Lọc bỏ các sản phẩm đã bị xóa/không còn tồn tại để số lượng trên icon luôn khớp giỏ hàng
      if (cart.products && cart.products.length > 0) {
        const validObjectIds = cart.products
          .map((item) => item.product_id)
          .filter((id) => mongoose.Types.ObjectId.isValid(id));
        const existingProducts =
          validObjectIds.length > 0
            ? await Product.find({
                _id: { $in: validObjectIds },
                deleted: false,
              })
                .select("_id")
                .lean()
            : [];

        const validIdSet = new Set(existingProducts.map((p) => String(p._id)));
        const validItems = cart.products.filter((item) =>
          validIdSet.has(String(item.product_id))
        );

        if (validItems.length !== cart.products.length) {
          const invalidIds = cart.products
            .filter((item) => !validIdSet.has(String(item.product_id)))
            .map((item) => item.product_id);
          await Cart.updateOne(
            { _id: cart._id },
            { $pull: { products: { product_id: { $in: invalidIds } } } }
          );
          cart.products = validItems;
        }
      }

      cart.totalQuantity = cart.products.reduce(
        (sum, item) => sum + item.quantity,
        0
      );

      res.locals.miniCart = cart;
    }
  }

  next();
};
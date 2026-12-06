const Product = require("../models/product.model");

module.exports = async (orderItem) => {
  let orderTotal = 0;

  for (const product of orderItem.products) {
    // Chỉ truy vấn Product làm fallback cho các đơn hàng cũ thiếu snapshot
    let productInfo = null;
    if (!product.title || !product.thumbnail || !product.slug) {
      productInfo = await Product.findOne({
        _id: product.product_id,
      }).select("title thumbnail slug");
    }

    // Ưu tiên thông tin snapshot đã lưu trong đơn hàng
    product.title =
      product.title || productInfo?.title || "Sản phẩm đã ngừng kinh doanh";
    product.thumbnail = product.thumbnail || productInfo?.thumbnail || "";
    product.slug = product.slug || productInfo?.slug || "";

    // Luôn dùng giá snapshot lúc đặt hàng, không ghi đè bằng giá hiện tại
    product.priceNew = product.price ?? 0;
    product.totalPrice = parseInt(
      (product.priceNew * product.quantity).toFixed(0)
    );

    orderTotal += product.totalPrice;
  }

  orderItem.shippingFee = orderItem.shippingFee || 0;
  orderItem.totalPrice =
    orderItem.totalAmount ?? orderTotal + orderItem.shippingFee;

  return orderItem;
};
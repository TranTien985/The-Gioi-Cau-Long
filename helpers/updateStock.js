// helpers/updateStock.js
const Product = require("../models/product.model");
const Order = require("../models/orders.model");

/**
 * Cập nhật tồn kho và số lượng bán khi hủy đơn hàng
 * @param {String} status - Trạng thái mới ("Cancelled")
 * @param {Array} orderIds - Danh sách ID đơn hàng
 */
module.exports = async (status, orderIds) => {
  // Chỉ hoàn kho khi đơn bị hủy từ các trạng thái chưa giao xong
  if (status !== "Cancelled") {
    return;
  }

  const condition = {
    _id: { $in: orderIds },
    orderStatus: { $in: ["Pending", "Confirmed", "Shipping"] },
  };

  const orders = await Order.find(condition);

  for (const order of orders) {
    for (const item of order.products) {
      const orderedQuantity = Number(item.quantity) || 0;
      if (orderedQuantity <= 0) {
        continue;
      }

      // Hoàn kho nguyên tử (quantity_sold chỉ cộng khi đơn Delivered)
      await Product.updateOne(
        { _id: item.product_id },
        { $inc: { stock: orderedQuantity } }
      );

      await Product.updateOne(
        {
          _id: item.product_id,
          stock: { $gt: 0 },
          availabilityStatus: { $in: ["Out of Stock", "Low Stock"] },
        },
        { $set: { availabilityStatus: "In Stock" } }
      );
    }
  }
};

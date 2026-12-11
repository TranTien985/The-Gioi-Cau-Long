const Order = require("../models/orders.model");
const Product = require("../models/product.model");
const vietqrConfig = require("../config/vietqr");

const ONLINE_PAYMENT_METHODS = ["VIETQR", "VNPAY"];
const EXPIRABLE_PAYMENT_STATUSES = ["Unpaid", "Failed"];

/**
 * Hoàn tồn kho nguyên tử cho danh sách sản phẩm của một đơn hàng.
 * @param {Array} products
 */
const restoreOrderProductsStock = async (products = []) => {
  for (const item of products) {
    const orderedQuantity = Number(item.quantity) || 0;
    if (!item.product_id || orderedQuantity <= 0) {
      continue;
    }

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
};

/**
 * Xây dựng bộ lọc tìm đơn online chưa thanh toán đã quá hạn.
 */
const buildExpiredOrderFilter = ({ expireMinutes, now = new Date() } = {}) => {
  const minutes = Number(expireMinutes) > 0
    ? Number(expireMinutes)
    : Number(vietqrConfig.expireMinutes) || 15;
  const cutoff = new Date(now.getTime() - minutes * 60 * 1000);

  return {
    deleted: false,
    orderStatus: "Pending",
    paymentMethod: { $in: ONLINE_PAYMENT_METHODS },
    paymentStatus: { $in: EXPIRABLE_PAYMENT_STATUSES },
    createdAt: { $lte: cutoff },
  };
};

/**
 * Tự động hủy một đơn hàng cụ thể nếu đã quá hạn thanh toán.
 * Sử dụng findOneAndUpdate nguyên tử để chống race condition (không hoàn kho 2 lần
 * và không hủy nhầm nếu webhook vừa cập nhật Paid).
 */
const cancelSingleExpiredOrder = async (orderId, options = {}) => {
  if (!orderId) {
    return { cancelled: false, order: null };
  }

  const minutes = Number(options.expireMinutes) > 0
    ? Number(options.expireMinutes)
    : Number(vietqrConfig.expireMinutes) || 15;

  const filter = {
    _id: orderId,
    ...buildExpiredOrderFilter(options),
  };

  const cancelledOrder = await Order.findOneAndUpdate(
    filter,
    {
      $set: {
        orderStatus: "Cancelled",
        paymentStatus: "Expired",
        cancelledBy: "System",
        cancelledReason: `Quá hạn thanh toán (${minutes} phút)`,
      },
    },
    { new: true }
  );

  if (!cancelledOrder) {
    return { cancelled: false, order: null };
  }

  await restoreOrderProductsStock(cancelledOrder.products);
  return { cancelled: true, order: cancelledOrder };
};

/**
 * Quét và tự động hủy tất cả đơn online chưa thanh toán đã quá hạn.
 */
const cancelExpiredOrders = async (options = {}) => {
  const filter = buildExpiredOrderFilter(options);
  const candidates = await Order.find(filter).select("_id").lean();

  const cancelledOrderIds = [];
  for (const candidate of candidates) {
    const result = await cancelSingleExpiredOrder(candidate._id, options);
    if (result.cancelled) {
      cancelledOrderIds.push(candidate._id.toString());
    }
  }

  return {
    cancelledCount: cancelledOrderIds.length,
    cancelledOrderIds,
  };
};

module.exports = {
  ONLINE_PAYMENT_METHODS,
  EXPIRABLE_PAYMENT_STATUSES,
  restoreOrderProductsStock,
  buildExpiredOrderFilter,
  cancelSingleExpiredOrder,
  cancelExpiredOrders,
};

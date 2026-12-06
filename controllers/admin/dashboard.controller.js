const ProductCategory = require("../../models/product-category.model");
const Product = require("../../models/product.model");
const Order = require("../../models/orders.model");
const User = require("../../models/user.model");

// [GET] /admin/dashboard
module.exports.dashboard = async (req, res) => {
  // Chạy SONG SONG toàn bộ thống kê (4 aggregate $group thay cho 12 countDocuments) + 2 danh sách trong 1 lượt mạng duy nhất
  const [catStats, prodStats, orderStats, userStats, recentOrders, topSellingProducts] =
    await Promise.all([
      ProductCategory.aggregate([
        { $match: { deleted: false } },
        { $group: { _id: "$availabilityStatus", count: { $sum: 1 } } },
      ]),
      Product.aggregate([
        { $match: { deleted: false } },
        { $group: { _id: "$availabilityStatus", count: { $sum: 1 } } },
      ]),
      Order.aggregate([
        { $match: { deleted: false } },
        { $group: { _id: "$orderStatus", count: { $sum: 1 } } },
      ]),
      User.aggregate([
        { $match: { deleted: false } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),
      Order.find({ deleted: false })
        .select("orderCode shippingAddress totalPrice totalAmount orderStatus")
        .sort({ createdAt: -1 })
        .limit(7)
        .lean(),
      Product.find({ deleted: false })
        .select("title thumbnail price quantity_sold")
        .sort({ quantity_sold: -1 })
        .limit(5)
        .lean(),
    ]);

  const sumAll = (rows) => rows.reduce((s, r) => s + r.count, 0);
  const countBy = (rows, key) => rows.find((r) => r._id === key)?.count || 0;

  const statistic = {
    categoryProduct: {
      total: sumAll(catStats),
      active: countBy(catStats, "In Stock"),
      inactive: countBy(catStats, "Low Stock"),
    },
    product: {
      total: sumAll(prodStats),
      active: countBy(prodStats, "In Stock"),
      inactive: countBy(prodStats, "Low Stock"),
    },
    order: {
      total: sumAll(orderStats),
      active: countBy(orderStats, "Delivered"),
      inactive: countBy(orderStats, "Cancelled"),
    },
    user: {
      total: sumAll(userStats),
      active: countBy(userStats, "active"),
      inactive: countBy(userStats, "inactive"),
    },
  };

  res.render("admin/pages/dashboard/index", {
    pageTitle: "Trang tổng quan",
    statistic,
    recentOrders,
    topSellingProducts,
  });
};

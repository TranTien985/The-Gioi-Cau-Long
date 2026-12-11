const Order = require("../../models/orders.model"); //database
const Product = require("../../models/product.model");

const systemConfig = require("../../config/system");
const filterOrderStatusHelper = require("../../helpers/filterOrderStatus"); // lọc
const paginationHelper = require("../../helpers/pagination"); // phân trang
const SearchHelper = require("../../helpers/search"); // tìm kiếm
const updateStockHelper = require("../../helpers/updateStock");
const { cancelExpiredOrders } = require("../../helpers/cancelExpiredOrders");

const ORDER_TRANSITIONS = {
  Pending: ["Confirmed", "Cancelled"],
  Confirmed: ["Shipping", "Cancelled"],
  Shipping: ["Delivered", "Cancelled"],
  Delivered: [],
  Cancelled: [],
};

const ORDER_STATUS_LABELS = {
  Pending: "Chờ xác nhận",
  Confirmed: "Đã xác nhận",
  Shipping: "Đang giao",
  Delivered: "Đã giao",
  Cancelled: "Đã hủy",
};

const isOnlinePaymentBlocked = (order, nextStatus) => {
  const requiresPaid = ["Confirmed", "Shipping", "Delivered"].includes(nextStatus);
  const isOnlineMethod = ["VNPAY", "VIETQR"].includes(order.paymentMethod);
  return requiresPaid && isOnlineMethod && order.paymentStatus !== "Paid";
};

const buildStatusUpdateFields = (order, nextStatus) => {
  const updateFields = { orderStatus: nextStatus };

  if (
    nextStatus === "Delivered" &&
    order.paymentMethod === "COD" &&
    order.paymentStatus !== "Paid"
  ) {
    updateFields.paymentStatus = "Paid";
    updateFields.paidAt = new Date();
  }

  if (nextStatus === "Cancelled") {
    updateFields.cancelledBy = "Admin";
    if (order.paymentStatus === "Paid") {
      updateFields.paymentStatus = "Refund_Pending";
    }
  }

  return updateFields;
};

const incrementQuantitySold = async (products = []) => {
  for (const item of products) {
    const quantity = Number(item.quantity) || 0;
    if (item.product_id && quantity > 0) {
      await Product.updateOne(
        { _id: item.product_id },
        { $inc: { quantity_sold: quantity } }
      );
    }
  }
};

// [GET] /admin/orders
module.exports.index = async (req, res) => {
  await cancelExpiredOrders().catch((err) =>
    console.error("Auto-cancel expired orders error:", err)
  );

  const filterOrderStatus = filterOrderStatusHelper(req.query);
  let find = {
    deleted: false,
  };

  if (req.query.orderStatus) {
    find.orderStatus = req.query.orderStatus;
  }

  // Search
  const objectSearch = SearchHelper(req.query);
  if (objectSearch.regex) {
    find.orderCode = objectSearch.regex;
  }

  // Chạy song song thống kê $group (1 query thay vì 5) cùng với countOrders
  const [statusCounts, countOrders] = await Promise.all([
    Order.aggregate([
      { $match: { deleted: false } },
      { $group: { _id: "$orderStatus", count: { $sum: 1 } } },
    ]),
    Order.countDocuments(find),
  ]);

  const countByStatus = (s) => statusCounts.find((r) => r._id === s)?.count || 0;
  const statistic = {
    pending: countByStatus("Pending"),
    confirmed: countByStatus("Confirmed"),
    shipping: countByStatus("Shipping"),
    delivered: countByStatus("Delivered"),
    cancelled: countByStatus("Cancelled"),
  };

  // Pagination
  let objectPagination = paginationHelper(
    {
      currentPage: 1,
      limitItems: 6,
    },
    req.query,
    countOrders
  );
  // End pagination

  // Sort
  let sort = {};

  if (req.query.sortKey && req.query.sortValue) {
    sort[req.query.sortKey] = req.query.sortValue;
  } else {
    sort.position = "desc";
  }
  // End Sort

  const orders = await Order.find(find)
    .sort(sort)
    .limit(objectPagination.limitItems)
    .skip(objectPagination.skip);
  // limit(objectPagination.limitItems) giới hạn một trang có bao nhiêu sản phẩm
  // skip(objectPagination.skip) khi bấm vào trang kế tiếp thì nó sẽ skip qua bao nhiêu sản phẩm

  res.render("admin/pages/orders/index", {
    pageTitle: "Trang quản lý đơn hàng",
    filterOrderStatus: filterOrderStatus,
    keyword: objectSearch.keyword,
    orders: orders,
    pagination: objectPagination,
    statistic: statistic,
  });
};

// [PATCH] /admin/orders/change-multi
module.exports.changeMulti = async (req, res) => {
  const backUrl = req.get("Referer") || `${systemConfig.prefixAdmin}/orders`;
  try {
    const status = req.body.status;
    const ids = (req.body.ids || "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean);

    if (!ORDER_STATUS_LABELS[status] || ids.length === 0) {
      req.flash("error", "Thông tin cập nhật trạng thái không hợp lệ!");
      return res.redirect(backUrl);
    }

    const orders = await Order.find({
      _id: { $in: ids },
      deleted: false,
    }).select("_id orderStatus paymentMethod paymentStatus products");

    const eligibleOrders = orders.filter(
      (order) =>
        ORDER_TRANSITIONS[order.orderStatus]?.includes(status) &&
        !isOnlinePaymentBlocked(order, status)
    );

    const eligibleIds = eligibleOrders.map((order) => order.id);

    if (eligibleIds.length === 0) {
      req.flash("error", "Không có đơn hàng nào có thể chuyển sang trạng thái đã chọn!");
      return res.redirect(backUrl);
    }

    if (status === "Cancelled") {
      await updateStockHelper(status, eligibleIds);
    }

    let updatedCount = 0;
    for (const order of eligibleOrders) {
      const updateFields = buildStatusUpdateFields(order, status);
      const result = await Order.updateOne(
        { _id: order.id, orderStatus: order.orderStatus, deleted: false },
        updateFields
      );

      if (result.modifiedCount > 0) {
        updatedCount += 1;
        if (status === "Delivered") {
          await incrementQuantitySold(order.products);
        }
      }
    }

    if (updatedCount === 0) {
      req.flash("error", "Không có đơn hàng nào có thể chuyển sang trạng thái đã chọn!");
      return res.redirect(backUrl);
    }

    req.flash(
      "success",
      `Cập nhật ${updatedCount} đơn hàng sang “${ORDER_STATUS_LABELS[status]}” thành công!`
    );

    const skippedCount = ids.length - updatedCount;
    if (skippedCount > 0) {
      req.flash("error", `${skippedCount} đơn hàng đã được bỏ qua do không thể chuyển trạng thái.`);
    }

    res.redirect(backUrl);
  } catch (error) {
    console.log(error);
    req.flash("error", "Cập nhật thất bại!");
    res.redirect(backUrl);
  }
};

// [PATCH] /admin/orders/change-status/:id
module.exports.changeStatus = async (req, res) => {
  const backUrl = req.get("Referer") || `${systemConfig.prefixAdmin}/orders`;
  try {
    const status = req.body.status;
    const order = await Order.findOne({
      _id: req.params.id,
      deleted: false,
    }).select("_id orderStatus paymentMethod paymentStatus products");

    if (!order) {
      req.flash("error", "Không tìm thấy đơn hàng!");
      return res.redirect(backUrl);
    }

    if (!ORDER_TRANSITIONS[order.orderStatus]?.includes(status)) {
      req.flash(
        "error",
        `Không thể chuyển đơn hàng từ “${ORDER_STATUS_LABELS[order.orderStatus]}” sang trạng thái đã chọn!`
      );
      return res.redirect(backUrl);
    }

    if (isOnlinePaymentBlocked(order, status)) {
      req.flash(
        "error",
        "Đơn hàng thanh toán online chưa được thanh toán! Vui lòng xác nhận thanh toán trước."
      );
      return res.redirect(backUrl);
    }

    const updateFields = buildStatusUpdateFields(order, status);

    if (status === "Cancelled") {
      await updateStockHelper(status, [order.id]);
    }

    const statusMatch =
      order.orderStatus === "Pending"
        ? { $or: [{ orderStatus: "Pending" }, { orderStatus: { $exists: false } }] }
        : { orderStatus: order.orderStatus };

    const result = await Order.updateOne(
      { _id: order.id, deleted: false, ...statusMatch },
      updateFields
    );

    if (result.modifiedCount === 0) {
      req.flash("error", "Trạng thái đơn hàng vừa thay đổi. Vui lòng thử lại!");
      return res.redirect(backUrl);
    }

    if (status === "Delivered" && result.modifiedCount > 0) {
      await incrementQuantitySold(order.products);
    }

    req.flash("success", `Đã chuyển đơn hàng sang “${ORDER_STATUS_LABELS[status]}”!`);
    res.redirect(backUrl);
  } catch (error) {
    console.log(error);
    req.flash("error", "Cập nhật trạng thái thất bại!");
    res.redirect(backUrl);
  }
};

// [PATCH] /admin/orders/confirm-payment/:id
module.exports.confirmPayment = async (req, res) => {
  const backUrl = req.get("Referer") || `${systemConfig.prefixAdmin}/orders`;
  try {
    const action = req.body?.action || "mark_paid";
    const order = await Order.findOne({
      _id: req.params.id,
      deleted: false,
    }).select("_id orderStatus paymentStatus");

    if (!order) {
      req.flash("error", "Không tìm thấy đơn hàng!");
      return res.redirect(backUrl);
    }

    if (action === "mark_paid") {
      if (order.orderStatus === "Cancelled") {
        req.flash("error", "Không thể xác nhận thanh toán cho đơn hàng đã hủy!");
        return res.redirect(backUrl);
      }

      if (order.paymentStatus === "Paid") {
        req.flash("error", "Đơn hàng này đã được thanh toán trước đó!");
        return res.redirect(backUrl);
      }

      if (["Refund_Pending", "Refunded"].includes(order.paymentStatus)) {
        req.flash("error", "Đơn hàng đang ở trạng thái hoàn tiền, không thể xác nhận thanh toán!");
        return res.redirect(backUrl);
      }

      const result = await Order.updateOne(
        {
          _id: order.id,
          deleted: false,
          orderStatus: { $ne: "Cancelled" },
          paymentStatus: { $nin: ["Paid", "Refund_Pending", "Refunded"] },
        },
        {
          paymentStatus: "Paid",
          paidAt: new Date(),
        }
      );

      if (result.modifiedCount === 0) {
        req.flash("error", "Trạng thái thanh toán vừa thay đổi. Vui lòng thử lại!");
        return res.redirect(backUrl);
      }

      req.flash("success", "Đã xác nhận thanh toán cho đơn hàng!");
      return res.redirect(backUrl);
    }

    if (action === "mark_refunded") {
      if (order.paymentStatus !== "Refund_Pending") {
        req.flash("error", "Đơn hàng không ở trạng thái chờ hoàn tiền!");
        return res.redirect(backUrl);
      }

      const result = await Order.updateOne(
        {
          _id: order.id,
          deleted: false,
          paymentStatus: "Refund_Pending",
        },
        {
          paymentStatus: "Refunded",
        }
      );

      if (result.modifiedCount === 0) {
        req.flash("error", "Trạng thái thanh toán vừa thay đổi. Vui lòng thử lại!");
        return res.redirect(backUrl);
      }

      req.flash("success", "Đã cập nhật trạng thái hoàn tiền cho đơn hàng!");
      return res.redirect(backUrl);
    }

    req.flash("error", "Hành động không hợp lệ!");
    return res.redirect(backUrl);
  } catch (error) {
    console.log(error);
    req.flash("error", "Cập nhật trạng thái thanh toán thất bại!");
    return res.redirect(backUrl);
  }
};

// [GET] /admin/orders/detail/:id
module.exports.detail = async (req, res) => {
  try {
    const find = {
      deleted: false,
      _id: req.params.id,
    };

    const order = await Order.findOne(find);

    if (!order) {
      req.flash("error", "Không tồn tại đơn hàng");
      return res.redirect(`${systemConfig.prefixAdmin}/orders`);
    }

    if (order.products && order.products.length > 0) {
      const missingIds = [
        ...new Set(
          order.products
            .filter((item) => (!item.title || !item.thumbnail) && item.product_id)
            .map((item) => item.product_id)
        ),
      ];

      let productMap = new Map();
      if (missingIds.length > 0) {
        const products = await Product.find({ _id: { $in: missingIds } })
          .select("title thumbnail")
          .lean();
        productMap = new Map(products.map((p) => [String(p._id), p]));
      }

      for (const item of order.products) {
        const productInfo = item.product_id ? productMap.get(String(item.product_id)) : null;
        if (productInfo) {
          item.title = item.title || productInfo.title;
          item.thumbnail = item.thumbnail || productInfo.thumbnail || "";
        } else {
          item.title = item.title || "Sản phẩm đã bị xóa";
          item.thumbnail = item.thumbnail || "";
        }
      }
    }

    res.render("admin/pages/orders/detail", {
      order: order,
    });
  } catch (error) {
    req.flash("error", "Không tồn tại đơn hàng");
    return res.redirect(`${systemConfig.prefixAdmin}/orders`);
  }
};

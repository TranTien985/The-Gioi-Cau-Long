const Cart = require("../../models/cart.model");
const Order = require("../../models/orders.model");
const Product = require("../../models/product.model");
const Review = require("../../models/reviews.model");

const SearchHelper = require("../../helpers/search");
const ordersHelper = require("../../helpers/order");
const updateStockHelper = require("../../helpers/updateStock");
const { cancelExpiredOrders } = require("../../helpers/cancelExpiredOrders");

const normalizeReviewStatus = (status) => {
  if (["approved", "active"].includes(status)) return "approved";
  return "pending";
};

const attachReviewStatus = async (orders, userId) => {
  if (!userId || orders.length === 0) return;

  const orderIds = orders.map(order => order._id.toString());
  const reviews = await Review.find({
    "createdBy.user_id": userId,
    deleted: false,
    $or: [
      { order_id: { $in: orderIds } },
      { order_id: { $exists: false } }
    ]
  }).select("order_id product_id status").lean();

  const reviewedProducts = new Map(
    reviews
      .filter(review => review.order_id)
      .map(review => [
        `${review.order_id}:${review.product_id}`,
        normalizeReviewStatus(review.status)
      ])
  );
  const legacyReviewedProducts = new Map(
    reviews
      .filter(review => !review.order_id)
      .map(review => [review.product_id, normalizeReviewStatus(review.status)])
  );

  for (const order of orders) {
    for (const product of order.products) {
      const reviewKey = `${order._id.toString()}:${product.product_id}`;
      product.reviewStatus = reviewedProducts.get(reviewKey)
        || legacyReviewedProducts.get(product.product_id)
        || null;
      product.reviewed = Boolean(product.reviewStatus);
    }
  }
};

const getReviewContext = async (orderId, productId, userId) => {
  const order = await Order.findOne({
    _id: orderId,
    user_id: userId,
    deleted: false,
    orderStatus: "Delivered",
    "products.product_id": productId
  }).lean();

  if (!order) return null;

  const orderProduct = order.products.find(
    item => item.product_id === productId
  );
  const product = await Product.findById(productId).lean();

  if (!orderProduct || !product) return null;

  return { order, orderProduct, product };
};

// [GET] /tracking-product
module.exports.index = async (req, res) => {
  await cancelExpiredOrders().catch((err) =>
    console.error("Auto-cancel expired orders error:", err)
  );

  let orderResult = null; // Kết quả tìm kiếm đơn hàng cụ thể
  let myOrders = [];      // Danh sách đơn hàng của người dùng

  const objectSearch = SearchHelper(req.query);

  // --- LOGIC 1: TÌM KIẾM ĐƠN HÀNG (Chỉ cho phép xem đơn hàng của chính mình) ---
  if (req.query.keyword && req.query.keyword.trim() && res.locals.user) {
    const trimmedKeyword = req.query.keyword.trim();
    const escaped = trimmedKeyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const findOrder = {
      deleted: false,
      user_id: res.locals.user.id,
      orderCode: new RegExp(`^${escaped}$`, "i"),
    };

    orderResult = await Order.findOne(findOrder).lean();

    if (orderResult) {
      orderResult = await ordersHelper(orderResult);
    }
  }

  // --- LOGIC 2: LẤY DANH SÁCH ĐƠN HÀNG (Nếu đã đăng nhập) ---
  if (res.locals.user) {
    const userId = res.locals.user.id;
    
    // Thêm .lean()
    myOrders = await Order.find({
      user_id: userId,
      deleted: false
    }).sort({ createdAt: "desc" }).lean();

    for (const order of myOrders) {
      await ordersHelper(order);
    }

    await attachReviewStatus(myOrders, userId);

    if (orderResult && orderResult.user_id === userId) {
      await attachReviewStatus([orderResult], userId);
    }
  }

  // --- TRẢ VỀ VIEW ---
  res.render("client/pages/tracking-product/index", {
    pageTitle: 'Theo dõi đơn hàng',
    objectSearch: objectSearch, 
    order: orderResult,        
    myOrders: myOrders,        
  });
};

// [POST] /tracking-product/cancel/:orderId
module.exports.cancelOrder = async (req, res) => {
  try {
    const order = await Order.findOne({
      _id: req.params.orderId,
      user_id: res.locals.user.id,
      deleted: false,
    });

    if (!order) {
      req.flash("error", "Không tìm thấy đơn hàng!");
      return res.redirect("/tracking-product");
    }

    if (order.orderStatus !== "Pending") {
      req.flash(
        "error",
        "Chỉ có thể hủy đơn hàng khi đang ở trạng thái Chờ xác nhận!"
      );
      return res.redirect("/tracking-product");
    }

    await updateStockHelper("Cancelled", [order.id]);

    const cancelledReason = (req.body?.reason || "Khách hàng tự hủy").trim() || "Khách hàng tự hủy";
    const updateFields = {
      orderStatus: "Cancelled",
      cancelledBy: "Customer",
      cancelledReason,
      ...(order.paymentStatus === "Paid" ? { paymentStatus: "Refund_Pending" } : {}),
    };

    const result = await Order.updateOne(
      { _id: order.id, orderStatus: "Pending", deleted: false },
      updateFields
    );

    if (result.modifiedCount === 0) {
      req.flash("error", "Trạng thái đơn hàng vừa thay đổi. Vui lòng thử lại!");
      return res.redirect("/tracking-product");
    }

    if (order.paymentStatus === "Paid") {
      req.flash(
        "success",
        "Đã hủy đơn hàng thành công! Đơn hàng đã thanh toán đang chờ xử lý hoàn tiền."
      );
    } else {
      req.flash("success", "Đã hủy đơn hàng thành công!");
    }

    return res.redirect("/tracking-product");
  } catch (error) {
    req.flash("error", "Không tìm thấy đơn hàng!");
    return res.redirect("/tracking-product");
  }
};

// [GET] /tracking-product/review/:orderId/:productId
module.exports.review = async (req, res) => {
  try {
    const userId = res.locals.user.id;
    const { orderId, productId } = req.params;
    const context = await getReviewContext(orderId, productId, userId);

    if (!context) {
      req.flash("error", "Bạn chỉ có thể đánh giá sản phẩm thuộc đơn hàng đã giao của mình.");
      return res.redirect("/tracking-product");
    }

    const existingReview = await Review.findOne({
      product_id: productId,
      "createdBy.user_id": userId,
      deleted: false,
      $or: [
        { order_id: orderId },
        { order_id: { $exists: false } }
      ]
    });

    if (existingReview) {
      req.flash("error", "Bạn đã đánh giá sản phẩm này trong đơn hàng.");
      return res.redirect("/tracking-product");
    }

    res.render("client/pages/tracking-product/review", {
      pageTitle: "Đánh giá sản phẩm",
      order: context.order,
      orderProduct: context.orderProduct,
      product: context.product,
    });
  } catch (error) {
    req.flash("error", "Thông tin đơn hàng hoặc sản phẩm không hợp lệ.");
    res.redirect("/tracking-product");
  }
};

// [POST] /tracking-product/review/:orderId/:productId
module.exports.reviewPost = async (req, res) => {
  try {
    const user = res.locals.user;
    const { orderId, productId } = req.params;
    const context = await getReviewContext(orderId, productId, user.id);

    if (!context) {
      req.flash("error", "Bạn chỉ có thể đánh giá sản phẩm thuộc đơn hàng đã giao của mình.");
      return res.redirect("/tracking-product");
    }

    const existingReview = await Review.findOne({
      product_id: productId,
      "createdBy.user_id": user.id,
      deleted: false,
      $or: [
        { order_id: orderId },
        { order_id: { $exists: false } }
      ]
    });

    if (existingReview) {
      req.flash("error", "Bạn đã đánh giá sản phẩm này trong đơn hàng.");
      return res.redirect("/tracking-product");
    }

    const rating = Number.parseInt(req.body.star);
    const content = req.body.content ? req.body.content.trim() : "";

    if (!Number.isInteger(rating) || rating < 1 || rating > 5 || content.length < 10) {
      req.flash("error", "Vui lòng chọn từ 1 đến 5 sao và nhập nội dung ít nhất 10 ký tự.");
      return res.redirect(req.get("Referer") || "/tracking-product");
    }

    const media = Array.isArray(req.body.media) ? req.body.media : [];
    const images = media
      .filter(item => item.resourceType === "image")
      .map(item => item.url);
    const videos = media
      .filter(item => item.resourceType === "video")
      .map(item => item.url);

    await Review.create({
      order_id: orderId,
      product_id: productId,
      rating,
      content,
      images,
      videos,
      status: "approved",
      createdBy: {
        user_id: user.id,
        user_name: user.fullName,
      }
    });

    req.flash("success", "Cảm ơn bạn! Đánh giá của bạn đã được đăng thành công.");
    res.redirect("/tracking-product");
  } catch (error) {
    req.flash("error", "Không thể gửi đánh giá. Vui lòng thử lại.");
    res.redirect(req.get("Referer") || "/tracking-product");
  }
};

// [POST] /tracking-product/reorder/:orderId hoặc /tracking-product/reorder/:orderId/:productId
module.exports.reorder = async (req, res) => {
  try {
    const userId = res.locals.user.id;
    const { orderId, productId } = req.params;

    const order = await Order.findOne({
      _id: orderId,
      user_id: userId,
      deleted: false,
    }).lean();

    if (!order || !Array.isArray(order.products) || order.products.length === 0) {
      req.flash("error", "Không tìm thấy đơn hàng để mua lại!");
      return res.redirect("/tracking-product");
    }

    const targetItems = productId
      ? order.products.filter((item) => String(item.product_id) === String(productId))
      : order.products;

    if (targetItems.length === 0) {
      req.flash("error", "Không tìm thấy sản phẩm trong đơn hàng!");
      return res.redirect("/tracking-product");
    }

    let cartId = req.cookies.cartId;
    let cart = cartId ? await Cart.findById(cartId) : null;
    if (!cart) {
      cart = new Cart({ user_id: userId, products: [] });
      await cart.save();
      cartId = cart.id;
      res.cookie("cartId", cartId, {
        expires: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      });
    }

    const addedIds = [];
    const skippedNames = [];
    const cappedNames = [];

    for (const item of targetItems) {
      const qty = Math.max(1, Number(item.quantity) || 1);
      const product = await Product.findOne({
        _id: item.product_id,
        deleted: false,
        availabilityStatus: "In Stock",
      }).select("title stock");

      const currentStock = product ? Number(product.stock) || 0 : 0;
      if (!product || currentStock <= 0) {
        skippedNames.push(item.title || "Sản phẩm");
        continue;
      }

      const existingItem = cart.products.find(
        (p) => String(p.product_id) === String(item.product_id)
      );
      const existingQty = existingItem ? Number(existingItem.quantity) || 0 : 0;
      const desiredQty = existingQty + qty;
      const finalQty = Math.min(currentStock, desiredQty);

      if (finalQty < desiredQty) {
        cappedNames.push(`${product.title} (còn ${currentStock})`);
      }

      if (existingItem) {
        existingItem.quantity = finalQty;
      } else {
        cart.products.push({
          product_id: String(item.product_id),
          quantity: finalQty,
        });
      }

      addedIds.push(String(item.product_id));
    }

    if (addedIds.length === 0) {
      req.flash(
        "error",
        "Các sản phẩm trong đơn hàng hiện đã hết hàng hoặc ngừng kinh doanh!"
      );
      return res.redirect("/tracking-product");
    }

    await cart.save();

    if (skippedNames.length > 0 || cappedNames.length > 0) {
      const notes = [];
      if (skippedNames.length > 0) {
        notes.push(`hết hàng: ${skippedNames.join(", ")}`);
      }
      if (cappedNames.length > 0) {
        notes.push(`đã điều chỉnh theo tồn kho: ${cappedNames.join(", ")}`);
      }
      req.flash(
        "success",
        `Đã thêm ${addedIds.length} sản phẩm vào giỏ hàng để mua lại (${notes.join("; ")}).`
      );
    } else {
      req.flash(
        "success",
        `Đã thêm ${addedIds.length} sản phẩm vào giỏ hàng để mua lại!`
      );
    }

    return res.redirect(`/cart?selected=${encodeURIComponent(addedIds.join(","))}`);
  } catch (error) {
    console.error("Lỗi mua lại đơn hàng:", error);
    req.flash("error", "Không thể mua lại sản phẩm. Vui lòng thử lại!");
    return res.redirect("/tracking-product");
  }
};

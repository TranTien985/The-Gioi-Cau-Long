const crypto = require("crypto");
const Cart = require("../../models/cart.model");
const Product = require("../../models/product.model");
const Order = require("../../models/orders.model");
const Transaction = require("../../models/transaction.model");

const productsHelper = require("../../helpers/products");
const generateHelper = require("../../helpers/generate");
const vnpayHelper = require("../../helpers/vnpay");
const vietqrConfig = require("../../config/vietqr");
const {
  cancelSingleExpiredOrder,
  restoreOrderProductsStock,
} = require("../../helpers/cancelExpiredOrders");

const activeCheckoutLocks = new Set();

function parseSelectedItemIds(raw) {
  if (!raw) return null;
  const list = Array.isArray(raw) ? raw : String(raw).split(",");
  const cleaned = list.map((id) => String(id).trim()).filter(Boolean);
  return cleaned.length > 0 ? new Set(cleaned) : null;
}

function mergeCartItems(items) {
  const merged = new Map();
  for (const item of items) {
    const id = String(item.product_id);
    const qty = Number(item.quantity) || 0;
    if (!id || !Number.isInteger(qty) || qty <= 0) continue;
    merged.set(id, (merged.get(id) || 0) + qty);
  }
  return Array.from(merged.entries()).map(([product_id, quantity]) => ({
    product_id,
    quantity,
  }));
}

// [GET] /checkout
module.exports.index = async (req, res) => {
  const cartId = req.cookies.cartId;

  const cart = await Cart.findOne({
    _id: cartId,
  });

  if (!cart || cart.products.length === 0) {
    req.flash("error", "Giỏ hàng của bạn đang trống!");
    return res.redirect("/cart");
  }

  const selectedSet = parseSelectedItemIds(req.query.items);
  const selectedProducts = selectedSet
    ? cart.products.filter((item) => selectedSet.has(String(item.product_id)))
    : cart.products;

  if (selectedProducts.length === 0) {
    req.flash("error", "Vui lòng chọn ít nhất 1 sản phẩm để thanh toán!");
    return res.redirect("/cart");
  }

  const checkoutProducts = [];
  for (const item of selectedProducts) {
    const productId = item.product_id;
    const productInfo = await Product.findOne({
      _id: productId,
      deleted: false,
    }).select("title thumbnail slug price discountPercentage stock availabilityStatus");

    if (productInfo) {
      if (productInfo.availabilityStatus !== "In Stock") {
        req.flash(
          "error",
          `Sản phẩm "${productInfo.title}" hiện đã dừng hoạt động, không thể thanh toán!`
        );
        return res.redirect("/cart");
      }

      const currentStock = Number(productInfo.stock) || 0;
      if (currentStock <= 0 || item.quantity > currentStock) {
        req.flash(
          "error",
          `Sản phẩm "${productInfo.title}" chỉ còn ${currentStock} cái trong kho, vui lòng điều chỉnh lại số lượng!`
        );
        return res.redirect("/cart");
      }

      productInfo.priceNew = productsHelper.priceNewProduct(productInfo);
      item.productInfo = productInfo;
      item.totalPrice = parseInt(
        (productInfo.priceNew * item.quantity).toFixed(0)
      );
      checkoutProducts.push(item);
    }
  }

  if (checkoutProducts.length === 0) {
    req.flash("error", "Không tìm thấy sản phẩm hợp lệ để thanh toán!");
    return res.redirect("/cart");
  }

  const checkoutCart = {
    products: checkoutProducts,
    totalPrice: checkoutProducts.reduce(
      (sum, item) => sum + (item.totalPrice || 0),
      0
    ),
  };

  const selectedItemIds = checkoutProducts
    .map((item) => String(item.product_id))
    .join(",");

  res.render("client/pages/checkout/index", {
    pageTitle: "Đặt hàng & Thanh toán",
    cartDetail: checkoutCart,
    selectedItemIds,
  });
};

// [POST] /checkout/order
module.exports.order = async (req, res) => {
  const cartId = req.cookies.cartId;
  const userInfo = req.body;
  const user = res.locals.user;

  // 1. Pre-Condition: Yêu cầu đăng nhập theo Use Case 15.1
  if (!user) {
    req.flash("error", "Vui lòng đăng nhập tài khoản để tiến hành đặt hàng!");
    return res.redirect("/user/login");
  }

  // Khóa theo cartId/userId để chống double-submit trừ tồn kho 2 lần
  const lockKey = String(cartId || user.id);
  if (activeCheckoutLocks.has(lockKey)) {
    req.flash("info", "Đơn hàng của bạn đang được xử lý, vui lòng chờ giây lát!");
    return res.redirect("/tracking-product");
  }
  activeCheckoutLocks.add(lockKey);

  try {
  const cart = await Cart.findOne({ _id: cartId });
  if (!cart || cart.products.length === 0) {
    req.flash("error", "Giỏ hàng của bạn đang trống!");
    return res.redirect("/cart");
  }

  // Lọc và gộp các sản phẩm khách đã chọn để tránh trùng product_id gây trừ x2 tồn kho
  const selectedSet = parseSelectedItemIds(userInfo.selectedItems);
  const filteredCartProducts = selectedSet
    ? cart.products.filter((item) => selectedSet.has(String(item.product_id)))
    : cart.products;
  const itemsToOrder = mergeCartItems(filteredCartProducts);

  if (itemsToOrder.length === 0) {
    req.flash("error", "Vui lòng chọn ít nhất 1 sản phẩm để thanh toán!");
    return res.redirect("/cart");
  }

  // 2. Pre-Condition: Kiểm tra tồn kho của tất cả sản phẩm đã chọn
  for (const item of itemsToOrder) {
    const product = await Product.findOne({
      _id: item.product_id,
      deleted: false,
    });

    if (!product) {
      req.flash(
        "error",
        "Có sản phẩm trong giỏ hàng không tồn tại hoặc đã ngừng kinh doanh!"
      );
      return res.redirect("/cart");
    }

    if (product.availabilityStatus !== "In Stock") {
      req.flash(
        "error",
        `Sản phẩm "${product.title}" hiện đã dừng hoạt động, không thể đặt hàng!`
      );
      return res.redirect("/cart");
    }

    const currentStock = Number(product.stock) || 0;
    if (currentStock < item.quantity) {
      req.flash(
        "error",
        `Sản phẩm "${product.title}" chỉ còn ${currentStock} cái trong kho, không đủ số lượng bạn đặt!`
      );
      return res.redirect("/cart");
    }
  }

  // 3. Thực hiện giữ hàng (Stock Reservation) bằng Atomic Update để tránh Race Condition
  const reservedItems = [];
  let reservationFailed = false;
  let failedProductName = "";

  for (const item of itemsToOrder) {
    const updateResult = await Product.updateOne(
      {
        _id: item.product_id,
        stock: { $gte: item.quantity }, // Chỉ trừ khi kho thực tế vẫn >= số lượng mua
        availabilityStatus: "In Stock", // Chỉ cho phép đặt khi sản phẩm đang hoạt động
        deleted: false,
      },
      {
        $inc: {
          stock: -item.quantity, // Trừ trực tiếp ngay trong MongoDB
        },
      }
    );

    if (updateResult.modifiedCount === 0) {
      reservationFailed = true;
      const p = await Product.findOne({ _id: item.product_id });
      failedProductName = p ? p.title : "Sản phẩm";
      break;
    }

    reservedItems.push({
      product_id: item.product_id,
      quantity: item.quantity,
    });

    // Nếu tồn kho về 0 thì tự động chuyển sang Dừng hoạt động ("Low Stock")
    await Product.updateOne(
      { _id: item.product_id, stock: { $lte: 0 } },
      { $set: { availabilityStatus: "Low Stock" } }
    );
  }

  // Nếu một sản phẩm bị hết hàng trong lúc đặt, hoàn tác (Rollback) lại các sản phẩm đã trừ kho trước đó
  if (reservationFailed) {
    for (const reserved of reservedItems) {
      await Product.updateOne(
        { _id: reserved.product_id },
        {
          $inc: {
            stock: reserved.quantity,
          },
        }
      );
      await Product.updateOne(
        {
          _id: reserved.product_id,
          stock: { $gt: 0 },
          availabilityStatus: { $in: ["Out of Stock", "Low Stock"] },
        },
        { $set: { availabilityStatus: "In Stock" } }
      );
    }
    req.flash(
      "error",
      `Sản phẩm "${failedProductName}" vừa hết hàng hoặc không đủ tồn kho. Vui lòng thử lại!`
    );
    return res.redirect("/cart");
  }

  // 4. Tính toán giá sản phẩm Server-side & Snapshot giá
  const products = [];
  let totalOrderPrice = 0;

  for (const item of itemsToOrder) {
    const productInfo = await Product.findOne({
      _id: item.product_id,
    }).select("price discountPercentage title thumbnail slug");

    if (productInfo) {
      const priceNew = productsHelper.priceNewProduct(productInfo);
      products.push({
        product_id: item.product_id,
        title: productInfo.title,
        thumbnail: productInfo.thumbnail,
        slug: productInfo.slug,
        price: priceNew,
        discountPercentage: productInfo.discountPercentage || 0,
        quantity: item.quantity,
      });

      totalOrderPrice += priceNew * item.quantity;
    }
  }

  // Tính phí vận chuyển (Miễn phí từ 500k)
  let shippingFee = 30000;
  if (totalOrderPrice >= 500000) {
    shippingFee = 0;
  }
  const totalAmount = totalOrderPrice + shippingFee;

  const fullAddress = `${userInfo.address}, ${userInfo.wardName || ""}, ${
    userInfo.provinceName || ""
  }`;
  const countOrders = await Order.countDocuments();

  let paymentMethod = "COD";
  if (userInfo.paymentMethod === "VNPAY") {
    paymentMethod = "VNPAY";
  } else if (userInfo.paymentMethod === "VIETQR") {
    paymentMethod = "VIETQR";
  }

  // 5. Tạo đơn hàng với trạng thái Pending & Unpaid
  const orderData = {
    user_id: user.id,
    orderCode: generateHelper.generateRandomString(8).toUpperCase(),
    shippingAddress: {
      fullName: userInfo.fullName,
      phone: userInfo.phone,
      address: fullAddress,
      note: userInfo.note || "",
    },
    products: products,
    totalPrice: totalOrderPrice,
    shippingFee: shippingFee,
    totalAmount: totalAmount,
    orderStatus: "Pending",
    paymentMethod: paymentMethod,
    paymentStatus: "Unpaid",
    position: countOrders + 1,
  };

  const order = new Order(orderData);
  await order.save();

  // 6. Chỉ xóa các sản phẩm đã đặt khỏi giỏ hàng (giữ lại sản phẩm chưa chọn)
  const orderedProductIds = itemsToOrder.map((item) => item.product_id);
  await Cart.updateOne(
    { _id: cartId },
    {
      $pull: {
        products: { product_id: { $in: orderedProductIds } },
      },
    }
  );

  // 7. Xử lý theo phương thức thanh toán
  if (paymentMethod === "VNPAY") {
    // Nếu chọn VNPAY-QR: bankCode = "VNPAYQR" (VNPAY sẽ nhảy thẳng vào màn hình mã QR)
    // Nếu chọn Thẻ ATM: bankCode = "VNBANK"
    const bankCode = userInfo.vnpayMethod || userInfo.bankCode || "VNPAYQR";

    const { vnpUrl, txnRef } = vnpayHelper.createPaymentUrl(req, {
      order: order,
      bankCode: bankCode,
    });

    const transaction = new Transaction({
      order_id: order._id,
      orderCode: order.orderCode,
      user_id: user.id,
      paymentMethod: "VNPAY",
      amount: order.totalAmount,
      txnRef: txnRef,
      bankCode: bankCode,
      transactionStatus: "Pending",
    });
    await transaction.save();

    // Chuyển hướng người dùng sang cổng VNPAY
    return res.redirect(vnpUrl);
  }

  if (paymentMethod === "VIETQR") {
    // Chuyển hướng sang trang quét mã VietQR ngân hàng trực tiếp
    return res.redirect(`/checkout/vietqr/${order._id}`);
  }

  // Với phương thức COD
  req.flash("success", "Đặt hàng thành công!");
  res.redirect(`/checkout/success/${order.id}`);
  } finally {
    activeCheckoutLocks.delete(lockKey);
  }
};

// [GET] /checkout/vnpay/return
// Cổng VNPAY redirect người dùng về URL này sau khi thực hiện thanh toán
module.exports.vnpayReturn = async (req, res) => {
  try {
    const verifyResult = vnpayHelper.verifyReturnUrl(req.query);

    if (!verifyResult.isVerified) {
      req.flash("error", "Chữ ký số không hợp lệ! Dữ liệu giao dịch có thể đã bị can thiệp.");
      return res.render("client/pages/checkout/payment-result", {
        pageTitle: "Kết quả thanh toán",
        success: false,
        message: "Chữ ký bảo mật không khớp. Giao dịch không được xác nhận.",
      });
    }

    const txnRef = verifyResult.txnRef;
    const responseCode = verifyResult.responseCode;

    // Tìm transaction tương ứng
    const transaction = await Transaction.findOne({ txnRef: txnRef });
    let order = null;

    if (transaction) {
      order = await Order.findOne({ _id: transaction.order_id });
    } else {
      // Fallback tìm theo orderCode trích từ txnRef (dạng ORDERCODE_HHMMSS)
      const orderCode = txnRef.split("_")[0];
      order = await Order.findOne({ orderCode: orderCode });
    }

    if (!order) {
      return res.render("client/pages/checkout/payment-result", {
        pageTitle: "Kết quả thanh toán",
        success: false,
        message: "Không tìm thấy thông tin đơn hàng tương ứng với giao dịch.",
      });
    }

    // Kiểm tra số tiền thanh toán khớp với tổng tiền đơn hàng
    const vnpAmount = parseInt(req.query.vnp_Amount, 10) / 100;
    if (order.totalAmount !== vnpAmount) {
      return res.render("client/pages/checkout/payment-result", {
        pageTitle: "Kết quả thanh toán",
        success: false,
        order: order,
        verifyResult: verifyResult,
        message: "Số tiền thanh toán không hợp lệ hoặc không khớp với đơn hàng.",
      });
    }

    // Phản hồi '00' nghĩa là giao dịch thành công tại VNPAY
    if (responseCode === "00") {
      // Idempotency: nếu đơn hàng đã thanh toán trước đó (IPN hoặc refresh), giữ nguyên paidAt
      if (order.paymentStatus === "Paid") {
        return res.render("client/pages/checkout/payment-result", {
          pageTitle: "Thanh toán thành công",
          success: true,
          order: order,
          verifyResult: verifyResult,
          message: "Thanh toán đơn hàng qua VNPAY thành công!",
        });
      }

      if (transaction) {
        transaction.bankCode = verifyResult.bankCode;
        transaction.transactionNo = verifyResult.transactionNo;
        transaction.cardType = verifyResult.cardType;
        transaction.payDate = verifyResult.payDate;
        transaction.responseCode = responseCode;
        transaction.rawResponse = req.query;
        transaction.transactionStatus = "Success";
        await transaction.save();
      }

      order.paymentStatus = "Paid";
      order.paidAt = new Date();
      order.transactionNo = verifyResult.transactionNo;
      order.bankCode = verifyResult.bankCode;
      await order.save();

      return res.render("client/pages/checkout/payment-result", {
        pageTitle: "Thanh toán thành công",
        success: true,
        order: order,
        verifyResult: verifyResult,
        message: "Thanh toán đơn hàng qua VNPAY thành công!",
      });
    } else {
      // Giao dịch thất bại hoặc bị hủy
      if (transaction && transaction.transactionStatus !== "Success") {
        transaction.bankCode = verifyResult.bankCode;
        transaction.transactionNo = verifyResult.transactionNo;
        transaction.cardType = verifyResult.cardType;
        transaction.payDate = verifyResult.payDate;
        transaction.responseCode = responseCode;
        transaction.rawResponse = req.query;
        transaction.transactionStatus = "Failed";
        await transaction.save();
      }

      if (order.paymentStatus !== "Paid") {
        order.paymentStatus = "Failed";
        await order.save();
      }

      let errorMessage = "Giao dịch không thành công hoặc đã bị hủy.";
      if (responseCode === "24") {
        errorMessage = "Bạn đã hủy giao dịch thanh toán trên cổng VNPAY.";
      } else if (responseCode === "51") {
        errorMessage = "Tài khoản của bạn không đủ số dư để thực hiện giao dịch.";
      } else if (responseCode === "11") {
        errorMessage = "Đã hết thời gian chờ thanh toán. Vui lòng thử lại.";
      }

      return res.render("client/pages/checkout/payment-result", {
        pageTitle: "Thanh toán không thành công",
        success: false,
        order: order,
        verifyResult: verifyResult,
        message: errorMessage,
      });
    }
  } catch (error) {
    console.error("Lỗi xử lý vnpayReturn:", error);
    return res.render("client/pages/checkout/payment-result", {
      pageTitle: "Lỗi thanh toán",
      success: false,
      message: "Có lỗi xảy ra trong quá trình xử lý kết quả thanh toán.",
    });
  }
};

// [GET] /checkout/vnpay/vnpay_ipn
// Webhook server-to-server do máy chủ VNPAY tự động gọi ngầm để đảm bảo dữ liệu
module.exports.vnpayIpn = async (req, res) => {
  try {
    const verifyResult = vnpayHelper.verifyReturnUrl(req.query);

    if (!verifyResult.isVerified) {
      return res.status(200).json({ RspCode: "97", Message: "Checksum failed" });
    }

    const txnRef = verifyResult.txnRef;
    const responseCode = verifyResult.responseCode;
    const transaction = await Transaction.findOne({ txnRef: txnRef });

    if (!transaction) {
      return res.status(200).json({ RspCode: "01", Message: "Order not found" });
    }

    const order = await Order.findOne({ _id: transaction.order_id });
    if (!order) {
      return res.status(200).json({ RspCode: "01", Message: "Order not found" });
    }

    // Kiểm tra số tiền
    const vnpAmount = parseInt(req.query.vnp_Amount, 10) / 100;
    if (order.totalAmount !== vnpAmount) {
      return res.status(200).json({ RspCode: "04", Message: "Invalid amount" });
    }

    // Idempotency: Kiểm tra trạng thái đơn đã xác nhận trước đó chưa
    if (order.paymentStatus === "Paid") {
      return res.status(200).json({
        RspCode: "02",
        Message: "Order already confirmed",
      });
    }

    if (responseCode === "00") {
      order.paymentStatus = "Paid";
      order.paidAt = new Date();
      order.transactionNo = verifyResult.transactionNo;
      order.bankCode = verifyResult.bankCode;
      await order.save();

      transaction.transactionStatus = "Success";
      transaction.responseCode = responseCode;
      transaction.rawResponse = req.query;
      await transaction.save();
    } else {
      if (order.paymentStatus !== "Paid") {
        order.paymentStatus = "Failed";
        await order.save();
      }

      transaction.transactionStatus = "Failed";
      transaction.responseCode = responseCode;
      transaction.rawResponse = req.query;
      await transaction.save();
    }

    return res.status(200).json({ RspCode: "00", Message: "Confirm Success" });
  } catch (error) {
    console.error("Lỗi IPN VNPAY:", error);
    return res.status(200).json({ RspCode: "99", Message: "Unknown error" });
  }
};

/**
 * Tải đơn hàng và xác thực quyền sở hữu để chống IDOR
 */
async function loadAuthorizedOrder(
  req,
  res,
  orderId,
  notFoundRedirect = "/",
  notFoundMessage = "Không tìm thấy thông tin đơn hàng!"
) {
  const user = res.locals.user;
  if (!user) {
    req.flash("error", "Vui lòng đăng nhập tài khoản để truy cập đơn hàng!");
    res.redirect("/user/login");
    return null;
  }

  const order = await Order.findOne({
    _id: orderId,
    deleted: false,
  });

  if (!order) {
    req.flash("error", notFoundMessage);
    res.redirect(notFoundRedirect);
    return null;
  }

  if (order.user_id !== user.id) {
    req.flash("error", "Bạn không có quyền truy cập đơn hàng này!");
    res.redirect("/tracking-product");
    return null;
  }

  return order;
}

// [GET] /checkout/vnpay/pay/:orderId
// Cho phép người dùng thử thanh toán lại khi lần trước bị thất bại hoặc hủy
module.exports.retryPayment = async (req, res) => {
  try {
    const order = await loadAuthorizedOrder(
      req,
      res,
      req.params.orderId,
      "/tracking-product",
      "Đơn hàng không tồn tại!"
    );
    if (!order) return;

    const expiredResult = await cancelSingleExpiredOrder(order._id);
    if (expiredResult.cancelled) {
      req.flash("error", "Đơn hàng đã quá thời gian thanh toán và đã tự động hủy!");
      return res.redirect("/tracking-product");
    }

    if (order.orderStatus === "Cancelled") {
      req.flash("error", "Đơn hàng này đã bị hủy, không thể thanh toán!");
      return res.redirect("/tracking-product");
    }

    if (order.paymentStatus === "Paid") {
      req.flash("info", "Đơn hàng này đã được thanh toán thành công trước đó!");
      return res.redirect(`/checkout/success/${order._id}`);
    }

    // Tạo link VNPAY mới
    const { vnpUrl, txnRef } = vnpayHelper.createPaymentUrl(req, {
      order: order,
    });

    const transaction = new Transaction({
      order_id: order._id,
      orderCode: order.orderCode,
      user_id: res.locals.user.id,
      paymentMethod: "VNPAY",
      amount: order.totalAmount,
      txnRef: txnRef,
      transactionStatus: "Pending",
    });
    await transaction.save();

    res.redirect(vnpUrl);
  } catch (error) {
    console.error("Lỗi retryPayment:", error);
    req.flash("error", "Có lỗi xảy ra khi tạo giao dịch thanh toán!");
    res.redirect("/tracking-product");
  }
};

// [GET] /checkout/success/:orderId
module.exports.success = async (req, res) => {
  try {
    const order = await loadAuthorizedOrder(req, res, req.params.orderId, "/");
    if (!order) return;

    for (const product of order.products) {
      let productInfo = null;
      if (!product.title) {
        productInfo = await Product.findOne({
          _id: product.product_id,
        }).select("title thumbnail slug");
      }

      product.productInfo = product.title
        ? {
            title: product.title,
            thumbnail: product.thumbnail || "",
            slug: product.slug || "",
          }
        : productInfo;
      product.priceNew = product.price;
      product.totalPrice = parseInt(
        (product.priceNew * product.quantity).toFixed(0)
      );
    }

    res.render("client/pages/checkout/success", {
      pageTitle: "Đặt hàng thành công",
      order: order,
    });
  } catch (error) {
    console.error("Lỗi trang checkout success:", error);
    req.flash("error", "Không tìm thấy thông tin đơn hàng!");
    res.redirect("/");
  }
};

// [GET] /checkout/vietqr/:orderId
// Hiển thị mã VietQR chuyển khoản ngân hàng trực tiếp
module.exports.vietqr = async (req, res) => {
  try {
    const order = await loadAuthorizedOrder(req, res, req.params.orderId, "/");
    if (!order) return;

    if (order.paymentMethod !== "VIETQR") {
      return res.redirect(`/checkout/success/${order._id}`);
    }

    if (order.paymentStatus === "Paid") {
      req.flash("success", "Đơn hàng đã được thanh toán thành công!");
      return res.redirect(`/checkout/success/${order._id}`);
    }

    const expiredResult = await cancelSingleExpiredOrder(order._id);
    if (expiredResult.cancelled) {
      req.flash("error", "Đơn hàng đã quá thời gian thanh toán và đã tự động hủy!");
      return res.redirect("/tracking-product");
    }

    if (order.orderStatus === "Cancelled") {
      req.flash("error", "Đơn hàng này đã bị hủy, không thể thanh toán!");
      return res.redirect("/tracking-product");
    }

    const qrUrl = `https://img.vietqr.io/image/${vietqrConfig.bankId}-${vietqrConfig.accountNo}-${vietqrConfig.template}.png?amount=${order.totalAmount}&addInfo=${order.orderCode}&accountName=${encodeURIComponent(vietqrConfig.accountName)}`;

    // Tính thời điểm hết hạn theo thời gian tạo đơn (F5 không bị reset bộ đếm)
    const createdAt = order.createdAt ? new Date(order.createdAt) : new Date();
    const expiresAt = new Date(
      createdAt.getTime() + vietqrConfig.expireMinutes * 60 * 1000
    );

    res.render("client/pages/checkout/vietqr", {
      pageTitle: "Quét mã VietQR chuyển khoản",
      order: order,
      qrUrl: qrUrl,
      vietqrInfo: vietqrConfig,
      expiresAt: expiresAt.toISOString(),
    });
  } catch (error) {
    console.error("Lỗi trang VietQR:", error);
    req.flash("error", "Có lỗi xảy ra khi tạo mã QR thanh toán!");
    res.redirect("/");
  }
};

// [GET] /checkout/vietqr/status/:orderId
// Trình duyệt của khách gọi định kỳ (polling) để biết đơn đã nhận được tiền chưa
module.exports.vietqrStatus = async (req, res) => {
  try {
    const user = res.locals.user;
    if (!user) {
      return res.status(401).json({ code: 401, message: "Unauthorized" });
    }

    const ownedOrder = await Order.findOne({
      _id: req.params.orderId,
      deleted: false,
      user_id: user.id,
    }).select("paymentStatus orderStatus paidAt");

    if (!ownedOrder) {
      return res.status(404).json({ code: 404, message: "Order not found" });
    }

    await cancelSingleExpiredOrder(ownedOrder._id);

    const order = await Order.findOne({
      _id: ownedOrder._id,
      deleted: false,
      user_id: user.id,
    }).select("paymentStatus orderStatus paidAt");

    if (!order) {
      return res.status(404).json({ code: 404, message: "Order not found" });
    }

    return res.json({
      code: 200,
      paymentStatus: order.paymentStatus,
      orderStatus: order.orderStatus,
      paid: order.paymentStatus === "Paid",
      expired: order.paymentStatus === "Expired",
    });
  } catch (error) {
    return res.status(400).json({ code: 400, message: "Invalid order" });
  }
};

// [POST] /checkout/vietqr/cancel/:orderId
// Khách chủ động hủy thanh toán trên trang VietQR -> Hủy đơn (không xóa DB), hoàn tồn kho và khôi phục sản phẩm vào giỏ hàng
module.exports.cancelVietqrAndReturnCart = async (req, res) => {
  try {
    const order = await loadAuthorizedOrder(
      req,
      res,
      req.params.orderId,
      "/cart",
      "Đơn hàng không tồn tại!"
    );
    if (!order) return;

    if (order.paymentStatus === "Paid") {
      req.flash("info", "Đơn hàng này đã được thanh toán thành công, không thể hủy!");
      return res.redirect(`/checkout/success/${order._id}`);
    }

    // Hủy nguyên tử để tránh hoàn kho 2 lần hoặc xung đột với webhook ngân hàng
    const cancelledOrder = await Order.findOneAndUpdate(
      {
        _id: order._id,
        orderStatus: "Pending",
        paymentStatus: { $in: ["Unpaid", "Failed"] },
      },
      {
        $set: {
          orderStatus: "Cancelled",
          cancelledBy: "Customer",
          cancelledReason: "Khách chủ động hủy thanh toán để quay lại giỏ hàng",
        },
      },
      { new: true }
    );

    if (!cancelledOrder) {
      req.flash("info", "Đơn hàng đã được cập nhật trạng thái trước đó.");
      return res.redirect("/tracking-product");
    }

    // 1. Hoàn lại tồn kho nguyên tử
    await restoreOrderProductsStock(cancelledOrder.products);

    // 2. Khôi phục các sản phẩm của đơn hàng trở lại giỏ hàng
    const cartId = req.cookies.cartId;
    let cart = cartId ? await Cart.findById(cartId) : null;
    if (!cart && res.locals.user) {
      cart = await Cart.findOne({ user_id: res.locals.user.id });
    }

    if (cart && Array.isArray(cancelledOrder.products)) {
      for (const item of cancelledOrder.products) {
        const qty = Number(item.quantity) || 0;
        if (!item.product_id || qty <= 0) continue;

        const product = await Product.findOne({
          _id: item.product_id,
          deleted: false,
          status: "active",
        }).select("stock");
        if (!product || product.stock <= 0) continue;

        const existingItem = cart.products.find(
          (p) => p.product_id === item.product_id
        );
        if (existingItem) {
          existingItem.quantity = Math.min(
            product.stock,
            existingItem.quantity + qty
          );
        } else {
          cart.products.push({
            product_id: item.product_id,
            quantity: Math.min(product.stock, qty),
          });
        }
      }
      await cart.save();
    }

    req.flash(
      "success",
      "Đã hủy thanh toán đơn hàng và khôi phục sản phẩm vào giỏ hàng."
    );
    return res.redirect("/cart");
  } catch (error) {
    console.error("Lỗi hủy thanh toán VietQR:", error);
    req.flash("error", "Có lỗi xảy ra khi hủy thanh toán!");
    return res.redirect("/tracking-product");
  }
};

/**
 * Tìm đơn hàng VietQR khớp với nội dung chuyển khoản.
 * Ngân hàng thường chèn thêm tiền tố/hậu tố (VD: "MBVCB.123456.WH667AM3.CT tu ...")
 * hoặc xóa khoảng trắng, nên ta so khớp theo nhiều cách.
 */
async function findVietqrOrderByContent(content) {
  const upper = String(content || "").toUpperCase();
  if (!upper) return null;

  // Cách 1: tách theo ký tự không phải chữ/số và tìm đúng orderCode
  const tokens = [...new Set(upper.split(/[^A-Z0-9]+/).filter((t) => t.length >= 6))];
  if (tokens.length > 0) {
    const order = await Order.findOne({
      orderCode: { $in: tokens },
      paymentMethod: "VIETQR",
      deleted: false,
    });
    if (order) return order;
  }

  // Cách 2: nội dung bị dính liền (VD: "WH667AM3CHUYENTIEN") -> quét các đơn VietQR chưa thanh toán gần đây
  const normalized = upper.replace(/[^A-Z0-9]/g, "");
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const candidates = await Order.find({
    paymentMethod: "VIETQR",
    paymentStatus: { $in: ["Unpaid", "Failed", "Expired"] },
    deleted: false,
    createdAt: { $gte: since },
  }).select("orderCode");

  const matched = candidates.find(
    (o) => o.orderCode && normalized.includes(o.orderCode.toUpperCase())
  );
  return matched ? Order.findById(matched._id) : null;
}

// [POST] /webhook/sepay
// Webhook server-to-server từ SePay: được gọi mỗi khi tài khoản ngân hàng có biến động số dư
module.exports.sepayWebhook = async (req, res) => {
  try {
    // 1. Xác thực API Key (bắt buộc cấu hình, tránh kẻ xấu gọi giả mạo để "tự thanh toán")
    const expectedKey = vietqrConfig.webhookApiKey;
    if (!expectedKey) {
      console.error("[SePay] Chưa cấu hình SEPAY_WEBHOOK_API_KEY trong .env");
      return res.status(503).json({ success: false, message: "Webhook not configured" });
    }

    const authHeader = String(req.get("Authorization") || "");
    const providedKey = authHeader.replace(/^Apikey\s+/i, "").trim();
    const a = Buffer.from(providedKey);
    const b = Buffer.from(expectedKey);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const data = req.body || {};

    // 2. Chỉ xử lý giao dịch tiền VÀO
    if (data.transferType !== "in") {
      return res.status(200).json({ success: true, message: "Ignored (not incoming)" });
    }

    const sepayId = data.id != null ? String(data.id) : "";
    const amount = Number(data.transferAmount) || 0;
    if (!sepayId || amount <= 0) {
      return res.status(200).json({ success: true, message: "Ignored (invalid payload)" });
    }

    // 3. Idempotency: SePay có thể gửi lại cùng 1 giao dịch nhiều lần
    const txnRef = `SEPAY_${sepayId}`;
    const existed = await Transaction.findOne({ txnRef });
    if (existed) {
      return res.status(200).json({ success: true, message: "Already processed" });
    }

    // 4. Tìm đơn hàng theo nội dung chuyển khoản
    const order = await findVietqrOrderByContent(`${data.content || ""} ${data.code || ""}`);
    if (!order) {
      console.warn(`[SePay] Không khớp đơn hàng nào. id=${sepayId} content="${data.content}"`);
      return res.status(200).json({ success: true, message: "No matching order" });
    }

    let transactionStatus = "Failed";
    let note = "";

    if (order.paymentStatus === "Paid") {
      note = "Đơn đã thanh toán trước đó (chuyển trùng)";
    } else if (amount < order.totalAmount) {
      note = `Chuyển thiếu tiền: nhận ${amount}, cần ${order.totalAmount}`;
    } else if (order.orderStatus === "Cancelled") {
      // Khách vẫn chuyển tiền cho đơn đã hủy -> cần hoàn tiền
      transactionStatus = "Success";
      note = "Đơn đã hủy nhưng khách vẫn chuyển tiền -> chờ hoàn tiền";
      await Order.updateOne(
        { _id: order._id, paymentStatus: { $nin: ["Paid", "Refund_Pending", "Refunded"] } },
        {
          paymentStatus: "Refund_Pending",
          paidAt: new Date(),
          transactionNo: data.referenceCode || sepayId,
          bankCode: data.gateway || "",
        }
      );
    } else {
      // Đủ tiền -> xác nhận đã thanh toán (atomic, tránh xử lý 2 lần)
      const result = await Order.updateOne(
        { _id: order._id, paymentStatus: { $nin: ["Paid", "Refund_Pending", "Refunded"] } },
        {
          paymentStatus: "Paid",
          paidAt: new Date(),
          transactionNo: data.referenceCode || sepayId,
          bankCode: data.gateway || "",
        }
      );
      transactionStatus = result.modifiedCount > 0 ? "Success" : "Failed";
      note = amount > order.totalAmount ? `Chuyển dư ${amount - order.totalAmount}đ` : "";
    }

    await Transaction.create({
      order_id: order._id,
      orderCode: order.orderCode,
      user_id: order.user_id,
      paymentMethod: "VIETQR",
      amount: amount,
      txnRef: txnRef,
      bankCode: data.gateway || "",
      transactionNo: data.referenceCode || "",
      orderInfo: data.content || "",
      payDate: data.transactionDate || "",
      responseCode: note,
      transactionStatus: transactionStatus,
      rawResponse: data,
    });

    if (note) console.warn(`[SePay] Đơn ${order.orderCode}: ${note}`);

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error("[SePay] Lỗi xử lý webhook:", error);
    // Trả 500 để SePay tự động gửi lại
    return res.status(500).json({ success: false, message: "Internal error" });
  }
};

// Cache danh sách xã/phường trong bộ nhớ (24 giờ) để tránh gọi API ngoài liên tục
let communesCache = null;
let communesCacheTime = 0;
const COMMUNES_CACHE_TTL = 24 * 60 * 60 * 1000;

// [GET] /checkout/communes
module.exports.communes = async (req, res) => {
  try {
    if (communesCache && Date.now() - communesCacheTime < COMMUNES_CACHE_TTL) {
      return res.json(communesCache);
    }

    const response = await fetch(
      "https://production.cas.so/address-kit/2025-07-01/communes"
    );
    if (!response.ok) {
      return res
        .status(502)
        .json({ message: "Không thể tải danh sách tỉnh/xã từ API." });
    }

    const data = await response.json();
    communesCache = data;
    communesCacheTime = Date.now();
    return res.json(data);
  } catch (error) {
    console.error("Lỗi khi proxy API địa chỉ:", error);
    return res
      .status(500)
      .json({ message: "Lỗi máy chủ khi tải danh sách tỉnh/xã." });
  }
};

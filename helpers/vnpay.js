const crypto = require("crypto");
const qs = require("qs");
const moment = require("moment");
const vnpayConfig = require("../config/vnpay");

// Sắp xếp object theo thứ tự bảng chữ cái theo chuẩn của VNPAY
function sortObject(obj) {
  const sorted = {};
  const str = [];
  let key;

  for (key in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      str.push(encodeURIComponent(key));
    }
  }
  str.sort();

  for (key = 0; key < str.length; key++) {
    sorted[str[key]] = encodeURIComponent(obj[str[key]]).replace(/%20/g, "+");
  }
  return sorted;
}

/**
 * Tạo URL thanh toán VNPAY (Phiên bản VNPAY 2.1.0)
 * @param {Object} req - Express request object
 * @param {Object} order - Thông tin đơn hàng
 * @param {String} [bankCode] - Mã ngân hàng nếu người dùng chọn trước
 * @returns {Object} { vnpUrl, txnRef }
 */
module.exports.createPaymentUrl = (req, { order, bankCode }) => {
  process.env.TZ = "Asia/Ho_Chi_Minh";

  const date = new Date();
  const createDate = moment(date).format("YYYYMMDDHHmmss");

  const ipAddr =
    req.headers["x-forwarded-for"] ||
    req.connection?.remoteAddress ||
    req.socket?.remoteAddress ||
    req.connection?.socket?.remoteAddress ||
    "127.0.0.1";

  const tmnCode = vnpayConfig.vnp_TmnCode;
  const secretKey = vnpayConfig.vnp_HashSecret;
  let vnpUrl = vnpayConfig.vnp_Url;
  const returnUrl = vnpayConfig.vnp_ReturnUrl;

  // Mã tham chiếu giao dịch: kết hợp orderCode và timestamp để đảm bảo duy nhất nếu user thanh toán lại
  const txnRef = `${order.orderCode}_${moment(date).format("HHmmss")}`;

  let vnp_Params = {};
  vnp_Params["vnp_Version"] = "2.1.0";
  vnp_Params["vnp_Command"] = "pay";
  vnp_Params["vnp_TmnCode"] = tmnCode;
  vnp_Params["vnp_Locale"] = "vn";
  vnp_Params["vnp_CurrCode"] = "VND";
  vnp_Params["vnp_TxnRef"] = txnRef;
  vnp_Params["vnp_OrderInfo"] = `Thanh toan don hang ${order.orderCode}`;
  vnp_Params["vnp_OrderType"] = "other";
  // VNPAY quy định số tiền nhân 100 (đơn vị: đồng)
  vnp_Params["vnp_Amount"] = order.totalAmount * 100;
  vnp_Params["vnp_ReturnUrl"] = returnUrl;
  vnp_Params["vnp_IpAddr"] = ipAddr;
  vnp_Params["vnp_CreateDate"] = createDate;

  // Thời gian hết hạn thanh toán (15 phút)
  const expireDate = moment(date).add(15, "minutes").format("YYYYMMDDHHmmss");
  vnp_Params["vnp_ExpireDate"] = expireDate;

  if (bankCode) {
    vnp_Params["vnp_BankCode"] = bankCode;
  }

  // Sắp xếp params
  vnp_Params = sortObject(vnp_Params);

  // Tạo chữ ký bảo mật HMAC-SHA512
  const signData = qs.stringify(vnp_Params, { encode: false });
  const hmac = crypto.createHmac("sha512", secretKey);
  const signed = hmac.update(Buffer.from(signData, "utf-8")).digest("hex");

  vnp_Params["vnp_SecureHash"] = signed;
  vnpUrl += "?" + qs.stringify(vnp_Params, { encode: false });

  return { vnpUrl, txnRef };
};

/**
 * Xác thực chữ ký dữ liệu trả về từ VNPAY (Return URL hoặc IPN Webhook)
 * @param {Object} query - req.query từ VNPAY
 * @returns {Object}
 */
module.exports.verifyReturnUrl = (query) => {
  const vnp_Params = { ...query };
  const secureHash = vnp_Params["vnp_SecureHash"];

  delete vnp_Params["vnp_SecureHash"];
  delete vnp_Params["vnp_SecureHashType"];

  const sortedParams = sortObject(vnp_Params);
  const secretKey = vnpayConfig.vnp_HashSecret;
  const signData = qs.stringify(sortedParams, { encode: false });
  const hmac = crypto.createHmac("sha512", secretKey);
  const signed = hmac.update(Buffer.from(signData, "utf-8")).digest("hex");

  const isVerified = secureHash === signed;

  return {
    isVerified,
    vnp_Params,
    responseCode: vnp_Params["vnp_ResponseCode"],
    txnRef: vnp_Params["vnp_TxnRef"],
    amount: parseInt(vnp_Params["vnp_Amount"] || 0) / 100,
    bankCode: vnp_Params["vnp_BankCode"],
    transactionNo: vnp_Params["vnp_TransactionNo"],
    cardType: vnp_Params["vnp_CardType"],
    payDate: vnp_Params["vnp_PayDate"],
    orderInfo: vnp_Params["vnp_OrderInfo"],
  };
};

module.exports.sortObject = sortObject;

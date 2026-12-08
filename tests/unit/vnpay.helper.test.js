const crypto = require("crypto");
const qs = require("qs");
const vnpayConfig = require("../../config/vnpay");
const {
  sortObject,
  createPaymentUrl,
  verifyReturnUrl,
} = require("../../helpers/vnpay");

describe("vnpay helper", () => {
  describe("sortObject", () => {
    test("sortObject_UnsortedKeysWithSpaces_SortsAlphabeticallyAndEncodesSpacesAsPlus", () => {
      // Arrange
      const input = {
        vnp_OrderInfo: "Thanh toan don hang",
        vnp_Amount: "100000",
        vnp_Command: "pay",
      };

      // Act
      const result = sortObject(input);

      // Assert
      expect(Object.keys(result)).toEqual([
        "vnp_Amount",
        "vnp_Command",
        "vnp_OrderInfo",
      ]);
      expect(result.vnp_OrderInfo).toBe("Thanh+toan+don+hang");
      expect(result.vnp_Amount).toBe("100000");
      expect(result.vnp_Command).toBe("pay");
    });
  });

  describe("createPaymentUrl", () => {
    const mockReq = {
      headers: { "x-forwarded-for": "127.0.0.1" },
    };

    test("createPaymentUrl_WithBankCode_IncludesBankCodeAmountAndSecureHash", () => {
      // Arrange
      const order = { orderCode: "ORD001", totalAmount: 250000 };
      const bankCode = "NCB";

      // Act
      const { vnpUrl, txnRef } = createPaymentUrl(mockReq, { order, bankCode });
      const parsedUrl = new URL(vnpUrl);
      const params = parsedUrl.searchParams;

      // Assert
      expect(txnRef).toMatch(/^ORD001_\d{6}$/);
      expect(params.get("vnp_SecureHash")).toBeTruthy();
      expect(params.get("vnp_Amount")).toBe(String(order.totalAmount * 100));
      expect(params.get("vnp_BankCode")).toBe("NCB");
      expect(params.get("vnp_TxnRef")).toBe(txnRef);
    });

    test("createPaymentUrl_WithoutBankCode_OmitsBankCodeParam", () => {
      // Arrange
      const order = { orderCode: "ORD002", totalAmount: 150000 };

      // Act
      const { vnpUrl, txnRef } = createPaymentUrl(mockReq, { order });
      const parsedUrl = new URL(vnpUrl);
      const params = parsedUrl.searchParams;

      // Assert
      expect(txnRef).toMatch(/^ORD002_\d{6}$/);
      expect(params.get("vnp_SecureHash")).toBeTruthy();
      expect(params.get("vnp_Amount")).toBe("15000000");
      expect(params.has("vnp_BankCode")).toBe(false);
    });
  });

  describe("verifyReturnUrl", () => {
    const mockReq = {
      headers: { "x-forwarded-for": "127.0.0.1" },
    };

    function buildSignedReturnQuery(order, extraParams = {}) {
      const { vnpUrl } = createPaymentUrl(mockReq, { order });
      const parsedParams = Object.fromEntries(new URL(vnpUrl).searchParams.entries());
      delete parsedParams.vnp_SecureHash;

      const merged = { ...parsedParams, ...extraParams };
      const sorted = sortObject(merged);
      const signData = qs.stringify(sorted, { encode: false });
      const signed = crypto
        .createHmac("sha512", vnpayConfig.vnp_HashSecret)
        .update(Buffer.from(signData, "utf-8"))
        .digest("hex");

      return { ...merged, vnp_SecureHash: signed };
    }

    test("verifyReturnUrl_ValidSignedQueryFromCreatePaymentUrl_ReturnsIsVerifiedTrue", () => {
      // Arrange
      const order = { orderCode: "ORD100", totalAmount: 500000 };
      const query = buildSignedReturnQuery(order, { vnp_ResponseCode: "00" });

      // Act
      const result = verifyReturnUrl(query);

      // Assert
      expect(result.isVerified).toBe(true);
      expect(result.responseCode).toBe("00");
      expect(result.amount).toBe(500000);
    });

    test("verifyReturnUrl_DirectCreatePaymentUrlParams_ReturnsIsVerifiedTrue", () => {
      // Arrange
      const order = { orderCode: "ORD101", totalAmount: 300000 };
      const { vnpUrl } = createPaymentUrl(mockReq, { order });
      const query = Object.fromEntries(new URL(vnpUrl).searchParams.entries());

      // Act
      const result = verifyReturnUrl(query);

      // Assert
      expect(result.isVerified).toBe(true);
      expect(result.amount).toBe(300000);
    });

    test("verifyReturnUrl_TamperedAmount_ReturnsIsVerifiedFalse", () => {
      // Arrange
      const order = { orderCode: "ORD102", totalAmount: 400000 };
      const query = buildSignedReturnQuery(order, { vnp_ResponseCode: "00" });
      query.vnp_Amount = "100";

      // Act
      const result = verifyReturnUrl(query);

      // Assert
      expect(result.isVerified).toBe(false);
    });

    test("verifyReturnUrl_MissingSecureHash_ReturnsIsVerifiedFalse", () => {
      // Arrange
      const order = { orderCode: "ORD103", totalAmount: 400000 };
      const query = buildSignedReturnQuery(order, { vnp_ResponseCode: "00" });
      delete query.vnp_SecureHash;

      // Act
      const result = verifyReturnUrl(query);

      // Assert
      expect(result.isVerified).toBe(false);
    });
  });
});

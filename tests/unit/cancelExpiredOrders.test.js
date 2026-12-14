jest.mock("../../models/orders.model", () => ({
  find: jest.fn(),
  findOneAndUpdate: jest.fn(),
}));

jest.mock("../../models/product.model", () => ({
  updateOne: jest.fn(),
}));

const Order = require("../../models/orders.model");
const Product = require("../../models/product.model");
const {
  buildExpiredOrderFilter,
  restoreOrderProductsStock,
  cancelSingleExpiredOrder,
  cancelExpiredOrders,
} = require("../../helpers/cancelExpiredOrders");

describe("cancelExpiredOrders helper", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("buildExpiredOrderFilter chỉ nhắm đơn VIETQR/VNPAY đang Pending + Unpaid/Failed và quá hạn", () => {
    const now = new Date("2026-12-09T10:30:00.000Z");
    const filter = buildExpiredOrderFilter({ expireMinutes: 15, now });

    expect(filter.deleted).toBe(false);
    expect(filter.orderStatus).toBe("Pending");
    expect(filter.paymentMethod).toEqual({ $in: ["VIETQR", "VNPAY"] });
    expect(filter.paymentStatus).toEqual({ $in: ["Unpaid", "Failed"] });
    expect(filter.createdAt.$lte.toISOString()).toBe("2026-12-09T10:15:00.000Z");
  });

  test("cancelSingleExpiredOrder hủy đơn quá hạn và hoàn tồn kho nguyên tử", async () => {
    const mockCancelledOrder = {
      _id: "order-1",
      products: [
        { product_id: "prod-1", quantity: 2 },
        { product_id: "prod-2", quantity: 1 },
      ],
    };

    Order.findOneAndUpdate.mockResolvedValue(mockCancelledOrder);
    Product.updateOne.mockResolvedValue({ modifiedCount: 1 });

    const result = await cancelSingleExpiredOrder("order-1", {
      expireMinutes: 15,
      now: new Date("2026-12-09T10:30:00.000Z"),
    });

    expect(result).toEqual({ cancelled: true, order: mockCancelledOrder });
    expect(Order.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: "order-1",
        orderStatus: "Pending",
        paymentMethod: { $in: ["VIETQR", "VNPAY"] },
        paymentStatus: { $in: ["Unpaid", "Failed"] },
      }),
      {
        $set: {
          orderStatus: "Cancelled",
          paymentStatus: "Expired",
          cancelledBy: "System",
          cancelledReason: "Quá hạn thanh toán (15 phút)",
        },
      },
      { new: true }
    );
    // 2 lần updateOne cho mỗi sản phẩm ($inc stock + khôi phục In Stock)
    expect(Product.updateOne).toHaveBeenCalledTimes(4);
    expect(Product.updateOne).toHaveBeenCalledWith(
      { _id: "prod-1" },
      { $inc: { stock: 2 } }
    );
    expect(Product.updateOne).toHaveBeenCalledWith(
      {
        _id: "prod-1",
        stock: { $gt: 0 },
        availabilityStatus: { $in: ["Out of Stock", "Low Stock"] },
      },
      { $set: { availabilityStatus: "In Stock" } }
    );
    expect(Product.updateOne).toHaveBeenCalledWith(
      { _id: "prod-2" },
      { $inc: { stock: 1 } }
    );
  });

  test("cancelSingleExpiredOrder không hoàn kho nếu đơn đã Paid / COD / chưa quá hạn (race-safe)", async () => {
    Order.findOneAndUpdate.mockResolvedValue(null);

    const result = await cancelSingleExpiredOrder("order-paid");

    expect(result).toEqual({ cancelled: false, order: null });
    expect(Product.updateOne).not.toHaveBeenCalled();
  });

  test("cancelExpiredOrders quét tất cả đơn quá hạn và chỉ đếm những đơn thực sự đổi trạng thái", async () => {
    Order.find.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue([{ _id: "ord-a" }, { _id: "ord-b" }]),
      }),
    });

    // ord-a hủy thành công, ord-b giả lập vừa bị webhook thanh toán xong nên findOneAndUpdate trả null
    Order.findOneAndUpdate
      .mockResolvedValueOnce({
        _id: "ord-a",
        products: [{ product_id: "p1", quantity: 3 }],
      })
      .mockResolvedValueOnce(null);

    Product.updateOne.mockResolvedValue({ modifiedCount: 1 });

    const summary = await cancelExpiredOrders({ expireMinutes: 15 });

    expect(summary).toEqual({
      cancelledCount: 1,
      cancelledOrderIds: ["ord-a"],
    });
    expect(Product.updateOne).toHaveBeenCalledTimes(2);
    expect(Product.updateOne).toHaveBeenCalledWith(
      { _id: "p1" },
      { $inc: { stock: 3 } }
    );
  });

  test("restoreOrderProductsStock bỏ qua item không hợp lệ (quantity <= 0 hoặc thiếu product_id)", async () => {
    await restoreOrderProductsStock([
      { product_id: "", quantity: 2 },
      { product_id: "p2", quantity: 0 },
      { product_id: "p3", quantity: -1 },
    ]);

    expect(Product.updateOne).not.toHaveBeenCalled();
  });
});

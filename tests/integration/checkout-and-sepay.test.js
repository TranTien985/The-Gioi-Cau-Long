const request = require("supertest");
const { setupInMemoryDb, clearInMemoryDb, teardownInMemoryDb } = require("./setup");

const Product = require("../../models/product.model");
const User = require("../../models/user.model");
const Cart = require("../../models/cart.model");
const Order = require("../../models/orders.model");
const Transaction = require("../../models/transaction.model");
const cache = require("../../helpers/cache");

let app;

beforeAll(async () => {
  await setupInMemoryDb();
  app = require("../../index");
}, 60000);

afterEach(async () => {
  cache.invalidate();
  await clearInMemoryDb();
});

afterAll(async () => {
  await teardownInMemoryDb();
});

describe("API Integration: Checkout, Anti-IDOR, SePay Webhook & Cancel Order", () => {
  async function seedProductAndUsers() {
    const product = await Product.create({
      title: "Vot Cau Long Yonex Test",
      price: 200000,
      discountPercentage: 10, // priceNew = 180000
      stock: 10,
      quantity_sold: 0,
      availabilityStatus: "In Stock",
      thumbnail: "https://example.com/vot.jpg",
      deleted: false,
    });

    const userA = await User.create({
      fullName: "User A",
      email: "usera@example.com",
      password: "hashedpassword",
      tokenUser: "token_user_a",
      status: "active",
      deleted: false,
    });

    const userB = await User.create({
      fullName: "User B",
      email: "userb@example.com",
      password: "hashedpassword",
      tokenUser: "token_user_b",
      status: "active",
      deleted: false,
    });

    const cart = await Cart.create({
      user_id: userA.id,
      products: [{ product_id: product.id, quantity: 2 }],
    });

    return { product, userA, userB, cart };
  }

  test("POST /checkout/order (COD) creates snapshot, reserves stock, and blocks IDOR", async () => {
    const { product, userA, userB, cart } = await seedProductAndUsers();

    const orderRes = await request(app)
      .post("/checkout/order")
      .set("Cookie", [`tokenUser=${userA.tokenUser}`, `cartId=${cart.id}`])
      .type("form")
      .send({
        fullName: "Nguyen Van A",
        phone: "0987654321",
        province: "01",
        provinceName: "Ha Noi",
        ward: "001",
        wardName: "Ba Dinh",
        address: "123 Duong Lang",
        paymentMethod: "COD",
      });

    expect(orderRes.status).toBe(302);
    expect(orderRes.headers.location).toMatch(/^\/checkout\/success\//);

    const orderId = orderRes.headers.location.split("/").pop();
    const savedOrder = await Order.findById(orderId).lean();
    const updatedProduct = await Product.findById(product.id).lean();

    expect(savedOrder.totalPrice).toBe(360000);
    expect(savedOrder.shippingFee).toBe(30000);
    expect(savedOrder.totalAmount).toBe(390000);
    expect(savedOrder.products[0].title).toBe(product.title);
    expect(updatedProduct.stock).toBe(8);
    expect(updatedProduct.quantity_sold).toBe(0);

    // Anti-IDOR: User B cannot view User A's success page
    const idorRes = await request(app)
      .get(`/checkout/success/${orderId}`)
      .set("Cookie", [`tokenUser=${userB.tokenUser}`]);

    expect(idorRes.status).toBe(302);
    expect(idorRes.headers.location).toBe("/tracking-product");
  });

  test("POST /webhook/sepay verifies API key, marks VIETQR order Paid idempotently", async () => {
    const { userA } = await seedProductAndUsers();
    const order = await Order.create({
      user_id: userA.id,
      orderCode: "TESTQR88",
      products: [],
      totalPrice: 114000,
      shippingFee: 30000,
      totalAmount: 144000,
      paymentMethod: "VIETQR",
      paymentStatus: "Unpaid",
      orderStatus: "Pending",
    });

    // Unauthorized without API key
    const unauthRes = await request(app).post("/webhook/sepay").send({
      id: 9001,
      transferType: "in",
      transferAmount: 144000,
      content: "TESTQR88",
    });
    expect(unauthRes.status).toBe(401);

    // Valid webhook
    const okRes = await request(app)
      .post("/webhook/sepay")
      .set("Authorization", "Apikey test_sepay_secret_key_123")
      .send({
        id: 9001,
        gateway: "BIDV",
        transferType: "in",
        transferAmount: 144000,
        content: "MBVCB.123.TESTQR88.CT",
        referenceCode: "FT999",
      });

    expect(okRes.status).toBe(200);
    expect(okRes.body.success).toBe(true);

    // Duplicate webhook -> idempotent
    const dupRes = await request(app)
      .post("/webhook/sepay")
      .set("Authorization", "Apikey test_sepay_secret_key_123")
      .send({
        id: 9001,
        gateway: "BIDV",
        transferType: "in",
        transferAmount: 144000,
        content: "TESTQR88",
      });

    expect(dupRes.status).toBe(200);
    const updatedOrder = await Order.findById(order.id).lean();
    const txnCount = await Transaction.countDocuments({ orderCode: "TESTQR88" });
    expect(updatedOrder.paymentStatus).toBe("Paid");
    expect(txnCount).toBe(1);
  });

  test("POST /tracking-product/cancel/:orderId cancels Pending Paid order, sets Refund_Pending and restores stock", async () => {
    const { product, userA } = await seedProductAndUsers();
    await Product.updateOne({ _id: product.id }, { stock: 8 });

    const order = await Order.create({
      user_id: userA.id,
      orderCode: "CANCEL99",
      products: [{ product_id: product.id, title: product.title, price: 180000, quantity: 2 }],
      totalPrice: 360000,
      shippingFee: 30000,
      totalAmount: 390000,
      paymentMethod: "VIETQR",
      paymentStatus: "Paid",
      orderStatus: "Pending",
    });

    const cancelRes = await request(app)
      .post(`/tracking-product/cancel/${order.id}`)
      .set("Cookie", [`tokenUser=${userA.tokenUser}`])
      .type("form")
      .send({ reason: "Khach doi y" });

    expect(cancelRes.status).toBe(302);
    expect(cancelRes.headers.location).toBe("/tracking-product");

    const updatedOrder = await Order.findById(order.id).lean();
    const restoredProduct = await Product.findById(product.id).lean();

    expect(updatedOrder.orderStatus).toBe("Cancelled");
    expect(updatedOrder.cancelledBy).toBe("Customer");
    expect(updatedOrder.paymentStatus).toBe("Refund_Pending");
    expect(restoredProduct.stock).toBe(10);
  });
});

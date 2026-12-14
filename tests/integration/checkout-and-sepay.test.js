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

  test("POST /checkout/order with selectedItems only orders selected product and keeps unselected items in cart", async () => {
    const { product: product1, userA, cart } = await seedProductAndUsers();
    const product2 = await Product.create({
      title: "Giay Cau Long Test 2",
      price: 300000,
      discountPercentage: 0,
      stock: 5,
      quantity_sold: 0,
      availabilityStatus: "In Stock",
      thumbnail: "https://example.com/giay.jpg",
      deleted: false,
    });

    await Cart.updateOne(
      { _id: cart.id },
      {
        products: [
          { product_id: product1.id, quantity: 2 },
          { product_id: product2.id, quantity: 1 },
        ],
      }
    );

    const res = await request(app)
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
        selectedItems: product1.id,
      });

    expect(res.status).toBe(302);
    expect(res.headers.location).toMatch(/^\/checkout\/success\//);

    const orderId = res.headers.location.split("/").pop();
    const savedOrder = await Order.findById(orderId).lean();
    const cartAfter = await Cart.findById(cart.id).lean();
    const p1After = await Product.findById(product1.id).lean();
    const p2After = await Product.findById(product2.id).lean();

    expect(savedOrder.products).toHaveLength(1);
    expect(savedOrder.products[0].product_id).toBe(product1.id);
    expect(p1After.stock).toBe(8);
    expect(p2After.stock).toBe(5);
    expect(cartAfter.products).toHaveLength(1);
    expect(cartAfter.products[0].product_id).toBe(product2.id);
  });

  test("POST /checkout/order blocks inactive (Low Stock) products and auto-stops product when stock reaches 0", async () => {
    const { userA, cart } = await seedProductAndUsers();
    const stoppedProduct = await Product.create({
      title: "San Pham Dung Hoat Dong",
      price: 150000,
      discountPercentage: 0,
      stock: 5,
      availabilityStatus: "Low Stock",
      deleted: false,
    });
    const lastUnitProduct = await Product.create({
      title: "San Pham Con 1 Cai",
      price: 250000,
      discountPercentage: 0,
      stock: 1,
      availabilityStatus: "In Stock",
      deleted: false,
    });

    // 1. Chặn thanh toán sản phẩm đang dừng hoạt động
    await Cart.updateOne(
      { _id: cart.id },
      { products: [{ product_id: stoppedProduct.id, quantity: 1 }] }
    );

    const blockedRes = await request(app)
      .post("/checkout/order")
      .set("Cookie", [`tokenUser=${userA.tokenUser}`, `cartId=${cart.id}`])
      .type("form")
      .send({
        fullName: "Nguyen Van A",
        phone: "0987654321",
        province: "01",
        ward: "001",
        address: "123 Duong Lang",
        paymentMethod: "COD",
      });

    expect(blockedRes.status).toBe(302);
    expect(blockedRes.headers.location).toBe("/cart");
    expect(await Order.countDocuments({ user_id: userA.id })).toBe(0);

    // 2. Đặt hết cái cuối cùng (stock 1 -> 0) tự chuyển availabilityStatus = "Low Stock"
    await Cart.updateOne(
      { _id: cart.id },
      { products: [{ product_id: lastUnitProduct.id, quantity: 1 }] }
    );

    const okRes = await request(app)
      .post("/checkout/order")
      .set("Cookie", [`tokenUser=${userA.tokenUser}`, `cartId=${cart.id}`])
      .type("form")
      .send({
        fullName: "Nguyen Van A",
        phone: "0987654321",
        province: "01",
        ward: "001",
        address: "123 Duong Lang",
        paymentMethod: "COD",
      });

    expect(okRes.status).toBe(302);
    expect(okRes.headers.location).toMatch(/^\/checkout\/success\//);

    const updatedLastUnit = await Product.findById(lastUnitProduct.id).lean();
    expect(updatedLastUnit.stock).toBe(0);
    expect(updatedLastUnit.availabilityStatus).toBe("Low Stock");
  });

  test("GET /tracking-product?keyword=orderCode blocks guest & other users (anti-IDOR) and allows owner", async () => {
    const { product, userA, userB } = await seedProductAndUsers();
    await Order.create({
      user_id: userA.id,
      orderCode: "SECRET77",
      shippingAddress: {
        fullName: "Chu Don Bi Mat",
        phone: "0987654321",
        address: "So 1 Duong Bi Mat",
      },
      products: [{ product_id: product.id, title: product.title, price: 180000, quantity: 1 }],
      totalPrice: 180000,
      shippingFee: 30000,
      totalAmount: 210000,
      paymentMethod: "COD",
      paymentStatus: "Unpaid",
      orderStatus: "Pending",
    });

    // Khách vãng lai không thấy thông tin đơn
    const guestRes = await request(app).get("/tracking-product?keyword=SECRET77");
    expect(guestRes.status).toBe(200);
    expect(guestRes.text).not.toContain("Chu Don Bi Mat");

    // User B không thấy đơn của User A
    const userBRes = await request(app)
      .get("/tracking-product?keyword=SECRET77")
      .set("Cookie", [`tokenUser=${userB.tokenUser}`]);
    expect(userBRes.status).toBe(200);
    expect(userBRes.text).not.toContain("Chu Don Bi Mat");

    // User A (chủ đơn) xem được bình thường
    const userARes = await request(app)
      .get("/tracking-product?keyword=SECRET77")
      .set("Cookie", [`tokenUser=${userA.tokenUser}`]);
    expect(userARes.status).toBe(200);
    expect(userARes.text).toContain("Chu Don Bi Mat");
  });

  test("POST /tracking-product/reorder/:orderId adds available items capped by stock and redirects with ?selected=", async () => {
    const { product, userA, cart } = await seedProductAndUsers();
    await Product.updateOne({ _id: product.id }, { stock: 1 });
    await Cart.updateOne({ _id: cart.id }, { products: [] });

    const order = await Order.create({
      user_id: userA.id,
      orderCode: "REORD88",
      products: [{ product_id: product.id, title: product.title, price: 180000, quantity: 3 }],
      totalPrice: 540000,
      shippingFee: 0,
      totalAmount: 540000,
      paymentMethod: "COD",
      paymentStatus: "Paid",
      orderStatus: "Delivered",
    });

    const reorderRes = await request(app)
      .post(`/tracking-product/reorder/${order.id}`)
      .set("Cookie", [`tokenUser=${userA.tokenUser}`, `cartId=${cart.id}`]);

    expect(reorderRes.status).toBe(302);
    expect(reorderRes.headers.location).toBe(`/cart?selected=${product.id}`);

    const updatedCart = await Cart.findById(cart.id).lean();
    expect(updatedCart.products).toHaveLength(1);
    expect(updatedCart.products[0].product_id).toBe(product.id);
    expect(updatedCart.products[0].quantity).toBe(1); // Giới hạn theo tồn kho còn lại
  });

  test("POST /user/login merges guest cart items into existing user cart capped by stock and deletes guest cart", async () => {
    const md5 = require("md5");
    const product1 = await Product.create({
      title: "Vot Merge 1",
      price: 200000,
      discountPercentage: 0,
      stock: 4,
      availabilityStatus: "In Stock",
      deleted: false,
    });
    const product2 = await Product.create({
      title: "Giay Merge 2",
      price: 300000,
      discountPercentage: 0,
      stock: 5,
      availabilityStatus: "In Stock",
      deleted: false,
    });

    const user = await User.create({
      fullName: "Merge User",
      email: "merge@example.com",
      password: md5("Password123!"),
      tokenUser: "token_merge_user",
      status: "active",
      deleted: false,
    });

    const userCart = await Cart.create({
      user_id: user.id,
      products: [{ product_id: product1.id, quantity: 3 }],
    });
    const guestCart = await Cart.create({
      products: [
        { product_id: product1.id, quantity: 2 }, // 3 + 2 = 5 -> giới hạn còn stock = 4
        { product_id: product2.id, quantity: 1 }, // SP mới thêm vào giỏ tài khoản
      ],
    });

    const loginRes = await request(app)
      .post("/user/login")
      .set("Cookie", [`cartId=${guestCart.id}`])
      .type("form")
      .send({
        email: "merge@example.com",
        password: "Password123!",
      });

    expect(loginRes.status).toBe(302);
    expect(loginRes.headers.location).toBe("/");

    const mergedUserCart = await Cart.findById(userCart.id).lean();
    const deletedGuestCart = await Cart.findById(guestCart.id).lean();

    expect(deletedGuestCart).toBeNull();
    expect(mergedUserCart.products).toHaveLength(2);
    const p1Item = mergedUserCart.products.find((p) => p.product_id === product1.id);
    const p2Item = mergedUserCart.products.find((p) => p.product_id === product2.id);
    expect(p1Item.quantity).toBe(4);
    expect(p2Item.quantity).toBe(1);
  });
});

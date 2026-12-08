const request = require("supertest");
const { setupInMemoryDb, clearInMemoryDb, teardownInMemoryDb } = require("./setup");

const Role = require("../../models/roles.model");
const Account = require("../../models/account.model");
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

describe("API Integration: Health, RBAC & Rate Limiting", () => {
  test("GET /health returns 200 OK with status ok", async () => {
    const res = await request(app).get("/health");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  test("GET /admin/orders without token redirects to /admin/auth/login (302)", async () => {
    const res = await request(app).get("/admin/orders");

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe("/admin/auth/login");
  });

  test("GET /admin/orders as Mod without orders_view redirects to /admin/dashboard", async () => {
    const modRole = await Role.create({
      title: "Mod",
      permissions: ["news_view"],
    });
    await Account.create({
      fullName: "Mod User",
      email: "mod@example.com",
      password: "hashedpassword",
      token: "mod_token_123",
      role_id: modRole.id,
      status: "active",
      deleted: false,
    });

    const res = await request(app)
      .get("/admin/orders")
      .set("Cookie", ["token=mod_token_123"]);

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe("/admin/dashboard");
  });

  test("GET /admin/orders as Admin with orders_view returns 200 OK", async () => {
    const adminRole = await Role.create({
      title: "Admin",
      permissions: ["orders_view", "orders_edit"],
    });
    await Account.create({
      fullName: "Admin User",
      email: "admin@example.com",
      password: "hashedpassword",
      token: "admin_token_123",
      role_id: adminRole.id,
      status: "active",
      deleted: false,
    });

    const res = await request(app)
      .get("/admin/orders")
      .set("Cookie", ["token=admin_token_123"]);

    expect(res.status).toBe(200);
    expect(res.text).toContain("Danh sách đơn hàng");
  });

  test("POST /user/login triggers 429 Too Many Requests after exceeding rate limit", async () => {
    let lastRes;
    for (let i = 0; i < 6; i++) {
      lastRes = await request(app)
        .post("/user/login")
        .set("Accept", "application/json")
        .type("form")
        .send({ email: "nobody@example.com", password: "wrongpassword" });
    }

    expect(lastRes.status).toBe(429);
    expect(lastRes.body.code).toBe(429);
  });
});

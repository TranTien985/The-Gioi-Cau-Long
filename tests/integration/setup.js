const path = require("path");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");

let mongoServer = null;
let usingFallbackTestDb = false;

async function setupInMemoryDb() {
  process.env.NODE_ENV = "test";
  process.env.SEPAY_WEBHOOK_API_KEY = "test_sepay_secret_key_123";
  process.env.AUTH_RATE_LIMIT_MAX = "5";

  if (process.env.TEST_MONGO_URL) {
    await mongoose.connect(process.env.TEST_MONGO_URL);
    return;
  }

  try {
    mongoServer = await MongoMemoryServer.create();
    const uri = mongoServer.getUri();
    await mongoose.connect(uri);
  } catch (err) {
    // Fallback an toàn khi máy Windows thiếu VC++ Redistributable cho MongoMemoryServer:
    // dùng 1 database tách biệt hoàn toàn (product_management_integration_test) và xóa sạch sau khi test.
    require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });
    if (!process.env.MONGO_URL) throw err;
    usingFallbackTestDb = true;
    await mongoose.connect(process.env.MONGO_URL, {
      dbName: "product_management_integration_test",
    });
  }
}

async function clearInMemoryDb() {
  if (mongoose.connection.readyState !== 1) return;
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    await collections[key].deleteMany({});
  }
}

async function teardownInMemoryDb() {
  if (mongoose.connection.readyState === 1) {
    if (usingFallbackTestDb) {
      await mongoose.connection.dropDatabase();
    }
    await mongoose.disconnect();
  }
  if (mongoServer) {
    await mongoServer.stop();
  }
}

module.exports = {
  setupInMemoryDb,
  clearInMemoryDb,
  teardownInMemoryDb,
};

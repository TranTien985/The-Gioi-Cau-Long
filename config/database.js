const mongoose = require("mongoose");
const dns = require("node:dns");

module.exports.connect = async () => {
  if (!process.env.MONGODB_URI) {
    console.warn("MONGODB_URI chưa được cấu hình; server sẽ chạy không có database.");
    return false;
  }

  try {
    // Trên một số mạng Windows, DNS của Node.js không phân giải
    // được bản ghi SRV của Atlas dù DNS hệ thống vẫn hoạt động.
    if (process.env.MONGODB_URI.startsWith("mongodb+srv://")) {
      const dnsServers = (
        process.env.MONGODB_DNS_SERVERS || "1.1.1.1,8.8.8.8"
      )
        .split(",")
        .map((server) => server.trim())
        .filter(Boolean);

      if (dnsServers.length > 0) dns.setServers(dnsServers);
    }

    await mongoose.connect(process.env.MONGODB_URI, {
      serverSelectionTimeoutMS: 5000,
    });

    console.log("MongoDB connected successfully!");
    console.log("Database:", mongoose.connection.name);
    console.log("Host:", mongoose.connection.host);
  } catch (error) {
    console.error("MongoDB Connect Error:");
    console.error(error.message);
    console.warn("Server vẫn khởi động, nhưng các trang dùng database sẽ chưa hoạt động.");
    return false;
  }
};

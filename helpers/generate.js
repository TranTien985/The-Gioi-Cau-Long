const crypto = require("crypto");

module.exports.generateRandomString = (length) => {
  const size = Math.ceil(length / 2);
  return crypto.randomBytes(size).toString("hex").slice(0, length);
};

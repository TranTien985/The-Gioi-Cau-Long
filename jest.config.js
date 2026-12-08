module.exports = {
  testEnvironment: "node",
  testMatch: ["**/tests/**/*.test.js"],
  clearMocks: true,
  collectCoverageFrom: [
    "helpers/**/*.js",
    "validates/**/*.js",
    "middlewares/**/*.js",
    "!helpers/storageMulter.js",
  ],
  coverageDirectory: "coverage",
};

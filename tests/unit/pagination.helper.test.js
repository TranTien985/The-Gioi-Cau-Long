const paginationHelper = require("../../helpers/pagination");

describe("pagination helper", () => {
  test("paginationHelper_PageOmitted_DefaultsToPageOneAndComputesTotalPages", () => {
    // Arrange
    const objectPagination = { currentPage: 1, limitItems: 4 };
    const query = {};
    const countProducts = 10;

    // Act
    const result = paginationHelper(objectPagination, query, countProducts);

    // Assert
    expect(result.currentPage).toBe(1);
    expect(result.skip).toBe(0);
    expect(result.totalPages).toBe(3);
  });

  test("paginationHelper_ValidPageTwo_SetsSkipEqualToLimitItems", () => {
    // Arrange
    const objectPagination = { currentPage: 1, limitItems: 4 };
    const query = { page: "2" };
    const countProducts = 10;

    // Act
    const result = paginationHelper(objectPagination, query, countProducts);

    // Assert
    expect(result.currentPage).toBe(2);
    expect(result.skip).toBe(4);
    expect(result.totalPages).toBe(3);
  });

  test("paginationHelper_SearchProvided_ResetsCurrentPageToOneAndSkipToZero", () => {
    // Arrange
    const objectPagination = { currentPage: 1, limitItems: 4 };
    const query = { page: "3", search: "laptop" };
    const countProducts = 20;

    // Act
    const result = paginationHelper(objectPagination, query, countProducts);

    // Assert
    expect(result.currentPage).toBe(1);
    expect(result.skip).toBe(0);
    expect(result.totalPages).toBe(5);
  });

  test("paginationHelper_PageExceedsTotalPages_ClampsToPageOneAndSkipZero", () => {
    // Arrange
    const objectPagination = { currentPage: 1, limitItems: 4 };
    const query = { page: "10" };
    const countProducts = 10;

    // Act
    const result = paginationHelper(objectPagination, query, countProducts);

    // Assert
    expect(result.totalPages).toBe(3);
    expect(result.currentPage).toBe(1);
    expect(result.skip).toBe(0);
  });
});

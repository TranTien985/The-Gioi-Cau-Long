jest.mock("../../models/product-category.model", () => ({}));
jest.mock("../../helpers/product-category", () => ({}));

const {
  priceNewProduct,
  priceNewProducts,
} = require("../../helpers/products");

describe("products helper", () => {
  describe("priceNewProduct", () => {
    test("priceNewProduct_ValidDiscount_ReturnsDiscountedPrice", () => {
      // Arrange
      const product = { price: 200000, discountPercentage: 10 };

      // Act
      const result = priceNewProduct(product);

      // Assert
      expect(result).toBe(180000);
    });

    test("priceNewProduct_ZeroDiscount_ReturnsOriginalPrice", () => {
      // Arrange
      const product = { price: 200000, discountPercentage: 0 };

      // Act
      const result = priceNewProduct(product);

      // Assert
      expect(result).toBe(200000);
    });

    test("priceNewProduct_MissingDiscountPercentage_ReturnsOriginalPrice", () => {
      // Arrange
      const product = { price: 200000 };

      // Act
      const result = priceNewProduct(product);

      // Assert
      expect(result).toBe(200000);
    });

    test("priceNewProduct_HundredPercentDiscount_ReturnsZero", () => {
      // Arrange
      const product = { price: 200000, discountPercentage: 100 };

      // Act
      const result = priceNewProduct(product);

      // Assert
      expect(result).toBe(0);
    });

    test("priceNewProduct_FractionalDiscountResult_TruncatesToInteger", () => {
      // Arrange
      const product = { price: 999, discountPercentage: 15 }; // 999 * 0.85 = 849.15

      // Act
      const result = priceNewProduct(product);

      // Assert
      expect(result).toBe(849);
    });
  });

  describe("priceNewProducts", () => {
    test("priceNewProducts_ValidProductArray_ComputesPriceNewForEachItem", () => {
      // Arrange
      const products = [
        { title: "Item A", price: 100000, discountPercentage: 20 },
        { title: "Item B", price: 50000 },
      ];

      // Act
      const result = priceNewProducts(products);

      // Assert
      expect(result).toHaveLength(2);
      expect(result[0].priceNew).toBe(80000);
      expect(result[1].priceNew).toBe(50000);
    });

    test("priceNewProducts_MalformedItemWithoutPrice_SetsPriceNewToZero", () => {
      // Arrange
      const products = [
        { title: "Valid Item", price: 100000, discountPercentage: 10 },
        { title: "Malformed Item" },
      ];

      // Act
      const result = priceNewProducts(products);

      // Assert
      expect(result).toHaveLength(2);
      expect(result[0].priceNew).toBe(90000);
      expect(result[1].priceNew).toBe(0);
    });
  });
});

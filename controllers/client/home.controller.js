const Product = require("../../models/product.model");
const News = require("../../models/news.model");

const productsHelper = require("../../helpers/products");
const categoryMiddleware = require("../../middlewares/clients/category.middlewares");

const PRODUCT_CARD_FIELDS =
  "title slug thumbnail price discountPercentage rating quantity_sold position featured";

// [GET] /
module.exports.index = async (req, res) => {
  const find = {
    deleted: false,
    availabilityStatus: "In Stock",
  };

  // Lấy danh mục từ cache RAM thay vì query & đệ quy nhiều vòng xuống MongoDB
  const { productCategories } = await categoryMiddleware.loadLayoutCategories();

  const getCategoryFamilyIds = (slug) => {
    const root = productCategories.find((c) => c.slug === slug);
    if (!root) return null;
    const subIds = categoryMiddleware.getDescendantCategoryIds(productCategories, root.id);
    return [root.id, ...subIds];
  };

  const racketIds = getCategoryFamilyIds("vot-cau-long");
  const accessoryIds = getCategoryFamilyIds("phu-kien-cau-long");
  const shoeIds = getCategoryFamilyIds("giay-cau-long");

  // Chạy SONG SONG toàn bộ 7 truy vấn trong 1 lượt mạng duy nhất
  const [
    productsFeatured,
    productsNew,
    bestSellingProducts,
    racketProducts,
    accessoryProducts,
    shoeProducts,
    newsFeatured,
  ] = await Promise.all([
    Product.find({ ...find, featured: "1" })
      .select(PRODUCT_CARD_FIELDS)
      .limit(10)
      .lean(),
    Product.find(find)
      .select(PRODUCT_CARD_FIELDS)
      .sort({ position: "desc" })
      .limit(8)
      .lean(),
    Product.find(find)
      .select(PRODUCT_CARD_FIELDS)
      .sort({ quantity_sold: "desc" })
      .limit(8)
      .lean(),
    racketIds
      ? Product.find({ ...find, product_category_id: { $in: racketIds } })
          .select(PRODUCT_CARD_FIELDS)
          .limit(8)
          .lean()
      : Promise.resolve([]),
    accessoryIds
      ? Product.find({ ...find, product_category_id: { $in: accessoryIds } })
          .select(PRODUCT_CARD_FIELDS)
          .limit(8)
          .lean()
      : Promise.resolve([]),
    shoeIds
      ? Product.find({ ...find, product_category_id: { $in: shoeIds } })
          .select(PRODUCT_CARD_FIELDS)
          .limit(8)
          .lean()
      : Promise.resolve([]),
    News.find({ featured: "1", deleted: false, availabilityStatus: "In Stock" })
      .select("title slug thumbnail description createAt createdAt prioritize")
      .limit(6)
      .lean(),
  ]);

  res.render("client/pages/home/index", {
    pageTitle: "Trang chủ",
    productsFeatured: productsHelper.priceNewProducts(productsFeatured),
    productsNew: productsHelper.priceNewProducts(productsNew),
    newBestSellingProducts: productsHelper.priceNewProducts(bestSellingProducts),
    newRacketProducts: productsHelper.priceNewProducts(racketProducts),
    newAccessoryProducts: productsHelper.priceNewProducts(accessoryProducts),
    newShoeProducts: productsHelper.priceNewProducts(shoeProducts),
    newsFeatured: newsFeatured,
  });
};

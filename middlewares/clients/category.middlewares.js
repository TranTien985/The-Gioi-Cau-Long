const ProductCategory = require("../../models/product-category.model");
const NewsCategory = require("../../models/news-category.model");
const createTreeHelper = require("../../helpers/createTree");
const cache = require("../../helpers/cache");

const CATEGORY_TTL_MS = 2 * 60 * 1000; // 2 phút

function normalizeDocs(docs) {
  return docs.map((doc) => ({
    ...doc,
    id: String(doc._id),
    parent_id: doc.parent_id || "",
  }));
}

async function loadLayoutCategories() {
  return cache.remember("layout:categories", CATEGORY_TTL_MS, async () => {
    const find = { deleted: false };
    const [rawProductCategories, rawNewsCategories] = await Promise.all([
      ProductCategory.find(find).lean(),
      NewsCategory.find(find).lean(),
    ]);

    const productCategories = normalizeDocs(rawProductCategories);
    const newsCategories = normalizeDocs(rawNewsCategories);

    // Clone objects before tree mutation so flat list stays clean
    const layoutProductCategory = createTreeHelper.tree(
      productCategories.map((item) => ({ ...item }))
    );
    const layoutNewsCategory = createTreeHelper.tree(
      newsCategories.map((item) => ({ ...item }))
    );

    const categoriesFilter = productCategories.filter(
      (item) => item.parent_id === "" || item.parent_id === null
    );
    const categoriesBrandFilter = productCategories.filter(
      (item) => item.parent_id !== "" && item.parent_id !== null
    );

    return {
      productCategories,
      layoutProductCategory,
      layoutNewsCategory,
      categoriesFilter,
      categoriesBrandFilter,
    };
  });
}

// Helper lấy toàn bộ ID danh mục con trong RAM (0 query DB)
function getDescendantCategoryIds(productCategories, rootId) {
  const ids = [];
  const childrenMap = new Map();

  for (const cat of productCategories) {
    if (cat.availabilityStatus && cat.availabilityStatus !== "In Stock") continue;
    const p = cat.parent_id || "";
    if (!childrenMap.has(p)) childrenMap.set(p, []);
    childrenMap.get(p).push(cat.id);
  }

  const stack = [String(rootId)];
  while (stack.length > 0) {
    const current = stack.pop();
    const kids = childrenMap.get(current) || [];
    for (const kidId of kids) {
      ids.push(kidId);
      stack.push(kidId);
    }
  }
  return ids;
}

module.exports.loadLayoutCategories = loadLayoutCategories;
module.exports.getDescendantCategoryIds = getDescendantCategoryIds;

module.exports.category = async (req, res, next) => {
  try {
    const data = await loadLayoutCategories();
    res.locals.layoutProductCategory = data.layoutProductCategory;
    res.locals.layoutNewsCategory = data.layoutNewsCategory;
    res.locals.categoriesFilter = data.categoriesFilter;
    res.locals.categoriesBrandFilter = data.categoriesBrandFilter;
    next();
  } catch (err) {
    next(err);
  }
};

module.exports.productCategoryFilter = async (req, res, next) => {
  try {
    if (!res.locals.categoriesFilter) {
      const data = await loadLayoutCategories();
      res.locals.categoriesFilter = data.categoriesFilter;
      res.locals.categoriesBrandFilter = data.categoriesBrandFilter;
    }
    next();
  } catch (err) {
    next(err);
  }
};

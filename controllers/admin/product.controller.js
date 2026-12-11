const Product = require("../../models/product.model");
const ProductCategory = require("../../models/product-category.model");
const Account = require("../../models/account.model");
const Order = require("../../models/orders.model");

const systemConfig = require("../../config/system");
const filterStatusHelper = require("../../helpers/filterStatus");
const SearchHelper = require("../../helpers/search");
const paginationHelper = require("../../helpers/pagination");
const createTreeHelper = require("../../helpers/createTree");
const productsHelper = require("../../helpers/products");
const categoryMiddleware = require("../../middlewares/clients/category.middlewares");

// [GET] /admin/products
module.exports.index = async (req, res) => {
  const filterStatus = filterStatusHelper.filterStatus(req.query);
  const categoryId = req.query.category_id;

  let find = {
    deleted: false,
  };

  if (req.query.availabilityStatus) {
    if (req.query.availabilityStatus === "featured") {
      find.featured = "1";
    } else if (["In Stock", "Low Stock"].includes(req.query.availabilityStatus)) {
      find.availabilityStatus = req.query.availabilityStatus;
    }
  }

  const objectSearch = SearchHelper(req.query);
  if (objectSearch.regex) {
    find.title = objectSearch.regex;
  }

  // Lấy danh mục từ cache RAM thay vì query DB đệ quy
  const { productCategories, layoutProductCategory } =
    await categoryMiddleware.loadLayoutCategories();

  if (categoryId) {
    const listSubCategoryId = categoryMiddleware.getDescendantCategoryIds(
      productCategories,
      categoryId
    );
    listSubCategoryId.push(categoryId);
    find.product_category_id = { $in: listSubCategoryId };
  }

  const countProducts = await Product.countDocuments(find);
  let objectPagination = paginationHelper(
    { currentPage: 1, limitItems: 6 },
    req.query,
    countProducts
  );

  let sort = {};
  if (req.query.sortKey && req.query.sortValue) {
    sort[req.query.sortKey] = req.query.sortValue;
  } else {
    sort.position = "desc";
  }

  const products = await Product.find(find)
    .select("title thumbnail price position availabilityStatus featured createdBy updatedBy")
    .sort(sort)
    .limit(objectPagination.limitItems)
    .skip(objectPagination.skip)
    .lean();

  // Gộp 1 câu query Account.find ($in) thay cho 12 câu query N+1
  const accountIdSet = new Set();
  for (const product of products) {
    product.id = String(product._id);
    product.createdBy = product.createdBy || {};
    product.updatedBy = product.updatedBy || [];
    if (product.createdBy.account_id) accountIdSet.add(product.createdBy.account_id);
    const lastUpdated = product.updatedBy[product.updatedBy.length - 1];
    if (lastUpdated?.account_id) accountIdSet.add(lastUpdated.account_id);
  }

  if (accountIdSet.size > 0) {
    const accounts = await Account.find({ _id: { $in: [...accountIdSet] } })
      .select("fullName")
      .lean();
    const accountMap = new Map(accounts.map((a) => [String(a._id), a.fullName]));

    for (const product of products) {
      if (product.createdBy.account_id) {
        product.accountFullName = accountMap.get(String(product.createdBy.account_id)) || "";
      }
      const lastUpdated = product.updatedBy[product.updatedBy.length - 1];
      if (lastUpdated?.account_id) {
        lastUpdated.accountFullName = accountMap.get(String(lastUpdated.account_id)) || "";
      }
    }
  }

  let listCategoryOptions = [];
  const flattenCategories = (arr, level = 0) => {
    arr.forEach((item) => {
      const prefix = Array(level + 1).join("-- ");
      listCategoryOptions.push({
        id: item.id,
        title: prefix + item.title,
      });
      if (item.children && item.children.length > 0) {
        flattenCategories(item.children, level + 1);
      }
    });
  };
  flattenCategories(layoutProductCategory);

  res.render("admin/pages/products/index", {
    pageTitle: "Trang Danh Sách Sản Phẩm",
    products: products,
    filterStatus: filterStatus,
    keyword: objectSearch.keyword,
    pagination: objectPagination,
    listCategories: listCategoryOptions,
    categoryId: categoryId,
  });
};

// [PATCH] /admin/products/change-status/:status/:id
module.exports.changeStatus = async (req, res) => {
  const status = req.params.status;
  const id = req.params.id;

  if (status === "In Stock") {
    const product = await Product.findOne({ _id: id, deleted: false }).select("stock");
    if (product && (Number(product.stock) || 0) <= 0) {
      req.flash(
        "error",
        "Không thể bật hoạt động cho sản phẩm có số lượng = 0! Vui lòng cập nhật tồn kho trước."
      );
      return res.redirect(req.get("Referer") || "/");
    }
  }

  const updatedBy = {
    account_id: res.locals.user.id,
    updatedAt: new Date(),
  };

  await Product.updateOne(
    { _id: id },
    {
      availabilityStatus: status,
      $push: { updatedBy: updatedBy },
    }
  );

  req.flash("success", "Cập nhật trạng thái thành công");
  res.redirect(req.get("Referer") || "/");
};

// [PATCH] /admin/products/change-multi
module.exports.changeMulti = async (req, res) => {
  const type = req.body.type;
  const ids = req.body.ids.split(", ");

  const updatedBy = {
    account_id: res.locals.user.id,
    updatedAt: new Date(),
  };

  switch (type) {
    case "In Stock":
      await Product.updateMany(
        { _id: { $in: ids } },
        {
          availabilityStatus: "In Stock",
          $push: { updatedBy: updatedBy },
        }
      );
      req.flash("success", `Cập nhật trạng thái thành công ${ids.length} sản phẩm!`);
      break;
    case "Low Stock":
      await Product.updateMany(
        { _id: { $in: ids } },
        {
          availabilityStatus: "Low Stock",
          $push: { updatedBy: updatedBy },
        }
      );
      req.flash("success", `Cập nhật trạng thái thành công ${ids.length} sản phẩm!`);
      break;
    case "delete-all":
      const ordersContainingProducts = await Order.find({
        "products.product_id": { $in: ids },
      })
        .select("products.product_id")
        .lean();

      const productIdsInOrders = new Set();
      for (const order of ordersContainingProducts) {
        for (const product of order.products) {
          if (ids.includes(product.product_id)) {
            productIdsInOrders.add(product.product_id);
          }
        }
      }

      const deletableIds = ids.filter((id) => !productIdsInOrders.has(id));

      if (deletableIds.length > 0) {
        await Product.updateMany(
          { _id: { $in: deletableIds } },
          {
            deleted: true,
            deletedBy: {
              account_id: res.locals.user.id,
              deletedAt: new Date(),
            },
          }
        );
        req.flash("success", `Đã xóa thành công ${deletableIds.length} sản phẩm!`);
      }

      if (productIdsInOrders.size > 0) {
        req.flash(
          "error",
          `${productIdsInOrders.size} sản phẩm không thể xóa vì đã tồn tại trong đơn hàng.`
        );
      }
      break;
    case "change-position":
      const bulkOps = ids
        .map((item) => {
          const [id, rawPos] = item.split("-");
          const position = parseInt(rawPos, 10);
          if (!id || Number.isNaN(position)) return null;
          return {
            updateOne: {
              filter: { _id: id },
              update: { position, $push: { updatedBy } },
            },
          };
        })
        .filter(Boolean);

      if (bulkOps.length > 0) {
        await Product.bulkWrite(bulkOps);
      }
      req.flash("success", `Cập nhật vị trí thành công ${ids.length} sản phẩm!`);
      break;
    case "delete-featured":
      await Product.updateMany(
        { _id: { $in: ids } },
        {
          featured: 0,
          $push: { updatedBy: updatedBy },
        }
      );
      req.flash("success", `Cập nhật trạng thái thành công ${ids.length} sản phẩm!`);
      break;
    default:
      break;
  }
  res.redirect(req.get("Referer") || "/");
};

// [DELETE] /admin/products/deleteItem/:id
module.exports.deleteItem = async (req, res) => {
  const id = req.params.id;

  const orderExists = await Order.exists({
    "products.product_id": id,
  });

  if (orderExists) {
    req.flash("error", "Sản phẩm không thể xóa vì đã tồn tại trong đơn hàng.");
    res.redirect(req.get("Referer") || "/");
    return;
  }

  await Product.updateOne(
    { _id: id },
    {
      deleted: true,
      deletedBy: {
        account_id: res.locals.user.id,
        deletedAt: new Date(),
      },
    }
  );
  req.flash("success", "Xóa thành công sản phẩm!");
  res.redirect(req.get("Referer") || "/");
};

// [GET] /admin/products/create
module.exports.create = async (req, res) => {
  const category = await ProductCategory.find({ deleted: false });
  const newCategory = createTreeHelper.tree(category);
  res.render("admin/pages/products/create", {
    pageTitle: "Trang Thêm mới sản phẩm",
    category: newCategory,
  });
};

// [POST] /admin/products/createPost
module.exports.createPost = async (req, res) => {
  req.body.price = parseFloat(req.body.price);
  req.body.discountPercentage = parseFloat(req.body.discountPercentage);
  req.body.stock = parseInt(req.body.stock);
  if (isNaN(req.body.stock) || req.body.stock <= 0) {
    req.body.stock = 0;
    req.body.availabilityStatus = "Low Stock";
  }

  try {
    if (req.body.position == "") {
      const countProducts = await Product.countDocuments();
      req.body.position = countProducts + 1;
    } else {
      req.body.position = parseInt(req.body.position);
    }

    req.body.createdBy = {
      account_id: res.locals.user.id,
    };

    const product = new Product(req.body);
    await product.save();
  } catch (error) {
    return res.redirect(req.get("Referer") || "/");
  }

  res.redirect(`${systemConfig.prefixAdmin}/products`);
};

// [GET] /admin/products/edit/:id
module.exports.edit = async (req, res) => {
  try {
    const find = {
      deleted: false,
      _id: req.params.id,
    };

    const [product, category] = await Promise.all([
      Product.findOne(find),
      ProductCategory.find({ deleted: false }),
    ]);

    if (!product) {
      req.flash("error", "Không tồn tại sản phẩm");
      return res.redirect(`${systemConfig.prefixAdmin}/products`);
    }

    const newCategory = createTreeHelper.tree(category);

    res.render("admin/pages/products/edit", {
      pageTitle: "Chỉnh sửa sản phẩm",
      product: product,
      category: newCategory,
    });
  } catch (error) {
    req.flash("error", "Không tồn tại sản phẩm");
    res.redirect(`${systemConfig.prefixAdmin}/products`);
  }
};

// [PATCH] /admin/products/edit/:id
module.exports.editPatch = async (req, res) => {
  const id = req.params.id;

  req.body.price = parseFloat(req.body.price);
  req.body.discountPercentage = parseFloat(req.body.discountPercentage);
  req.body.stock = parseInt(req.body.stock);
  if (isNaN(req.body.stock) || req.body.stock <= 0) {
    req.body.stock = 0;
    req.body.availabilityStatus = "Low Stock";
  }
  req.body.position = parseInt(req.body.position);

  try {
    const updatedBy = {
      account_id: res.locals.user.id,
      updatedAt: new Date(),
    };
    req.body.updateBy = updatedBy;

    await Product.updateOne(
      { _id: id },
      {
        ...req.body,
        $push: { updatedBy: updatedBy },
      }
    );
    req.flash("success", "Cập nhật thành công!");
  } catch (error) {
    req.flash("error", "Cập nhật thất bại!");
  }

  res.redirect(req.get("Referer") || "/");
};

// [GET] /admin/products/detail/:id
module.exports.detail = async (req, res) => {
  try {
    const find = {
      deleted: false,
      _id: req.params.id,
    };

    const product = await Product.findOne(find);
    if (!product) {
      req.flash("error", "Không tồn tại sản phẩm");
      return res.redirect(`${systemConfig.prefixAdmin}/products`);
    }

    if (product.product_category_id) {
      const category = await ProductCategory.findOne({
        _id: product.product_category_id,
        availabilityStatus: "In Stock",
        deleted: false,
      });

      if (category && product.category) {
        product.category.title = category;
      }
    }

    product.priceNew = productsHelper.priceNewProduct(product);

    res.render("admin/pages/products/detail", {
      pageTitle: product.title,
      product: product,
    });
  } catch (error) {
    req.flash("error", "Không tồn tại sản phẩm");
    res.redirect(`${systemConfig.prefixAdmin}/products`);
  }
};

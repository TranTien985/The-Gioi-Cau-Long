const Review = require("../../models/reviews.model");
const Product = require("../../models/product.model");
const User = require("../../models/user.model");
const Order = require("../../models/orders.model");

const filterStatusHelper = require("../../helpers/filterReviewRating");
const SearchHelper = require("../../helpers/search");
const paginationHelper = require("../../helpers/pagination");

const updateProductRatings = async (productIds) => {
  const uniqueProductIds = [...new Set(productIds.filter(Boolean))];
  await Promise.all(
    uniqueProductIds.map(async (productId) => {
      const reviews = await Review.find({
        product_id: productId,
        status: { $in: ["approved", "active"] },
        deleted: false,
      })
        .select("rating")
        .lean();

      const averageRating =
        reviews.length > 0
          ? reviews.reduce((sum, review) => sum + Number(review.rating || 0), 0) / reviews.length
          : 0;

      await Product.updateOne({ _id: productId }, { rating: Number(averageRating.toFixed(1)) });
    })
  );
};

// [GET] /admin/reviews
module.exports.index = async (req, res) => {
  const filterStatus = filterStatusHelper.filterStatus(req.query);
  let find = {
    deleted: false,
  };

  if (req.query.status) {
    if (req.query.status === "images") {
      find.$and = [
        {
          $or: [
            { images: { $exists: true, $ne: [] } },
            { videos: { $exists: true, $ne: [] } },
          ],
        },
      ];
    } else if (req.query.status === "approved") {
      find.status = { $in: ["approved", "active"] };
    } else if (req.query.status === "pending") {
      find.status = { $in: ["pending", "inactive", "rejected"] };
    }
  }

  const objectSearch = SearchHelper(req.query);

  if (objectSearch.regex) {
    const [products, users, orders] = await Promise.all([
      Product.find({ title: objectSearch.regex, deleted: false }).select("_id").lean(),
      User.find({ fullName: objectSearch.regex, deleted: false }).select("_id").lean(),
      Order.find({ orderCode: objectSearch.regex, deleted: false }).select("_id").lean(),
    ]);
    const productIds = products.map((item) => String(item._id));
    const userIds = users.map((item) => String(item._id));
    const orderIds = orders.map((item) => String(item._id));

    find.$and = [
      ...(find.$and || []),
      {
        $or: [
          { product_id: { $in: productIds } },
          { "createdBy.user_id": { $in: userIds } },
          { order_id: { $in: orderIds } },
          { content: objectSearch.regex },
        ],
      },
    ];
  }

  const countReviews = await Review.countDocuments(find);
  let objectPagination = paginationHelper(
    { currentPage: 1, limitItems: 10 },
    req.query,
    countReviews
  );

  const reviews = await Review.find(find)
    .sort({ createdAt: -1 })
    .limit(objectPagination.limitItems)
    .skip(objectPagination.skip)
    .lean();

  // Gộp 3 query $in song song thay cho 30 câu query N+1 nối tiếp
  const userIds = [...new Set(reviews.map((r) => r.createdBy?.user_id).filter(Boolean))];
  const productIds = [...new Set(reviews.map((r) => r.product_id).filter(Boolean))];
  const orderIds = [...new Set(reviews.map((r) => r.order_id).filter(Boolean))];

  const [users, products, orders] = await Promise.all([
    userIds.length > 0 ? User.find({ _id: { $in: userIds } }).select("fullName email").lean() : [],
    productIds.length > 0 ? Product.find({ _id: { $in: productIds } }).select("title slug").lean() : [],
    orderIds.length > 0 ? Order.find({ _id: { $in: orderIds } }).select("orderCode").lean() : [],
  ]);

  const userMap = new Map(users.map((u) => [String(u._id), u]));
  const productMap = new Map(products.map((p) => [String(p._id), p]));
  const orderMap = new Map(orders.map((o) => [String(o._id), { ...o, id: String(o._id) }]));

  for (const review of reviews) {
    review.id = String(review._id);
    review.infoUser = review.createdBy?.user_id
      ? userMap.get(String(review.createdBy.user_id)) || null
      : null;
    review.infoProduct = review.product_id
      ? productMap.get(String(review.product_id)) || null
      : null;
    review.infoOrder = review.order_id
      ? orderMap.get(String(review.order_id)) || null
      : null;
  }

  res.render("admin/pages/reviews/index", {
    pageTitle: "Quản lý đánh giá",
    reviews: reviews,
    filterStatus: filterStatus,
    keyword: objectSearch.keyword,
    pagination: objectPagination,
  });
};

// [PATCH] /admin/reviews/change-status/:status/:id
module.exports.changeStatus = async (req, res) => {
  const status = req.params.status;
  const id = req.params.id;

  if (!["pending", "approved"].includes(status)) {
    req.flash("error", "Trạng thái đánh giá không hợp lệ.");
    return res.redirect(req.get("Referer") || "/");
  }

  const review = await Review.findById(id).select("product_id");

  await Review.updateOne(
    { _id: id },
    {
      status,
      moderatedBy: {
        account_id: res.locals.user.id,
        moderatedAt: new Date(),
      },
    }
  );

  if (review) {
    await updateProductRatings([review.product_id]);
  }

  const statusLabels = {
    pending: "chờ duyệt",
    approved: "đã duyệt",
  };
  req.flash("success", `Đã chuyển đánh giá sang trạng thái ${statusLabels[status]}.`);
  res.redirect(req.get("Referer") || "/");
};

// [DELETE] /admin/reviews/deleteItem/:id
module.exports.deleteItem = async (req, res) => {
  const id = req.params.id;

  const review = await Review.findById(id).select("product_id");

  await Review.deleteOne({ _id: id });

  if (review) {
    await updateProductRatings([review.product_id]);
  }

  req.flash("success", "Xóa đánh giá thành công!");
  res.redirect(req.get("Referer") || "/");
};

// [PATCH] /admin/reviews/change-multi
module.exports.changeMulti = async (req, res) => {
  const type = req.body.type;
  const ids = req.body.ids.split(",");
  const selectedReviews = await Review.find({
    _id: { $in: ids },
  })
    .select("product_id")
    .lean();
  const moderatedBy = {
    account_id: res.locals.user.id,
    moderatedAt: new Date(),
  };

  switch (type) {
    case "approved":
      await Review.updateMany(
        { _id: { $in: ids } },
        {
          status: "approved",
          moderatedBy,
        }
      );
      req.flash("success", `Đã duyệt ${ids.length} đánh giá!`);
      break;
    case "pending":
      await Review.updateMany(
        { _id: { $in: ids } },
        {
          status: "pending",
          moderatedBy,
        }
      );
      req.flash("success", `Đã chuyển ${ids.length} đánh giá về trạng thái chờ duyệt!`);
      break;
    case "delete-all":
      await Review.updateMany(
        { _id: ids },
        {
          deleted: true,
          deletedBy: {
            account_id: res.locals.user.id,
            deletedAt: new Date(),
          },
        }
      );
      req.flash("success", `Đã xóa thành công ${ids.length} đánh giá!`);
      break;
    default:
      break;
  }

  await updateProductRatings(selectedReviews.map((review) => review.product_id));
  res.redirect(req.get("Referer") || "/");
};

const Review = require("../../models/reviews.model");
const Product = require("../../models/product.model");
const User = require("../../models/user.model");
const Order = require("../../models/orders.model");

const filterStatusHelper = require("../../helpers/filterReviewRating"); // lọc
const SearchHelper = require("../../helpers/search"); // tìm kiếm
const paginationHelper = require("../../helpers/pagination"); // phân trang

const updateProductRatings = async (productIds) => {
  const uniqueProductIds = [...new Set(productIds.filter(Boolean))];

  for (const productId of uniqueProductIds) {
    const reviews = await Review.find({
      product_id: productId,
      status: { $in: ["approved", "active"] },
      deleted: false
    }).select("rating").lean();

    const averageRating = reviews.length > 0
      ? reviews.reduce((sum, review) => sum + Number(review.rating || 0), 0) / reviews.length
      : 0;

    await Product.updateOne(
      { _id: productId },
      { rating: Number(averageRating.toFixed(1)) }
    );
  }
};

// [GET] /admin/reviews
module.exports.index = async (req, res) => {
  // Bộ lọc trạng thái kiểm duyệt
  const filterStatus = filterStatusHelper.filterStatus(req.query);
  let find = {
    deleted: false,
  };

  if (req.query.status) {
    if (req.query.status === "images") {
      find.$and = [{
        $or: [
          { images: { $exists: true, $ne: [] } },
          { videos: { $exists: true, $ne: [] } }
        ]
      }];
    } else if (req.query.status === "approved") {
      find.status = { $in: ["approved", "active"] };
    } else if (req.query.status === "pending") {
      find.status = { $in: ["pending", "inactive", "rejected"] };
    }
  }

  // 2. Xử lý TÌM KIẾM (Search) - Đặt đoạn này lên TRƯỚC khi query Review
  const objectSearch = SearchHelper(req.query);

  if (objectSearch.regex) {
    // Tìm các Sản phẩm có tên khớp từ khóa
    const products = await Product.find({
      title: objectSearch.regex,
      deleted: false
    }).select("id");
    const productIds = products.map(item => item.id);

    // Tìm các User có tên khớp từ khóa
    const users = await User.find({
      fullName: objectSearch.regex,
      deleted: false
    }).select("id");
    const userIds = users.map(item => item.id);

    const orders = await Order.find({
      orderCode: objectSearch.regex,
      deleted: false
    }).select("_id");
    const orderIds = orders.map(item => item.id);

    // Gộp điều kiện vào biến find bằng toán tử $or
    find.$and = [
      ...(find.$and || []),
      {
        $or: [
          { product_id: { $in: productIds } },
          { "createdBy.user_id": { $in: userIds } },
          { order_id: { $in: orderIds } },
          { content: objectSearch.regex }
        ]
      }
    ];
  }

  // --- PAGINATION  ---
  const countReviews = await Review.countDocuments(find);
  let objectPagination = paginationHelper(
    { currentPage: 1, limitItems: 10 },
    req.query,
    countReviews
  );

  const reviews = await Review.find(find)
    .sort({ createdAt: -1 })
    .limit(objectPagination.limitItems)
    .skip(objectPagination.skip);      

  for (const review of reviews) {
    const infoUser = await User.findOne({
      _id: review.createdBy.user_id
    });

    const infoProduct = await Product.findOne({
      _id: review.product_id
    });

    const infoOrder = review.order_id
      ? await Order.findOne({ _id: review.order_id }).select("orderCode")
      : null;

    review.infoUser = infoUser;
    review.infoProduct = infoProduct;
    review.infoOrder = infoOrder;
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
      }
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

// [DELETE] /adim/reviews/deleteItem/:id
module.exports.deleteItem = async (req, res) => {
  const id = req.params.id;

  const review = await Review.findById(id).select("product_id");

  await Review.deleteOne({_id: id}) //dùng để xóa vĩnh viễn

  if (review) {
    await updateProductRatings([review.product_id]);
  }

  req.flash("success", "Xóa đánh giá thành công!");

  res.redirect(req.get("Referer") || "/");
};

// [PATCH] /adim/reviews/change-multi
module.exports.changeMulti = async (req, res) => {
  const type = req.body.type;
  const ids = req.body.ids.split(",");
  const selectedReviews = await Review.find({
    _id: { $in: ids }
  }).select("product_id").lean();
  const moderatedBy = {
    account_id: res.locals.user.id,
    moderatedAt: new Date(),
  };
  // dùng split(", ") để convert nó thành một mảng

  // sử dụng updateMany của mongoose
  switch (type) {
    case "approved":
      await Review.updateMany({ _id: { $in: ids } },{
        status: "approved",
        moderatedBy,
        }
      );
      req.flash(
        "success",
        `Đã duyệt ${ids.length} đánh giá!`
      );
      break;
    case "pending":
      await Review.updateMany({ _id: { $in: ids } },{
        status: "pending",
        moderatedBy,
        }
      );
      req.flash(
        "success",
        `Đã chuyển ${ids.length} đánh giá về trạng thái chờ duyệt!`
      );
      break;
    case "delete-all":
      await Review.updateMany(
        { _id: ids },
        {
          deleted: true,
          deletedBy: {
            account_id: res.locals.user.id,
            deletedAt: new Date(), 
          }
        }
      );
      req.flash("success", `Đã xóa thành công ${ids.length} đánh giá!`);
      break;

    default:
      break;
  }

  await updateProductRatings(
    selectedReviews.map(review => review.product_id)
  );
  res.redirect(req.get("Referer") || "/");
};

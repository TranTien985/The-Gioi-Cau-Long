const mongoose = require("mongoose");

const reviewsSchema = new mongoose.Schema({
  order_id: String,   // ID đơn hàng phát sinh quyền đánh giá
  product_id: String, // ID của sản phẩm đang xem
  rating: Number,       // Số sao (1-5)
  content: String,    // Nội dung đánh giá
  images: {
    type: Array,    // Mảng chứa link ảnh (nếu có)
    default: []
  },
  videos: {
    type: Array,    // Mảng chứa link video (nếu có)
    default: []
  },
  status: {
    type: String,
    default: "approved" // Hiển thị ngay không cần chờ duyệt
  },
  createdBy: {
    user_id: String,   
    user_name: String,
  },
  moderatedBy: {
    account_id: String,
    moderatedAt: Date,
  },
  deleted: {
    type: Boolean,
    default: false,
  },
  deletedAt: Date,
  },
  {
    timestamps: true,
  }
);

reviewsSchema.index(
  { order_id: 1, product_id: 1, "createdBy.user_id": 1 },
  {
    unique: true,
    partialFilterExpression: {
      order_id: { $type: "string" },
      deleted: false,
    }
  }
);

const Review = mongoose.model("Review", reviewsSchema, "reviews"); // products này là 1 collection trong mongoose

module.exports = Review;

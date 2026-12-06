const mongoose = require("mongoose");
const slug = require('mongoose-slug-updater');

mongoose.plugin(slug);

const orderSchema = new mongoose.Schema({
  orderCode: {
    type: String,
    unique: true,
    sparse: true,
  },
  user_id: {
    type: String,
    default: "",
  },
  products: [
    {
      product_id: String,
      title: String,
      thumbnail: String,
      slug: String,
      quantity: Number,
      price: Number, 
      discountPercentage: Number, 
    }
  ],
  shippingAddress: { 
    fullName: String,
    phone: String,
    address: String,
    note: String
  },
  totalPrice: {
    type: Number,
    required: true
  },
  shippingFee: {
    type: Number,
    required: true,
    default: 0
  },
  totalAmount: {
    type: Number,
    required: true
  },
  orderStatus: {
    type: String,
    enum: ["Pending", "Confirmed", "Shipping", "Delivered", "Cancelled"],
    default: "Pending",
    required: true
  },
  paymentMethod: {
    type: String,
    enum: ["COD", "VNPAY", "VIETQR"],
    default: "COD"
  },
  paymentStatus: {
    type: String,
    enum: ["Unpaid", "Paid", "Failed", "Expired", "Refund_Pending", "Refunded"],
    default: "Unpaid"
  },
  paidAt: Date,
  transactionNo: String,
  bankCode: String,
  cancelledReason: String,
  cancelledBy: {
    type: String,
    enum: ["Customer", "Admin", "System"],
  },
  position: Number,
  deleted: {
    type: Boolean,
    default: false
  },
  deletedAt : Date,
},
// thư viện mongoose giúp cập nhật ngày tháng khi thêm mới hoặc update sản phẩm
// đọc thêm ở phần timestamps
  {
  timestamps: true
});

const Order = mongoose.model("Order", orderSchema, "orders"); // products này là 1 collection trong mongoose

module.exports = Order;

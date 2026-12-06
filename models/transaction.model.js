const mongoose = require("mongoose");

const transactionSchema = new mongoose.Schema(
  {
    order_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: true,
    },
    orderCode: {
      type: String,
      required: true,
    },
    user_id: {
      type: String,
      default: "",
    },
    paymentMethod: {
      type: String,
      default: "VNPAY",
    },
    amount: {
      type: Number,
      required: true,
    },
    txnRef: {
      type: String,
      required: true,
      unique: true,
    },
    bankCode: String,
    transactionNo: String, // Mã giao dịch của VNPay
    cardType: String,
    orderInfo: String,
    payDate: String,
    responseCode: String,
    transactionStatus: {
      type: String,
      enum: ["Pending", "Success", "Failed"],
      default: "Pending",
    },
    rawResponse: Object,
  },
  {
    timestamps: true,
  }
);

const Transaction = mongoose.model("Transaction", transactionSchema, "transactions");
module.exports = Transaction;

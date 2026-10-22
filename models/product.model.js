const mongoose = require("mongoose");

const productSchema = new mongoose.Schema({
  title: String, //*
  description: String, //*
  category: String,
  product_category_id: String,
  price: Number, //*
  discountPercentage: Number, //*
  rating: Number,
  stock: Number, //*
  tags: Array,
  brand: String,
  sku: String,
  weight: Number,
  dimensions: Object,
  warrantyInformation: String,
  shippingInformation: String,
  availabilityStatus: String, //* trạng thái 
  reviews: Array,
  returnPolicy: String,
  minimumOrderQuantity: Number,
  meta: Object,
  images: Array,
  thumbnail: String, //*
  position: Number,
  featured: String,
  slug: String,
  deleted: {
    type: Boolean,
    default: false,
  },
  createdBy: {
    account_id: String,
  },
  updatedBy: [
    {
      account_id: String,
      updatedAt: Date,
    },
  ],
  deletedBy: {
    account_id: String,
    deletedAt: Date,
  },
}, {
  timestamps: true,
});

const Product = mongoose.model("Product", productSchema, "products"); // products này là 1 collection trong mongoose

module.exports = Product;

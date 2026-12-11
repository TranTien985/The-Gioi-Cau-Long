const Product = require("../../models/product.model");
const ProductCategory = require("../../models/product-category.model");
const Review = require("../../models/reviews.model"); 
const User = require("../../models/user.model");

const productsHelper = require("../../helpers/products");
const productCategoryHelper = require("../../helpers/product-category")
const paginationHelper = require("../../helpers/pagination"); // phân trang
const filterProductsHelper = require("../../helpers/products");
const filterRatingHelper = require("../../helpers/filterReviewRating"); // lọc
const categoryMiddleware = require("../../middlewares/clients/category.middlewares");

async function getSelectedCategoryTitle(categoryQuery, fallbackTitle) {
  if (!categoryQuery) return fallbackTitle;
  const slugs = Array.isArray(categoryQuery) ? categoryQuery : [categoryQuery];
  const { productCategories } = await categoryMiddleware.loadLayoutCategories();
  const titles = slugs
    .map((slug) => productCategories.find((cat) => cat.slug === slug))
    .filter(Boolean)
    .map((cat) => cat.title);
  return titles.length > 0 ? titles.join(", ") : fallbackTitle;
}

// [GET] /products
module.exports.index = async (req, res) => {
  // hàm lọc
  let find = {
    deleted: false,
    availabilityStatus: "In Stock",
  };

  // sidebar lọc
  await filterProductsHelper.filterProduct(req.query, find);
  // end sidebar lọc

  const countProducts = await Product.countDocuments(find);
  let objectPagination = paginationHelper(
    { currentPage: 1, limitItems: 18 },
    req.query,
    countProducts
  );

  let sort = {};
  if (req.query.sortKey && req.query.sortValue) {
    sort[req.query.sortKey] = req.query.sortValue;
  } else {
    sort.position = "desc";
  }
  
  const products = await Product.find(find).select("title slug thumbnail price discountPercentage rating quantity_sold position")
    .sort(sort)
    .limit(objectPagination.limitItems)
    .skip(objectPagination.skip).lean();

  // hàm này dùng để tính giá tiền khi có giảm giá
  const newProducts = productsHelper.priceNewProducts(products)
  const pageTitle = await getSelectedCategoryTitle(req.query.category, 'Danh sách sản phẩm');
  
  res.render("client/pages/products/index", {
      pageTitle: pageTitle,
      products: newProducts,
      pagination: objectPagination,
      queryParams: req.query,
  });
}
// [GET] /products/detail/:slugProduct
module.exports.detail = async (req, res) => {
  try {
    
    //  Lấy thông tin sản phẩm 
    const find = {
      deleted: false,
      slug: req.params.slugProduct,
    };
    const product = await Product.findOne(find).lean();

    if (product.product_category_id) {
      const category = await ProductCategory.findOne({
        _id: product.product_category_id,
        availabilityStatus: "In Stock",
        deleted: false,
      });
      product.category = category;
    }
    product.priceNew = productsHelper.priceNewProduct(product);
    

    // Tính toán, thống kê rating
    const allReviews = await Review.find({
      product_id: product._id,
      deleted: false,
      status: { $in: ["approved", "active"] }
    }).lean();

    let totalRatings = allReviews.length;
    let averageRating = 0;
    const ratingCounts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    const ratingPercents = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };

    if (totalRatings > 0) {
      let sumRatings = 0;
      let validReviewsCount = 0;

      allReviews.forEach(review => {
        let rawRating = review.rating || 0;
        let ratingVal = Number(rawRating);

        if (!isNaN(ratingVal) && ratingVal >= 1 && ratingVal <= 5) {
          sumRatings += ratingVal;
          ratingCounts[Math.floor(ratingVal)]++;
          validReviewsCount++;
        }
      });

      if (validReviewsCount > 0) {
        averageRating = (sumRatings / validReviewsCount).toFixed(1);
      }

      for (let i = 1; i <= 5; i++) {
        ratingPercents[i] = Math.round((ratingCounts[i] / totalRatings) * 100);
      }

      // --- CẬP NHẬT NGƯỢC LẠI VÀO PRODUCT ---
      if (Number(product.rating) !== Number(averageRating)) {
         await Product.updateOne({ _id: product._id }, {
            rating: Number(averageRating)
         });
         product.rating = averageRating; 
      }
    }

    // Danh sách reviews để hiển thị 
    const filterRating = filterRatingHelper.filterRating(req.query);
    let findReviewsList = {
      product_id: product._id,
      deleted: false,
      status: { $in: ["approved", "active"] }
    };

    // Áp dụng bộ lọc (rating=5, images...) cho danh sách hiển thị
    if (req.query.rating) {
      if (req.query.rating === "images") {
        findReviewsList.$or = [
          { images: { $exists: true, $ne: [] } },
          { videos: { $exists: true, $ne: [] } }
        ];
      } else {
        const star = parseInt(req.query.rating);
        if (!isNaN(star)) {
          findReviewsList.rating = star;
        }
      }
    }

    const countReviews = await Review.countDocuments(findReviewsList);
    let objectPagination = paginationHelper(
      { currentPage: 1, limitItems: 5 },
      req.query,
      countReviews
    );

    // Lấy danh sách review theo trang, sắp xếp...
    const reviews = await Review.find(findReviewsList)
      .sort({ createdAt: "desc" })
      .limit(objectPagination.limitItems)
      .skip(objectPagination.skip)
      .lean();

    // 3. Chuẩn bị dữ liệu hiển thị (Lấy tên người đánh giá)
    for (const review of reviews) {
      if (review.user_id) {
        // Chỉ lấy trường fullName từ Model User
        const user = await User.findById(review.user_id).select("fullName");
        review.userFullName = user ? user.fullName : "Khách hàng ẩn danh";
      } else {
          review.userFullName = "Khách hàng ẩn danh";
      }
    }

    // sản phẩm tương tự
    const conditions = {
      product_category_id: product.product_category_id, 
      deleted: false,
      availabilityStatus: "In Stock",
      _id: { $ne: product._id } // Trừ sản phẩm đang xem
    };

    // 2. Tìm tất cả sản phẩm thỏa mãn điều kiện
    const allRelatedProducts = await Product.find(conditions);

    const relatedProducts = allRelatedProducts
      .sort(() => 0.5 - Math.random()) 
      .slice(0, 3);

    // hàm này dùng để tính giá tiền khi có giảm giá
    const newRelatedProducts = productsHelper.priceNewProducts(relatedProducts)
    
    
    res.render("client/pages/products/detail", {
      pageTitle: product.title,
      filterRating: filterRating,
      product: product,
      reviews: reviews, 
      averageRating: averageRating, 
      ratingCounts: ratingCounts, 
      ratingPercents: ratingPercents,
      totalRatings: totalRatings,
      relatedProducts: newRelatedProducts,
      pagination: objectPagination,
    });
  } catch (error) {
    res.redirect(`/products`);
  }
}

// [GET] /products/:slugCategory
module.exports.category = async (req, res) => {
    const category = await ProductCategory.findOne({
        slug: req.params.slugCategory,
        availabilityStatus: "In Stock",
        deleted: false,
    });

    if (!category) {
        return res.redirect("/products");
    }

    const listSubCategory = await productCategoryHelper.getSubCategory(category.id);
    const listSubCategoryId = listSubCategory.map(item => item.id);

    let find = {
        deleted: false,
        availabilityStatus: "In Stock",
        product_category_id: { $in: [category.id, ...listSubCategoryId] },
    };

    // sidebar lọc
    if(filterProductsHelper.filterProduct) {
      await filterProductsHelper.filterProduct(req.query, find);
    }
    // end sidebar lọc

    // Dùng Product.countDocuments(find) trực tiếp để đếm
    const countProducts = await Product.countDocuments(find);

    // TÍNH TOÁN PHÂN TRANG
    let objectPagination = paginationHelper(
        { currentPage: 1, limitItems: 18 },
        req.query,
        countProducts
    );
    
    // TRUY VẤN SẢN PHẨM VÀ ÁP DỤNG PHÂN TRANG
    const products = await Product.find(find).select("title slug thumbnail price discountPercentage rating quantity_sold position")
        .sort({ position : "desc" })
        .limit(objectPagination.limitItems) 
        .skip(objectPagination.skip)
        .lean(); // Nên thêm .lean() nếu bạn chỉ dùng để render

    const newProducts = productsHelper.priceNewProducts(products)

    // Đồng bộ checkbox sidebar với danh mục/thương hiệu đang xem từ navbar
    const effectiveQueryParams = req.query.category
      ? req.query
      : { ...req.query, category: category.slug };

    // Cập nhật tiêu đề breadcrumb theo các danh mục đang được tick filter
    const pageTitle = await getSelectedCategoryTitle(req.query.category, category.title);

    res.render("client/pages/products/index", {
        pageTitle: pageTitle,
        products: newProducts,
        pagination: objectPagination,
        queryParams: effectiveQueryParams,
    });
}

const Cart = require("../../models/cart.model")
const Product = require("../../models/product.model")
const productsHelper = require("../../helpers/products")

// [GET] /cart
module.exports.index = async (req, res) => {
  const cartId = req.cookies.cartId;

  const cart = await Cart.findOne({
    _id: cartId
  });

  if (!cart) {
    return res.render("client/pages/cart/index", {
      pageTitle: 'Trang tổng quan',
      cartDetail: { products: [], totalPrice: 0 }
    });
  }

  const validProducts = [];
  if (cart.products && cart.products.length > 0) {
    for (const item of cart.products) {
      const productId = item.product_id;
      const productInfo = await Product.findOne({
        _id: productId,
        deleted: false
      }).select("title thumbnail slug price discountPercentage stock availabilityStatus");

      if (!productInfo) {
        continue;
      }

      productInfo.priceNew = productsHelper.priceNewProduct(productInfo);

      item.productInfo = productInfo; // thêm thuộc tính productInfo để trỏ vào lấy dữ liệu của product

      item.totalPrice = parseInt((productInfo.priceNew * item.quantity).toFixed(0));
      validProducts.push(item);
    }
  }

  cart.products = validProducts;
  cart.totalPrice = cart.products.reduce((sum, item) => sum + item.totalPrice, 0);

  res.render("client/pages/cart/index", {
    pageTitle: 'Trang tổng quan',
    cartDetail: cart
  });
}

// [POST] /cart/add/:productId
module.exports.addPost = async (req, res) => {
  const productId = req.params.productId;
  const quantity = Number(req.body.quantity);
  let cartId = req.cookies.cartId;

  if (!Number.isInteger(quantity) || quantity <= 0) {
    req.flash("error", "Số lượng sản phẩm không hợp lệ!");
    return res.redirect(req.get("Referer") || "/");
  }

  const product = await Product.findOne({
    _id: productId,
    deleted: false
  });

  if (!product) {
    req.flash("error", "Sản phẩm không tồn tại!");
    return res.redirect(req.get("Referer") || "/");
  }

  if (product.availabilityStatus !== "In Stock") {
    req.flash("error", "Sản phẩm này hiện đã dừng hoạt động!");
    return res.redirect(req.get("Referer") || "/");
  }

  const type = req.body.type;

  let cart = await Cart.findOne({
    _id: cartId
  });

  if (!cart) {
    cart = new Cart();
    await cart.save();
    const expiresCookies = 30 * 24 * 60 * 60 * 1000;
    res.cookie("cartId", cart.id, {
      expires: new Date(Date.now() + expiresCookies)
    });
    cartId = cart.id;
  }

  const existProductInCart = cart.products.find(item => item.product_id == productId); // hàm find này của js dùng để tìm một bản ghi
  const existingQty = existProductInCart ? existProductInCart.quantity : 0;
  const stock = Number(product.stock) || 0;

  if (stock <= 0) {
    req.flash("error", "Sản phẩm này hiện đã hết hàng!");
    return res.redirect(req.get("Referer") || "/");
  }

  if (existingQty + quantity > stock) {
    req.flash("error", `Sản phẩm "${product.title}" chỉ còn ${stock} cái trong kho!`);
    return res.redirect(req.get("Referer") || "/");
  }

  if (existProductInCart) {
    const quantityNew = quantity + existProductInCart.quantity;

    // cập nhật quantity khi mà thêm sản phẩm trùng
    await Cart.updateOne({
      _id: cartId,
      'products.product_id': productId
    }, {
      $set: {
        'products.$.quantity': quantityNew
      }
    });

  } else {
    const objectCart = {
      product_id: productId,
      quantity: quantity
    }
    await Cart.updateOne(
      { _id: cartId },
      { $push: { products: objectCart } } // sử dụng $push để thêm một obj vào một mảng
    )
  }
  req.flash("success", "Đã thêm sản phẩm vào giỏ hàng")

  if (type === 'buy-now') {
    // Nếu bấm "Mua Ngay" -> Chuyển thẳng đến trang giỏ hàng
    res.redirect("/cart");
  } else {
    // Nếu bấm "Thêm vào giỏ" -> Ở lại trang hiện tại (Referer)
    res.redirect(req.get("Referer") || "/");
  }
}

// [GET] /cart/delete/:productId
module.exports.delete = async (req, res) => {
  const cartId = req.cookies.cartId
  const productId = req.params.productId

  await Cart.updateOne({
    _id: cartId
  },{
    $pull: {products: {product_id : productId}} // dùng pull để xóa dữ liệu một bản ghi trong một mảng
  });

  req.flash("success", "Đã xóa sản phẩm ra khỏi giỏ hàng!");
  
  res.redirect(req.get("Referer") || "/");
}

// [GET] /cart/update/:productId/:quantity
module.exports.update = async (req, res) => {
  const cartId = req.cookies.cartId
  const productId = req.params.productId //giá trị có dấu : trên url thì dc lưu vào obj req.params
  const quantity = parseInt(req.params.quantity, 10);

  if (!Number.isInteger(quantity) || quantity <= 0) {
    req.flash("error", "Số lượng không hợp lệ!");
    return res.redirect(req.get("Referer") || "/");
  }

  const product = await Product.findOne({
    _id: productId,
    deleted: false
  });

  const stock = product ? Number(product.stock) || 0 : 0;
  if (!product || product.availabilityStatus !== "In Stock") {
    req.flash("error", "Sản phẩm này hiện đã dừng hoạt động!");
    return res.redirect(req.get("Referer") || "/");
  }

  if (stock <= 0) {
    req.flash("error", "Sản phẩm này hiện đã hết hàng!");
    return res.redirect(req.get("Referer") || "/");
  }

  if (quantity > stock) {
    req.flash("error", `Sản phẩm "${product.title}" chỉ còn ${stock} cái trong kho!`);
    return res.redirect(req.get("Referer") || "/");
  }

  await Cart.updateOne({
    _id: cartId,
    'products.product_id' : productId,
  },{
    $set: {
      'products.$.quantity': quantity,
    }
  });
  
  res.redirect(req.get("Referer") || "/");
}
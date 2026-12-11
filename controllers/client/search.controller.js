const Product = require("../../models/product.model");

const productsHelper = require("../../helpers/products");
const filterProductsHelper = require("../../helpers/products");
const paginationHelper = require("../../helpers/pagination"); // phân trang

const VIETNAMESE_CHAR_MAP = {
  a: "[aàáạảãâầấậẩẫăằắặẳẵAÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴ]",
  e: "[eèéẹẻẽêềếệểễEÈÉẸẺẼÊỀẾỆỂỄ]",
  i: "[iìíịỉĩIÌÍỊỈĨ]",
  o: "[oòóọỏõôồốộổỗơờớợởỡOÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠ]",
  u: "[uùúụủũưừứựửữUÙÚỤỦŨƯỪỨỰỬỮ]",
  y: "[yỳýỵỷỹYỲÝỴỶỸ]",
  d: "[dđDĐ]",
};

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildVietnameseTokenRegex(token) {
  const normalized = token.normalize("NFC");
  let pattern = "";
  for (const ch of normalized) {
    const lower = ch.toLowerCase();
    const upper = ch.toUpperCase();
    if (/^[aeiouyd]$/.test(lower)) {
      pattern += VIETNAMESE_CHAR_MAP[lower];
    } else if (lower !== upper) {
      pattern += `[${escapeRegex(lower)}${escapeRegex(upper)}]`;
    } else {
      pattern += escapeRegex(ch);
    }
  }
  return new RegExp(pattern, "i");
}

// [GET] /search
module.exports.index = async (req, res) => {
  const keyword = (req.query.keyword || "").trim();

  //  Khởi tạo bộ lọc cơ bản
  let find = {
    deleted: false,
    availabilityStatus: "In Stock", 
  };

  //  Xử lý KEYWORD: tách theo từng từ, hỗ trợ không dấu & chữ hoa/thường tiếng Việt
  if (keyword) {
    const tokens = keyword.split(/\s+/).filter(Boolean);
    if (tokens.length > 0) {
      find.$and = tokens.map((token) => ({
        title: buildVietnameseTokenRegex(token),
      }));
    }
  }

  if (filterProductsHelper && filterProductsHelper.filterProduct) {
     await filterProductsHelper.filterProduct(req.query, find);
  }

  // Đếm số lượng sản phẩm (Dựa trên bộ lọc TỔNG HỢP: Keyword + Sidebar)
  const countProducts = await Product.countDocuments(find);

  // Phân trang
  let objectPagination = paginationHelper(
    { currentPage: 1, limitItems: 18 },
    req.query,
    countProducts
  );

  // Sắp xếp
  let sort = {};
  if (req.query.sortKey && req.query.sortValue) {
    sort[req.query.sortKey] = req.query.sortValue;
  } else {
    sort.position = "desc";
  }

  const products = await Product.find(find)
    .sort(sort)
    .limit(objectPagination.limitItems)
    .skip(objectPagination.skip);
  
  // 8. Tính giá mới
  const newProducts = productsHelper.priceNewProducts(products);

  res.render("client/pages/search/index", {
    pageTitle: keyword ? `Kết quả tìm kiếm: ${keyword}` : 'Tất cả sản phẩm',
    keyword: keyword,
    products: newProducts,
    pagination: objectPagination,
    queryParams: req.query,
  });
}

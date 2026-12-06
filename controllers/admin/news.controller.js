const News = require("../../models/news.model"); //database
const NewsCategory = require("../../models/news-category.model"); //database
const Account = require("../../models/account.model"); //database

const systemConfig = require("../../config/system");
const filterStatusHelper = require("../../helpers/filterStatus"); // lọc
const SearchHelper = require("../../helpers/search"); // tìm kiếm
const paginationHelper = require("../../helpers/pagination"); // phân trang
const createTreeHelper = require("../../helpers/createTree")
const getSubCategoryHelper = require("../../helpers/product-category")

// [GET] /admin/news
module.exports.index = async (req, res) => {
  const filterStatus = filterStatusHelper.filterStatus(req.query);
  const categoryId = req.query.category_id;

  let find = {
    deleted: false,
  }; // biến này tượng trưng cho bộ lọc

  // nếu có yêu cầu lọc thì mới sử dụng hàm này không thì thôi
  if (req.query.availabilityStatus) {
    find.availabilityStatus = req.query.availabilityStatus;
  }

  // search
  const objectSearch = SearchHelper(req.query);

  if (objectSearch.regex) {
    find.title = objectSearch.regex;
  }
  // end search

  // --- XỬ LÝ DANH MỤC (Từ cache RAM thay vì query DB đệ quy) ---
  const categoryMiddleware = require("../../middlewares/clients/category.middlewares");
  const { layoutNewsCategory } = await categoryMiddleware.loadLayoutCategories();

  let listCategoryOptions = [];
  const collectSubIds = (nodes, targetId, matched = false, acc = []) => {
    for (const node of nodes) {
      const isMatch = matched || node.id === targetId;
      if (isMatch) acc.push(node.id);
      if (node.children?.length) collectSubIds(node.children, targetId, isMatch, acc);
    }
    return acc;
  };

  if (categoryId) {
    const matchedIds = collectSubIds(layoutNewsCategory, categoryId);
    find.news_category_id = { $in: matchedIds.length > 0 ? matchedIds : [categoryId] };
  }

  // Pagination
  const countNews = await News.countDocuments(find);
  let objectPagination = paginationHelper(
    {
      currentPage: 1,
      limitItems: 6,
    },
    req.query,
    countNews
  );

  // Sort
  let sort = {};
  if (req.query.sortKey && req.query.sortValue) {
    sort[req.query.sortKey] = req.query.sortValue;
  } else {
    sort.position = "desc";
  }

  const news = await News.find(find)
    .select("title thumbnail position availabilityStatus featured prioritize createdBy updatedBy")
    .sort(sort)
    .limit(objectPagination.limitItems)
    .skip(objectPagination.skip)
    .lean();

  // Gộp 1 câu query Account.find thay cho 12 câu query N+1
  const accountIdSet = new Set();
  for (const item of news) {
    item.id = String(item._id);
    item.createdBy = item.createdBy || {};
    item.updatedBy = item.updatedBy || [];
    if (item.createdBy.account_id) accountIdSet.add(item.createdBy.account_id);
    const lastUpdated = item.updatedBy[item.updatedBy.length - 1];
    if (lastUpdated?.account_id) accountIdSet.add(lastUpdated.account_id);
  }

  if (accountIdSet.size > 0) {
    const accounts = await Account.find({ _id: { $in: [...accountIdSet] } })
      .select("fullName")
      .lean();
    const accountMap = new Map(accounts.map((a) => [String(a._id), a.fullName]));

    for (const item of news) {
      if (item.createdBy.account_id) {
        item.accountFullName = accountMap.get(String(item.createdBy.account_id)) || "";
      }
      const lastUpdated = item.updatedBy[item.updatedBy.length - 1];
      if (lastUpdated?.account_id) {
        lastUpdated.accountFullName = accountMap.get(String(lastUpdated.account_id)) || "";
      }
    }
  }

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
  flattenCategories(layoutNewsCategory);


  res.render("admin/pages/news/index", {
    pageTitle: "Trang Danh Sách Tin Tức",
    news: news,
    filterStatus: filterStatus,
    keyword: objectSearch.keyword,
    pagination: objectPagination,
    listCategories: listCategoryOptions, 
    categoryId: categoryId,
  });
};

// [PATCH] /admin/news/change-status/:status/:id
module.exports.changeStatus = async (req, res) => {
  // console.log(req.params); dùng để tra tên status và id
  const status = req.params.status;
  const id = req.params.id;

  const updatedBy = {
    account_id: res.locals.user.id,
    updatedAt: new Date()
  }

  await News.updateOne({ _id: id }, { 
    availabilityStatus: status,
    $push: {updatedBy: updatedBy} // cú pháp của mongoose
   });
  // hàm updateOne này dùng để update một sản phầm với các thông số truyền vào
  // tìm hiểu thêm thông tin ở mongoose -> queries

  req.flash("success", "Cập nhật trạng thái thành công");
  // sử dụng thư viện express-flash

  res.redirect(req.get("Referer") || "/");
  // thay cho res.redirect("back")
  // sau khi thay đổi trạng thái thì nó sẽ link sang trang khác để update trạng thái sản phẩm
  // nhưng khi dùng câu lệnh trên thì nó sẽ tự động back về trang cũ sau khi update
};

// [PATCH] /admin/news/change-multi
module.exports.changeMulti = async (req, res) => {
  const type = req.body.type;
  const ids = req.body.ids.split(", ");
  // dùng split(", ") để convert nó thành một mảng

  const updatedBy = {
    account_id: res.locals.user.id,
    updatedAt: new Date()
  }

  // sử dụng updateMany của mongoose
  switch (type) {
    case "In Stock":
      await News.updateMany({ _id: { $in: ids } },{
        availabilityStatus: "In Stock",
        $push: {updatedBy: updatedBy} 
        }
      );
      req.flash(
        "success",
        `Cập nhật trạng thái thành công ${ids.length} tin tức!`
      );
      break;
    case "Low Stock":
      await News.updateMany({ _id: { $in: ids } },{
        availabilityStatus: "Low Stock", 
        $push: {updatedBy: updatedBy} 
        }
      );
      req.flash(
        "success",
        `Cập nhật trạng thái thành công ${ids.length} tin tức!`
      );
      break;
    case "delete-all":
      await News.updateMany(
        { _id: ids },
        {
          deleted: true,
          deletedBy: {
            account_id: res.locals.user.id,
            deletedAt: new Date(), 
          }
        }
      );
      req.flash("success", `Đã xóa thành công ${ids.length} tin tức!`);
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
        await News.bulkWrite(bulkOps);
      }
      req.flash(
        "success",
        `Cập nhật vị trí thành công ${ids.length} tin tức!`
      );
      break;

    default:
      break;
  }
  res.redirect(req.get("Referer") || "/");
};

// [DELETE] /admin/news/deleteItem/:id
module.exports.deleteItem = async (req, res) => {
  const id = req.params.id;

  // await Product.deleteOne({_id: id}) dùng để xóa vĩnh viễn

  await News.updateOne(
    { _id: id },
    {
      deleted: true,
      deletedBy: {
        account_id: res.locals.user.id,
        deletedAt: new Date(), 
      }
    }
  );
  req.flash("success", `Xóa thành công sản phẩm!`);

  res.redirect(req.get("Referer") || "/");
};

// [GET] /admin/news/create
module.exports.create = async (req, res) => {
  let find = {
    deleted: false,
  };

  const category = await NewsCategory.find(find);

  const newCategory = createTreeHelper.tree(category);
  res.render("admin/pages/news/create", {
    pageTitle: "Trang Thêm mới tin tức",
    category: newCategory
  });
};

// [POST] /admin/news/createPost
module.exports.createPost = async (req, res) => {

  try {
    // nếu người dùng không nhập vị trí thì hệ thống sẽ tự động tăng thêm 1
    if (req.body.position == "") {
      const countNews = await News.countDocuments();
      req.body.position = countNews + 1;
    } else {
      req.body.position = parseInt(req.body.position);
    }

    req.body.createdBy = {
      account_id: res.locals.user.id
    };

    const news = new News(req.body); // tạo mới một sản phẩm
    await news.save(); // lưu dữ liệu sản phẩm mới vào model db
  } catch (error) {
    res.redirect(req.get("Referer") || "/");
  }

  res.redirect(`${systemConfig.prefixAdmin}/news`);
};

// [GET] /admin/news/edit/:id
module.exports.edit = async (req, res) => {
  // dùng try catch để tránh trường hợp tự ý ghi id linh tinh gây ra die server
  try {
    const find = {
      deleted: false,
      _id: req.params.id,
    };

    const news = await News.findOne(find);

    const category = await NewsCategory.find({
    deleted: false,
    });

    const newCategory = createTreeHelper.tree(category);

    res.render("admin/pages/news/edit", {
      pageTitle: "Chỉnh sửa tin tức",
      news: news,
      category: newCategory,
    });
  } catch (error) {
    req.flash("error", "Không tồn tại tin tức");
    res.redirect(`${systemConfig.prefixAdmin}/news`);
  }
};

// [PATCH] /admin/news/edit/:id
module.exports.editPatch = async (req, res) => {
  const id = req.params.id;

  req.body.position = parseInt(req.body.position);

  try {
    const updatedBy = {
      account_id: res.locals.user.id,
      updatedAt: new Date()
    }
    req.body.updateBy = updatedBy;

    await News.updateOne({ _id: id }, {
      ...req.body, // lấy những phần tử cũ trong req.body
      $push: {updatedBy: updatedBy} // cú pháp của mongoose
    });
    req.flash("success", "Cập nhật thành công!");
  } catch (error) {
    req.flash("error", "Cập nhật thất bại!");
  }

  res.redirect(req.get("Referer") || "/");
};

// [GET] /admin/news/detail/:id
module.exports.detail = async (req, res) => {
  // try {
    const find = {
      deleted: false,
      _id: req.params.id,
    };
    
    const news = await News.findOne(find).lean();

    if (news.news_category_id) {
      const category = await NewsCategory.findOne({
        _id: news.news_category_id,
        availabilityStatus: "In Stock", 
        deleted: false,
      }).lean(); 

      if (category) {
        news.category = category;
      }
    }

    res.render("admin/pages/news/detail", {
      pageTitle: news.title,
      news: news,
    });
  // } catch (error) {
  //   req.flash("error", "Không tồn tại tin tức");
  //   res.redirect(`${systemConfig.prefixAdmin}/news`);
  // }
};
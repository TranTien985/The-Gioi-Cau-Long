const ProductCategory = require("../../models/product-category.model"); //database
const Product = require("../../models/product.model"); //database
const systemConfig = require("../../config/system");
const createTreeHelper = require("../../helpers/createTree")
const Account = require("../../models/account.model"); //database

// [GET] /admin/product-category
module.exports.index = async (req, res) => {
  let find = {
    deleted: false,
  };

  const record = await ProductCategory.find(find);

  const newRecord = createTreeHelper.tree(record)

  const attachUpdater = async (items) => {
    for (const item of items) {
      const updatedBy = (item.updatedBy || []).slice(-1)[0];
      if (updatedBy && updatedBy.account_id) {
        const userUpdated = await Account.findById(updatedBy.account_id).catch(
          () => null,
        );
        if (userUpdated) updatedBy.accountFullName = userUpdated.fullName;
      }
      if (item.children) await attachUpdater(item.children);
    }
  };
  await attachUpdater(newRecord);

  res.render("admin/pages/products-category/index", {
    pageTitle: "Trang Danh Sách Sản Phẩm",
    records: newRecord,
  });
};

// [PATCH] /admin/product-category/change-status/:status/:id
module.exports.changeStatus = async (req, res) => {
  // console.log(req.params); dùng để tra tên status và id
  const status = req.params.status;
  const id = req.params.id;

  const updatedBy = {
    account_id: res.locals.user.id,
    updatedAt: new Date()
  }

  await ProductCategory.updateOne({ _id: id }, { 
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

// [PATCH] /adim/product-category/change-multi
module.exports.changeMulti = async (req, res) => {
  const type = req.body.type;
  const ids = (req.body.ids || "").split(", ").filter(Boolean);
  // dùng split(", ") để convert nó thành một mảng

  const updatedBy = {
    account_id: res.locals.user.id,
    updatedAt: new Date()
  }

  // sử dụng updateMany của mongoose
  switch (type) {
    case "In Stock":
      await ProductCategory.updateMany({ _id: { $in: ids } },{
        availabilityStatus: "In Stock",
        $push: {updatedBy: updatedBy} 
        }
      );
      req.flash(
        "success",
        `Cập nhật trạng thái thành công ${ids.length} danh mục!`
      );
      break;
    case "Low Stock":
      await ProductCategory.updateMany({ _id: { $in: ids } },{
        availabilityStatus: "Low Stock", 
        $push: {updatedBy: updatedBy} 
        }
      );
      req.flash(
        "success",
        `Cập nhật trạng thái thành công ${ids.length} danh mục!`
      );
      break;
    case "delete-all":
      await ProductCategory.updateMany(
        { _id: { $in: ids } },
        {
          deleted: true,
          deletedBy: {
            account_id: res.locals.user.id,
            deletedAt: new Date(), 
          }
        }
      );
      req.flash("success", `Đã xóa thành công ${ids.length} danh mục!`);
      break;
    case "change-position":
      // vì các giá trị của position khác nhau nên ta sẽ phải sử dụng forof
      // để có thể duyệt qua từng phần tử trong mảng
      for (const item of ids) {
        let [id, position] = item.split("-"); // sau đó ta sẽ từ mảng tách chuỗi ra
        position = parseInt(position); // vì position là number nên ta phải convert lại kiểu cho dữ liệu

        await ProductCategory.updateOne(
          { _id: id },
          {
            position: position,
            $push: {updatedBy: updatedBy} 
          }
        );
      }
      req.flash(
        "success",
        `Cập nhật vị trí thành công ${ids.length} danh mục!`
      );
      break;

    default:
      break;
  }
  res.redirect(req.get("Referer") || "/");
};

// [DELETE] /adim/product-category/deleteItem/:id
module.exports.deleteItem = async (req, res) => {
  const id = req.params.id;

  // await ProductCategory.deleteOne({_id: id}) dùng để xóa vĩnh viễn

  await ProductCategory.updateOne(
    { _id: id },
    {
      deleted: true,
      deletedBy: {
        account_id: res.locals.user.id,
        deletedAt: new Date(), 
      }
    }
  );
  req.flash("success", `Xóa thành công danh mục!`);

  res.redirect(req.get("Referer") || "/");
};

// [GET] /admin/product-category/create
module.exports.create = async (req, res) => {
  let find = {
    deleted: false
  };

  const record = await ProductCategory.find(find)

  const newRecord = createTreeHelper.tree(record)
  // sau khi xuất được dữ liệu thì sang bên view 
  // cũng phải sử dụng đệ quy để hiển thị hết các danh mục con
  


  res.render("admin/pages/products-category/create", {
    pageTitle: "Tạo danh mục sản phẩm",
    records: newRecord
  });
};

// [POST] /admin/product/createPost
module.exports.createPost = async (req, res) => {
  const permissions = res.locals.role.permissions

  if(permissions.includes("products-category_create")){
    if (req.body.position == "") {
      const count = await ProductCategory.countDocuments();
      req.body.position = count + 1;
    } else {
      req.body.position = parseInt(req.body.position);
    }

    const record = new ProductCategory(req.body); // tạo mới một sản phẩm
    await record.save();

    res.redirect(`${systemConfig.prefixAdmin}/products-category`);
  }else{
    res.send("403")
    return;
  }
};

// [GET] /admin/product-category/edit/:id
module.exports.edit = async (req, res) => {
  try {
    const data = await ProductCategory.findOne({
      deleted: false,
      _id: req.params.id,
    });

    const record = await ProductCategory.find({
    deleted: false,
    });

    const newRecord = createTreeHelper.tree(record);

    res.render("admin/pages/products-category/edit", {
      pageTitle: "Chỉnh sửa sản phẩm",
      data: data,
      records: newRecord,
    });
  } catch (error) {
    req.flash("error", "Không tồn tại sản phẩm");
    res.redirect(`${systemConfig.prefixAdmin}/products-category`);
  }
};

// [PATCH] /admin/product-category/edit/:id
module.exports.editPatch = async (req, res) => {
  const permissions = res.locals.role.permissions
  
  if(permissions.includes("products-category_edit")){
    const id = req.params.id
    req.body.position = parseInt(req.body.position)

    try {
      const updatedBy = {
        account_id: res.locals.user.id,
        updatedAt: new Date()
      }
      await ProductCategory.updateOne({_id: id}, {
        ...req.body, // lấy những phần tử cũ trong req.body
        $push: {updatedBy: updatedBy} // cú pháp của mongoose
      });

      req.flash("success", "Cập nhật thành công!");
    } catch (error) {
      console.log(error);
      
      req.flash("error", "Cập nhật không thành công!");
    }

    res.redirect(req.get("Referer") || "/");
  }else{
    res.send("403")
    return;
  }
};

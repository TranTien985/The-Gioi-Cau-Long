const systemConfig = require("../../config/system");
const Account = require("../../models/account.model");
const Role = require("../../models/roles.model");
const cache = require("../../helpers/cache");

const ROLE_TTL_MS = 2 * 60 * 1000; // 2 phút (tự động xóa ngay khi sửa quyền)

async function getRoleMap() {
  return cache.remember("admin:roles", ROLE_TTL_MS, async () => {
    const roles = await Role.find({ deleted: false }).select("title permissions").lean();
    const map = new Map();
    for (const r of roles) {
      map.set(String(r._id), { ...r, id: String(r._id) });
    }
    return map;
  });
}

// check token khi đăng nhập (giảm từ 2 query tuần tự xuống 1 query song song với cache Role)
module.exports.requireAuth = async (req, res, next) => {
  if (!req.cookies.token) {
    return res.redirect(`${systemConfig.prefixAdmin}/auth/login`);
  }

  const [user, roleMap] = await Promise.all([
    Account.findOne({ token: req.cookies.token, deleted: false }).select("-password").lean(),
    getRoleMap(),
  ]);

  if (!user) {
    return res.redirect(`${systemConfig.prefixAdmin}/auth/login`);
  }

  user.id = String(user._id);
  const role = roleMap.get(String(user.role_id)) || { title: "", permissions: [] };

  res.locals.user = user;
  res.locals.role = role;
  next();
};

module.exports.requirePermission = (permission) => (req, res, next) => {
  const permissions = res.locals.role?.permissions || [];
  const requiredList = Array.isArray(permission) ? permission : [permission];
  const hasPermission = requiredList.some((perm) => permissions.includes(perm));

  if (!hasPermission) {
    req.flash("error", "Bạn không có quyền truy cập chức năng này!");
    return res.redirect(`${systemConfig.prefixAdmin}/dashboard`);
  }
  next();
};

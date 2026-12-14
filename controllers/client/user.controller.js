const crypto = require("crypto");
const mongoose = require("mongoose");
const User = require("../../models/user.model");
const ForgotPassword = require("../../models/forgot-password.model");
const Cart = require("../../models/cart.model");
const Product = require("../../models/product.model");
const md5 = require("md5");

const generateHelper = require("../../helpers/generate")
const sendMailHelper = require("../../helpers/sendMail")
const googleAuthConfig = require("../../config/googleAuth")

function resolveGoogleCallbackUrl(req) {
  if (googleAuthConfig.callbackUrl) return googleAuthConfig.callbackUrl;
  return `${req.protocol}://${req.get("host")}/user/auth/google/callback`;
}

async function syncCartForUser(req, res, user) {
  const expiresCookies = 30 * 24 * 60 * 60 * 1000;
  const userCart = await Cart.findOne({ user_id: user.id });
  const guestCartId = req.cookies.cartId;

  if (userCart) {
    // Gộp sản phẩm từ giỏ tạm (guest cart) vào giỏ hàng sẵn có của tài khoản
    if (
      guestCartId &&
      mongoose.Types.ObjectId.isValid(guestCartId) &&
      String(guestCartId) !== String(userCart._id)
    ) {
      const guestCart = await Cart.findById(guestCartId);
      if (guestCart && !guestCart.user_id) {
        if (Array.isArray(guestCart.products) && guestCart.products.length > 0) {
          const validProductIds = guestCart.products
            .map((item) => item.product_id)
            .filter((id) => mongoose.Types.ObjectId.isValid(id));

          const activeProducts =
            validProductIds.length > 0
              ? await Product.find({
                  _id: { $in: validProductIds },
                  deleted: false,
                  availabilityStatus: "In Stock",
                })
                  .select("_id stock")
                  .lean()
              : [];

          const stockMap = new Map(
            activeProducts.map((p) => [String(p._id), Number(p.stock) || 0])
          );

          let hasChanges = false;
          for (const guestItem of guestCart.products) {
            const productId = String(guestItem.product_id);
            const guestQty = Math.max(1, Number(guestItem.quantity) || 1);
            const stock = stockMap.get(productId) || 0;
            if (stock <= 0) continue;

            const existingItem = userCart.products.find(
              (item) => String(item.product_id) === productId
            );

            if (existingItem) {
              const mergedQty = Math.min(
                stock,
                (Number(existingItem.quantity) || 0) + guestQty
              );
              if (mergedQty !== existingItem.quantity) {
                existingItem.quantity = mergedQty;
                hasChanges = true;
              }
            } else {
              userCart.products.push({
                product_id: productId,
                quantity: Math.min(stock, guestQty),
              });
              hasChanges = true;
            }
          }

          if (hasChanges) {
            await userCart.save();
          }
        }

        // Xóa giỏ tạm sau khi đã gộp xong để tránh rác DB
        await Cart.deleteOne({ _id: guestCart._id });
      }
    }

    res.cookie("cartId", userCart.id, {
      expires: new Date(Date.now() + expiresCookies),
    });
  } else if (guestCartId && mongoose.Types.ObjectId.isValid(guestCartId)) {
    await Cart.updateOne(
      {
        _id: guestCartId,
        $or: [{ user_id: { $exists: false } }, { user_id: "" }, { user_id: null }],
      },
      { user_id: user.id }
    );
  }
}


// [GET] /user/register
module.exports.register = async (req, res) => {
  res.render("client/pages/user/register", {
    pageTitle: 'Đăng kí tài khoản',
  });
}

module.exports.registerPost = async (req, res) => {
  const existEmail = await User.findOne({
    email: req.body.email 
  });

  if(existEmail){
    req.flash("error", "email đã tồn tại");
    res.redirect(req.get("Referer") || "/");
    return;
  }

  req.body.password = md5(req.body.password);
  const user = new User(req.body);
  await user.save();

  res.cookie("tokenUser", user.tokenUser)
  res.redirect("/user/info"); 
}

// [GET] /user/login
module.exports.login = async (req, res) => {
  const emailUser = req.cookies.emailUser ? req.cookies.emailUser : "";

  res.render("client/pages/user/login", {
    pageTitle: 'Đăng nhập tài khoản',
    emailUser: emailUser
  });
}

// [POST] /user/loginPost
module.exports.loginPost = async (req, res) => {
  const email = req.body.email 
  const password = req.body.password 
  
  const user = await User.findOne({
    email : email,
    deleted: false, 
  });

  // check xem có tồn tại tài khoản này không
  if(!user){
    req.flash("error", "Email không tồn tại");
    res.redirect(req.get("Referer") || "/");
    return;
  }

  // check password 
  if(!user.password){
    req.flash("error", "Tài khoản này được đăng ký bằng Google. Vui lòng tiếp tục với Google hoặc dùng Quên mật khẩu để tạo mật khẩu.");
    res.redirect(req.get("Referer") || "/user/login");
    return;
  }

  if(md5(password) !== user.password){
    req.flash("error", "Sai mật khẩu");
    res.redirect(req.get("Referer") || "/");
    return;
  }

  // check trạng thái của tài khoản
  if(user.status == "inactive"){
    req.flash("error", "Tài khoản đang bị khóa");
    res.redirect(req.get("Referer") || "/");
    return;
  }

  await syncCartForUser(req, res, user);

  const cookieOptions = {
    httpOnly: true, 
  };

  if (req.body.remember) {
    // Nếu chọn "Ghi nhớ": Sống 30 ngày
    const expiresIn = 30 * 24 * 60 * 60 * 1000;
    cookieOptions.expires = new Date(Date.now() + expiresIn);

    res.cookie("emailUser", user.email, { 
      expires: new Date(Date.now() + expiresIn)
    });
  }

  res.cookie("tokenUser", user.tokenUser, cookieOptions);
  res.redirect("/"); 
}

// [GET] /user/auth/google
module.exports.googleAuth = (req, res) => {
  if (!googleAuthConfig.clientId || !googleAuthConfig.clientSecret) {
    req.flash("error", "Tính năng đăng nhập bằng Google chưa được cấu hình (thiếu GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).");
    return res.redirect("/user/login");
  }

  const state = crypto.randomBytes(24).toString("hex");
  res.cookie("google_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: googleAuthConfig.clientId,
    redirect_uri: resolveGoogleCallbackUrl(req),
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });

  return res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
};

// [GET] /user/auth/google/callback
module.exports.googleAuthCallback = async (req, res) => {
  try {
    const { code, state, error } = req.query;
    const savedState = req.cookies.google_oauth_state;
    res.clearCookie("google_oauth_state");

    if (error) {
      req.flash("error", "Bạn đã hủy đăng nhập bằng Google.");
      return res.redirect("/user/login");
    }

    if (!code || !state || !savedState || state !== savedState) {
      req.flash("error", "Phiên xác thực Google không hợp lệ. Vui lòng thử lại!");
      return res.redirect("/user/login");
    }

    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: googleAuthConfig.clientId,
        client_secret: googleAuthConfig.clientSecret,
        redirect_uri: resolveGoogleCallbackUrl(req),
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      req.flash("error", "Không thể xác thực với Google. Vui lòng thử lại!");
      return res.redirect("/user/login");
    }

    const tokenData = await tokenRes.json();
    const userInfoRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    if (!userInfoRes.ok) {
      req.flash("error", "Không thể lấy thông tin tài khoản Google.");
      return res.redirect("/user/login");
    }

    const profile = await userInfoRes.json();
    if (!profile.email || !profile.sub) {
      req.flash("error", "Tài khoản Google không cung cấp địa chỉ email hợp lệ.");
      return res.redirect("/user/login");
    }

    let user = await User.findOne({
      deleted: false,
      $or: [{ googleId: profile.sub }, { email: profile.email }],
    });

    if (user) {
      if (user.status === "inactive") {
        req.flash("error", "Tài khoản đang bị khóa!");
        return res.redirect("/user/login");
      }

      let updated = false;
      if (!user.googleId) {
        user.googleId = profile.sub;
        updated = true;
      }
      if (!user.avatar && profile.picture) {
        user.avatar = profile.picture;
        updated = true;
      }
      if (updated) await user.save();
    } else {
      user = new User({
        fullName: profile.name || profile.email.split("@")[0],
        email: profile.email,
        googleId: profile.sub,
        avatar: profile.picture || "",
        authProvider: "google",
        tokenUser: generateHelper.generateRandomString(20),
        status: "active",
      });
      await user.save();
    }

    await syncCartForUser(req, res, user);

    const expiresIn = 30 * 24 * 60 * 60 * 1000;
    res.cookie("tokenUser", user.tokenUser, {
      httpOnly: true,
      expires: new Date(Date.now() + expiresIn),
    });

    req.flash("success", "Đăng nhập bằng Google thành công!");
    return res.redirect("/");
  } catch (err) {
    console.error("Google OAuth error:", err);
    req.flash("error", "Có lỗi xảy ra khi đăng nhập bằng Google. Vui lòng thử lại!");
    return res.redirect("/user/login");
  }
};

// [GET] /user/logout
module.exports.logout = async (req, res) => {
  res.clearCookie("tokenUser");
  res.clearCookie("cartId");
  res.redirect("/")
}

// [GET] /user/password/forgot
module.exports.forgotPassword = async (req, res) => {
  res.render("client/pages/user/forgot-password", {
    pageTitle: 'Lấy lại mật khẩu',
  });
}

// [POST] /user/password/forgot
module.exports.forgotPasswordPost = async (req, res) => {
  const email = req.body.email;

  const user = await User.findOne({
    email: email,
    deleted: false,
  });

  if(!user){
    req.flash("error", "Email không tồn tại");
    res.redirect(req.get("Referer") || "/");
    return;
  }

  // Lưu thông tin vào database
  const otp = generateHelper.generateRandomNumber(8);
  const timeExpire = 3;

  const objectForgotPassword = {
    email: email,
    otp: otp,
    expireAt: Date.now() + timeExpire * 60 * 1000,
  };

  const forgotPassword = new ForgotPassword(objectForgotPassword);
  await forgotPassword.save();
  

  // Nếu tồn tại email thì gửi mã OTP qua email
  const subject = "Mã OTP xác minh lấy lại mật khẩu";
  const html = `
    Mã OTP để lấy lại mật khẩu là: <b>${otp}</b>. Thời hạn sử dụng là 3 phút.
  `;

  sendMailHelper.sendMail(email, subject, html);
  
  res.redirect(`/user/password/otp?email=${email}`);
}

// [GET] /user/password/otp
module.exports.otpPassword = async (req, res) => {
  const email = req.query.email;

  const result = await ForgotPassword.findOne({
    email: email
  });

  if (!result) {
    req.flash("error", "Email không tồn tại hoặc yêu cầu đã hết hạn.");
    return res.redirect("/user/password/forgot");
  }

  res.render("client/pages/user/otp-password", {
    pageTitle: 'Nhập mã OTP',
    email: email,
    expireAt: result.expireAt,
  });

}

// [POST] /user/password/otp
module.exports.otpPasswordPost = async (req, res) => {
  const email = req.body.email;
  const otp = req.body.otp;
  
  const result = await ForgotPassword.findOne({
    email: email, 
    otp: otp, 
  });


  if(!result){
    req.flash("error", "OTP Không hợp lệ!");
    res.redirect(req.get("Referer") || "/");
    return;
  }
  
  const user = await User.findOne({
    email: email,
  });

  res.cookie("tokenUser", user.tokenUser);
  // khi đã xác nhận muốn thay đổi mk thì phải gửi ngầm lên tokenUser của tài khoản đó
  // để bt khi nhập mk mới sẽ của tài khoản nào

  res.redirect("/user/password/reset");

}

// [GET] /user/password/reset
module.exports.resetPassword = async (req, res) => {
  const email = req.query.email;

  res.render("client/pages/user/reset-password", {
    pageTitle: 'Đổi mật khẩu',
    email: email,
  });

}

// [POST] /user/password/reset
module.exports.resetPasswordPost = async (req, res) => {
  const password = req.body.password;
  const tokenUser = req.cookies.tokenUser;

  await User.updateOne({
    tokenUser: tokenUser,
  },{
    password: md5(password),
  });

  req.flash("success", "Xác nhận thành công!");
  res.redirect("/")

}

// [GET] /user/info
module.exports.info = async (req, res) => {
  res.render("client/pages/user/info", {
    pageTitle: 'Thông tin tài khoản',
  });
}

// [PATCH] /user/info/:id
module.exports.infoEdit = async (req, res) => {
  const id = res.locals.user.id;// Lấy id từ token hoặc session đăng nhập

  const updatedData = {
    fullName: req.body.fullName,
    phone: req.body.phone
  };

  await User.updateOne({ _id: id }, updatedData);
  
  // Thông báo và load lại trang
  req.flash('success', 'Cập nhật thành công!');
  res.redirect('/user/info');
}
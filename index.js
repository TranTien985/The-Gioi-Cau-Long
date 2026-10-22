const express = require("express");
const path = require("path"); // dành cho TinyMCE
const methodOverride = require("method-override");
const database = require("./config/database");
const flash = require("express-flash"); // thư viện hỗ trợ tạo thông báo
const cookieParser = require("cookie-parser"); // hỗ trợ cho express-flash
const session = require("express-session"); // hỗ trợ cho express-flash
const moment = require("moment");
require("dotenv").config();

const systemConfig = require("./config/system");

const routeAdmin = require("./routes/admin/index.route"); //import routes dành cho admin
const route = require("./routes/client/index.route"); // import file routes
const app = express();
const port = Number(process.env.PORT) || 3000;

app.use(methodOverride("_method")); // thư viện ghi đề phương thức PATCH

app.use(express.urlencoded({ extended: true }));

// express-flash
app.use(cookieParser("aksdjhasdvajsdia"));
app.use(
  session({
    secret: process.env.SESSION_SECRET || "local-development-secret",
    resave: false,
    saveUninitialized: true,
    cookie: { maxAge: 60000 },
  }),
);
app.use(flash());
//End express-flash

// TinyMCE
app.use(
  "/tinymce",
  express.static(path.join(__dirname, "node_modules", "tinymce")),
);
// End TinyMCE

// pug
app.set("views", `${__dirname}/views`);
app.set("view engine", "pug");

// css, js
app.use(express.static(`${__dirname}/public`)); // biến __dirname dùng để trỏ cấu trúc thư mục của dự án

// App locals Variable
app.locals.prefixAdmin = systemConfig.prefixAdmin;
app.locals.moment = moment;

//Routes
routeAdmin(app);
route(app);
app.all(/.*/, (req, res) => {
  res.status(404).render("client/pages/error/404", {
    pageTitle: "404 Not Found",
  });
});

app.use((error, req, res, next) => {
  console.error(error);
  if (res.headersSent) return next(error);
  res.status(500).send("Đã xảy ra lỗi phía máy chủ");
});

const start = async () => {
  await database.connect();
  return app.listen(port, () => {
    console.log(`http://localhost:${port}`);
  });
};

if (require.main === module) {
  start().catch((error) => {
    console.error("Không thể khởi động ứng dụng:", error.message);
    process.exitCode = 1;
  });
}

module.exports = { app, start };

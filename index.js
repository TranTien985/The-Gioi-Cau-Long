const express = require('express');
const compression = require('compression');
const path = require('path'); // dành cho TinyMCE
const methodOverride = require('method-override');
const database = require("./config/database");
const flash = require('express-flash'); // thư viện hỗ trợ tạo thông báo
const cookieParser = require('cookie-parser'); // hỗ trợ cho express-flash
const session = require('express-session'); // hỗ trợ cho express-flash
const bodyParser = require('body-parser') // dùng để đọc dữ liệu req.body
const moment = require('moment');
require("dotenv").config();

const systemConfig = require("./config/system")

const routeAdmin = require('./routes/admin/index.route'); //import routes dành cho admin
const route = require('./routes/client/index.route'); // import file routes 
const app = express()
app.set('trust proxy', 1);
app.set('etag', false);
const port = process.env.PORT || 3000;

// Nén Gzip chuẩn Express cho HTML/CSS/JS/JSON
app.use(compression());

app.use(methodOverride('_method')) // thư viện ghi đề phương thức PATCH 

app.use(bodyParser.urlencoded()) // body-parser

if (require.main === module && process.env.NODE_ENV !== 'test') {
  database.connect(); // liên kết database
}

// express-flash
app.use(cookieParser('aksdjhasdvajsdia'));
app.use(session({
  secret: 'keyboard cat',
  resave: false,
  saveUninitialized: true,
  cookie: { maxAge: 60000 }
}))
app.use(flash());
//End express-flash

// TinyMCE
app.use('/tinymce', express.static(path.join(__dirname, 'node_modules', 'tinymce'), { maxAge: '30d' }));
// End TinyMCE

// pug
app.set('views', `${__dirname}/views`);
app.set('view engine', 'pug');

// css, js, images (cache trình duyệt 7 ngày + ETag tự kiểm tra khi file đổi)
app.use(express.static(`${__dirname}/public`, { maxAge: '7d', etag: true })); // biến __dirname dùng để trỏ cấu trúc thư mục của dự án

// App locals Variable
app.locals.prefixAdmin = systemConfig.prefixAdmin;
app.locals.moment = moment;

// Health check endpoint (đặt trước client middlewares để không tạo Cart rác trong DB)
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

//Routes
// Webhook ngân hàng (SePay) - đặt TRƯỚC các route client để không chạy qua middleware giỏ hàng/danh mục
const checkoutController = require('./controllers/client/checkout.controller');
const { webhookLimiter } = require('./middlewares/clients/rateLimit.middleware');
app.post('/webhook/sepay', webhookLimiter, express.json(), checkoutController.sepayWebhook);

// Trang động (HTML theo phiên đăng nhập/giỏ hàng) không lưu cache trình duyệt, tránh lỗi 304 ETag cũ
app.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  next();
});

routeAdmin(app)
route(app)
app.all(/.*/, (req, res) => {
  res.render("client/pages/error/404", {
    pageTitle: "404 Not Found",
  });
});


// này là để mở cổng port khi chạy trực tiếp (không mở port khi import làm Integration Test)
if (require.main === module) {
  app.listen(port, () => {
    console.log(`Server running on http://localhost:${port}`);
  });

  if (process.env.NODE_ENV !== 'test') {
    const { cancelExpiredOrders } = require('./helpers/cancelExpiredOrders');
    const expireCheckTimer = setInterval(() => {
      cancelExpiredOrders().catch((err) =>
        console.error('Lỗi tự động hủy đơn quá hạn:', err)
      );
    }, 60 * 1000);
    if (typeof expireCheckTimer.unref === 'function') {
      expireCheckTimer.unref();
    }
  }
}

module.exports = app;
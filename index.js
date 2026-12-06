const express = require('express');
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
const port = process.env.PORT || 3000;

app.use(methodOverride('_method')) // thư viện ghi đề phương thức PATCH 

app.use(bodyParser.urlencoded()) // body-parser

database.connect(); // liên kết database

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
app.use('/tinymce', express.static(path.join(__dirname, 'node_modules', 'tinymce')));
// End TinyMCE

// pug
app.set('views', `${__dirname}/views`);
app.set('view engine', 'pug');

// css, js
app.use(express.static(`${__dirname}/public`)); // biến __dirname dùng để trỏ cấu trúc thư mục của dự án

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
app.post('/webhook/sepay', express.json(), checkoutController.sepayWebhook);

routeAdmin(app)
route(app)
app.all(/.*/, (req, res) => {
  res.render("client/pages/error/404", {
    pageTitle: "404 Not Found",
  });
});


// này là để mở cổng port
app.listen(port, () => {
  console.log(`Server running on http://localhost:${port}`)
})
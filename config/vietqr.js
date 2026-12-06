const BANK_NAMES = {
  MB: "MBBank (Ngân hàng Quân Đội)",
  VCB: "Vietcombank (Ngoại thương Việt Nam)",
  TCB: "Techcombank (Kỹ thương Việt Nam)",
  BIDV: "BIDV (Đầu tư và Phát triển)",
  CTG: "VietinBank (Công thương Việt Nam)",
  ACB: "ACB (Á Châu)",
  VPB: "VPBank (Việt Nam Thịnh Vượng)",
  TPB: "TPBank (Tiên Phong)",
  STB: "Sacombank (Sài Gòn Thương Tín)",
  VIB: "VIB (Quốc tế Việt Nam)",
  SHB: "SHB (Sài Gòn - Hà Nội)",
  HDB: "HDBank (Phát triển TP.HCM)",
  MSB: "MSB (Hàng Hải)",
  OCB: "OCB (Phương Đông)",
  LPB: "LPBank (Lộc Phát Việt Nam)",
};

const bankId = (process.env.VIETQR_BANK_ID || "MB").toUpperCase();

module.exports = {
  bankId: bankId,
  bankName: BANK_NAMES[bankId] || bankId,
  accountNo: process.env.VIETQR_ACCOUNT_NO || "0987654321",
  accountName: process.env.VIETQR_ACCOUNT_NAME || "TRAN QUANG TIEN",
  template: "compact2", // template chuẩn gọn đẹp của VietQR
  // API Key cấu hình trong SePay (Webhook -> Kiểu chứng thực: API Key)
  // SePay sẽ gửi header: "Authorization: Apikey <SEPAY_WEBHOOK_API_KEY>"
  webhookApiKey: process.env.SEPAY_WEBHOOK_API_KEY || "",
  // Thời gian chờ chuyển khoản hiển thị cho khách (phút)
  expireMinutes: Number(process.env.VIETQR_EXPIRE_MINUTES) || 15,
};

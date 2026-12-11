document.addEventListener("DOMContentLoaded", () => {
  // Gọi qua proxy backend để tránh lỗi CORS từ production.cas.so
  const host = "/checkout/communes";

  const provinceEl = document.querySelector("#province");
  const wardEl = document.querySelector("#ward");

  const provinceNameEl = document.querySelector("#provinceName");
  const wardNameEl = document.querySelector("#wardName");

  // Biến lưu trữ toàn bộ dữ liệu
  let allCommunes = [];

  // 1. Hàm tải dữ liệu và khởi tạo
  const loadData = async () => {
    try {
      const response = await fetch(host);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = await response.json();

      // Dữ liệu mới nằm trong mảng "communes"
      allCommunes = data.communes || [];

      loadProvinces();
    } catch (error) {
      console.error("Lỗi khi tải dữ liệu:", error);
    }
  };

  // 2. Tách và hiển thị danh sách Tỉnh/Thành phố
  const loadProvinces = () => {
    // Sử dụng Map để lọc các tỉnh duy nhất dựa trên provinceCode
    const uniqueProvinces = new Map();

    allCommunes.forEach((commune) => {
      if (!uniqueProvinces.has(commune.provinceCode)) {
        uniqueProvinces.set(commune.provinceCode, commune.provinceName);
      }
    });

    // Thêm option vào thẻ select
    uniqueProvinces.forEach((name, code) => {
      provinceEl.add(new Option(name, code));
    });
  };

  // 3. Sự kiện chọn Tỉnh/Thành phố
  provinceEl.addEventListener("change", () => {
    const provinceCode = provinceEl.value;

    // Lấy tên Tỉnh gán vào input ẩn
    const selectedOption = provinceEl.options[provinceEl.selectedIndex];
    provinceNameEl.value = selectedOption.text;

    wardEl.innerHTML = '<option value="">-- Chọn xã/phường --</option>';
    wardNameEl.value = "";

    if (!provinceCode) return;
    const wardsInProvince = allCommunes.filter(
      (c) => c.provinceCode === provinceCode
    );

    // Đổ dữ liệu thẳng vào ô Xã/Phường
    wardsInProvince.forEach((ward) => {
      wardEl.add(new Option(ward.name, ward.code));
    });
  });

  // 5. chọn Xã/Phường
  wardEl.addEventListener("change", () => {
    const selectedOption = wardEl.options[wardEl.selectedIndex];
    wardNameEl.value = selectedOption.text;
  });

  // Chạy hàm tải dữ liệu khi trang load
  loadData();

  // Chống bấm đúp (double-submit) nút ĐẶT HÀNG gây tạo 2 đơn và trừ x2 tồn kho
  const checkoutForm = document.querySelector(".checkout-form");
  if (checkoutForm) {
    let isSubmitting = false;
    checkoutForm.addEventListener("submit", (e) => {
      if (isSubmitting) {
        e.preventDefault();
        return;
      }
      isSubmitting = true;
      const submitBtn = checkoutForm.querySelector(".btn-place-order");
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "ĐANG XỬ LÝ...";
      }
    });
  }
});

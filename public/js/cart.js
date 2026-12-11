// 1. Cập nhật lại số lượng sản phẩm trong giỏ hàng
const inputQuantity = document.querySelectorAll("input[name='quantity']");

if (inputQuantity.length > 0) {
  inputQuantity.forEach((input) => {
    input.addEventListener("change", () => {
      const productId = input.getAttribute("product-id");
      const quantity = input.value;

      window.location.href = `/cart/update/${productId}/${quantity}`;
    });
  });
}

// 2. Chọn sản phẩm để thanh toán
const selectAllCheckbox = document.getElementById("select-all-cart");
const itemCheckboxes = document.querySelectorAll(".cart-item-checkbox");
const subtotalEl = document.getElementById("cart-subtotal");
const totalEl = document.getElementById("cart-total");
const selectedCountEl = document.getElementById("cart-selected-count");
const checkoutBtn = document.getElementById("btn-proceed-checkout");

if (itemCheckboxes.length > 0 && checkoutBtn) {
  const updateCartSelection = () => {
    const selectedIds = [];
    let total = 0;

    itemCheckboxes.forEach((cb) => {
      if (!cb.disabled && cb.checked) {
        selectedIds.push(cb.value);
        total += Number(cb.dataset.price) || 0;
      }
    });

    const enabledCheckboxes = Array.from(itemCheckboxes).filter((cb) => !cb.disabled);
    const formatted = `${total.toLocaleString("vi-VN")} ₫`;
    if (subtotalEl) subtotalEl.textContent = formatted;
    if (totalEl) totalEl.textContent = formatted;
    if (selectedCountEl) selectedCountEl.textContent = selectedIds.length;

    if (selectAllCheckbox) {
      selectAllCheckbox.checked =
        enabledCheckboxes.length > 0 &&
        selectedIds.length === enabledCheckboxes.length;
      selectAllCheckbox.indeterminate =
        selectedIds.length > 0 && selectedIds.length < enabledCheckboxes.length;
    }

    if (selectedIds.length === 0) {
      checkoutBtn.classList.add("disabled");
      checkoutBtn.setAttribute("aria-disabled", "true");
      checkoutBtn.setAttribute("href", "#");
    } else {
      checkoutBtn.classList.remove("disabled");
      checkoutBtn.removeAttribute("aria-disabled");
      checkoutBtn.setAttribute(
        "href",
        `/checkout?items=${encodeURIComponent(selectedIds.join(","))}`
      );
    }
  };

  if (selectAllCheckbox) {
    selectAllCheckbox.addEventListener("change", () => {
      itemCheckboxes.forEach((cb) => {
        if (!cb.disabled) {
          cb.checked = selectAllCheckbox.checked;
        }
      });
      updateCartSelection();
    });
  }

  itemCheckboxes.forEach((cb) => {
    cb.addEventListener("change", updateCartSelection);
  });

  checkoutBtn.addEventListener("click", (e) => {
    const anyChecked = Array.from(itemCheckboxes).some((cb) => cb.checked);
    if (!anyChecked) {
      e.preventDefault();
      alert("Vui lòng chọn ít nhất 1 sản phẩm để thanh toán!");
    }
  });

  // Nếu chuyển từ nút "Mua lại" (?selected=id1,id2), chỉ tick sẵn các sản phẩm mua lại
  const urlParams = new URLSearchParams(window.location.search);
  const preselectedParam = urlParams.get("selected");
  if (preselectedParam) {
    const preselectedSet = new Set(
      preselectedParam
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean)
    );
    if (preselectedSet.size > 0) {
      itemCheckboxes.forEach((cb) => {
        cb.checked = preselectedSet.has(cb.value);
      });
    }
  }

  // Khởi tạo trạng thái ban đầu
  updateCartSelection();
}

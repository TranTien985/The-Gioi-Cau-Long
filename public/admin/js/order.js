// Button Status (Bộ lọc)
const orderButtonStatus = document.querySelectorAll("[order-button-status]") 
// các thuộc tính tự định nghĩa thì phải thêm ngoặc vuông vào 

if(orderButtonStatus.length > 0 ){
  let url = new URL(window.location.href); // lấy url của trang

  orderButtonStatus.forEach(button =>{
    button.addEventListener("click", () => {
      const status = button.getAttribute("order-button-status")
      if(status){
        // đặt lại trạng thái cho url
        url.searchParams.set("orderStatus", status)
      }
      else{
        url.searchParams.delete("orderStatus")
      }

      // Điều hướng lại url
      window.location.href = url.href;
    })
  })
}
// End Button Status

// Form Search Order
const formSearchOrder = document.querySelector("#form-search-order")

if(formSearchOrder){
  let url = new URL(window.location.href)
  formSearchOrder.addEventListener("submit", (e) =>{
    e.preventDefault(); // để không bị load trang
    const keyword = e.target.elements.keyword.value

    if(keyword){
      url.searchParams.set("keyword", keyword)
    }
    else{
      url.searchParams.delete("keyword")
    }
    
    window.location.href = url.href;
  })
}
// End Form Search

// Checkbox multi
const orderCheckboxMulti = document.querySelector("[order-checkbox-multi]")
if(orderCheckboxMulti){
  const inputCheckAll = orderCheckboxMulti.querySelector("input[name='checkall']")
  const inputsId = orderCheckboxMulti.querySelectorAll("input[name='id']")
  
  // logic checkall
  inputCheckAll.addEventListener("click", () => {
    // kiểm tra ô input được check hay chưa ta dùng từ khóa "check"
    if(inputCheckAll.checked){
      inputsId.forEach(input => {
        input.checked = true
      })
    }
    else{
      inputsId.forEach(input => {
        input.checked = false
      })
    }
  })

  // logic check
  inputsId.forEach(input => {
    input.addEventListener("click", () => {
      const countChecked = orderCheckboxMulti.querySelectorAll("input[name='id']:checked").length// tìm ra những ô input checked
      
      if(countChecked == inputsId.length){
        inputCheckAll.checked = true
      }
      else{
        inputCheckAll.checked = false
      }
    })
  })
}
// End Checkbox multi


// Xử lý Form Change Multi
const orderFormChangeMulti = document.querySelector("[order-form-change-multi]");

if(orderFormChangeMulti) {
  orderFormChangeMulti.addEventListener("submit", (e) => {
    e.preventDefault(); // Luôn chặn submit mặc định trước

    const form = e.target;
    
    // Tìm các ô checkbox đã được tích
    // name='id' phải khớp với phần view index.pug
    const inputsChecked = document.querySelectorAll("input[name='id']:checked");

    if(inputsChecked.length > 0) {
      let ids = [];
      const inputIds = form.querySelector("input[name='ids']");

      inputsChecked.forEach(input => {
        const id = input.value;
        if(id) {
            ids.push(id);
        }
      });

      // Chuyển mảng ids thành chuỗi: "id1, id2, id3"
      inputIds.value = ids.join(", ");

      if(inputIds.value) {
        form.submit(); // Gửi form
      }
    } else {
      alert("Vui lòng chọn ít nhất một bản ghi!");
    }
  });
}

// Change one order status directly from the table.
const orderStatusSelects = document.querySelectorAll("[order-status-select]");

if(orderStatusSelects.length > 0) {
  const statusLabels = {
    Pending: "Chờ xác nhận",
    Confirmed: "Đã xác nhận",
    Shipping: "Đang giao",
    Delivered: "Đã giao",
    Cancelled: "Đã hủy"
  };

  orderStatusSelects.forEach((select) => {
    select.addEventListener("change", () => {
      const currentStatus = select.getAttribute("data-current-status");
      const nextStatus = select.value;
      const isConfirm = confirm(
        `Chuyển trạng thái từ “${statusLabels[currentStatus]}” sang “${statusLabels[nextStatus]}”?`
      );

      if (!isConfirm) {
        select.value = currentStatus;
        return;
      }

      select.style.pointerEvents = "none";
      select.style.opacity = "0.6";
      select.closest("form").submit();
    });
  });
}

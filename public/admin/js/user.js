// Change status
const changeStatusForm = document.querySelector("#form-change-status");
if (changeStatusForm) {
  const buttonsChangeStatus = document.querySelectorAll("[button-change-status]");
  buttonsChangeStatus.forEach((button) => {
    button.addEventListener("click", () => {
      const currentStatus = button.getAttribute("data-status");
      const id = button.getAttribute("data-id");
      const nextStatus = currentStatus === "active" ? "inactive" : "active";
      const path = changeStatusForm.getAttribute("data-path");
      changeStatusForm.action = `${path}/${nextStatus}/${id}?_method=PATCH`;
      changeStatusForm.submit();
    });
  });
}

// Delete user
const deleteForm = document.querySelector("#form-delete-item");
if (deleteForm) {
  const buttonsDelete = document.querySelectorAll("[button-delete]");
  buttonsDelete.forEach((button) => {
    button.addEventListener("click", () => {
      const isConfirm = window.confirm("Bạn có chắc muốn xóa tài khoản này?");
      if (isConfirm) {
        const id = button.getAttribute("data-id");
        const path = deleteForm.getAttribute("data-path");
        deleteForm.action = `${path}/${id}?_method=DELETE`;
        deleteForm.submit();
      }
    });
  });
}


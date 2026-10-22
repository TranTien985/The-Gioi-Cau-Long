const changeStatusForm = document.querySelector("#form-change-status");
document.querySelectorAll("[button-change-status]").forEach((button) => {
  button.addEventListener("click", () => {
    const currentStatus = button.dataset.status;
    const nextStatus = currentStatus === "In Stock" ? "Low Stock" : "In Stock";
    changeStatusForm.action = `${changeStatusForm.dataset.path}/${nextStatus}/${button.dataset.id}?_method=PATCH`;
    changeStatusForm.submit();
  });
});

const deleteForm = document.querySelector("#form-delete-item");
document.querySelectorAll("[button-delete]").forEach((button) => {
  button.addEventListener("click", () => {
    if (!window.confirm("Bạn có chắc muốn xóa bản ghi này?")) return;
    deleteForm.action = `${deleteForm.dataset.path}/${button.dataset.id}?_method=DELETE`;
    deleteForm.submit();
  });
});

const checkboxMulti = document.querySelector("[checkbox-multi]");
if (checkboxMulti) {
  const checkAll = checkboxMulti.querySelector("input[name='checkall']");
  const itemCheckboxes = checkboxMulti.querySelectorAll("input[name='id']");

  checkAll?.addEventListener("change", () => {
    itemCheckboxes.forEach((item) => {
      item.checked = checkAll.checked;
    });
  });

  itemCheckboxes.forEach((item) => {
    item.addEventListener("change", () => {
      checkAll.checked = [...itemCheckboxes].every((checkbox) => checkbox.checked);
    });
  });
}

const multiForm = document.querySelector("[form-change-multi]");
multiForm?.addEventListener("submit", (event) => {
  const selected = [...document.querySelectorAll("input[name='id']:checked")];
  const type = multiForm.elements.type.value;
  if (!type || selected.length === 0) {
    event.preventDefault();
    window.alert("Vui lòng chọn bản ghi và hành động.");
    return;
  }

  multiForm.elements.ids.value = selected
    .map((item) => {
      if (type !== "change-position") return item.value;
      const position = item.closest("tr").querySelector("input[name='position']").value;
      return `${item.value}-${position}`;
    })
    .join(", ");
});

document.querySelectorAll("[button-pagination]").forEach((button) => {
  button.addEventListener("click", () => {
    const url = new URL(window.location.href);
    url.searchParams.set("page", button.getAttribute("button-pagination"));
    window.location.href = url.href;
  });
});

const sortSelect = document.querySelector("[sort-select]");
if (sortSelect) {
  const url = new URL(window.location.href);
  const sortKey = url.searchParams.get("sortKey");
  const sortValue = url.searchParams.get("sortValue");
  if (sortKey && sortValue) sortSelect.value = `${sortKey}-${sortValue}`;

  sortSelect.addEventListener("change", () => {
    const [key, value] = sortSelect.value.split("-");
    url.searchParams.set("sortKey", key);
    url.searchParams.set("sortValue", value);
    window.location.href = url.href;
  });

  document.querySelector("[sort-clear]")?.addEventListener("click", () => {
    url.searchParams.delete("sortKey");
    url.searchParams.delete("sortValue");
    window.location.href = url.href;
  });
}

document.querySelectorAll("[upload-image]").forEach((container) => {
  const input = container.querySelector("[upload-image-input]");
  const preview = container.querySelector("[upload-image-preview]");
  const remove = container.querySelector("[icon-delete-image]");

  input?.addEventListener("change", () => {
    const [file] = input.files;
    if (!file) return;
    preview.src = URL.createObjectURL(file);
    remove?.classList.remove("hide");
  });

  remove?.addEventListener("click", () => {
    input.value = "";
    preview.removeAttribute("src");
    remove.classList.add("hide");
  });
});

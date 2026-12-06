document.addEventListener("DOMContentLoaded", () => {
  const form = document.querySelector(".review-form");
  const mediaInput = document.querySelector("#media");
  const uploadZone = document.querySelector(".review-upload-zone");
  const preview = document.querySelector("#review-media-preview");
  const mediaError = document.querySelector("#review-media-error");
  const content = document.querySelector("#content");
  const characterCount = document.querySelector("#review-character-count");
  const submitButton = document.querySelector(".review-submit");

  if (!form || !mediaInput || !uploadZone || !preview) return;

  const maxFiles = 5;
  const maxFileSize = 50 * 1024 * 1024;
  let selectedFiles = [];
  let previewUrls = [];

  const showError = (message = "") => {
    mediaError.textContent = message;
    mediaError.classList.toggle("d-none", !message);
  };

  const syncInputFiles = () => {
    const transfer = new DataTransfer();
    selectedFiles.forEach(file => transfer.items.add(file));
    mediaInput.files = transfer.files;
  };

  const clearPreviewUrls = () => {
    previewUrls.forEach(url => URL.revokeObjectURL(url));
    previewUrls = [];
  };

  const renderPreviews = () => {
    clearPreviewUrls();
    preview.innerHTML = "";

    selectedFiles.forEach((file, index) => {
      const item = document.createElement("div");
      item.className = "review-media-item";

      const url = URL.createObjectURL(file);
      previewUrls.push(url);

      const media = document.createElement(file.type.startsWith("video/") ? "video" : "img");
      media.src = url;
      media.className = "review-media-thumbnail";
      if (media.tagName === "VIDEO") {
        media.muted = true;
        media.preload = "metadata";
      }

      const typeBadge = document.createElement("span");
      typeBadge.className = "review-media-type";
      typeBadge.textContent = file.type.startsWith("video/") ? "Video" : "Ảnh";

      const removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.className = "review-media-remove";
      removeButton.setAttribute("aria-label", `Xóa ${file.name}`);
      removeButton.innerHTML = '<i class="fa-solid fa-xmark"></i>';
      removeButton.addEventListener("click", () => {
        selectedFiles.splice(index, 1);
        syncInputFiles();
        showError();
        renderPreviews();
      });

      const fileName = document.createElement("span");
      fileName.className = "review-media-name";
      fileName.textContent = file.name;

      item.append(media, typeBadge, removeButton, fileName);
      preview.appendChild(item);
    });

    uploadZone.classList.toggle("has-files", selectedFiles.length > 0);
  };

  const addFiles = (files) => {
    showError();
    const incomingFiles = Array.from(files);

    for (const file of incomingFiles) {
      if (!file.type.startsWith("image/") && !file.type.startsWith("video/")) {
        showError("Chỉ chấp nhận tệp ảnh hoặc video.");
        continue;
      }

      if (file.size > maxFileSize) {
        showError(`Tệp “${file.name}” vượt quá giới hạn 50 MB.`);
        continue;
      }

      const duplicated = selectedFiles.some(item =>
        item.name === file.name && item.size === file.size && item.lastModified === file.lastModified
      );
      if (duplicated) continue;

      if (selectedFiles.length >= maxFiles) {
        showError("Bạn chỉ có thể tải tối đa 5 ảnh hoặc video.");
        break;
      }

      selectedFiles.push(file);
    }

    syncInputFiles();
    renderPreviews();
  };

  mediaInput.addEventListener("change", () => addFiles(mediaInput.files));

  ["dragenter", "dragover"].forEach(eventName => {
    uploadZone.addEventListener(eventName, event => {
      event.preventDefault();
      uploadZone.classList.add("is-dragging");
    });
  });

  ["dragleave", "drop"].forEach(eventName => {
    uploadZone.addEventListener(eventName, event => {
      event.preventDefault();
      uploadZone.classList.remove("is-dragging");
    });
  });

  uploadZone.addEventListener("drop", event => addFiles(event.dataTransfer.files));

  if (content && characterCount) {
    const updateCharacterCount = () => {
      characterCount.textContent = `${content.value.length}/1000`;
    };
    content.addEventListener("input", updateCharacterCount);
    updateCharacterCount();
  }

  form.addEventListener("submit", () => {
    syncInputFiles();
    submitButton.disabled = true;
    submitButton.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-2"></i>Đang gửi...';
  });

  window.addEventListener("beforeunload", clearPreviewUrls);
});

if (window.tinymce) {
  tinymce.init({
    selector: ".textarea-mce",
    license_key: "gpl",
    plugins: "lists link image code",
    toolbar:
      "undo redo | blocks | bold italic | bullist numlist | link image | code",
  });
}

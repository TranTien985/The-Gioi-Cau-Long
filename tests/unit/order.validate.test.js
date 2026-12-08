const orderValidate = require("../../validates/client/order.validate");

function mockExpress(body = {}) {
  const req = { body, flash: jest.fn() };
  const res = { redirect: jest.fn() };
  const next = jest.fn();
  return { req, res, next };
}

const validOrderBody = {
  fullName: "Nguyen Van A",
  phone: "0987654321",
  email: "nguyenvana@example.com",
  province: "Ha Noi",
  ward: "Phuong Dich Vong",
  address: "123 Xuan Thuy",
};

describe("order validate middleware", () => {
  test("order_ValidPayload_CallsNextOnceWithoutFlashOrRedirect", () => {
    // Arrange
    const { req, res, next } = mockExpress({ ...validOrderBody });

    // Act
    orderValidate.order(req, res, next);

    // Assert
    expect(next).toHaveBeenCalledTimes(1);
    expect(req.flash).not.toHaveBeenCalled();
    expect(res.redirect).not.toHaveBeenCalled();
  });

  test("order_EmptyOptionalEmail_CallsNextOnce", () => {
    // Arrange
    const { req, res, next } = mockExpress({
      ...validOrderBody,
      email: "",
    });

    // Act
    orderValidate.order(req, res, next);

    // Assert
    expect(next).toHaveBeenCalledTimes(1);
    expect(req.flash).not.toHaveBeenCalled();
    expect(res.redirect).not.toHaveBeenCalled();
  });

  test("order_MissingFullName_FlashesErrorAndRedirectsWithoutCallingNext", () => {
    // Arrange
    const { req, res, next } = mockExpress({
      ...validOrderBody,
      fullName: "",
    });

    // Act
    orderValidate.order(req, res, next);

    // Assert
    expect(req.flash).toHaveBeenCalledTimes(1);
    expect(req.flash).toHaveBeenCalledWith(
      "error",
      expect.arrayContaining(["Họ và tên không được để trống"])
    );
    expect(res.redirect).toHaveBeenCalledTimes(1);
    expect(res.redirect).toHaveBeenCalledWith("/checkout");
    expect(next).not.toHaveBeenCalled();
  });

  test("order_ShortFullName_FlashesErrorAndRedirectsWithoutCallingNext", () => {
    // Arrange
    const { req, res, next } = mockExpress({
      ...validOrderBody,
      fullName: "A",
    });

    // Act
    orderValidate.order(req, res, next);

    // Assert
    expect(req.flash).toHaveBeenCalledTimes(1);
    expect(req.flash).toHaveBeenCalledWith(
      "error",
      expect.arrayContaining(["Họ và tên phải có ít nhất 2 ký tự"])
    );
    expect(res.redirect).toHaveBeenCalledTimes(1);
    expect(res.redirect).toHaveBeenCalledWith("/checkout");
    expect(next).not.toHaveBeenCalled();
  });

  test("order_InvalidPhone_FlashesErrorAndRedirectsWithoutCallingNext", () => {
    // Arrange
    const { req, res, next } = mockExpress({
      ...validOrderBody,
      phone: "12345",
    });

    // Act
    orderValidate.order(req, res, next);

    // Assert
    expect(req.flash).toHaveBeenCalledTimes(1);
    expect(req.flash).toHaveBeenCalledWith(
      "error",
      expect.arrayContaining(["Số điện thoại không hợp lệ"])
    );
    expect(res.redirect).toHaveBeenCalledTimes(1);
    expect(res.redirect).toHaveBeenCalledWith("/checkout");
    expect(next).not.toHaveBeenCalled();
  });

  test("order_InvalidEmail_FlashesErrorAndRedirectsWithoutCallingNext", () => {
    // Arrange
    const { req, res, next } = mockExpress({
      ...validOrderBody,
      email: "not-an-email",
    });

    // Act
    orderValidate.order(req, res, next);

    // Assert
    expect(req.flash).toHaveBeenCalledTimes(1);
    expect(req.flash).toHaveBeenCalledWith(
      "error",
      expect.arrayContaining(["Email không hợp lệ"])
    );
    expect(res.redirect).toHaveBeenCalledTimes(1);
    expect(res.redirect).toHaveBeenCalledWith("/checkout");
    expect(next).not.toHaveBeenCalled();
  });

  test("order_MissingProvinceOrWard_FlashesErrorAndRedirectsWithoutCallingNext", () => {
    // Arrange
    const { req, res, next } = mockExpress({
      ...validOrderBody,
      province: "",
      ward: "",
    });

    // Act
    orderValidate.order(req, res, next);

    // Assert
    expect(req.flash).toHaveBeenCalledTimes(1);
    expect(req.flash).toHaveBeenCalledWith(
      "error",
      expect.arrayContaining([
        "Vui lòng chọn Tỉnh/Thành phố",
        "Vui lòng chọn Xã/Phường",
      ])
    );
    expect(res.redirect).toHaveBeenCalledTimes(1);
    expect(res.redirect).toHaveBeenCalledWith("/checkout");
    expect(next).not.toHaveBeenCalled();
  });

  test("order_ShortAddress_FlashesErrorAndRedirectsWithoutCallingNext", () => {
    // Arrange
    const { req, res, next } = mockExpress({
      ...validOrderBody,
      address: "abc",
    });

    // Act
    orderValidate.order(req, res, next);

    // Assert
    expect(req.flash).toHaveBeenCalledTimes(1);
    expect(req.flash).toHaveBeenCalledWith(
      "error",
      expect.arrayContaining(["Địa chỉ nhà phải có ít nhất 5 ký tự"])
    );
    expect(res.redirect).toHaveBeenCalledTimes(1);
    expect(res.redirect).toHaveBeenCalledWith("/checkout");
    expect(next).not.toHaveBeenCalled();
  });
});

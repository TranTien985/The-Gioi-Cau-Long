jest.mock("../../models/account.model", () => ({}));
jest.mock("../../models/roles.model", () => ({}));
jest.mock("../../helpers/cache", () => ({
  remember: jest.fn(),
  invalidate: jest.fn(),
}));

const { requirePermission } = require("../../middlewares/admin/auth.middlewares");

describe("auth middleware - requirePermission", () => {
  test("requirePermission_SinglePermissionPresent_CallsNextOnceWithoutRedirect", () => {
    // Arrange
    const req = { flash: jest.fn() };
    const res = {
      locals: { role: { permissions: ["orders_view", "products_view"] } },
      redirect: jest.fn(),
    };
    const next = jest.fn();
    const middleware = requirePermission("orders_view");

    // Act
    middleware(req, res, next);

    // Assert
    expect(next).toHaveBeenCalledTimes(1);
    expect(req.flash).not.toHaveBeenCalled();
    expect(res.redirect).not.toHaveBeenCalled();
  });

  test("requirePermission_ArrayOfPermissionsWithMatch_CallsNextOnce", () => {
    // Arrange
    const req = { flash: jest.fn() };
    const res = {
      locals: { role: { permissions: ["orders_delete"] } },
      redirect: jest.fn(),
    };
    const next = jest.fn();
    const middleware = requirePermission(["orders_edit", "orders_delete"]);

    // Act
    middleware(req, res, next);

    // Assert
    expect(next).toHaveBeenCalledTimes(1);
    expect(req.flash).not.toHaveBeenCalled();
    expect(res.redirect).not.toHaveBeenCalled();
  });

  test("requirePermission_MissingPermission_FlashesErrorAndRedirectsToDashboard", () => {
    // Arrange
    const req = { flash: jest.fn() };
    const res = {
      locals: { role: { permissions: ["products_view"] } },
      redirect: jest.fn(),
    };
    const next = jest.fn();
    const middleware = requirePermission("orders_view");

    // Act
    middleware(req, res, next);

    // Assert
    expect(req.flash).toHaveBeenCalledTimes(1);
    expect(req.flash).toHaveBeenCalledWith(
      "error",
      "Bạn không có quyền truy cập chức năng này!"
    );
    expect(res.redirect).toHaveBeenCalledTimes(1);
    expect(res.redirect).toHaveBeenCalledWith("/admin/dashboard");
    expect(next).not.toHaveBeenCalled();
  });

  test("requirePermission_MissingRoleInLocals_SafelyDeniesAndRedirectsToDashboard", () => {
    // Arrange
    const req = { flash: jest.fn() };
    const res = {
      locals: { role: null },
      redirect: jest.fn(),
    };
    const next = jest.fn();
    const middleware = requirePermission("orders_view");

    // Act
    middleware(req, res, next);

    // Assert
    expect(req.flash).toHaveBeenCalledTimes(1);
    expect(req.flash).toHaveBeenCalledWith(
      "error",
      "Bạn không có quyền truy cập chức năng này!"
    );
    expect(res.redirect).toHaveBeenCalledTimes(1);
    expect(res.redirect).toHaveBeenCalledWith("/admin/dashboard");
    expect(next).not.toHaveBeenCalled();
  });
});

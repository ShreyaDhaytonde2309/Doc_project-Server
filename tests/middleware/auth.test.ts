import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/lib/auth", () => ({
  verifyToken: vi.fn(),
}));

import { verifyToken } from "../../src/lib/auth";
import { requireAdmin, requireAuth } from "../../src/middleware/auth";

function createMockRes() {
  const res: any = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res;
}

describe("requireAuth", () => {
  beforeEach(() => {
    vi.mocked(verifyToken).mockReset();
  });

  it("should call next and set req.user when the token cookie is valid", () => {
    const user = { username: "alice", role: "employee" };
    vi.mocked(verifyToken).mockReturnValue(user as any);
    const req: any = { cookies: { token: "abc" } };
    const res = createMockRes();
    const next = vi.fn();

    requireAuth(req, res, next);

    expect(verifyToken).toHaveBeenCalledWith("abc");
    expect(req.user).toEqual(user);
    expect(next).toHaveBeenCalled();
  });

  it("should respond 401 and not call next when there is no token cookie", () => {
    const req: any = { cookies: {} };
    const res = createMockRes();
    const next = vi.fn();

    requireAuth(req, res, next);

    expect(verifyToken).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ error: "Please log in to continue." });
    expect(next).not.toHaveBeenCalled();
  });

  it("should respond 401 and not call next when the token is invalid or expired", () => {
    vi.mocked(verifyToken).mockReturnValue(null);
    const req: any = { cookies: { token: "expired" } };
    const res = createMockRes();
    const next = vi.fn();

    requireAuth(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ error: "Please log in to continue." });
    expect(next).not.toHaveBeenCalled();
  });
});

describe("requireAdmin", () => {
  it("should call next when req.user.role is admin", () => {
    const req: any = { user: { username: "alice", role: "admin" } };
    const res = createMockRes();
    const next = vi.fn();

    requireAdmin(req, res, next);

    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it("should respond 403 and not call next when req.user.role is employee", () => {
    const req: any = { user: { username: "bob", role: "employee" } };
    const res = createMockRes();
    const next = vi.fn();

    requireAdmin(req, res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({ error: "This action is restricted to admins." });
    expect(next).not.toHaveBeenCalled();
  });

  it("should respond 403 when req.user is undefined", () => {
    const req: any = {};
    const res = createMockRes();
    const next = vi.fn();

    requireAdmin(req, res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({ error: "This action is restricted to admins." });
    expect(next).not.toHaveBeenCalled();
  });
});

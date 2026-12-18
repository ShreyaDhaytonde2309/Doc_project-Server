import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/lib/auth", () => ({
  signToken: vi.fn(),
  findAccountByCredentials: vi.fn(),
}));

vi.mock("../../src/middleware/auth", () => ({
  requireAuth: (req: any, res: any, next: any) => {
    req.user = { username: "testuser", role: "employee" };
    next();
  },
}));

vi.mock("../../src/middleware/loginRateLimit", () => ({
  default: (req: any, res: any, next: any) => next(),
}));

import { AUTH_COOKIE_NAME } from "../../src/constants/auth";

import { findAccountByCredentials, signToken } from "../../src/lib/auth";

import errorHandler from "../../src/middleware/errorHandler";
import authRoute from "../../src/routes/auth.route";

function createApp() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/auth", authRoute);
  app.use(errorHandler);
  return app;
}

function getCookieHeader(res: request.Response): string {
  const setCookie = res.headers["set-cookie"];
  const cookies = Array.isArray(setCookie) ? setCookie : [setCookie];
  return cookies.find((cookie) => cookie.startsWith(`${AUTH_COOKIE_NAME}=`)) ?? "";
}

describe("POST /auth/login", () => {
  let app: express.Express;

  beforeEach(() => {
    vi.mocked(signToken).mockReset();
    vi.mocked(findAccountByCredentials).mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
    app = createApp();
  });

  it("should return 400 when username is missing", async () => {
    const res = await request(app).post("/auth/login").send({ password: "secret" });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Username and password are required." });
    expect(findAccountByCredentials).not.toHaveBeenCalled();
  });

  it("should return 400 when password is missing", async () => {
    const res = await request(app).post("/auth/login").send({ username: "alice" });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Username and password are required." });
    expect(findAccountByCredentials).not.toHaveBeenCalled();
  });

  it("should return 401 when findAccountByCredentials returns null", async () => {
    vi.mocked(findAccountByCredentials).mockResolvedValue(null);

    const res = await request(app).post("/auth/login").send({ username: "alice", password: "wrong" });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "Invalid username or password." });
    expect(signToken).not.toHaveBeenCalled();
  });

  it("should return 403 with the portal-specific message when portal does not match the account role", async () => {
    vi.mocked(findAccountByCredentials).mockResolvedValue({ username: "alice", role: "employee" });

    const res = await request(app)
      .post("/auth/login")
      .send({ username: "alice", password: "secret", portal: "admin" });

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "This account does not have admin access." });
    expect(signToken).not.toHaveBeenCalled();
  });

  it("should return 200 with username and role and no name or email on success", async () => {
    vi.mocked(findAccountByCredentials).mockResolvedValue({ username: "alice", role: "employee" });
    vi.mocked(signToken).mockReturnValue("signed-token");

    const res = await request(app).post("/auth/login").send({ username: "alice", password: "secret" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ username: "alice", role: "employee" });
    expect(res.body).not.toHaveProperty("name");
    expect(res.body).not.toHaveProperty("email");
  });

  it("should call signToken with the account returned by findAccountByCredentials", async () => {
    const account = { username: "alice", role: "employee" as const };
    vi.mocked(findAccountByCredentials).mockResolvedValue(account);
    vi.mocked(signToken).mockReturnValue("signed-token");

    await request(app).post("/auth/login").send({ username: "alice", password: "secret" });

    expect(signToken).toHaveBeenCalledWith(account);
  });

  it("should succeed when portal matches the account role", async () => {
    vi.mocked(findAccountByCredentials).mockResolvedValue({ username: "alice", role: "admin" });
    vi.mocked(signToken).mockReturnValue("signed-token");

    const res = await request(app)
      .post("/auth/login")
      .send({ username: "alice", password: "secret", portal: "admin" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ username: "alice", role: "admin" });
  });

  it("should set an httpOnly, sameSite=lax auth cookie on success", async () => {
    vi.mocked(findAccountByCredentials).mockResolvedValue({ username: "alice", role: "employee" });
    vi.mocked(signToken).mockReturnValue("signed-token");

    const res = await request(app).post("/auth/login").send({ username: "alice", password: "secret" });

    const cookie = getCookieHeader(res);
    expect(cookie).toContain(`${AUTH_COOKIE_NAME}=signed-token`);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toMatch(/SameSite=Lax/i);
  });

  it("should not set maxAge or expires on the cookie when rememberMe is omitted", async () => {
    vi.mocked(findAccountByCredentials).mockResolvedValue({ username: "alice", role: "employee" });
    vi.mocked(signToken).mockReturnValue("signed-token");

    const res = await request(app).post("/auth/login").send({ username: "alice", password: "secret" });

    const cookie = getCookieHeader(res);
    expect(cookie).not.toMatch(/Max-Age/i);
    expect(cookie).not.toMatch(/Expires/i);
  });

  it("should not set maxAge or expires on the cookie when rememberMe is false", async () => {
    vi.mocked(findAccountByCredentials).mockResolvedValue({ username: "alice", role: "employee" });
    vi.mocked(signToken).mockReturnValue("signed-token");

    const res = await request(app)
      .post("/auth/login")
      .send({ username: "alice", password: "secret", rememberMe: false });

    const cookie = getCookieHeader(res);
    expect(cookie).not.toMatch(/Max-Age/i);
    expect(cookie).not.toMatch(/Expires/i);
  });

  it("should set maxAge on the cookie when rememberMe is true", async () => {
    vi.mocked(findAccountByCredentials).mockResolvedValue({ username: "alice", role: "employee" });
    vi.mocked(signToken).mockReturnValue("signed-token");

    const res = await request(app)
      .post("/auth/login")
      .send({ username: "alice", password: "secret", rememberMe: true });

    const cookie = getCookieHeader(res);
    expect(cookie).toMatch(/Max-Age=\d+/i);
  });
});

describe("POST /auth/logout", () => {
  let app: express.Express;

  beforeEach(() => {
    app = createApp();
  });

  it("should return 200 with success true", async () => {
    const res = await request(app).post("/auth/logout");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });
  });

  it("should clear the auth cookie", async () => {
    const res = await request(app).post("/auth/logout");

    const cookie = getCookieHeader(res);
    expect(cookie).toContain(`${AUTH_COOKIE_NAME}=;`);
    expect(cookie).toMatch(/Expires=Thu, 01 Jan 1970/i);
  });
});

describe("GET /auth/me", () => {
  let app: express.Express;

  beforeEach(() => {
    app = createApp();
  });

  it("should return 200 with the username and role from req.user", async () => {
    const res = await request(app).get("/auth/me");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ username: "testuser", role: "employee" });
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

function createMockReq(ip: string) {
  return { ip } as any;
}

function createMockRes() {
  const res: any = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res;
}

describe("loginRateLimit", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("should call next() for the first request from an IP", async () => {
    const { default: loginRateLimit } = await import("../../src/middleware/loginRateLimit");
    const next = vi.fn();

    loginRateLimit(createMockReq("1.1.1.1"), createMockRes(), next);

    expect(next).toHaveBeenCalled();
  });

  it("should allow requests up to LOGIN_RATE_LIMIT_MAX_ATTEMPTS from the same IP", async () => {
    const { default: loginRateLimit } = await import("../../src/middleware/loginRateLimit");
    const { LOGIN_RATE_LIMIT_MAX_ATTEMPTS } = await import("../../src/constants/limits");

    for (let i = 0; i < LOGIN_RATE_LIMIT_MAX_ATTEMPTS; i++) {
      const next = vi.fn();
      loginRateLimit(createMockReq("2.2.2.2"), createMockRes(), next);
      expect(next).toHaveBeenCalled();
    }
  });

  it("should reject further attempts from the same IP with 429 once the limit is exceeded", async () => {
    const { default: loginRateLimit } = await import("../../src/middleware/loginRateLimit");
    const { LOGIN_RATE_LIMIT_MAX_ATTEMPTS } = await import("../../src/constants/limits");

    for (let i = 0; i < LOGIN_RATE_LIMIT_MAX_ATTEMPTS; i++) {
      loginRateLimit(createMockReq("3.3.3.3"), createMockRes(), vi.fn());
    }

    const next = vi.fn();
    const res = createMockRes();

    loginRateLimit(createMockReq("3.3.3.3"), res, next);

    expect(res.status).toHaveBeenCalledWith(429);
    expect(res.json).toHaveBeenCalledWith({
      error: "Too many login attempts. Please try again in a few minutes.",
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("should track attempts independently per IP", async () => {
    const { default: loginRateLimit } = await import("../../src/middleware/loginRateLimit");
    const { LOGIN_RATE_LIMIT_MAX_ATTEMPTS } = await import("../../src/constants/limits");

    for (let i = 0; i < LOGIN_RATE_LIMIT_MAX_ATTEMPTS; i++) {
      loginRateLimit(createMockReq("4.4.4.4"), createMockRes(), vi.fn());
    }

    const next = vi.fn();
    loginRateLimit(createMockReq("5.5.5.5"), createMockRes(), next);

    expect(next).toHaveBeenCalled();
  });

  it("should reset the count once the time window has elapsed", async () => {
    vi.useFakeTimers();

    try {
      const { default: loginRateLimit } = await import("../../src/middleware/loginRateLimit");
      const { LOGIN_RATE_LIMIT_MAX_ATTEMPTS, LOGIN_RATE_LIMIT_WINDOW_MS } = await import("../../src/constants/limits");

      for (let i = 0; i < LOGIN_RATE_LIMIT_MAX_ATTEMPTS; i++) {
        loginRateLimit(createMockReq("6.6.6.6"), createMockRes(), vi.fn());
      }

      vi.advanceTimersByTime(LOGIN_RATE_LIMIT_WINDOW_MS + 1);

      const next = vi.fn();
      loginRateLimit(createMockReq("6.6.6.6"), createMockRes(), next);

      expect(next).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("should fall back to a shared key when req.ip is undefined", async () => {
    const { default: loginRateLimit } = await import("../../src/middleware/loginRateLimit");

    const next = vi.fn();
    loginRateLimit(createMockReq(undefined as unknown as string), createMockRes(), next);

    expect(next).toHaveBeenCalled();
  });
});

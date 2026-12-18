import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("cors", () => ({
  default: vi.fn(() => "mocked-middleware"),
}));

describe("cors middleware", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    process.env.FRONTEND_ORIGIN = "http://test-origin.example.com";
  });

  it("should configure cors with the expected origin, methods, and credentials", async () => {
    const cors = (await import("cors")).default;

    await import("../../src/middleware/cors");

    expect(cors).toHaveBeenCalledWith({
      origin: "http://test-origin.example.com",
      methods: ["GET", "POST", "DELETE"],
      credentials: true,
    });
  });

  it("should export the middleware returned by cors", async () => {
    const cors = (await import("cors")).default;
    vi.mocked(cors).mockReturnValue("mocked-middleware" as any);

    const corsMiddleware = (await import("../../src/middleware/cors")).default;

    expect(corsMiddleware).toBe("mocked-middleware");
  });
});

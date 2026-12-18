import multer from "multer";
import { beforeEach, describe, expect, it, vi } from "vitest";

import errorHandler from "../../src/middleware/errorHandler";

function createMockRes() {
  const res: any = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res;
}

describe("errorHandler", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("should return 400 with the upload size message for a LIMIT_FILE_SIZE multer error", () => {
    const err = new multer.MulterError("LIMIT_FILE_SIZE");
    const res = createMockRes();

    errorHandler(err, {} as any, res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: "File exceeds the 25MB upload limit.",
    });
  });

  it("should return 400 with a generic message for other multer errors", () => {
    const err = new multer.MulterError("LIMIT_UNEXPECTED_FILE");
    const res = createMockRes();

    errorHandler(err, {} as any, res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: "File upload failed. Please try again.",
    });
  });

  it("should return 400 for a malformed JSON body reported via err.type", () => {
    const err: any = { type: "entity.parse.failed" };
    const res = createMockRes();

    errorHandler(err, {} as any, res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: "Request body is not valid JSON.",
    });
  });

  it("should return 400 for a raw SyntaxError", () => {
    const err = new SyntaxError("Unexpected token");
    const res = createMockRes();

    errorHandler(err, {} as any, res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: "Request body is not valid JSON.",
    });
  });

  it("should use the error's own statusCode and message when present", () => {
    const err = { statusCode: 404, message: "Not found" };
    const res = createMockRes();

    errorHandler(err, {} as any, res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ error: "Not found" });
  });

  it("should hide the message and return 500 when no statusCode is present", () => {
    const err = new Error("some internal detail that should not leak");
    const res = createMockRes();

    errorHandler(err, {} as any, res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ error: "Internal server error" });
  });

  it("should default to 500 when statusCode is falsy", () => {
    const err = { statusCode: 0, message: "some internal detail that should not leak" };
    const res = createMockRes();

    errorHandler(err, {} as any, res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ error: "Internal server error" });
  });

  it("should log the error", () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const err = new Error("boom");

    errorHandler(err, {} as any, createMockRes(), vi.fn());

    expect(consoleErrorSpy).toHaveBeenCalledWith(err);
  });
});

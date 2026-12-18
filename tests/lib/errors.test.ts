import { describe, expect, it } from "vitest";

import { AppError } from "../../src/lib/errors";

describe("AppError", () => {
  it("should set the message", () => {
    const error = new AppError(404, "Resource not found");

    expect(error.message).toBe("Resource not found");
  });

  it("should set the status code", () => {
    const error = new AppError(404, "Resource not found");

    expect(error.statusCode).toBe(404);
  });

  it("should set the name to AppError", () => {
    const error = new AppError(500, "Something went wrong");

    expect(error.name).toBe("AppError");
  });

  it("should be an instance of Error", () => {
    const error = new AppError(400, "Bad request");

    expect(error).toBeInstanceOf(Error);
  });

  it("should be an instance of AppError", () => {
    const error = new AppError(400, "Bad request");

    expect(error).toBeInstanceOf(AppError);
  });
});

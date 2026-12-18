import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockCreate } = vi.hoisted(() => ({ mockCreate: vi.fn() }));

vi.mock("openai", () => ({
  default: vi.fn().mockImplementation(function () {
    return { moderations: { create: mockCreate } };
  }),
}));

import { assertSafeContent } from "../../src/lib/moderation";

describe("assertSafeContent", () => {
  beforeEach(() => {
    mockCreate.mockReset();
  });

  it("should not call the moderation API when there is no non-empty text", async () => {
    await assertSafeContent([]);
    await assertSafeContent(["   ", ""]);

    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("should resolve when nothing is flagged", async () => {
    mockCreate.mockResolvedValue({ results: [{ flagged: false, categories: {} }] });

    await expect(assertSafeContent(["hello world"])).resolves.toBeUndefined();
  });

  it("should reject with a 400 error naming the flagged categories", async () => {
    mockCreate.mockResolvedValue({
      results: [{ flagged: true, categories: { violence: true, hate: false, "self-harm": true, illicit: null } }],
    });

    await expect(assertSafeContent(["bad text"])).rejects.toMatchObject({
      statusCode: 400,
      message: "This document was rejected because it contains content flagged for: violence, self-harm.",
    });
  });

  it("should reject with a 503 error when the moderation API call fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockCreate.mockRejectedValue(new Error("network error"));

    await expect(assertSafeContent(["some text"])).rejects.toMatchObject({
      statusCode: 503,
      message: "Content safety check is temporarily unavailable. Please try again shortly.",
    });
  });

  it("should batch large inputs instead of sending everything in one request", async () => {
    mockCreate.mockResolvedValue({ results: Array.from({ length: 32 }, () => ({ flagged: false, categories: {} })) });

    const texts = Array.from({ length: 40 }, (_, index) => `chunk ${index}`);
    await assertSafeContent(texts);

    expect(mockCreate).toHaveBeenCalledTimes(2);
  });

  it("should skip blank chunks but still check the non-blank ones", async () => {
    mockCreate.mockResolvedValue({ results: [{ flagged: false, categories: {} }] });

    await assertSafeContent(["", "  ", "real content"]);

    expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ input: ["real content"] }));
  });
});

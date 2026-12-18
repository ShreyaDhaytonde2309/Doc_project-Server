import { describe, expect, it, vi } from "vitest";

import { MAX_QUESTION_LENGTH } from "../../src/constants/limits";

import { validateQuestion } from "../../src/middleware/validateInput";

function createMockRes() {
  const res: any = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res;
}

describe("validateQuestion", () => {
  it("should reject when question is missing", () => {
    const req: any = { body: {} };
    const res = createMockRes();
    const next = vi.fn();

    validateQuestion(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ error: "Question is required." });
    expect(next).not.toHaveBeenCalled();
  });

  it("should reject when question is not a string", () => {
    const req: any = { body: { question: 123 } };
    const res = createMockRes();
    const next = vi.fn();

    validateQuestion(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ error: "Question is required." });
    expect(next).not.toHaveBeenCalled();
  });

  it("should reject when question is empty after trimming", () => {
    const req: any = { body: { question: "   " } };
    const res = createMockRes();
    const next = vi.fn();

    validateQuestion(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ error: "Question cannot be empty." });
    expect(next).not.toHaveBeenCalled();
  });

  it("should reject when question exceeds the max length", () => {
    const req: any = { body: { question: "a".repeat(MAX_QUESTION_LENGTH + 1) } };
    const res = createMockRes();
    const next = vi.fn();

    validateQuestion(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: `Question is too long. Please limit to ${MAX_QUESTION_LENGTH} characters.`,
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("should accept a question exactly at the max length", () => {
    const req: any = { body: { question: "a".repeat(MAX_QUESTION_LENGTH) } };
    const res = createMockRes();
    const next = vi.fn();

    validateQuestion(req, res, next);

    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it("should trim the question and call next for a valid question", () => {
    const req: any = { body: { question: "  What is the policy?  " } };
    const res = createMockRes();
    const next = vi.fn();

    validateQuestion(req, res, next);

    expect(req.body.question).toBe("What is the policy?");
    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });
});

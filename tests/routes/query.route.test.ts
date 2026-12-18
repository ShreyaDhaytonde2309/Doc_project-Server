import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/pipeline/rag", () => ({
  askQuestion: vi.fn(),
}));

import { AppError } from "../../src/lib/errors";

import { askQuestion } from "../../src/pipeline/rag";

import errorHandler from "../../src/middleware/errorHandler";
import queryRoute from "../../src/routes/query.route";

function createApp() {
  const app = express();
  app.use(express.json());
  app.use("/query", queryRoute);
  app.use(errorHandler);
  return app;
}

describe("POST /query", () => {
  let app: express.Express;

  beforeEach(() => {
    vi.mocked(askQuestion).mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
    app = createApp();
  });

  it("should return 400 when question is missing", async () => {
    const res = await request(app).post("/query").send({});

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Question is required." });
    expect(askQuestion).not.toHaveBeenCalled();
  });

  it("should return 400 when question is empty after trimming", async () => {
    const res = await request(app).post("/query").send({ question: "   " });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Question cannot be empty." });
  });

  it("should return the answer and citations for a valid question", async () => {
    vi.mocked(askQuestion).mockResolvedValue({
      answer: "The policy is X.",
      citations: [{ document: "policy.pdf", page: 1, heading: null, text: "...", matchPercent: 92 }],
    });

    const res = await request(app).post("/query").send({ question: "What is the policy?" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      answer: "The policy is X.",
      citations: [{ document: "policy.pdf", page: 1, heading: null, text: "...", matchPercent: 92 }],
    });
    expect(askQuestion).toHaveBeenCalledWith("What is the policy?");
  });

  it("should trim the question before passing it to askQuestion", async () => {
    vi.mocked(askQuestion).mockResolvedValue({ answer: "Hi", citations: [] });

    await request(app).post("/query").send({ question: "  hi  " });

    expect(askQuestion).toHaveBeenCalledWith("hi");
  });

  it("should forward unexpected errors from askQuestion to the error handler", async () => {
    vi.mocked(askQuestion).mockRejectedValue(new Error("boom"));

    const res = await request(app).post("/query").send({ question: "What is the policy?" });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Internal server error" });
  });

  it("should surface AppError status codes thrown by askQuestion", async () => {
    vi.mocked(askQuestion).mockRejectedValue(
      new AppError(503, "The assistant is temporarily unavailable. Please try again shortly.")
    );

    const res = await request(app).post("/query").send({ question: "What is the policy?" });

    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      error: "The assistant is temporarily unavailable. Please try again shortly.",
    });
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EMBEDDING_BATCH_SIZE } from "../../src/constants/limits";
import { EMBEDDING_MODEL } from "../../src/constants/models";

const { mockOpenAIEmbeddings } = vi.hoisted(() => {
  return {
    mockOpenAIEmbeddings: vi.fn(),
  };
});

vi.mock("@langchain/openai", () => ({
  OpenAIEmbeddings: mockOpenAIEmbeddings,
}));

describe("embeddings", () => {
  const originalApiKey = process.env.OPENAI_API_KEY;

  beforeEach(() => {
    vi.resetModules();
    mockOpenAIEmbeddings.mockReset();
    process.env.OPENAI_API_KEY = "test-api-key";
  });

  afterEach(() => {
    process.env.OPENAI_API_KEY = originalApiKey;
  });

  it("should construct OpenAIEmbeddings with the expected configuration", async () => {
    await import("../../src/pipeline/embeddings");

    expect(mockOpenAIEmbeddings).toHaveBeenCalledTimes(1);
    expect(mockOpenAIEmbeddings).toHaveBeenCalledWith({
      apiKey: "test-api-key",
      model: EMBEDDING_MODEL,
      batchSize: EMBEDDING_BATCH_SIZE,
    });
  });
});

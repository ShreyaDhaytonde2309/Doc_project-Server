import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockInvoke } = vi.hoisted(() => {
  return {
    mockInvoke: vi.fn(),
  };
});

vi.mock("@langchain/openai", () => {
  class ChatOpenAI {
    withConfig() {
      return { invoke: mockInvoke };
    }
  }

  return { ChatOpenAI };
});

vi.mock("../../src/pipeline/vectorstore", () => ({
  searchChunks: vi.fn(),
}));

import { askQuestion } from "../../src/pipeline/rag";
import { searchChunks } from "../../src/pipeline/vectorstore";

function mockChatResponse(content: string | null, finishReason = "stop") {
  return {
    content,
    response_metadata: { finish_reason: finishReason },
  };
}

const DISTANCE_FOR_95_PERCENT = 0.765;
const DISTANCE_FOR_90_PERCENT = 0.83;
const DISTANCE_FOR_80_PERCENT = 0.96;
const DISTANCE_FOR_60_PERCENT = 1.22;

describe("askQuestion", () => {
  beforeEach(() => {
    mockInvoke.mockReset();
    vi.mocked(searchChunks).mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("should throw when the question is empty", async () => {
    await expect(askQuestion("   ")).rejects.toThrow("question is required.");
    expect(searchChunks).not.toHaveBeenCalled();
  });

  it("should return a canned message when no documents have been uploaded", async () => {
    vi.mocked(searchChunks).mockResolvedValue({
      documents: [[]],
      metadatas: [[]],
      empty: true,
    } as any);

    const result = await askQuestion("What is the policy?");

    expect(result).toEqual({
      answer: "No documents have been uploaded yet.",
      citations: [],
    });
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it("should always call the model, even when retrieval similarity is low — the model decides usedContext, not a pre-filter", async () => {
    vi.mocked(searchChunks).mockResolvedValue({
      documents: [["unrelated to a greeting"]],
      metadatas: [[{ document: "policy.pdf", page: 1 }]],
      distances: [[DISTANCE_FOR_60_PERCENT]],
      empty: false,
    } as any);

    mockInvoke.mockResolvedValue(mockChatResponse(JSON.stringify({ answer: "Hello!", usedContext: false })));

    const result = await askQuestion("hi");

    expect(mockInvoke).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ answer: "Hello!", citations: [] });
  });

  it("should return an answer with a citation carrying the cosine-similarity match percent", async () => {
    const chunk = "Chunk one content that is long enough to be sliced properly for a snippet.";

    vi.mocked(searchChunks).mockResolvedValue({
      documents: [[chunk]],
      metadatas: [[{ document: "policy.pdf", page: 1, heading: "Introduction" }]],
      distances: [[DISTANCE_FOR_95_PERCENT]],
      empty: false,
    } as any);

    mockInvoke.mockResolvedValue(
      mockChatResponse(JSON.stringify({ answer: "The policy is X.", usedContext: true, usedExcerpts: [0] }))
    );

    const result = await askQuestion("What is the policy?");

    expect(result.answer).toBe("The policy is X.");
    expect(result.citations).toEqual([
      {
        document: "policy.pdf",
        page: 1,
        heading: "Introduction",
        text: chunk,
        matchPercent: 95,
      },
    ]);
  });

  it("should default heading to null when the chunk has no heading metadata", async () => {
    vi.mocked(searchChunks).mockResolvedValue({
      documents: [["some chunk"]],
      metadatas: [[{ document: "policy.pdf", page: null }]],
      distances: [[DISTANCE_FOR_95_PERCENT]],
      empty: false,
    } as any);

    mockInvoke.mockResolvedValue(
      mockChatResponse(JSON.stringify({ answer: "The policy is X.", usedContext: true, usedExcerpts: [0] }))
    );

    const result = await askQuestion("What is the policy?");

    expect(result.citations).toEqual([
      { document: "policy.pdf", page: null, heading: null, text: "some chunk", matchPercent: 95 },
    ]);
  });

  it("should cite the specific excerpt the model used, not just the highest-scoring one for that document", async () => {
    const chunkOne = "Chunk one content that is long enough to be sliced properly for a snippet.";
    const chunkTwo = "Chunk two content from a different section of the same document.";

    vi.mocked(searchChunks).mockResolvedValue({
      documents: [[chunkOne, chunkTwo]],
      metadatas: [
        [
          { document: "policy.pdf", page: 7, heading: "Section A" },
          { document: "policy.pdf", page: 79, heading: "Section B" },
        ],
      ],
      distances: [[DISTANCE_FOR_95_PERCENT, DISTANCE_FOR_80_PERCENT]],
      empty: false,
    } as any);

    mockInvoke.mockResolvedValue(
      mockChatResponse(JSON.stringify({ answer: "The policy is X.", usedContext: true, usedExcerpts: [1] }))
    );

    const result = await askQuestion("What is the policy?");

    expect(result.citations).toEqual([
      {
        document: "policy.pdf",
        page: 79,
        heading: "Section B",
        text: chunkTwo,
        matchPercent: 80,
      },
    ]);
  });

  it("should only return one citation per document even when the model cites multiple excerpts from it", async () => {
    const chunkOne = "Chunk one content that is long enough to be sliced properly for a snippet.";
    const chunkTwo = "Chunk two content from a different section of the same document.";

    vi.mocked(searchChunks).mockResolvedValue({
      documents: [[chunkOne, chunkTwo]],
      metadatas: [
        [
          { document: "policy.pdf", page: 7, heading: "Section A" },
          { document: "policy.pdf", page: 79, heading: "Section B" },
        ],
      ],
      distances: [[DISTANCE_FOR_95_PERCENT, DISTANCE_FOR_80_PERCENT]],
      empty: false,
    } as any);

    mockInvoke.mockResolvedValue(
      mockChatResponse(JSON.stringify({ answer: "The policy is X.", usedContext: true, usedExcerpts: [0, 1] }))
    );

    const result = await askQuestion("What is the policy?");

    expect(result.citations).toEqual([
      {
        document: "policy.pdf",
        page: 7,
        heading: "Section A",
        text: chunkOne,
        matchPercent: 95,
      },
    ]);
  });

  it("should keep a citation and its real match percent even when that percent is low", async () => {
    vi.mocked(searchChunks).mockResolvedValue({
      documents: [["weakly related chunk"]],
      metadatas: [[{ document: "policy.pdf", page: 1 }]],
      distances: [[DISTANCE_FOR_60_PERCENT]],
      empty: false,
    } as any);

    mockInvoke.mockResolvedValue(
      mockChatResponse(JSON.stringify({ answer: "The policy is X.", usedContext: true, usedExcerpts: [0] }))
    );

    const result = await askQuestion("What is the policy?");

    expect(result.answer).toBe("The policy is X.");
    expect(result.citations).toEqual([
      { document: "policy.pdf", page: 1, heading: null, text: "weakly related chunk", matchPercent: 60 },
    ]);
  });

  it("should return the no-confident-answer fallback when usedContext is true but no excerpts are reported", async () => {
    vi.mocked(searchChunks).mockResolvedValue({
      documents: [["some chunk"]],
      metadatas: [[{ document: "policy.pdf", page: 1 }]],
      distances: [[DISTANCE_FOR_95_PERCENT]],
      empty: false,
    } as any);

    mockInvoke.mockResolvedValue(
      mockChatResponse(JSON.stringify({ answer: "The policy is X.", usedContext: true, usedExcerpts: [] }))
    );

    const result = await askQuestion("What is the policy?");

    expect(result).toEqual({
      answer:
        "I don't have a confident answer in the uploaded documents for this question. Try rephrasing it, or upload a document that covers this topic.",
      citations: [],
    });
  });

  it("should cite every qualifying document the model names, ranked by match percent", async () => {
    vi.mocked(searchChunks).mockResolvedValue({
      documents: [["strong match chunk", "solid match chunk"]],
      metadatas: [
        [
          { document: "a.pdf", page: 1 },
          { document: "b.pdf", page: 1 },
        ],
      ],
      distances: [[DISTANCE_FOR_95_PERCENT, DISTANCE_FOR_80_PERCENT]],
      empty: false,
    } as any);

    mockInvoke.mockResolvedValue(
      mockChatResponse(
        JSON.stringify({ answer: "The policy is X.", usedContext: true, usedExcerpts: [0, 1] })
      )
    );

    const result = await askQuestion("What is the policy?");

    expect(result.citations).toEqual([
      { document: "a.pdf", page: 1, heading: null, text: "strong match chunk", matchPercent: 95 },
      { document: "b.pdf", page: 1, heading: null, text: "solid match chunk", matchPercent: 80 },
    ]);
  });

  it("should cite every document the model names, including ones with a low match percent", async () => {
    vi.mocked(searchChunks).mockResolvedValue({
      documents: [["relevant chunk", "loosely related chunk"]],
      metadatas: [
        [
          { document: "a.pdf", page: 1 },
          { document: "b.pdf", page: 1 },
        ],
      ],
      distances: [[DISTANCE_FOR_95_PERCENT, DISTANCE_FOR_60_PERCENT]],
      empty: false,
    } as any);

    mockInvoke.mockResolvedValue(
      mockChatResponse(
        JSON.stringify({ answer: "The policy is X.", usedContext: true, usedExcerpts: [0, 1] })
      )
    );

    const result = await askQuestion("What is the policy?");

    expect(result.answer).toBe("The policy is X.");
    expect(result.citations).toEqual([
      { document: "a.pdf", page: 1, heading: null, text: "relevant chunk", matchPercent: 95 },
      { document: "b.pdf", page: 1, heading: null, text: "loosely related chunk", matchPercent: 60 },
    ]);
  });

  it("should exclude a retrieved excerpt the model did not actually cite, even with a high match percent", async () => {
    vi.mocked(searchChunks).mockResolvedValue({
      documents: [["relevant chunk", "irrelevant filler chunk"]],
      metadatas: [
        [
          { document: "a.pdf", page: 1 },
          { document: "unrelated.docx", page: 1 },
        ],
      ],
      distances: [[DISTANCE_FOR_95_PERCENT, DISTANCE_FOR_90_PERCENT]],
      empty: false,
    } as any);

    mockInvoke.mockResolvedValue(
      mockChatResponse(JSON.stringify({ answer: "The policy is X.", usedContext: true, usedExcerpts: [0] }))
    );

    const result = await askQuestion("What is the policy?");

    expect(result.citations).toEqual([
      { document: "a.pdf", page: 1, heading: null, text: "relevant chunk", matchPercent: 95 },
    ]);
  });

  it("should ignore an out-of-range excerpt id instead of throwing", async () => {
    vi.mocked(searchChunks).mockResolvedValue({
      documents: [["relevant chunk"]],
      metadatas: [[{ document: "a.pdf", page: 1 }]],
      distances: [[DISTANCE_FOR_95_PERCENT]],
      empty: false,
    } as any);

    mockInvoke.mockResolvedValue(
      mockChatResponse(JSON.stringify({ answer: "The policy is X.", usedContext: true, usedExcerpts: [0, 7] }))
    );

    const result = await askQuestion("What is the policy?");

    expect(result.citations).toEqual([
      { document: "a.pdf", page: 1, heading: null, text: "relevant chunk", matchPercent: 95 },
    ]);
  });

  it("should return no citations when the model did not use the context", async () => {
    vi.mocked(searchChunks).mockResolvedValue({
      documents: [["some chunk"]],
      metadatas: [[{ document: "policy.pdf", page: 1 }]],
      distances: [[DISTANCE_FOR_95_PERCENT]],
      empty: false,
    } as any);

    mockInvoke.mockResolvedValue(mockChatResponse(JSON.stringify({ answer: "Hello!", usedContext: false })));

    const result = await askQuestion("hi");

    expect(result).toEqual({ answer: "Hello!", citations: [] });
  });

  it("should return a canned message when the response is content-filtered", async () => {
    vi.mocked(searchChunks).mockResolvedValue({
      documents: [["chunk"]],
      metadatas: [[{ document: "policy.pdf", page: 1 }]],
      distances: [[DISTANCE_FOR_95_PERCENT]],
      empty: false,
    } as any);

    mockInvoke.mockResolvedValue(mockChatResponse(null, "content_filter"));

    const result = await askQuestion("What is the policy?");

    expect(result).toEqual({
      answer: "This question couldn't be answered due to content restrictions. Please try rephrasing it.",
      citations: [],
    });
  });

  it("should throw a service-unavailable error when the chat API fails", async () => {
    vi.mocked(searchChunks).mockResolvedValue({
      documents: [["chunk"]],
      metadatas: [[{ document: "policy.pdf", page: 1 }]],
      distances: [[DISTANCE_FOR_95_PERCENT]],
      empty: false,
    } as any);

    mockInvoke.mockRejectedValue(new Error("network error"));

    await expect(askQuestion("What is the policy?")).rejects.toThrow(
      "The assistant is temporarily unavailable. Please try again shortly."
    );
  });

  it("should retry once when the first response is empty and use the retry result", async () => {
    vi.mocked(searchChunks).mockResolvedValue({
      documents: [["chunk"]],
      metadatas: [[{ document: "policy.pdf", page: 1 }]],
      distances: [[DISTANCE_FOR_95_PERCENT]],
      empty: false,
    } as any);

    mockInvoke
      .mockResolvedValueOnce(mockChatResponse(""))
      .mockResolvedValueOnce(mockChatResponse(JSON.stringify({ answer: "Retried answer.", usedContext: true, usedExcerpts: [0] })));

    const result = await askQuestion("What is the policy?");

    expect(result.answer).toBe("Retried answer.");
    expect(mockInvoke).toHaveBeenCalledTimes(2);
  });

  it("should throw when the response is empty even after retrying", async () => {
    vi.mocked(searchChunks).mockResolvedValue({
      documents: [["chunk"]],
      metadatas: [[{ document: "policy.pdf", page: 1 }]],
      distances: [[DISTANCE_FOR_95_PERCENT]],
      empty: false,
    } as any);

    mockInvoke.mockResolvedValue(mockChatResponse(""));

    await expect(askQuestion("What is the policy?")).rejects.toThrow(
      "The assistant returned an empty response. Please try again."
    );
  });

  it("should throw the empty-response error when the retry attempt itself fails", async () => {
    vi.mocked(searchChunks).mockResolvedValue({
      documents: [["chunk"]],
      metadatas: [[{ document: "policy.pdf", page: 1 }]],
      distances: [[DISTANCE_FOR_95_PERCENT]],
      empty: false,
    } as any);

    mockInvoke.mockResolvedValueOnce(mockChatResponse("")).mockRejectedValueOnce(new Error("retry failed"));

    await expect(askQuestion("What is the policy?")).rejects.toThrow(
      "The assistant returned an empty response. Please try again."
    );
  });

  it("should throw when the response is not valid JSON", async () => {
    vi.mocked(searchChunks).mockResolvedValue({
      documents: [["chunk"]],
      metadatas: [[{ document: "policy.pdf", page: 1 }]],
      distances: [[DISTANCE_FOR_95_PERCENT]],
      empty: false,
    } as any);

    mockInvoke.mockResolvedValue(mockChatResponse("not json"));

    await expect(askQuestion("What is the policy?")).rejects.toThrow(
      "The assistant returned an unexpected response. Please try again."
    );
  });

  it("should throw when the parsed answer is empty", async () => {
    vi.mocked(searchChunks).mockResolvedValue({
      documents: [["chunk"]],
      metadatas: [[{ document: "policy.pdf", page: 1 }]],
      distances: [[DISTANCE_FOR_95_PERCENT]],
      empty: false,
    } as any);

    mockInvoke.mockResolvedValue(mockChatResponse(JSON.stringify({ answer: "", usedContext: true })));

    await expect(askQuestion("What is the policy?")).rejects.toThrow(
      "The assistant returned an empty response. Please try again."
    );
  });
});

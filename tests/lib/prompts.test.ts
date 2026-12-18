import { describe, expect, it } from "vitest";

import { DOCUMENT_LABEL, QA_SYSTEM_INSTRUCTIONS } from "../../src/constants/prompts";

import { buildPrompt } from "../../src/lib/prompts";

describe("buildPrompt", () => {
  it("should include the system instructions", () => {
    const prompt = buildPrompt("What is the policy?", ["chunk one"]);

    expect(prompt).toContain(QA_SYSTEM_INSTRUCTIONS);
  });

  it("should number each chunk as a separate document when no metadata is given", () => {
    const prompt = buildPrompt("question", ["first chunk", "second chunk"]);

    expect(prompt).toContain("Document 1: [#0] first chunk");
    expect(prompt).toContain("Document 2: [#1] second chunk");
  });

  it("should include the question", () => {
    const prompt = buildPrompt("What is the vacation policy?", ["chunk"]);

    expect(prompt).toContain("What is the vacation policy?");
  });

  it("should produce an empty context section when no chunks are given", () => {
    const prompt = buildPrompt("question", []);

    expect(prompt).toContain("Context:\n        \n\n        Question:");
  });

  it("should label a single chunk as Document 1", () => {
    const prompt = buildPrompt("question", ["only chunk"]);

    expect(prompt).toContain(`${DOCUMENT_LABEL} 1: [#0] only chunk`);
  });

  it("should separate multiple unlabeled chunks with a blank line", () => {
    const prompt = buildPrompt("question", ["first chunk", "second chunk"]);

    expect(prompt).toContain("Document 1: [#0] first chunk\n\nDocument 2: [#1] second chunk");
  });

  it("should number chunks sequentially for more than two chunks", () => {
    const prompt = buildPrompt("question", ["a", "b", "c"]);

    expect(prompt).toContain("Document 1: [#0] a");
    expect(prompt).toContain("Document 2: [#1] b");
    expect(prompt).toContain("Document 3: [#2] c");
  });

  it("should not include a document label in the context section when no chunks are given", () => {
    const prompt = buildPrompt("question", []);
    const contextSection = prompt.split("Context:")[1].split("Question:")[0];

    expect(contextSection).not.toContain(DOCUMENT_LABEL);
  });

  it("should label a chunk with its real document name and page when metadata is provided", () => {
    const prompt = buildPrompt("question", ["chunk text"], [{ document: "policy.pdf", page: 3 }]);

    expect(prompt).toContain(`${DOCUMENT_LABEL} "policy.pdf":\n[#0] (p. 3) chunk text`);
  });

  it("should omit the page prefix when a chunk has no page metadata", () => {
    const prompt = buildPrompt("question", ["docx chunk"], [{ document: "manual.docx", page: null }]);

    expect(prompt).toContain(`${DOCUMENT_LABEL} "manual.docx":\n[#0] docx chunk`);
  });

  it("should label chunks from different documents distinctly for comparison questions", () => {
    const prompt = buildPrompt(
      "Compare policy.pdf and manual.docx",
      ["pdf chunk", "docx chunk"],
      [{ document: "policy.pdf", page: 1 }, { document: "manual.docx", page: null }]
    );

    expect(prompt).toContain(`${DOCUMENT_LABEL} "policy.pdf":\n[#0] (p. 1) pdf chunk`);
    expect(prompt).toContain(`${DOCUMENT_LABEL} "manual.docx":\n[#1] docx chunk`);
  });

  it("should group multiple chunks from the same document under a single header", () => {
    const prompt = buildPrompt(
      "question",
      ["first excerpt", "second excerpt"],
      [{ document: "manual.docx", page: null }, { document: "manual.docx", page: null }]
    );

    expect(prompt).toContain(`${DOCUMENT_LABEL} "manual.docx":\n[#0] first excerpt\n\n[#1] second excerpt`);
    expect(prompt.match(/Document "manual\.docx":/g)).toHaveLength(1);
  });

  it("should fall back to numbering when a chunk has no document metadata", () => {
    const prompt = buildPrompt("question", ["chunk one", "chunk two"], [{ document: "policy.pdf", page: 1 }]);

    expect(prompt).toContain(`${DOCUMENT_LABEL} "policy.pdf":\n[#0] (p. 1) chunk one`);
    expect(prompt).toContain(`${DOCUMENT_LABEL} 1: [#1] chunk two`);
  });
});

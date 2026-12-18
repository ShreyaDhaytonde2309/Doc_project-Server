import { describe, expect, it } from "vitest";

import { assertSupportedExtension } from "../../src/lib/fileValidation";

describe("assertSupportedExtension", () => {
  it.each([".pdf", ".docx", ".pptx", ".xlsx", ".html"])("should not throw for a supported extension (%s)", (extension) => {
    expect(() => assertSupportedExtension(extension)).not.toThrow();
  });

  it.each([".csv", ".txt", ".md", ".xyz", ".exe", ""])(
    "should throw for an unsupported extension (%s)",
    (extension) => {
      expect(() => assertSupportedExtension(extension)).toThrow("Unsupported file type.");
    }
  );
});

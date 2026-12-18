import { describe, expect, it } from "vitest";

import { sanitizeDocumentName } from "../../src/lib/ingest.helpers";

describe("sanitizeDocumentName", () => {
  it("should strip a unix-style directory path down to the filename", () => {
    expect(sanitizeDocumentName("/some/dir/file.pdf")).toBe("file.pdf");
  });

  it("should strip a windows-style directory path down to the filename", () => {
    expect(sanitizeDocumentName("C:\\some\\dir\\file.pdf")).toBe("C:_some_dir_file.pdf");
  });

  it("should replace residual slashes and backslashes with underscores", () => {
    expect(sanitizeDocumentName("weird/na\\me.txt")).toBe("na_me.txt");
  });

  it("should pass through a plain filename unchanged", () => {
    expect(sanitizeDocumentName("file.pdf")).toBe("file.pdf");
  });
});

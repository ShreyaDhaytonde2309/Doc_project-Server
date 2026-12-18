import fs from "fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("fs");

const { mockDiskStorage, mockMulter } = vi.hoisted(() => {
  const mockMulter: any = vi.fn((opts: any) => ({ __opts: opts }));
  const mockDiskStorage = vi.fn((_config: any) => "mock-storage");
  return { mockDiskStorage, mockMulter };
});

vi.mock("multer", () => {
  mockMulter.diskStorage = mockDiskStorage;
  return { default: mockMulter };
});

describe("upload middleware", () => {
  beforeEach(() => {
    vi.resetModules();
    mockMulter.mockClear();
    mockDiskStorage.mockClear();
    vi.mocked(fs.mkdirSync).mockReturnValue(undefined as any);
  });

  it("should configure multer with the max upload size and batch file limit", async () => {
    await import("../../src/middleware/upload");

    expect(mockMulter).toHaveBeenCalledWith(
      expect.objectContaining({
        limits: { fileSize: 25 * 1024 * 1024, files: 10 },
      })
    );
  });

  it("should generate a filename using a UUID and preserve the lowercased extension", async () => {
    await import("../../src/middleware/upload");

    const storageConfig = mockDiskStorage.mock.calls[0][0] as any;
    const cb = vi.fn();

    storageConfig.filename({}, { originalname: "Report.PDF" }, cb);

    expect(cb).toHaveBeenCalledWith(
      null,
      expect.stringMatching(/^[0-9a-f-]{36}\.pdf$/)
    );
  });

  it("should place uploads in the tmp-uploads directory", async () => {
    await import("../../src/middleware/upload");

    const storageConfig = mockDiskStorage.mock.calls[0][0] as any;
    const cb = vi.fn();

    storageConfig.destination({}, {}, cb);

    expect(cb).toHaveBeenCalledWith(null, expect.stringContaining("tmp-uploads"));
  });

  it("should wire the disk storage into the multer config", async () => {
    await import("../../src/middleware/upload");

    const opts = mockMulter.mock.calls[0][0] as any;

    expect(opts.storage).toBe("mock-storage");
  });

  it("should create the tmp-uploads directory on load", async () => {
    await import("../../src/middleware/upload");

    expect(fs.mkdirSync).toHaveBeenCalledWith(
      expect.stringContaining("tmp-uploads"),
      { recursive: true }
    );
  });
});

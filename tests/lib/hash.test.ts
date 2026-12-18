import { EventEmitter } from "events";
import fs from "fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { hashFile } from "../../src/lib/hash";

vi.mock("fs");

describe("hashFile", () => {
    beforeEach(()=> {
        vi.clearAllMocks();
    });

    it("should return SHA-256 hash for a valid file", async () => {
        const mockStream = new EventEmitter();

        vi.mocked(fs.createReadStream).mockReturnValue(
            mockStream as fs.ReadStream
        );

        const promise = hashFile("test.txt");

        mockStream.emit("data", Buffer.from("hello world"));
        mockStream.emit("end");

        await expect(promise).resolves.toBe(
        "b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9"
        );

        expect(fs.createReadStream).toHaveBeenCalledWith("test.txt");
    });


    it("should correctly hash multiple chunks", async () => {
        const mockStream = new EventEmitter();

        vi.mocked(fs.createReadStream).mockReturnValue(
            mockStream as fs.ReadStream
        );

        const promise = hashFile("test.txt");

        mockStream.emit("data", Buffer.from("hello "));
        mockStream.emit("data", Buffer.from("world"));
        mockStream.emit("end");

        await expect(promise).resolves.toBe(
        "b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9"
        );

        expect(fs.createReadStream).toHaveBeenCalledWith("test.txt");
    });


    it("should return SHA-256 hash for an empty file", async () => {
    const mockStream = new EventEmitter();

    vi.mocked(fs.createReadStream).mockReturnValue(
      mockStream as fs.ReadStream
    );

    const promise = hashFile("empty.txt");

    mockStream.emit("end");

    await expect(promise).resolves.toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
    );
  });

  it("should reject when file stream emits an error", async () => {
    const mockStream = new EventEmitter();

    vi.mocked(fs.createReadStream).mockReturnValue(
      mockStream as fs.ReadStream
    );

    const promise = hashFile("missing.txt");

    const error = new Error("File could not be read");

    mockStream.emit("error", error);

    await expect(promise).rejects.toThrow(
      "File could not be read"
    );
  });

  it("should reject without touching the filesystem when the path is empty", async () => {
    await expect(hashFile("")).rejects.toThrow(
      "A valid file path is required to compute a hash."
    );

    expect(fs.createReadStream).not.toHaveBeenCalled();
  });

  it("should reject without touching the filesystem when the path is not a string", async () => {
    await expect(hashFile(undefined as any)).rejects.toThrow(
      "A valid file path is required to compute a hash."
    );

    expect(fs.createReadStream).not.toHaveBeenCalled();
  });

  it.each([
    null,
    123,
    {},
    [],
  ])("should reject without touching the filesystem when the path is %j", async (invalidPath) => {
    await expect(hashFile(invalidPath as any)).rejects.toThrow(
      "A valid file path is required to compute a hash."
    );

    expect(fs.createReadStream).not.toHaveBeenCalled();
  });

  it("should produce the same hash for identical file contents", async () => {
    const firstStream = new EventEmitter();

    vi.mocked(fs.createReadStream).mockReturnValueOnce(
      firstStream as fs.ReadStream
    );

    const firstPromise = hashFile("a.txt");

    firstStream.emit("data", Buffer.from("consistent content"));
    firstStream.emit("end");

    const firstHash = await firstPromise;

    const secondStream = new EventEmitter();

    vi.mocked(fs.createReadStream).mockReturnValueOnce(
      secondStream as fs.ReadStream
    );

    const secondPromise = hashFile("b.txt");

    secondStream.emit("data", Buffer.from("consistent content"));
    secondStream.emit("end");

    const secondHash = await secondPromise;

    expect(firstHash).toBe(secondHash);
  });

});




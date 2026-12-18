import { beforeEach, describe, expect, it, vi } from "vitest";

function flushMicrotasks(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("documentProcessingQueue", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("should invoke the registered handler for an enqueued document", async () => {
    const { registerHandler, enqueue } = await import("../../src/lib/documentProcessingQueue");
    const handler = vi.fn().mockResolvedValue(undefined);
    registerHandler(handler);

    enqueue([1]);
    await flushMicrotasks();

    expect(handler).toHaveBeenCalledWith(1);
  });

  it("should run at most MAX_CONCURRENT_INGESTIONS jobs at once, queuing the rest", async () => {
    const { registerHandler, enqueue } = await import("../../src/lib/documentProcessingQueue");
    const { MAX_CONCURRENT_INGESTIONS } = await import("../../src/constants/limits");

    const deferredById = new Map<number, ReturnType<typeof deferred<void>>>();
    const handler = vi.fn((documentId: number) => {
      const d = deferred<void>();
      deferredById.set(documentId, d);
      return d.promise;
    });
    registerHandler(handler);

    const ids = Array.from({ length: MAX_CONCURRENT_INGESTIONS + 2 }, (_, i) => i + 1);
    enqueue(ids);
    await flushMicrotasks();

    expect(handler).toHaveBeenCalledTimes(MAX_CONCURRENT_INGESTIONS);

    deferredById.get(1)!.resolve();
    await flushMicrotasks();

    expect(handler).toHaveBeenCalledTimes(MAX_CONCURRENT_INGESTIONS + 1);
  });

  it("should not enqueue the same document id twice while it is already queued or running", async () => {
    const { registerHandler, enqueue } = await import("../../src/lib/documentProcessingQueue");
    const d = deferred<void>();
    const handler = vi.fn().mockReturnValue(d.promise);
    registerHandler(handler);

    enqueue([1]);
    enqueue([1]);
    await flushMicrotasks();

    expect(handler).toHaveBeenCalledTimes(1);

    d.resolve();
  });

  it("should continue processing the next job after a handler rejects", async () => {
    const { registerHandler, enqueue } = await import("../../src/lib/documentProcessingQueue");
    const handler = vi.fn().mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce(undefined);
    registerHandler(handler);
    vi.spyOn(console, "error").mockImplementation(() => {});

    enqueue([1, 2]);
    await flushMicrotasks();

    expect(handler).toHaveBeenNthCalledWith(1, 1);
    expect(handler).toHaveBeenNthCalledWith(2, 2);
  });

  it("should allow a document id to be enqueued again once its previous run has finished", async () => {
    const { registerHandler, enqueue } = await import("../../src/lib/documentProcessingQueue");
    const handler = vi.fn().mockResolvedValue(undefined);
    registerHandler(handler);

    enqueue([1]);
    await flushMicrotasks();
    enqueue([1]);
    await flushMicrotasks();

    expect(handler).toHaveBeenCalledTimes(2);
  });
});

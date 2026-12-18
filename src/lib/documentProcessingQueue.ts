import { MAX_CONCURRENT_INGESTIONS } from "../constants/limits";

type JobHandler = (documentId: number) => Promise<void>;

const queue: number[] = [];
const queued = new Set<number>();
let activeWorkers = 0;
let handler: JobHandler | null = null;

export function registerHandler(jobHandler: JobHandler): void {
  handler = jobHandler;
}

export function enqueue(documentIds: number[]): void {
  for (const documentId of documentIds) {
    if (queued.has(documentId)) continue;
    queued.add(documentId);
    queue.push(documentId);
  }
  pump();
}

function pump(): void {
  while (activeWorkers < MAX_CONCURRENT_INGESTIONS && queue.length > 0) {
    activeWorkers++;
    runWorker();
  }
}

async function runWorker(): Promise<void> {
  while (queue.length > 0) {
    const documentId = queue.shift()!;

    try {
      await handler!(documentId);
    } catch (error) {
      console.error("Unhandled error while processing document", documentId, error);
    } finally {
      queued.delete(documentId);
    }
  }

  activeWorkers--;
}

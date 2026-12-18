import type { DocChunk } from "../types";

import { chunkStructuredContent } from "./chunking";
import { extractDocument } from "./extraction";

export async function processDocument(filePath: string, extension: string): Promise<DocChunk[]> {
  const structuredContent = await extractDocument(filePath, extension);
  return chunkStructuredContent(structuredContent);
}

export { extractDocument } from "./extraction";
export { chunkStructuredContent } from "./chunking";
export { askQuestion } from "./rag";
export { storeChunks, deleteDocumentChunks, searchChunks } from "./vectorstore";

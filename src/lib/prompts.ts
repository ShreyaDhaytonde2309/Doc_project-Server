import { DOCUMENT_LABEL, QA_SYSTEM_INSTRUCTIONS } from "../constants/prompts";

function formatChunk(excerptId: number, chunk: string, metadata: Record<string, any>): string {
  const location = metadata.page != null ? `(p. ${metadata.page}) ` : "";
  return `[#${excerptId}] ${location}${chunk}`;
}

function formatContext(chunks: string[], metadatas: Record<string, any>[]): string {
  const documentOrder: string[] = [];
  const chunksByDocument = new Map<string, string[]>();
  const unlabeledSections: string[] = [];
  let unlabeledCount = 0;

  chunks.forEach((chunk, index) => {
    const metadata = metadatas[index] ?? {};

    if (!metadata.document) {
      unlabeledCount += 1;
      unlabeledSections.push(`${DOCUMENT_LABEL} ${unlabeledCount}: ${formatChunk(index, chunk, metadata)}`);
      return;
    }

    if (!chunksByDocument.has(metadata.document)) {
      documentOrder.push(metadata.document);
      chunksByDocument.set(metadata.document, []);
    }

    chunksByDocument.get(metadata.document)!.push(formatChunk(index, chunk, metadata));
  });

  const documentSections = documentOrder.map((documentName) => {
    const body = chunksByDocument.get(documentName)!.join("\n\n");
    return `${DOCUMENT_LABEL} "${documentName}":\n${body}`;
  });

  return [...documentSections, ...unlabeledSections].join("\n\n");
}

export function buildPrompt(question: string, chunks: string[], metadatas: Record<string, any>[] = []): string {
  const context = formatContext(chunks, metadatas);

  return `${QA_SYSTEM_INSTRUCTIONS}

        Context:
        ${context}

        Question:
        ${question}
        `;
}

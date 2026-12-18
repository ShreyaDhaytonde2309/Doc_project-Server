import "dotenv/config";

import { ChromaClient } from "chromadb";
import fs from "fs";
import path from "path";

import { COLLECTION_NAME } from "../src/constants/chroma";

const PREVIEW_CHARS = 100;
const EMBEDDING_PREVIEW_DIMS = 5;

function formatEmbedding(embedding: number[] | null | undefined): string {
  if (!embedding || embedding.length === 0) {
    return "(none)";
  }

  const preview = embedding.slice(0, EMBEDDING_PREVIEW_DIMS).map((v) => v.toFixed(4));
  return `[${preview.join(", ")}, ...] (${embedding.length} dims)`;
}

function formatText(text: string | null): string {
  const flattened = (text ?? "").replace(/\s+/g, " ").trim();
  return flattened.length > PREVIEW_CHARS ? `${flattened.slice(0, PREVIEW_CHARS)}…` : flattened;
}

async function main() {
  const chromaUrl = new URL(process.env.CHROMA_URL as string);
  const client = new ChromaClient({
    host: chromaUrl.hostname,
    port: Number(chromaUrl.port),
    ssl: chromaUrl.protocol === "https:",
  });

  const collection = await client.getCollection({ name: COLLECTION_NAME });
  const result = await collection.get({ include: ["documents", "metadatas", "embeddings"] });

  if (!result.ids || result.ids.length === 0) {
    console.log(`Collection "${COLLECTION_NAME}" is empty. Ingest a document first.`);
    return;
  }

  console.log(`Collection "${COLLECTION_NAME}": ${result.ids.length} chunks\n`);

  result.ids.forEach((id, index) => {
    const metadata = result.metadatas?.[index] ?? {};
    const embedding = result.embeddings?.[index] as number[] | undefined;

    console.log(`#${index}  ${id}`);
    console.log(`  document : ${metadata.document ?? "?"}  page=${metadata.page ?? "-"}  table=${metadata.isTable ?? false}`);
    console.log(`  heading  : ${metadata.heading ?? "-"}`);
    console.log(`  text     : ${formatText(result.documents?.[index] ?? null)}`);
    console.log(`  embedding: ${formatEmbedding(embedding)}`);
    console.log("");
  });

  const dumpPath = path.join(__dirname, "..", "chroma_dump.json");
  fs.writeFileSync(dumpPath, JSON.stringify(result, null, 2));
  console.log(`Full dump (documents, metadatas, embeddings) written to ${dumpPath}`);
}

main().catch((error) => {
  console.error("Failed to inspect the vector store:", error.message);
  process.exit(1);
});

import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import type { OfficeChunk } from "officeparser";

import type { DocChunk, HeadingGroup } from "../types";

import { CHUNK_OVERLAP, CHUNK_SIZE } from "../constants/limits";

const textSplitter = new RecursiveCharacterTextSplitter({
  chunkSize: CHUNK_SIZE,
  chunkOverlap: CHUNK_OVERLAP,
});

function chunkLocation(chunk: OfficeChunk): number | string | undefined {
  return chunk.metadata.pageNumber ?? chunk.metadata.slideNumber ?? chunk.metadata.sheetName;
}

function groupByHeading(chunks: OfficeChunk[]): HeadingGroup[] {
  const groups: HeadingGroup[] = [];

  for (const chunk of chunks) {
    const heading = chunk.metadata.closestHeading ?? null;
    const page = chunkLocation(chunk) ?? null;
    const lastGroup = groups[groups.length - 1];
    const lastPage = lastGroup?.segments[lastGroup.segments.length - 1]?.page;

    if (lastGroup && lastGroup.heading === heading && lastPage === page) {
      lastGroup.segments.push({ text: chunk.text, page });
    } else {
      groups.push({ segments: [{ text: chunk.text, page }], heading });
    }
  }

  return groups;
}

async function splitGroups(groups: HeadingGroup[], isTable: boolean): Promise<DocChunk[]> {
  const result: DocChunk[] = [];

  for (const group of groups) {
    const text = group.segments.map((segment) => segment.text).join("\n");
    const page = group.segments[0]?.page ?? null;
    const splitDocs = await textSplitter.createDocuments([text]);

    for (const doc of splitDocs) {
      if (!doc.pageContent.trim()) continue;

      result.push({
        text: doc.pageContent,
        metadata: {
          page,
          heading: group.heading,
          isTable,
        },
      });
    }
  }

  return result;
}

export async function chunkStructuredContent(chunks: OfficeChunk[]): Promise<DocChunk[]> {
  const tableChunks = chunks.filter((chunk) => chunk.metadata.isTableChunk);
  const textChunks = chunks.filter((chunk) => !chunk.metadata.isTableChunk);

  const textGroups = groupByHeading(textChunks);
  const tableGroups = groupByHeading(tableChunks);

  const fromText = await splitGroups(textGroups, false);
  const fromTables = await splitGroups(tableGroups, true);

  return [...fromText, ...fromTables];
}

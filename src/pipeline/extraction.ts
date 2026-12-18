import { OfficeParser } from "officeparser";
import type { OfficeAttachment, OfficeChunk, OfficeContentNode, OfficeParserAST, SupportedFileType } from "officeparser";

import { SPLIT_BY } from "../constants/chunking";
import { FILE_TYPES } from "../constants/fileTypes";
import { HTTP_STATUS } from "../constants/httpStatus";
import { CHUNK_SIZE, OCR_RECOGNITION_TIMEOUT_MS, OCR_WORKER_LOAD_TIMEOUT_MS } from "../constants/limits";

import { AppError } from "../lib/errors";
import type { AttachmentChunkContext } from "../types";

function toReadError(error: any): AppError {
  console.error("Document extraction failed:", error?.officeIssue?.code ?? error?.code, error?.message, error);

  if (typeof error?.message === "string" && /password/i.test(error.message)) {
    return new AppError(HTTP_STATUS.BAD_REQUEST, "This file is password-protected. Please remove the password and re-upload.");
  }

  return new AppError(HTTP_STATUS.BAD_REQUEST, "This file could not be read. It may be corrupted or in an unsupported format.");
}

function chartDataToText(chartData: NonNullable<OfficeAttachment["chartData"]>): string {
  const lines: string[] = [];

  if (chartData.title) lines.push(chartData.title);

  for (const dataSet of chartData.dataSets) {
    if (dataSet.values.length === 0) continue;
    lines.push(`${dataSet.name ? `${dataSet.name}: ` : ""}${dataSet.values.join(", ")}`);
  }

  if (chartData.labels.length > 0) lines.push(`Categories: ${chartData.labels.join(", ")}`);

  return lines.join("\n");
}


const TEXT_BACKFILL_NODE_TYPES = new Set(["heading", "paragraph", "cell", "code"]);

function flattenNodeText(nodes: OfficeContentNode[]): string {
  return nodes
    .map((node) => node.text || (node.children?.length ? flattenNodeText(node.children) : ""))
    .filter(Boolean)
    .join(" ");
}

function backfillMissingNodeText(nodes: OfficeContentNode[]): void {
  for (const node of nodes) {
    if (node.children?.length) {
      backfillMissingNodeText(node.children);
    }

    if (!node.text && TEXT_BACKFILL_NODE_TYPES.has(node.type) && node.children?.length) {
      node.text = flattenNodeText(node.children);
    }
  }
}

function collectAttachmentChunks(
  nodes: OfficeContentNode[],
  attachments: OfficeAttachment[],
  sourceType: SupportedFileType,
  parentContext: AttachmentChunkContext
): OfficeChunk[] {
  const chunks: OfficeChunk[] = [];
  let context = parentContext;

  for (const node of nodes) {
    if (node.type === "page" && node.metadata?.pageNumber != null) {
      context = { ...context, pageNumber: node.metadata.pageNumber };
    } else if (node.type === "slide" && node.metadata?.slideNumber != null) {
      context = { ...context, slideNumber: node.metadata.slideNumber };
    } else if (node.type === "sheet" && node.metadata?.sheetName) {
      context = { ...context, sheetName: node.metadata.sheetName };
    } else if (node.type === "heading" && node.text) {
      context = { ...context, closestHeading: node.text };
    }

    if (node.type === "image" && node.metadata?.attachmentName) {
      const attachment = attachments.find((candidate) => candidate.name === node.metadata!.attachmentName);
      const text = attachment?.ocrText?.trim();
      if (text) chunks.push({ text, metadata: { sourceType, ...context } });
    }

    if (node.type === "chart" && node.metadata?.attachmentName) {
      const attachment = attachments.find((candidate) => candidate.name === node.metadata!.attachmentName);
      const text = attachment?.chartData ? chartDataToText(attachment.chartData).trim() : "";
      if (text) chunks.push({ text, metadata: { sourceType, ...context } });
    }

    if (node.children?.length) {
      chunks.push(...collectAttachmentChunks(node.children, attachments, sourceType, context));
    }
  }

  return chunks;
}

export async function extractDocument(
  filePath: string,
  extension: string,
  options: { skipOcr?: boolean } = {}
): Promise<OfficeChunk[]> {
  if (!filePath || typeof filePath !== "string") {
    throw new AppError(HTTP_STATUS.BAD_REQUEST, "Valid file path is required.");
  }

  const fileType = FILE_TYPES[extension];

  if (!fileType) {
    throw new AppError(HTTP_STATUS.BAD_REQUEST, "Unsupported file type.");
  }

  let ast: OfficeParserAST;
  const shouldExtractAttachments = fileType.officeType !== "xlsx" && !options.skipOcr;

  try {
    ast = await OfficeParser.parseOffice(filePath, {
      fileType: fileType.officeType,
      extractAttachments: shouldExtractAttachments,
      ocr: shouldExtractAttachments,
      ocrConfig: {
        timeout: {
          workerLoad: OCR_WORKER_LOAD_TIMEOUT_MS,
          recognition: OCR_RECOGNITION_TIMEOUT_MS,
        },
      },
      onWarning: (issue) => console.warn("Document extraction warning:", issue.code, issue.message),
    });
  } catch (error: any) {
    throw toReadError(error);
  }

  backfillMissingNodeText(ast.content);

  const { value: chunks } = await ast.to("chunks", {
    chunksConfig: {
      strategy: "document-structure",
      splitBy: SPLIT_BY[ast.type] ?? "heading",
      maxChunkSize: CHUNK_SIZE,
      tableSplitStrategy: "row",
    },
  });

  const attachmentChunks = collectAttachmentChunks(ast.content, ast.attachments, ast.type, {});

  return [...chunks, ...attachmentChunks].filter((chunk) => chunk.text.trim().length > 0);
}

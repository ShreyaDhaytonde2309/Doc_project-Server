import type { DocumentStructureChunkingConfig } from "officeparser";

export const SPLIT_BY: Record<string, DocumentStructureChunkingConfig["splitBy"]> = {
  pdf: "page",
  pptx: "slide",
  xlsx: "sheet",
};

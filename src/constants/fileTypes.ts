import type { FileTypeConfig } from "../types";

const PDF_MAGIC = Buffer.from("%PDF-");
const ZIP_MAGIC = Buffer.from("PK\x03\x04");

export const PPTX_EXTENSION = ".pptx";

export const FILE_TYPES: Record<string, FileTypeConfig> = {
  ".pdf": { label: "PDF", magic: PDF_MAGIC, officeType: "pdf" },
  ".docx": { label: "DOCX", magic: ZIP_MAGIC, officeType: "docx" },
  [PPTX_EXTENSION]: { label: "PPTX", magic: ZIP_MAGIC, officeType: "pptx" },
  ".xlsx": { label: "XLSX", magic: ZIP_MAGIC, officeType: "xlsx" },
  ".html": { label: "HTML", magic: null, officeType: "html" },
};

export const ALLOWED_EXTENSIONS = new Set(Object.keys(FILE_TYPES));

export const SUPPORTED_FORMATS_LABEL = Object.values(FILE_TYPES)
  .map((type) => type.label)
  .join(", ");

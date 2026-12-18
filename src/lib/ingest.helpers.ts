import path from "path";

export function sanitizeDocumentName(originalName: string): string {
  return path.basename(originalName).replace(/[/\\]/g, "_");
}

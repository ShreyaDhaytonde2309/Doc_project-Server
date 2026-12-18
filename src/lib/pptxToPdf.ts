import fs from "fs/promises";
import libre from "libreoffice-convert";
import path from "path";
import { promisify } from "util";

const convertAsync = promisify(libre.convert);

const PDF_CACHE_DIR = path.join(__dirname, "../../storage/pptx-pdf-cache");

export async function getPptxPreviewPdfPath(storedFileName: string, sourcePath: string): Promise<string> {
  await fs.mkdir(PDF_CACHE_DIR, { recursive: true });

  const cachedPath = path.join(PDF_CACHE_DIR, `${storedFileName}.pdf`);

  const alreadyCached = await fs
    .access(cachedPath)
    .then(() => true)
    .catch(() => false);

  if (alreadyCached) return cachedPath;

  const sourceBuffer = await fs.readFile(sourcePath);
  const pdfBuffer = await convertAsync(sourceBuffer, ".pdf", undefined);

  await fs.writeFile(cachedPath, pdfBuffer);

  return cachedPath;
}

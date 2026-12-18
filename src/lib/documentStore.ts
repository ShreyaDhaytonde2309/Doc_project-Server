import crypto from "crypto";
import fs from "fs";
import path from "path";

import type { DocumentListItem, DocumentRow } from "../types";

import { db } from "./db";

const FILES_DIR = path.join(__dirname, "../../storage/files");

fs.mkdirSync(FILES_DIR, { recursive: true });

function toListItem(row: DocumentRow): DocumentListItem {
  return {
    id: row.id,
    name: row.name,
    chunkCount: row.chunk_count,
    fileSize: row.file_size,
    uploadedAt: row.uploaded_at,
    status: row.status,
    errorMessage: row.error_message,
  };
}

export function listDocuments(): DocumentListItem[] {
  const rows = db.prepare("SELECT * FROM documents ORDER BY uploaded_at DESC").all() as DocumentRow[];
  return rows.map(toListItem);
}

function nextAvailableName(documentName: string, existingNames: Set<string>): string {
  if (!existingNames.has(documentName)) {
    return documentName;
  }

  const extension = path.extname(documentName);
  const baseName = path.basename(documentName, extension);

  let counter = 1;
  let candidate = `${baseName} [${counter}]${extension}`;

  while (existingNames.has(candidate)) {
    counter += 1;
    candidate = `${baseName} [${counter}]${extension}`;
  }

  return candidate;
}

export function getDocumentFilePath(documentName: string): string | null {
  const row = db
    .prepare("SELECT stored_file_name FROM documents WHERE name = ? ORDER BY uploaded_at DESC LIMIT 1")
    .get(documentName) as Pick<DocumentRow, "stored_file_name"> | undefined;

  return row ? path.join(FILES_DIR, row.stored_file_name) : null;
}

export function getDocumentVersion(id: number): { name: string; contentHash: string; filePath: string } | null {
  const row = db.prepare("SELECT * FROM documents WHERE id = ?").get(id) as DocumentRow | undefined;
  if (!row) return null;

  return {
    name: row.name,
    contentHash: row.content_hash,
    filePath: path.join(FILES_DIR, row.stored_file_name),
  };
}

export function getDocumentById(
  id: number
): { id: number; name: string; status: DocumentRow["status"]; filePath: string; contentHash: string } | null {
  const row = db.prepare("SELECT * FROM documents WHERE id = ?").get(id) as DocumentRow | undefined;
  if (!row) return null;

  return {
    id: row.id,
    name: row.name,
    status: row.status,
    filePath: path.join(FILES_DIR, row.stored_file_name),
    contentHash: row.content_hash,
  };
}

export function createDocument(
  originalName: string,
  sourcePath: string,
  fileSize: number,
  contentHash: string
): { id: number; name: string } {
  const existingNames = new Set(
    (db.prepare("SELECT name FROM documents").all() as Pick<DocumentRow, "name">[]).map((row) => row.name)
  );
  const uniqueName = nextAvailableName(originalName, existingNames);

  const storedFileName = `${crypto.randomUUID()}${path.extname(sourcePath)}`;
  fs.copyFileSync(sourcePath, path.join(FILES_DIR, storedFileName));

  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO documents (name, chunk_count, file_size, uploaded_at, stored_file_name, content_hash, status, error_message)
       VALUES (@name, 0, @fileSize, @uploadedAt, @storedFileName, @contentHash, 'pending', NULL)`
    )
    .run({ name: uniqueName, fileSize, uploadedAt: new Date().toISOString(), storedFileName, contentHash });

  return { id: Number(lastInsertRowid), name: uniqueName };
}

export function markDocumentProcessed(id: number, chunkCount: number): void {
  db.prepare("UPDATE documents SET status = 'processed', chunk_count = ?, error_message = NULL WHERE id = ?").run(
    chunkCount,
    id
  );
}

export function markDocumentFailed(id: number, errorMessage: string): void {
  db.prepare("UPDATE documents SET status = 'failed', error_message = ? WHERE id = ?").run(errorMessage, id);
}

export function removeDocumentVersion(id: number): void {
  const row = db.prepare("SELECT stored_file_name FROM documents WHERE id = ?").get(id) as
    | Pick<DocumentRow, "stored_file_name">
    | undefined;

  if (row && row.stored_file_name) {
    fs.rm(path.join(FILES_DIR, row.stored_file_name), { force: true }, () => {});
  }

  db.prepare("DELETE FROM documents WHERE id = ?").run(id);
}

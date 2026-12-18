export type DocumentStatus = "pending" | "processed" | "failed";

export interface DocumentRow {
  id: number;
  name: string;
  chunk_count: number;
  file_size: number;
  uploaded_at: string;
  stored_file_name: string;
  content_hash: string;
  status: DocumentStatus;
  error_message: string | null;
}

export interface DocumentListItem {
  id: number;
  name: string;
  chunkCount: number;
  fileSize: number;
  uploadedAt: string;
  status: DocumentStatus;
  errorMessage: string | null;
}

export interface DocumentListResponseBody {
  documents: DocumentListItem[];
}

export interface DocumentsUploadResponseBody {
  uploaded: { id: number; name: string }[];
  failed: { originalName: string; error: string }[];
}

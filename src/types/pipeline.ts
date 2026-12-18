import type { SupportedFileType } from "officeparser";

export interface DocChunk {
  text: string;
  metadata: {
    page: number | string | null;
    heading: string | null;
    isTable: boolean;
  };
}

export interface FileTypeConfig {
  label: string;
  magic: Buffer | null;
  officeType: SupportedFileType;
}

export interface AttachmentChunkContext {
  pageNumber?: number;
  slideNumber?: number;
  sheetName?: string;
  closestHeading?: string;
}

export interface Segment {
  text: string;
  page: number | string | null;
}

export interface HeadingGroup {
  segments: Segment[];
  heading: string | null;
}

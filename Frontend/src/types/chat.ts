export type AttachmentKind = "image" | "pdf" | "text" | "spreadsheet" | "document";

export type ChatAttachment = {
  name: string;
  mimeType?: string;
  size?: number;
  kind?: AttachmentKind | string;
  extractedChars?: number;
  previewUrl?: string | null;
};

export type Message = {
  role: "user" | "assistant";
  content: string;
  isError?: boolean;
  attachments?: ChatAttachment[];
};

export type PendingAttachment = {
  id: string;
  file: File;
  previewUrl: string | null;
};

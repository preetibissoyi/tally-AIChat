import type { ProcessedAttachment } from "./file.processor";

export function splitAttachments(attachments: ProcessedAttachment[]) {
  return {
    documents: attachments.filter((file) => file.kind !== "image"),
    images: attachments.filter((file) => file.kind === "image" && file.imageDataUrl),
  };
}

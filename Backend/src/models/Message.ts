import mongoose, { type Document, Schema, type Types } from "mongoose";

export type MessageRole = "user" | "assistant";

export interface AttachmentMetadata {
  name: string;
  mimeType?: string;
  size?: number;
}

export interface MessageDocument extends Document {
  conversationId: Types.ObjectId;
  role: MessageRole;
  content: string;
  requestId?: string;
  attachments?: AttachmentMetadata[];
  createdAt: Date;
}

const messageSchema = new Schema<MessageDocument>(
  {
    conversationId: {
      type: Schema.Types.ObjectId,
      ref: "Conversation",
      required: true,
      index: true,
    },
    role: {
      type: String,
      enum: ["user", "assistant"],
      required: true,
    },
    content: {
      type: String,
      required: true,
      maxlength: 20000,
    },
    requestId: {
      type: String,
      trim: true,
    },
    attachments: [
      {
        name: { type: String, required: true },
        mimeType: { type: String },
        size: { type: Number },
        kind: {
          type: String,
          enum: ["image", "pdf", "text", "spreadsheet", "document"],
        },
        extractedChars: { type: Number },
      },
    ],
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

messageSchema.index({ conversationId: 1, createdAt: 1 });
messageSchema.index(
  { conversationId: 1, requestId: 1, role: 1 },
  {
    unique: true,
    sparse: true,
  }
);

export const Message = mongoose.model<MessageDocument>("Message", messageSchema);

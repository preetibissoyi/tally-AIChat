import { z } from "zod";

export const chatMessageSchema = z.object({
  message: z
    .string()
    .trim()
    .max(5000, "Message cannot exceed 5000 characters")
    .optional()
    .default(""),
  conversationId: z.string().trim().optional(),
  requestId: z.string().trim().min(8).max(80).optional(),
  context: z.preprocess((value) => {
    if (typeof value === "string" && value.trim()) {
      try {
        return JSON.parse(value) as unknown;
      } catch {
        return undefined;
      }
    }
    return value;
  }, z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().max(2000),
      })
    )
    .max(16)
    .optional()),
  regenerate: z.preprocess((value) => {
    if (value === "true") return true;
    if (value === "false" || value === undefined || value === "") return false;
    return value;
  }, z.boolean().optional()),
  stream: z.preprocess((value) => {
    if (value === "true") return true;
    if (value === "false" || value === undefined || value === "") return false;
    return value;
  }, z.boolean().optional()),
});

export type ChatMessageInput = z.infer<typeof chatMessageSchema>;

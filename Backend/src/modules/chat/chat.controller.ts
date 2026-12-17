import type { Request, Response } from "express";
import { isDatabaseConnected } from "../../config/db";
import { generateOpenAIResponse } from "../../infrastructure/openai/openai.service";
import { Conversation } from "../../models/Conversation";
import {
  conversationTitleFromMessage,
  getOwnedConversation,
  replaceLastAssistantMessage,
  saveMessage,
} from "../conversations/conversation.service";
import { chatMessageSchema } from "./chat.schema";
import { persistChatHistoryEnabled } from "./access";
import {
  attachmentMetadata,
  discardProcessedFiles,
  processUploadedFile,
  type ProcessedAttachment,
} from "./file.processor";

const DEFAULT_FILE_PROMPT = "Please analyze the attached file(s).";

export const sendMessage = async (
  req: Request,
  res: Response
): Promise<void> => {
  const result = chatMessageSchema.safeParse(req.body ?? {});

  if (!result.success) {
    res.status(400).json({
      success: false,
      message: "Invalid chat message",
      errors: result.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    });
    return;
  }

  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  let processed: ProcessedAttachment[] = [];

  try {
    processed = await Promise.all(files.map((file) => processUploadedFile(file)));
  } catch (error) {
    discardProcessedFiles(processed, files);
    res.status(400).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to process the uploaded file.",
    });
    return;
  }

  const { conversationId, requestId, regenerate, context, stream } = result.data;
  let message = result.data.message;
  if (!message && processed.length > 0) {
    message = DEFAULT_FILE_PROMPT;
  }

  if (!message) {
    res.status(400).json({
      success: false,
      message: "Message cannot be empty",
    });
    return;
  }

  const user = req.user;
  const shouldPersist = persistChatHistoryEnabled(user, isDatabaseConnected());
  let activeConversationId = conversationId;
  const metadata = attachmentMetadata(processed);

  try {
    if (shouldPersist && user) {
      if (activeConversationId) {
        const owned = await getOwnedConversation(user.id, activeConversationId);
        if (!owned) {
          res.status(404).json({
            success: false,
            message: "Conversation not found",
          });
          return;
        }
      } else if (!regenerate) {
        const titleSource =
          message === DEFAULT_FILE_PROMPT && processed[0]
            ? processed[0].name
            : message;
        const conversation = await Conversation.create({
          userId: user.id,
          title: conversationTitleFromMessage(titleSource),
        });
        activeConversationId = conversation.id as string;
      }

      if (!regenerate && activeConversationId) {
        await saveMessage({
          conversationId: activeConversationId,
          role: "user",
          content: message,
          requestId,
          attachments: metadata,
        });
      }
    }

    const useStream = Boolean(stream) && files.length === 0;
    if (useStream) {
      res.status(200);
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders?.();
    }
    const writeEvent = (event: string, data: unknown) => {
      if (useStream && !res.writableEnded) {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      }
    };

    const abort = new AbortController();
    const cancelGeneration = () => abort.abort();
    req.once("close", cancelGeneration);
    req.once("aborted", cancelGeneration);

    let reply: string;
    try {
      reply = await generateOpenAIResponse(
        message,
        regenerate ? [] : processed,
        abort.signal,
        {
          useTally: true,
          context: context ?? [],
          conversationId: activeConversationId,
          onStatus: (text) => writeEvent("status", { text }),
          onDelta: (text) => writeEvent("delta", { text }),
        }
      );
    } finally {
      req.off("close", cancelGeneration);
      req.off("aborted", cancelGeneration);
    }

    if (abort.signal.aborted || req.aborted) {
      if (!res.headersSent) {
        res.status(499).json({
          success: false,
          message: "Generation cancelled.",
          conversationId: activeConversationId ?? null,
        });
      }
      return;
    }

    if (shouldPersist && user && activeConversationId) {
      if (regenerate) {
        await replaceLastAssistantMessage({
          conversationId: activeConversationId,
          content: reply,
          requestId,
        });
      } else {
        await saveMessage({
          conversationId: activeConversationId,
          role: "assistant",
          content: reply,
          requestId,
        });
      }

      await Conversation.findByIdAndUpdate(activeConversationId, {
        updatedAt: new Date(),
      });
    }

    if (useStream) {
      writeEvent("done", {
        success: true,
        reply,
        conversationId: activeConversationId ?? null,
      });
      res.end();
      return;
    }

    res.status(200).json({
      success: true,
      reply,
      conversationId: activeConversationId ?? null,
    });
  } catch (error) {
    const aborted =
      req.aborted ||
      (error instanceof Error &&
        (error.name === "AbortError" || error.name === "APIUserAbortError"));

    if (aborted) {
      if (!res.headersSent) {
        res.status(499).json({
          success: false,
          message: "Generation cancelled.",
          conversationId: activeConversationId ?? null,
        });
      } else if (!res.writableEnded) {
        res.end();
      }
      return;
    }

    console.error("OpenAI response error:", error);

    if (res.headersSent) {
      if (!res.writableEnded) {
        res.write(
          `event: error\ndata: ${JSON.stringify({ message: "Unable to get a response from OpenAI." })}\n\n`
        );
        res.end();
      }
      return;
    }

    res.status(502).json({
      success: false,
      message: "Unable to get a response from OpenAI.",
      conversationId: activeConversationId ?? null,
    });
  } finally {
    discardProcessedFiles(processed, files);
  }
};

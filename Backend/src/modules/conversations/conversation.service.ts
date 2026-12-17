import mongoose from "mongoose";
import { Conversation } from "../../models/Conversation";
import { Message } from "../../models/Message";
import { ownedConversationQuery } from "../chat/access";

export function conversationTitleFromMessage(message: string): string {
  const cleaned = message.replace(/\s+/g, " ").trim();
  if (!cleaned) return "New chat";
  return cleaned.length <= 48 ? cleaned : `${cleaned.slice(0, 48).trim()}…`;
}

export async function listConversations(
  userId: string,
  limit = 20,
  cursor?: string
) {
  const query: Record<string, unknown> = { userId };

  if (cursor && mongoose.Types.ObjectId.isValid(cursor)) {
    const cursorDoc = await Conversation.findOne({
      _id: cursor,
      userId,
    }).select("updatedAt");

    if (cursorDoc) {
      query.$or = [
        { updatedAt: { $lt: cursorDoc.updatedAt } },
        { updatedAt: cursorDoc.updatedAt, _id: { $lt: cursorDoc._id } },
      ];
    }
  }

  const items = await Conversation.find(query)
    .sort({ updatedAt: -1, _id: -1 })
    .limit(limit + 1)
    .select("title createdAt updatedAt");

  const hasMore = items.length > limit;
  const conversations = hasMore ? items.slice(0, limit) : items;
  const nextCursor = hasMore
    ? String(conversations[conversations.length - 1]?._id)
    : null;

  return {
    conversations: conversations.map((item) => ({
      id: item.id as string,
      title: item.title,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    })),
    nextCursor,
  };
}

export async function getOwnedConversation(userId: string, conversationId: string) {
  if (!mongoose.Types.ObjectId.isValid(conversationId)) {
    return null;
  }

  return Conversation.findOne(ownedConversationQuery(userId, conversationId));
}

export async function createConversation(userId: string, title?: string) {
  const conversation = await Conversation.create({
    userId,
    title: title?.trim() || "New chat",
  });

  return {
    id: conversation.id as string,
    title: conversation.title,
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
  };
}

export async function renameConversation(
  userId: string,
  conversationId: string,
  title: string
) {
  const conversation = await Conversation.findOneAndUpdate(
    ownedConversationQuery(userId, conversationId),
    { title },
    { new: true }
  );

  return conversation;
}

export async function deleteConversation(userId: string, conversationId: string) {
  const conversation = await Conversation.findOneAndDelete(
    ownedConversationQuery(userId, conversationId)
  );

  if (!conversation) {
    return false;
  }

  await Message.deleteMany({ conversationId: conversation._id });
  return true;
}

export async function listMessages(
  conversationId: string,
  limit = 50,
  cursor?: string
) {
  const query: Record<string, unknown> = { conversationId };

  if (cursor && mongoose.Types.ObjectId.isValid(cursor)) {
    query._id = { $gt: cursor };
  }

  const items = await Message.find(query)
    .sort({ createdAt: 1, _id: 1 })
    .limit(limit + 1)
    .select("role content attachments createdAt");

  const hasMore = items.length > limit;
  const messages = hasMore ? items.slice(0, limit) : items;

  return {
    messages: messages.map((item) => ({
      id: item.id as string,
      role: item.role,
      content: item.content,
      attachments: item.attachments ?? [],
      createdAt: item.createdAt,
    })),
    nextCursor: hasMore ? String(messages[messages.length - 1]?._id) : null,
  };
}

export async function replaceLastAssistantMessage(input: {
  conversationId: string;
  content: string;
  requestId?: string;
}) {
  const lastAssistant = await Message.findOne({
    conversationId: input.conversationId,
    role: "assistant",
  }).sort({ createdAt: -1, _id: -1 });

  if (!lastAssistant) {
    return saveMessage({
      conversationId: input.conversationId,
      role: "assistant",
      content: input.content,
      requestId: input.requestId,
    });
  }

  lastAssistant.content = input.content;
  if (input.requestId) {
    lastAssistant.requestId = input.requestId;
  }
  await lastAssistant.save();
  return lastAssistant;
}

export async function saveMessage(input: {
  conversationId: string;
  role: "user" | "assistant";
  content: string;
  requestId?: string;
  attachments?: {
    name: string;
    mimeType?: string;
    size?: number;
    kind?: string;
    extractedChars?: number;
  }[];
}) {
  if (input.requestId) {
    const existing = await Message.findOne({
      conversationId: input.conversationId,
      requestId: input.requestId,
      role: input.role,
    });
    if (existing) {
      return existing;
    }
  }

  try {
    return await Message.create({
      conversationId: input.conversationId,
      role: input.role,
      content: input.content,
      requestId: input.requestId,
      attachments: input.attachments,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      (error as { code?: number }).code === 11000 &&
      input.requestId
    ) {
      const existing = await Message.findOne({
        conversationId: input.conversationId,
        requestId: input.requestId,
        role: input.role,
      });
      if (existing) return existing;
    }
    throw error;
  }
}

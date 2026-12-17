import type { Request, Response } from "express";
import {
  createConversation,
  deleteConversation,
  getOwnedConversation,
  listConversations,
  listMessages,
  renameConversation,
} from "./conversation.service";
import {
  createConversationSchema,
  listQuerySchema,
  renameConversationSchema,
} from "./conversation.schema";

function userId(req: Request): string {
  return req.user?.id as string;
}

export async function list(req: Request, res: Response): Promise<void> {
  const query = listQuerySchema.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ success: false, message: "Invalid query" });
    return;
  }

  const data = await listConversations(
    userId(req),
    query.data.limit ?? 20,
    query.data.cursor
  );

  res.status(200).json({ success: true, ...data });
}

export async function create(req: Request, res: Response): Promise<void> {
  const result = createConversationSchema.safeParse(req.body ?? {});
  if (!result.success) {
    res.status(400).json({ success: false, message: "Invalid conversation" });
    return;
  }

  const conversation = await createConversation(userId(req), result.data.title);
  res.status(201).json({ success: true, conversation });
}

export async function rename(req: Request, res: Response): Promise<void> {
  const result = renameConversationSchema.safeParse(req.body);
  if (!result.success) {
    res.status(400).json({
      success: false,
      message: "Invalid title",
    });
    return;
  }

  const conversation = await renameConversation(
    userId(req),
    req.params.id as string,
    result.data.title
  );

  if (!conversation) {
    res.status(404).json({ success: false, message: "Conversation not found" });
    return;
  }

  res.status(200).json({
    success: true,
    conversation: {
      id: conversation.id as string,
      title: conversation.title,
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt,
    },
  });
}

export async function remove(req: Request, res: Response): Promise<void> {
  const deleted = await deleteConversation(userId(req), req.params.id as string);
  if (!deleted) {
    res.status(404).json({ success: false, message: "Conversation not found" });
    return;
  }

  res.status(200).json({ success: true });
}

export async function getMessages(req: Request, res: Response): Promise<void> {
  const query = listQuerySchema.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ success: false, message: "Invalid query" });
    return;
  }

  const conversation = await getOwnedConversation(
    userId(req),
    req.params.id as string
  );
  if (!conversation) {
    res.status(404).json({ success: false, message: "Conversation not found" });
    return;
  }

  const data = await listMessages(
    conversation.id as string,
    query.data.limit ?? 50,
    query.data.cursor
  );

  res.status(200).json({
    success: true,
    conversation: {
      id: conversation.id as string,
      title: conversation.title,
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt,
    },
    ...data,
  });
}

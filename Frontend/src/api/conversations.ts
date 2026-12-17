import { apiRequest } from "./http";
import type { ConversationSummary } from "../types/auth";
import type { Message } from "../types/chat";

export function listConversations() {
  return apiRequest<{
    success: true;
    conversations: ConversationSummary[];
    nextCursor: string | null;
  }>("/api/conversations");
}

export function getConversationMessages(conversationId: string) {
  return apiRequest<{
    success: true;
    conversation: ConversationSummary;
    messages: Array<Message & { id: string; createdAt: string }>;
  }>(`/api/conversations/${conversationId}/messages?limit=50`);
}

export function renameConversation(conversationId: string, title: string) {
  return apiRequest<{ success: true; conversation: ConversationSummary }>(
    `/api/conversations/${conversationId}`,
    {
      method: "PATCH",
      body: JSON.stringify({ title }),
    }
  );
}

export function deleteConversation(conversationId: string) {
  return apiRequest<{ success: true }>(`/api/conversations/${conversationId}`, {
    method: "DELETE",
  });
}

export function canAccessOwnedResource(
  ownerId: string | undefined,
  requesterId: string | undefined
): boolean {
  return Boolean(ownerId && requesterId && ownerId === requesterId);
}

export function persistChatHistoryEnabled(
  user: { id: string } | undefined,
  databaseConnected: boolean
): boolean {
  return Boolean(user?.id) && databaseConnected;
}

export function ownedConversationQuery(userId: string, conversationId: string) {
  return { _id: conversationId, userId };
}

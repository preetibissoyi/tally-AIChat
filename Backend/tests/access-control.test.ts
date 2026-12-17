import { describe, expect, it } from "vitest";
import {
  canAccessOwnedResource,
  ownedConversationQuery,
  persistChatHistoryEnabled,
} from "../src/modules/chat/access";

describe("attachment and conversation access control", () => {
  it("allows only the owning user", () => {
    expect(canAccessOwnedResource("user-a", "user-a")).toBe(true);
    expect(canAccessOwnedResource("user-a", "user-b")).toBe(false);
    expect(canAccessOwnedResource("user-a", undefined)).toBe(false);
    expect(canAccessOwnedResource(undefined, "user-a")).toBe(false);
  });

  it("persists history only for authenticated users with a database", () => {
    expect(persistChatHistoryEnabled({ id: "user-a" }, true)).toBe(true);
    expect(persistChatHistoryEnabled({ id: "user-a" }, false)).toBe(false);
    expect(persistChatHistoryEnabled(undefined, true)).toBe(false);
  });

  it("scopes conversation lookups to the requester", () => {
    expect(ownedConversationQuery("user-a", "conv-1")).toEqual({
      _id: "conv-1",
      userId: "user-a",
    });
  });
});

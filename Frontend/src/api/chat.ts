import { API_BASE, ApiError, sendFormRequest } from "./http";

type ChatReply = {
  success: true;
  reply: string;
  conversationId: string | null;
};

export function sendChatMessage(input: {
  message: string;
  conversationId?: string;
  requestId: string;
  regenerate?: boolean;
  context?: Array<{ role: "user" | "assistant"; content: string }>;
  files?: File[];
  signal?: AbortSignal;
  onUploadProgress?: (percent: number) => void;
  onDelta?: (text: string) => void;
  onStatus?: (text: string) => void;
}) {
  const { signal, files, onUploadProgress, onDelta, onStatus, ...fields } = input;
  const hasFiles = Boolean(files && files.length > 0);

  if (hasFiles) {
    const form = new FormData();
    form.append("message", fields.message);
    form.append("requestId", fields.requestId);
    if (fields.conversationId) {
      form.append("conversationId", fields.conversationId);
    }
    if (fields.regenerate) {
      form.append("regenerate", "true");
    }
    if (fields.context && fields.context.length > 0) {
      form.append("context", JSON.stringify(fields.context));
    }
    for (const file of files ?? []) {
      form.append("files", file);
    }

    return sendFormRequest<ChatReply>("/api/chat", form, { signal, onUploadProgress });
  }

  return readChatStream(
    { ...fields, stream: true },
    signal,
    onDelta,
    onStatus
  );
}

async function readChatStream(
  fields: {
    message: string;
    conversationId?: string;
    requestId: string;
    regenerate?: boolean;
    context?: Array<{ role: "user" | "assistant"; content: string }>;
    stream: true;
  },
  signal: AbortSignal | undefined,
  onDelta?: (text: string) => void,
  onStatus?: (text: string) => void
): Promise<ChatReply> {
  const response = await fetch(`${API_BASE}/api/chat`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(fields),
    signal,
  });
  const type = response.headers.get("content-type") || "";
  if (!type.includes("text/event-stream")) {
    const data = (await response.json().catch(() => ({}))) as ChatReply & { message?: string };
    if (!response.ok) {
      throw new ApiError(data.message || "Request failed", response.status);
    }
    return data;
  }
  if (!response.ok || !response.body) {
    throw new ApiError("Request failed", response.status);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let reply = "";
  let conversationId: string | null = null;

  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    buffer += decoder.decode(chunk.value, { stream: true });
    let splitAt = buffer.indexOf("\n\n");
    while (splitAt >= 0) {
      const block = buffer.slice(0, splitAt);
      buffer = buffer.slice(splitAt + 2);
      const parsed = parseEvent(block);
      if (parsed?.event === "status" && parsed.data.text) {
        onStatus?.(String(parsed.data.text));
      }
      if (parsed?.event === "delta" && parsed.data.text) {
        const text = String(parsed.data.text);
        reply += text;
        onDelta?.(text);
      }
      if (parsed?.event === "done") {
        if (typeof parsed.data.reply === "string") reply = parsed.data.reply;
        conversationId =
          typeof parsed.data.conversationId === "string" ? parsed.data.conversationId : null;
      }
      if (parsed?.event === "error") {
        throw new ApiError(String(parsed.data.message || "Request failed"), 502);
      }
      splitAt = buffer.indexOf("\n\n");
    }
  }

  return { success: true, reply, conversationId };
}

function parseEvent(block: string): { event: string; data: Record<string, unknown> } | null {
  let event = "message";
  let data = "";
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    if (line.startsWith("data:")) data += line.slice(5).trim();
  }
  if (!data) return null;
  try {
    return { event, data: JSON.parse(data) as Record<string, unknown> };
  } catch {
    return null;
  }
}

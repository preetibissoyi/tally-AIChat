import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentUser, logoutUser } from "./api/auth";
import { sendChatMessage } from "./api/chat";
import {
  deleteConversation,
  getConversationMessages,
  listConversations,
  renameConversation,
} from "./api/conversations";
import { ApiError, isAbortError } from "./api/http";
import AuthScreen from "./components/AuthScreen";
import { LogoMark } from "./components/Icons";
import ChatLayout from "./components/ChatLayout";
import Sidebar from "./components/Sidebar";
import type { AuthUser, ConversationSummary } from "./types/auth";
import type { Message } from "./types/chat";

const MOBILE_QUERY = "(max-width: 700px)";

function isMobileViewport() {
  return window.matchMedia(MOBILE_QUERY).matches;
}

function attachmentKind(file: File) {
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  if (file.type.startsWith("image/") || ["jpg", "jpeg", "png", "gif", "webp"].includes(ext)) {
    return "image";
  }
  if (file.type === "application/pdf" || ext === "pdf") return "pdf";
  if (["csv", "xlsx", "xls", "xlsm"].includes(ext)) return "spreadsheet";
  if (ext === "docx") return "document";
  return "text";
}

type Session = "checking" | "signed-out" | "signed-in" | "guest";

function App() {
  const [session, setSession] = useState<Session>("checking");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);
  const [threadLoading, setThreadLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const messagesRef = useRef(messages);
  const loadingRef = useRef(loading);
  messagesRef.current = messages;
  loadingRef.current = loading;
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    null
  );
  const [sidebarOpen, setSidebarOpen] = useState(() => !isMobileViewport());
  const [composerResetKey, setComposerResetKey] = useState(0);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const refreshConversations = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const data = await listConversations();
      setConversations(data.conversations);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setUser(null);
        setSession("signed-out");
      } else {
        setErrorMessage(
          error instanceof ApiError
            ? error.message
            : "Unable to load your chat history."
        );
      }
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function restoreSession() {
      try {
        const data = await getCurrentUser();
        if (cancelled) return;
        setUser(data.user);
        setSession("signed-in");
      } catch {
        if (!cancelled) {
          setUser(null);
          setSession("signed-out");
        }
      }
    }

    void restoreSession();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (session === "signed-in") {
      void refreshConversations();
    }
  }, [session, refreshConversations]);

  useEffect(() => {
    const media = window.matchMedia(MOBILE_QUERY);

    function handleViewportChange() {
      if (media.matches) {
        setSidebarOpen(false);
      }
    }

    media.addEventListener("change", handleViewportChange);
    return () => media.removeEventListener("change", handleViewportChange);
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && isMobileViewport()) {
        setSidebarOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  function toggleSidebar() {
    setSidebarOpen((open) => !open);
  }

  function closeMobileSidebar() {
    if (isMobileViewport()) {
      setSidebarOpen(false);
    }
  }

  function resetComposer() {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    setMessages([]);
    setActiveConversationId(null);
    setErrorMessage(null);
    setComposerResetKey((key) => key + 1);
  }

  async function sendMessage(
    text?: string,
    files: File[] = [],
    options?: { regenerate?: boolean }
  ) {
    const message =
      (text ?? "").trim() ||
      (files.length > 0 ? "Please analyze the attached file(s)." : "");

    if ((!message && files.length === 0) || loading) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    if (!options?.regenerate) {
      setMessages((prev) => [
        ...prev,
        {
          role: "user",
          content: message,
          attachments: files.map((file) => ({
            name: file.name,
            mimeType: file.type,
            size: file.size,
            kind: attachmentKind(file),
            previewUrl: file.type.startsWith("image/")
              ? URL.createObjectURL(file)
              : null,
          })),
        },
      ]);
    } else {
      setMessages((prev) =>
        prev[prev.length - 1]?.role === "assistant" ? prev.slice(0, -1) : prev
      );
    }

    setErrorMessage(null);
    setLoading(true);
    setUploadProgress(files.length > 0 && !options?.regenerate ? 0 : null);

    try {
      const data = await sendChatMessage({
        message,
        conversationId: activeConversationId ?? undefined,
        requestId: crypto.randomUUID(),
        regenerate: options?.regenerate,
        context: messages
          .filter((item) => !item.isError)
          .slice(-12)
          .map((item) => ({
            role: item.role,
            content: item.content.slice(0, 1500),
          })),
        files: options?.regenerate ? [] : files,
        signal: controller.signal,
        onUploadProgress: files.length > 0 ? setUploadProgress : undefined,
        onDelta: (text) => {
          if (files.length > 0) return;
          setLoading(false);
          setMessages((prev) => {
            const last = prev[prev.length - 1];
            if (last?.role === "assistant" && !last.isError) {
              return [...prev.slice(0, -1), { ...last, content: last.content + text }];
            }
            return [...prev, { role: "assistant", content: text }];
          });
        },
      });

      if (data.conversationId) {
        setActiveConversationId(data.conversationId);
      }

      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last?.role === "assistant" && !last.isError && files.length === 0) {
          return [...prev.slice(0, -1), { role: "assistant", content: data.reply }];
        }
        return [...prev, { role: "assistant", content: data.reply }];
      });

      if (session === "signed-in") {
        void refreshConversations();
      }
    } catch (error) {
      if (isAbortError(error)) {
        return;
      }

      if (error instanceof ApiError && error.status === 401) {
        setUser(null);
        setConversations([]);
        setSession("signed-out");
      }

      const content =
        error instanceof ApiError
          ? error.message
          : "I couldn't connect to the backend. Please check that your backend is running.";

      setErrorMessage(content);
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content,
          isError: true,
        },
      ]);
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setLoading(false);
      setUploadProgress(null);
    }
  }

  const stopGeneration = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
  }, []);

  const sendMessageRef = useRef(sendMessage);
  sendMessageRef.current = sendMessage;

  const regenerateResponse = useCallback(() => {
    const lastUser = [...messagesRef.current]
      .reverse()
      .find((item) => item.role === "user" && !item.isError);
    if (!lastUser || loadingRef.current) return;
    void sendMessageRef.current(lastUser.content, [], { regenerate: true });
  }, []);

  const handleSend = useCallback((text?: string, files: File[] = []) => {
    void sendMessageRef.current(text, files);
  }, []);

  function startNewChat() {
    resetComposer();
    closeMobileSidebar();
  }

  async function handleSelectConversation(id: string) {
    if (session !== "signed-in") return;
    setActiveConversationId(id);
    setThreadLoading(true);
    setErrorMessage(null);
    try {
      const data = await getConversationMessages(id);
      setMessages(
        data.messages.map((item) => ({
          role: item.role,
          content: item.content,
          attachments: item.attachments,
        }))
      );
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setUser(null);
        setSession("signed-out");
      } else {
        setErrorMessage(
          error instanceof ApiError
            ? error.message
            : "Unable to load that conversation."
        );
      }
    } finally {
      setThreadLoading(false);
    }
  }

  async function handleRenameConversation(id: string, title: string) {
    try {
      const data = await renameConversation(id, title);
      setConversations((prev) =>
        prev.map((item) => (item.id === id ? data.conversation : item))
      );
    } catch {
      setErrorMessage("Unable to rename that chat.");
    }
  }

  async function handleDeleteConversation(id: string) {
    try {
      await deleteConversation(id);
      setConversations((prev) => prev.filter((item) => item.id !== id));
      if (activeConversationId === id) {
        resetComposer();
      }
    } catch {
      setErrorMessage("Unable to delete that chat.");
    }
  }

  async function handleLogout() {
    try {
      await logoutUser();
    } catch {
      /* cookie may already be gone */
    }
    setUser(null);
    setConversations([]);
    resetComposer();
    setSession("signed-out");
  }

  if (session === "checking") {
    return (
      <div className="auth-screen">
        <div className="auth-loading">
          <div className="brand-icon">
            <LogoMark />
          </div>
          <p>Loading Tally AI…</p>
        </div>
      </div>
    );
  }

  if (session === "signed-out") {
    return (
      <AuthScreen
        onAuthenticated={(nextUser) => {
          setUser(nextUser);
          setSession("signed-in");
          resetComposer();
        }}
        onContinueGuest={() => {
          setUser(null);
          setConversations([]);
          resetComposer();
          setSession("guest");
        }}
      />
    );
  }

  return (
    <div className={`app${sidebarOpen ? " sidebar-open" : " sidebar-collapsed"}`}>
      <button
        type="button"
        className={`sidebar-overlay${sidebarOpen ? " is-visible" : ""}`}
        onClick={closeMobileSidebar}
        aria-label="Close sidebar"
        tabIndex={sidebarOpen ? 0 : -1}
      />
      <Sidebar
        isOpen={sidebarOpen}
        onToggle={toggleSidebar}
        onNewChat={startNewChat}
        onSelect={closeMobileSidebar}
        user={user}
        conversations={conversations}
        activeConversationId={activeConversationId}
        conversationsLoading={historyLoading}
        onSelectConversation={(id) => void handleSelectConversation(id)}
        onRenameConversation={(id, title) => void handleRenameConversation(id, title)}
        onDeleteConversation={(id) => void handleDeleteConversation(id)}
        onLogout={() => void handleLogout()}
        onSignIn={() => setSession("signed-out")}
      />
      <ChatLayout
        sidebarOpen={sidebarOpen}
        onToggleSidebar={toggleSidebar}
        messages={messages}
        loading={loading}
        threadLoading={threadLoading}
        errorMessage={errorMessage}
        composerResetKey={composerResetKey}
        isGuest={session === "guest"}
        uploadProgress={uploadProgress}
        onSend={handleSend}
        onStop={stopGeneration}
        onRegenerate={regenerateResponse}
        onDismissError={() => setErrorMessage(null)}
      />
    </div>
  );
}

export default App;

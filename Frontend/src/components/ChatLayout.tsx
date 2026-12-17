import type { Message } from "../types/chat";
import ChatInput from "./ChatInput";
import ChatMessages from "./ChatMessages";
import {
  ChartIcon,
  LogoMark,
  MenuIcon,
  ReceiptIcon,
  ScaleIcon,
  UsersIcon,
} from "./Icons";
import "./ChatLayout.css";

type ChatLayoutProps = {
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  messages: Message[];
  loading: boolean;
  threadLoading: boolean;
  errorMessage: string | null;
  composerResetKey: number;
  isGuest?: boolean;
  uploadProgress?: number | null;
  onSend: (text?: string, files?: File[]) => void;
  onStop: () => void;
  onRegenerate: () => void;
  onDismissError: () => void;
};

function ChatLayout({
  sidebarOpen,
  onToggleSidebar,
  messages,
  loading,
  threadLoading,
  errorMessage,
  composerResetKey,
  isGuest = false,
  uploadProgress = null,
  onSend,
  onStop,
  onRegenerate,
  onDismissError,
}: ChatLayoutProps) {
  return (
    <main className="main">
      <header className="topbar">
        <div className="topbar-start">
          <button
            type="button"
            className="icon-button open-sidebar"
            onClick={onToggleSidebar}
            aria-label={sidebarOpen ? "Close sidebar" : "Open sidebar"}
            title={sidebarOpen ? "Close sidebar" : "Open sidebar"}
            aria-expanded={sidebarOpen}
          >
            <MenuIcon size={18} />
          </button>
          <div className="mobile-brand">Tally AI</div>
        </div>
        <div className="model-label">Tally AI</div>
      </header>

      {errorMessage && (
        <div className="app-banner" role="alert">
          <span>{errorMessage}</span>
          <button type="button" onClick={onDismissError} aria-label="Dismiss error">
            ×
          </button>
        </div>
      )}

      <section className={`conversation${messages.length === 0 && !threadLoading ? " is-empty" : ""}`}>
        {threadLoading ? (
          <div className="thread-loading" aria-live="polite">
            Loading conversation…
          </div>
        ) : messages.length === 0 ? (
          <div className="welcome">
            <p className="welcome-kicker">
              <LogoMark size={14} />
              Live Tally books
            </p>
            <h1>What can I help with?</h1>
            <p className="welcome-copy">
              Ask about sales, profit, outstanding, or a file you attach.
            </p>
            <div className="suggestions">
              <button type="button" onClick={() => onSend("Show this year's profit and loss")}>
                <ChartIcon size={15} />
                Profit and loss
              </button>
              <button type="button" onClick={() => onSend("Who owes us the most right now?")}>
                <UsersIcon size={15} />
                Outstanding
              </button>
              <button type="button" onClick={() => onSend("Summarize purchases this month")}>
                <ReceiptIcon size={15} />
                This month’s purchases
              </button>
              <button type="button" onClick={() => onSend("What is our current trial balance?")}>
                <ScaleIcon size={15} />
                Trial balance
              </button>
            </div>
          </div>
        ) : (
          <ChatMessages
            messages={messages}
            loading={loading}
            onRegenerate={onRegenerate}
          />
        )}
      </section>

      <ChatInput
        loading={loading}
        resetKey={composerResetKey}
        isGuest={isGuest}
        uploadProgress={uploadProgress}
        onSend={onSend}
        onStop={onStop}
      />
    </main>
  );
}

export default ChatLayout;

import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Message } from "../types/chat";
import CodeBlock from "./CodeBlock";
import { CopyIcon, LogoMark, RefreshIcon } from "./Icons";
import "./ChatMessages.css";

type ChatMessagesProps = {
  messages: Message[];
  loading: boolean;
  onRegenerate: () => void;
};

function attachmentLabel(kind?: string, name?: string): string {
  const ext = name?.toLowerCase().split(".").pop() ?? "";
  if (kind === "pdf" || ext === "pdf") return "PDF";
  if (ext === "csv") return "CSV";
  if (kind === "spreadsheet" || ext === "xlsx" || ext === "xls" || ext === "xlsm") return "XLS";
  if (kind === "document" || ext === "docx") return "DOC";
  if (kind === "text" || ext === "txt" || ext === "md" || ext === "json") return "TXT";
  return "FILE";
}

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

function CopyResponseButton({ content }: { content: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <button
      type="button"
      className="message-action"
      onClick={() => {
        void copyText(content).then((ok) => {
          if (!ok) return;
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1600);
        });
      }}
      aria-label={copied ? "Copied response" : "Copy response"}
    >
      <CopyIcon size={14} />
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

const remarkPlugins = [remarkGfm];

const markdownComponents = {
  table({ children }: { children?: ReactNode }) {
    return (
      <div className="markdown-table-wrap">
        <table>{children}</table>
      </div>
    );
  },
  pre({ children }: { children?: ReactNode }) {
    return <>{children}</>;
  },
  code({ className, children }: { className?: string; children?: ReactNode }) {
    const text = String(children).replace(/\n$/, "");
    const match = /language-(\w+)/.exec(className || "");
    if (match || text.includes("\n")) {
      return <CodeBlock language={match?.[1] || "text"} code={text} />;
    }
    return <code className={className}>{text}</code>;
  },
};

const AssistantMarkdown = memo(function AssistantMarkdown({
  content,
}: {
  content: string;
}) {
  return (
    <ReactMarkdown remarkPlugins={remarkPlugins} components={markdownComponents}>
      {content}
    </ReactMarkdown>
  );
});

type MessageRowProps = {
  message: Message;
  showCopy: boolean;
  showRegenerate: boolean;
  onRegenerate?: () => void;
};

const MessageRow = memo(function MessageRow({
  message,
  showCopy,
  showRegenerate,
  onRegenerate,
}: MessageRowProps) {
  return (
    <div
      className={`message-row ${message.role}${message.isError ? " is-error" : ""}`}
    >
      {message.role === "assistant" && (
        <div className="message-avatar">
          <LogoMark size={14} />
        </div>
      )}
      <div className="message-content">
        {message.role === "assistant" && !message.isError ? (
          <AssistantMarkdown content={message.content} />
        ) : (
          message.content
        )}

        {message.attachments && message.attachments.length > 0 && (
          <ul className="message-attachments" aria-label="Attachments">
            {message.attachments.map((attachment) => (
              <li className="message-attachment" key={attachment.name}>
                {attachment.previewUrl ? (
                  <img
                    src={attachment.previewUrl}
                    alt={attachment.name}
                    className="message-attachment-image"
                  />
                ) : (
                  <span className="message-attachment-icon" aria-hidden="true">
                    {attachmentLabel(attachment.kind, attachment.name)}
                  </span>
                )}
                <span className="message-attachment-name">{attachment.name}</span>
              </li>
            ))}
          </ul>
        )}

        {showCopy && (
          <div className="message-actions">
            <CopyResponseButton content={message.content} />
            {showRegenerate && onRegenerate && (
              <button
                type="button"
                className="message-action"
                onClick={onRegenerate}
                    aria-label="Regenerate response"
                  >
                    <RefreshIcon size={14} />
                    Regenerate
                  </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
});

function ChatMessages({ messages, loading, onRegenerate }: ChatMessagesProps) {
  const endRef = useRef<HTMLDivElement>(null);
  const lastAssistantIndex = [...messages]
    .map((message, index) => ({ message, index }))
    .reverse()
    .find(({ message }) => message.role === "assistant" && !message.isError)
    ?.index;

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, loading]);

  return (
    <div className="messages">
      {messages.map((message, index) => {
        const isAssistant = message.role === "assistant" && !message.isError;
        return (
          <MessageRow
            key={`${index}-${message.role}`}
            message={message}
            showCopy={isAssistant && !loading}
            showRegenerate={isAssistant && !loading && index === lastAssistantIndex}
            onRegenerate={index === lastAssistantIndex ? onRegenerate : undefined}
          />
        );
      })}

      {loading && (
        <div className="message-row assistant" aria-live="polite">
          <div className="message-avatar">
            <LogoMark size={14} />
          </div>
          <div className="typing" aria-label="Generating response">
            <span />
            <span />
            <span />
          </div>
        </div>
      )}
      <div ref={endRef} />
    </div>
  );
}

export default memo(ChatMessages);

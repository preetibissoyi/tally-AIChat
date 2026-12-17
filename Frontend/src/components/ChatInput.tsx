import { memo, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { PendingAttachment } from "../types/chat";
import {
  ArrowUpIcon,
  CameraIcon,
  ChartIcon,
  CloseIcon,
  FileIcon,
  ImageIcon,
  PlusIcon,
  ScaleIcon,
  StopIcon,
  TableIcon,
} from "./Icons";
import "./ChatInput.css";

const MAX_TEXTAREA_HEIGHT = 200;
const MAX_ATTACHMENTS = 8;
const DOCUMENT_ACCEPT =
  ".pdf,.csv,.xlsx,.xlsm,.xls,.docx,.txt,.md,.json,application/pdf,text/csv,text/plain,application/json,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const IMAGE_ACCEPT = "image/jpeg,image/png,image/gif,image/webp,.jpg,.jpeg,.png,.gif,.webp";
const SHEET_ACCEPT =
  ".csv,.xlsx,.xlsm,.xls,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const SPREADSHEET_PROMPT =
  "Analyze this spreadsheet. Summarize each sheet, the columns, and the totals written in the file.";
const TALLY_TOOLS = [
  { label: "Profit and loss", prompt: "Show this year's profit and loss" },
  { label: "Sales this month", prompt: "What are this month's sales?" },
  { label: "Purchases this month", prompt: "Summarize purchases this month" },
  { label: "Who owes us", prompt: "Who owes us the most right now?" },
  { label: "Trial balance", prompt: "What is our current trial balance?" },
  { label: "Balance sheet", prompt: "Show the balance sheet" },
] as const;

function fileBadge(file: File): string {
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  if (ext === "pdf") return "PDF";
  if (ext === "csv") return "CSV";
  if (ext === "xlsx" || ext === "xlsm" || ext === "xls") return "XLS";
  if (ext === "docx") return "DOC";
  if (ext === "txt" || ext === "md" || ext === "json") return "TXT";
  return "FILE";
}
const MAX_FILE_BYTES = 8 * 1024 * 1024;

type ChatInputProps = {
  loading: boolean;
  resetKey?: number;
  isGuest?: boolean;
  uploadProgress?: number | null;
  onSend: (text?: string, files?: File[]) => void;
  onStop: () => void;
};

function resizeTextarea(textarea: HTMLTextAreaElement) {
  textarea.style.height = "auto";
  textarea.style.height = `${Math.min(textarea.scrollHeight, MAX_TEXTAREA_HEIGHT)}px`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function ChatInput({
  loading,
  resetKey = 0,
  isGuest = false,
  uploadProgress = null,
  onSend,
  onStop,
}: ChatInputProps) {
  const fileInputId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const plusRef = useRef<HTMLButtonElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const attachmentsRef = useRef<PendingAttachment[]>([]);
  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const [pickerError, setPickerError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);

  attachmentsRef.current = attachments;
  cameraStreamRef.current = cameraStream;

  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    resizeTextarea(textarea);
  }, [draft]);

  useEffect(() => {
    if (resetKey === 0) return;

    setPickerError(null);
    setDraft("");
    setAttachments((current) => {
      for (const attachment of current) {
        if (attachment.previewUrl) {
          URL.revokeObjectURL(attachment.previewUrl);
        }
      }
      return [];
    });
  }, [resetKey]);

  useEffect(() => {
    return () => {
      for (const attachment of attachmentsRef.current) {
        if (attachment.previewUrl) {
          URL.revokeObjectURL(attachment.previewUrl);
        }
      }
      cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !cameraStream) return;
    video.srcObject = cameraStream;
    void video.play().catch(() => undefined);
    return () => {
      video.srcObject = null;
    };
  }, [cameraStream]);

  useEffect(() => {
    if (!toolsOpen) return;
    menuRef.current?.querySelector(".attach-tools")?.scrollIntoView({ block: "nearest" });
  }, [toolsOpen]);

  useEffect(() => {
    if (!menuOpen) return;

    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || plusRef.current?.contains(target)) {
        return;
      }
      setMenuOpen(false);
      setToolsOpen(false);
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
        setToolsOpen(false);
      }
    }

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  function clearAttachments() {
    setAttachments((current) => {
      for (const attachment of current) {
        if (attachment.previewUrl) {
          URL.revokeObjectURL(attachment.previewUrl);
        }
      }
      return [];
    });
  }

  function submitComposer() {
    const message = draft.trim();

    if (loading || (!message && attachments.length === 0)) return;

    onSend(
      message,
      attachments.map((attachment) => attachment.file)
    );
    setDraft("");
    clearAttachments();
  }

  function addFiles(next: File[], mode?: "analyse") {
    if (loading || next.length === 0) return;

    const skippedLarge = next.filter((file) => file.size > MAX_FILE_BYTES);
    const current = attachmentsRef.current;
    const remaining = MAX_ATTACHMENTS - current.length;
    const existing = new Set(
      current.map(
        (attachment) =>
          `${attachment.file.name}-${attachment.file.size}-${attachment.file.lastModified}`
      )
    );
    const additions: PendingAttachment[] = [];

    for (const file of next) {
      if (additions.length >= remaining) break;
      if (file.size > MAX_FILE_BYTES) continue;

      const key = `${file.name}-${file.size}-${file.lastModified}`;
      if (existing.has(key)) continue;

      existing.add(key);
      additions.push({
        id: crypto.randomUUID(),
        file,
        previewUrl: file.type.startsWith("image/")
          ? URL.createObjectURL(file)
          : null,
      });
    }

    if (additions.length > 0) {
      const nextAttachments = [...current, ...additions];
      attachmentsRef.current = nextAttachments;
      setAttachments(nextAttachments);
    }

    if (skippedLarge.length > 0) {
      setPickerError(`${skippedLarge[0].name} is larger than 8MB.`);
    } else if (remaining <= 0) {
      setPickerError(`You can attach up to ${MAX_ATTACHMENTS} files.`);
    } else if (additions.length === 0) {
      setPickerError("That file is already attached.");
    } else {
      setPickerError(null);
    }

    if (mode === "analyse" && additions.length > 0) {
      setDraft((value) => (value.trim() ? value : SPREADSHEET_PROMPT));
    }
  }

  function handleFilesSelected(fileList: FileList | null, mode?: "analyse") {
    if (!fileList || loading) return;
    addFiles(Array.from(fileList), mode);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function openPicker(accept: string, mode?: "analyse") {
    const input = fileInputRef.current;
    if (!input || loading) return;
    setMenuOpen(false);
    setToolsOpen(false);
    input.accept = accept;
    input.dataset.mode = mode ?? "";
    input.click();
  }

  function closeCamera() {
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    cameraStreamRef.current = null;
    setCameraStream(null);
  }

  async function openCamera() {
    if (loading) return;
    setMenuOpen(false);
    setToolsOpen(false);
    setPickerError(null);
    closeCamera();

    if (!navigator.mediaDevices?.getUserMedia) {
      setPickerError("This browser cannot open the camera. Upload an image instead.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" } },
      });
      cameraStreamRef.current = stream;
      setCameraStream(stream);
    } catch {
      setPickerError("Camera access was blocked. Allow it, or upload an image instead.");
    }
  }

  function capturePhoto() {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.drawImage(video, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `photo-${Date.now()}.jpg`, {
          type: "image/jpeg",
        });
        addFiles([file]);
        closeCamera();
      },
      "image/jpeg",
      0.92
    );
  }

  function askTally(prompt: string) {
    if (loading) return;
    setMenuOpen(false);
    setToolsOpen(false);
    onSend(prompt);
  }

  function removeAttachment(id: string) {
    setAttachments((current) => {
      const attachment = current.find((item) => item.id === id);
      if (attachment?.previewUrl) {
        URL.revokeObjectURL(attachment.previewUrl);
      }
      return current.filter((item) => item.id !== id);
    });
  }

  const canSend = !loading && (draft.trim().length > 0 || attachments.length > 0);

  return (
    <footer className="composer-area">
      {cameraStream && (
        <div className="camera-panel" role="dialog" aria-label="Take a photo">
          <video ref={videoRef} autoPlay playsInline muted />
          <div className="camera-actions">
            <button type="button" onClick={closeCamera}>
              Cancel
            </button>
            <button type="button" className="camera-capture" onClick={capturePhoto}>
              Use photo
            </button>
          </div>
        </div>
      )}
      <form
        className="composer"
        onSubmit={(event) => {
          event.preventDefault();
          submitComposer();
        }}
      >
        {attachments.length > 0 && (
          <ul className="composer-previews" aria-label="Selected files">
            {attachments.map((attachment) => (
              <li className="composer-preview" key={attachment.id}>
                {attachment.previewUrl ? (
                  <img
                    src={attachment.previewUrl}
                    alt={attachment.file.name}
                    className="composer-preview-image"
                  />
                ) : (
                  <div className="composer-preview-file" aria-hidden="true">
                    {fileBadge(attachment.file)}
                  </div>
                )}
                <div className="composer-preview-meta">
                  <span className="composer-preview-name">
                    {attachment.file.name}
                  </span>
                  <span className="composer-preview-size">
                    {formatFileSize(attachment.file.size)}
                    {loading && uploadProgress != null
                      ? ` · ${uploadProgress}%`
                      : ""}
                  </span>
                </div>
                <button
                  type="button"
                  className="composer-preview-remove"
                  onClick={() => removeAttachment(attachment.id)}
                  aria-label={`Remove ${attachment.file.name}`}
                  disabled={loading}
                >
                  <CloseIcon size={12} />
                </button>
              </li>
            ))}
          </ul>
        )}

        <textarea
          ref={textareaRef}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            resizeTextarea(event.currentTarget);
          }}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              submitComposer();
            }
          }}
          placeholder="Ask about your Tally books…"
          rows={1}
          aria-label="Message Tally AI"
        />

        {menuOpen && (
          <div className="attach-menu" ref={menuRef} role="menu" aria-label="Add to chat">
            <button
              type="button"
              className="attach-option"
              role="menuitem"
              onClick={() => openPicker(DOCUMENT_ACCEPT)}
            >
              <span className="attach-option-icon">
                <FileIcon size={16} />
              </span>
              <span>
                <strong>Upload files</strong>
                <small>PDF, Excel, CSV, and Word</small>
              </span>
            </button>
            <button
              type="button"
              className="attach-option"
              role="menuitem"
              onClick={() => openPicker(IMAGE_ACCEPT)}
            >
              <span className="attach-option-icon">
                <ImageIcon size={16} />
              </span>
              <span>
                <strong>Upload images</strong>
                <small>JPG, PNG, GIF, or WebP</small>
              </span>
            </button>
            <button
              type="button"
              className="attach-option"
              role="menuitem"
              onClick={() => void openCamera()}
            >
              <span className="attach-option-icon">
                <CameraIcon size={16} />
              </span>
              <span>
                <strong>Take a photo</strong>
                <small>Use your camera, then send it</small>
              </span>
            </button>
            <button
              type="button"
              className="attach-option"
              role="menuitem"
              onClick={() => openPicker(SHEET_ACCEPT, "analyse")}
            >
              <span className="attach-option-icon">
                <TableIcon size={16} />
              </span>
              <span>
                <strong>Analyse a spreadsheet</strong>
                <small>Excel or CSV, with a summary prompt</small>
              </span>
            </button>
            <button
              type="button"
              className={`attach-option${toolsOpen ? " is-open" : ""}`}
              role="menuitem"
              aria-expanded={toolsOpen}
              onClick={() => setToolsOpen((open) => !open)}
            >
              <span className="attach-option-icon">
                <ScaleIcon size={16} />
              </span>
              <span>
                <strong>Tally tools</strong>
                <small>Live books: profit, sales, balances</small>
              </span>
            </button>
            {toolsOpen && (
              <div className="attach-tools" role="group" aria-label="Tally tools">
                {TALLY_TOOLS.map((tool) => (
                  <button
                    key={tool.prompt}
                    type="button"
                    className="attach-tool"
                    onClick={() => askTally(tool.prompt)}
                  >
                    <ChartIcon size={14} />
                    {tool.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <div className="composer-bottom">
          <div className="composer-actions">
            <input
              id={fileInputId}
              ref={fileInputRef}
              type="file"
              className="composer-file-input"
              accept={DOCUMENT_ACCEPT}
              multiple
              onChange={(event) =>
                handleFilesSelected(
                  event.target.files,
                  event.currentTarget.dataset.mode === "analyse" ? "analyse" : undefined
                )
              }
              disabled={loading}
              tabIndex={-1}
              aria-label="Attach images or documents"
            />
            <button
              ref={plusRef}
              type="button"
              className={`attach-button${menuOpen ? " is-open" : ""}`}
              onClick={() => {
                setMenuOpen((open) => !open);
                setToolsOpen(false);
              }}
              aria-label="Add files or Tally tools"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              title="Add"
              disabled={loading}
            >
              <PlusIcon size={18} />
            </button>
            <span className="composer-hint">
              PDF, Excel, CSV, Word, images, or a photo
            </span>
          </div>
          {loading ? (
            <button
              className="send-button stop-button"
              type="button"
              onClick={onStop}
              aria-label="Stop generating"
              title="Stop generating"
            >
              <StopIcon size={12} />
            </button>
          ) : (
            <button
              className="send-button"
              type="submit"
              disabled={!canSend}
              aria-label="Send message"
            >
              <ArrowUpIcon size={18} />
            </button>
          )}
        </div>
        {loading && uploadProgress != null && (
          <div
            className="composer-progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={uploadProgress}
            aria-label="Upload progress"
          >
            <span style={{ width: `${uploadProgress}%` }} />
          </div>
        )}
        {pickerError && (
          <p className="composer-error" role="alert">
            {pickerError}
          </p>
        )}
      </form>
      <p className="disclaimer">
        AI can make mistakes. Verify important financial information.
        {isGuest
          ? " Guest uploads are used only for this reply and are not saved."
          : ""}
      </p>
    </footer>
  );
}

export default memo(ChatInput);

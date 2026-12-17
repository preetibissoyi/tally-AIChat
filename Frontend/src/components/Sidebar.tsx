import type { AuthUser, ConversationSummary } from "../types/auth";
import {
  CloseIcon,
  ComposeIcon,
  LogoMark,
  PanelIcon,
  PencilIcon,
  PlusIcon,
  SignInIcon,
  SignOutIcon,
  TrashIcon,
} from "./Icons";
import "./Sidebar.css";

type SidebarProps = {
  isOpen: boolean;
  onToggle: () => void;
  onNewChat: () => void;
  onSelect: () => void;
  user: AuthUser | null;
  conversations: ConversationSummary[];
  activeConversationId: string | null;
  conversationsLoading: boolean;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => void;
  onDeleteConversation: (id: string) => void;
  onLogout: () => void;
  onSignIn: () => void;
};

function Sidebar({
  isOpen,
  onToggle,
  onNewChat,
  onSelect,
  user,
  conversations,
  activeConversationId,
  conversationsLoading,
  onSelectConversation,
  onRenameConversation,
  onDeleteConversation,
  onLogout,
  onSignIn,
}: SidebarProps) {
  function handleRename(conversation: ConversationSummary) {
    const nextTitle = window.prompt("Rename chat", conversation.title);
    if (!nextTitle?.trim()) return;
    onRenameConversation(conversation.id, nextTitle.trim());
  }

  return (
    <aside
      className={`sidebar${isOpen ? " is-open" : ""}`}
      aria-hidden={!isOpen}
      aria-label="Sidebar"
    >
      <div className="sidebar-top">
        <div className="brand">
          <div className="brand-icon">
            <LogoMark />
          </div>
          <span>Tally AI</span>
        </div>
        <div className="sidebar-actions">
          <button
            className="icon-button"
            onClick={onNewChat}
            aria-label="New chat"
            title="New chat"
            tabIndex={isOpen ? 0 : -1}
          >
            <ComposeIcon size={16} />
          </button>
          <button
            className="icon-button collapse-sidebar"
            onClick={onToggle}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
            tabIndex={isOpen ? 0 : -1}
          >
            <PanelIcon size={16} />
          </button>
          <button
            className="icon-button close-sidebar"
            onClick={onToggle}
            aria-label="Close sidebar"
            title="Close sidebar"
            tabIndex={isOpen ? 0 : -1}
          >
            <CloseIcon size={16} />
          </button>
        </div>
      </div>

      <button
        className="new-chat"
        onClick={onNewChat}
        tabIndex={isOpen ? 0 : -1}
      >
        <PlusIcon size={16} /> New chat
      </button>

      <div className="sidebar-label">Chats</div>
      <div className="conversation-list">
        {conversationsLoading && (
          <p className="sidebar-empty">Loading chats…</p>
        )}
        {!conversationsLoading && user && conversations.length === 0 && (
          <p className="sidebar-empty">No saved chats yet</p>
        )}
        {!user && (
          <p className="sidebar-empty">Sign in to save chat history</p>
        )}
        {conversations.map((conversation) => (
          <div
            className={`conversation-row${
              conversation.id === activeConversationId ? " is-active" : ""
            }`}
            key={conversation.id}
          >
            <button
              className="sidebar-item conversation-button"
              onClick={() => {
                onSelectConversation(conversation.id);
                onSelect();
              }}
              tabIndex={isOpen ? 0 : -1}
            >
              {conversation.title}
            </button>
            <button
              className="conversation-action"
              aria-label={`Rename ${conversation.title}`}
              title="Rename"
              onClick={() => handleRename(conversation)}
              tabIndex={isOpen ? 0 : -1}
            >
              <PencilIcon size={14} />
            </button>
            <button
              className="conversation-action"
              aria-label={`Delete ${conversation.title}`}
              title="Delete"
              onClick={() => {
                if (window.confirm("Delete this chat?")) {
                  onDeleteConversation(conversation.id);
                }
              }}
              tabIndex={isOpen ? 0 : -1}
            >
              <TrashIcon size={14} />
            </button>
          </div>
        ))}
      </div>

      <div className="sidebar-bottom">
        <div className="profile-avatar">
          {(user?.name || "G").slice(0, 1).toUpperCase()}
        </div>
        <div className="sidebar-user">
          <strong>{user?.name || "Guest"}</strong>
          <small>{user?.email || "Not signed in"}</small>
        </div>
        {user ? (
          <button
            className="icon-button logout-button"
            onClick={onLogout}
            aria-label="Sign out"
            title="Sign out"
            tabIndex={isOpen ? 0 : -1}
          >
            <SignOutIcon size={16} />
          </button>
        ) : (
          <button
            className="icon-button"
            onClick={onSignIn}
            aria-label="Sign in"
            title="Sign in"
            tabIndex={isOpen ? 0 : -1}
          >
            <SignInIcon size={16} />
          </button>
        )}
      </div>
    </aside>
  );
}

export default Sidebar;

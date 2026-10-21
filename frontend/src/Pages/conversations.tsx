import { useState, useEffect, useMemo } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import {
  BotMessageSquare,
  Search,
  Trash2,
  Sparkles,
  Clock,
  ArrowRight,
  Globe,
  Compass,
  LoaderCircle,
  CheckCircle2,
  Edit3,
  X,
  ChevronLeft,
} from "lucide-react";
import { useAuth, useToast } from "../Context";
import { formatRelativeTime } from "../utils/formatRelativeTime";
import { MarkdownEditor } from "../Components/Markdown/MarkdownEditor";
import Button from "../Components/UI/Button";
import { UserAvatar } from "../Components/UI/UserAvatar";
import type { AIProposal } from "../utils/aiChanges";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

export interface ConversationSummary {
  conversation_id: number;
  user_id: number;
  world_id: number | null;
  world_title: string | null;
  title: string;
  created_at: string;
  updated_at: string;
  message_count: number;
  last_message_preview: string;
}

export interface ConversationMessage {
  message_id: number;
  conversation_id: number;
  role: "user" | "assistant";
  content: string;
  proposal?: AIProposal | null;
  batch_id?: string | null;
  applied?: "accept" | "edit" | "append" | null;
  created_at: string;
}

export interface ConversationDetail extends ConversationSummary {
  messages: ConversationMessage[];
}

export default function ConversationsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [selectedConversation, setSelectedConversation] = useState<ConversationDetail | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterType, setFilterType] = useState<"all" | "general" | "worlds">("all");
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isMobileDetailOpen, setIsMobileDetailOpen] = useState(false);

  // Load conversations on mount
  useEffect(() => {
    let ignore = false;
    const fetchList = async () => {
      try {
        const res = await fetch(`${API_URL}/ai/conversations`, {
          credentials: "include",
        });
        if (!res.ok) {
          throw new Error("Failed to load conversation history.");
        }
        const data = await res.json();
        if (ignore) return;
        const list: ConversationSummary[] = Array.isArray(data.conversations) ? data.conversations : [];
        setConversations(list);
        setIsLoadingList(false);

        const initialId = (location.state as { selectedConversationId?: number } | null)?.selectedConversationId;
        const targetId = initialId && list.some((c) => c.conversation_id === initialId) ? initialId : (list[0]?.conversation_id || null);
        setSelectedId(targetId);
      } catch (err) {
        if (!ignore) {
          setIsLoadingList(false);
          showToast(err instanceof Error ? err.message : "Could not fetch conversations", "error");
        }
      }
    };

    void fetchList();
    return () => {
      ignore = true;
    };
  }, [location.state, showToast]);

  // Load selected conversation detail
  useEffect(() => {
    if (!selectedId) return;

    let isCurrent = true;
    const fetchDetail = async () => {
      try {
        setIsLoadingDetail(true);
        const res = await fetch(`${API_URL}/ai/conversations/${selectedId}`, {
          credentials: "include",
        });
        if (!res.ok) throw new Error("Could not load conversation transcript.");
        const data = await res.json();
        if (isCurrent && data.conversation) {
          setSelectedConversation(data.conversation);
        }
      } catch (err) {
        if (isCurrent) {
          showToast(err instanceof Error ? err.message : "Could not load transcript", "error");
        }
      } finally {
        if (isCurrent) setIsLoadingDetail(false);
      }
    };

    void fetchDetail();
    return () => {
      isCurrent = false;
    };
  }, [selectedId, showToast]);

  // Filter conversations
  const filteredConversations = useMemo(() => {
    return conversations.filter((c) => {
      // Type filter
      if (filterType === "general" && c.world_id !== null) return false;
      if (filterType === "worlds" && c.world_id === null) return false;

      // Search term filter
      if (!searchTerm.trim()) return true;
      const term = searchTerm.toLowerCase();
      const titleMatch = c.title.toLowerCase().includes(term);
      const worldMatch = c.world_title?.toLowerCase().includes(term) ?? false;
      const previewMatch = c.last_message_preview.toLowerCase().includes(term);
      return titleMatch || worldMatch || previewMatch;
    });
  }, [conversations, filterType, searchTerm]);

  // Grouped into General and Worlds
  const generalConversations = useMemo(
    () => filteredConversations.filter((c) => c.world_id === null),
    [filteredConversations],
  );

  const worldConversations = useMemo(
    () => filteredConversations.filter((c) => c.world_id !== null),
    [filteredConversations],
  );

  // Group world conversations by world title
  const worldGroups = useMemo(() => {
    const map = new Map<string, { world_id: number; world_title: string; items: ConversationSummary[] }>();
    for (const c of worldConversations) {
      const key = `${c.world_id}_${c.world_title || "Untitled World"}`;
      if (!map.has(key)) {
        map.set(key, {
          world_id: c.world_id!,
          world_title: c.world_title || "World",
          items: [],
        });
      }
      map.get(key)!.items.push(c);
    }
    return Array.from(map.values());
  }, [worldConversations]);

  const handleSelectConversation = (id: number) => {
    setSelectedId(id);
    setIsMobileDetailOpen(true);
  };

  const handleDeleteConversation = async (id: number) => {
    try {
      setIsDeleting(true);
      const res = await fetch(`${API_URL}/ai/conversations/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to delete conversation.");

      showToast("Conversation deleted", "success");
      setDeletingId(null);

      // Reload list and advance selection
      const remaining = conversations.filter((c) => c.conversation_id !== id);
      setConversations(remaining);
      if (selectedId === id) {
        const nextTarget = remaining[0]?.conversation_id || null;
        setSelectedId(nextTarget);
        if (!nextTarget) setSelectedConversation(null);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not delete conversation", "error");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleJumpToWorld = (worldId: number | null, conversationId: number) => {
    if (worldId) {
      navigate(`/worlds/${worldId}`, {
        state: { resumeConversationId: conversationId },
      });
    } else {
      navigate("/home", {
        state: { resumeConversationId: conversationId },
      });
    }
  };

  return (
    <div className="mx-auto flex h-[calc(100vh-theme(spacing.22))] max-w-8xl flex-col overflow-hidden px-4 pt-4 sm:px-6 lg:px-8">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-primary/25 text-brand-300">
              <BotMessageSquare className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
                AI Conversation History
              </h1>
              <p className="text-xs text-text-muted sm:text-sm">
                Browse and review all past worldbuilding chats and ideas with OpenWorld Assistant.
              </p>
            </div>
          </div>
        </div>

        {/* Global Summary Badge */}
        <div className="flex items-center gap-2 text-xs text-text-muted">
          <span className="rounded-full bg-white/[0.06] px-3 py-1 font-medium text-brand-300 ring-1 ring-white/10">
            {conversations.length} conversation{conversations.length === 1 ? "" : "s"}
          </span>
        </div>
      </div>

      {/* Master-Detail Container */}
      <div className="flex flex-1 gap-2 overflow-hidden bg-dark-900/90 shadow-2xl backdrop-blur-xl">
        {/* Left Column: Master Conversation List */}
        <div
          className={`flex w-full flex-col border-r border-white/[0.08] bg-dark-950/60 md:w-90 lg:w-100 ${isMobileDetailOpen ? "hidden md:flex" : "flex"
            }`}
        >
          {/* Search & Filter Controls */}
          <div className="space-y-3 border-b border-white/[0.08] p-4">
            {/* Search Input */}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search conversations..."
                className="w-full rounded-xl border border-white/10 bg-white/[0.04] py-2 pl-9 pr-8 text-sm text-white placeholder-text-subtle transition focus:border-brand-primary focus:bg-white/[0.07] focus:outline-none focus:ring-1 focus:ring-brand-primary"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-text-muted hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Filter Tabs */}
            <div className="flex gap-1.5 rounded-lg bg-white/[0.03] p-1 text-xs">
              {(["all", "general", "worlds"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilterType(tab)}
                  className={`flex-1 rounded-md px-2.5 py-1.5 font-medium transition cursor-pointer ${filterType === tab
                    ? "bg-brand-primary text-white shadow-sm"
                    : "text-text-muted hover:bg-white/[0.05] hover:text-text-primary"
                    }`}
                >
                  {tab === "all" ? "All Chats" : tab === "general" ? "General" : "World Lore"}
                </button>
              ))}
            </div>
          </div>

          {/* Conversations Scroll Area */}
          <div className="flex-1 overflow-y-auto p-3 space-y-4">
            {isLoadingList ? (
              <div className="flex flex-col items-center justify-center py-16 text-text-muted">
                <LoaderCircle className="h-7 w-7 animate-spin text-brand-primary" />
                <span className="mt-2 text-xs font-medium">Loading history…</span>
              </div>
            ) : filteredConversations.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center text-text-muted">
                <BotMessageSquare className="h-10 w-10 text-gray-400" />
                <p className="mt-3 text-sm font-semibold text-text-primary">No conversations found</p>
                <p className="mt-1 text-xs text-text-muted">
                  {searchTerm
                    ? "Try adjusting your search keywords or filter."
                    : "Start chatting with the assistant to keep history."}
                </p>
              </div>
            ) : (
              <>
                {/* General Conversations Section */}
                {generalConversations.length > 0 && filterType !== "worlds" && (
                  <div>
                    <div className="mb-2 flex items-center gap-1.5 px-2 text-xs font-bold uppercase tracking-wider text-text-muted">
                      <Compass className="h-3.5 w-3.5 text-brand-primary" />
                      <span>General Conversations</span>
                      <span className="ml-auto rounded-full bg-white/[0.06] px-1.5 py-0.5 text-2xs text-brand-300">
                        {generalConversations.length}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {generalConversations.map((conv) => {
                        const isSelected = conv.conversation_id === selectedId;
                        return (
                          <div
                            key={conv.conversation_id}
                            onClick={() => handleSelectConversation(conv.conversation_id)}
                            className={`group relative flex cursor-pointer flex-col rounded-xl border p-3 transition ${isSelected
                              ? "border-brand-primary/50 bg-brand-primary/10 shadow-lg ring-1 ring-brand-primary/30"
                              : "border-white/[0.06] bg-white/[0.02] hover:border-white/15 hover:bg-white/[0.05]"
                              }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <h3
                                className={`text-sm font-semibold leading-snug line-clamp-1 ${isSelected ? "text-white" : "text-text-primary group-hover:text-white"
                                  }`}
                              >
                                {conv.title}
                              </h3>
                              <button
                                type="button"
                                title="Delete conversation"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDeletingId(conv.conversation_id);
                                }}
                                className="shrink-0 opacity-0 transition group-hover:opacity-100 hover:text-rose-400 p-0.5 text-text-muted"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            {conv.last_message_preview && (
                              <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-text-muted">
                                {conv.last_message_preview}
                              </p>
                            )}

                            <div className="mt-2.5 flex items-center justify-between text-xs text-text-muted">
                              <span className="flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                {formatRelativeTime(conv.updated_at)}
                              </span>
                              <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-2xs font-medium text-brand-300">
                                {conv.message_count} msg{conv.message_count === 1 ? "" : "s"}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* World Conversations Section */}
                {worldGroups.length > 0 && filterType !== "general" && (
                  <div className="space-y-4">
                    {worldGroups.map((group) => (
                      <div key={group.world_id}>
                        <div className="mb-2 flex items-center justify-between px-2 text-xs font-bold uppercase tracking-wider text-text-muted">
                          <div className="flex items-center gap-1.5 truncate">
                            <Globe className="h-3.5 w-3.5 shrink-0 text-brand-primary" />
                            <span className="truncate">{group.world_title}</span>
                          </div>
                          <span className="ml-1 shrink-0 rounded-full bg-white/[0.06] px-1.5 py-0.5 text-2xs text-brand-300">
                            {group.items.length}
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          {group.items.map((conv) => {
                            const isSelected = conv.conversation_id === selectedId;
                            return (
                              <div
                                key={conv.conversation_id}
                                onClick={() => handleSelectConversation(conv.conversation_id)}
                                className={`group relative flex cursor-pointer flex-col rounded-xl border p-3 transition ${isSelected
                                  ? "border-brand-primary/50 bg-brand-primary/10 shadow-lg ring-1 ring-brand-primary/30"
                                  : "border-white/[0.06] bg-white/[0.02] hover:border-white/15 hover:bg-white/[0.05]"
                                  }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <h3
                                    className={`text-sm font-semibold leading-snug line-clamp-1 ${isSelected ? "text-white" : "text-text-primary group-hover:text-white"
                                      }`}
                                  >
                                    {conv.title}
                                  </h3>
                                  <button
                                    type="button"
                                    title="Delete conversation"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setDeletingId(conv.conversation_id);
                                    }}
                                    className="shrink-0 opacity-0 transition group-hover:opacity-100 hover:text-rose-400 p-0.5 text-text-muted"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>

                                {conv.last_message_preview && (
                                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-text-muted">
                                    {conv.last_message_preview}
                                  </p>
                                )}

                                <div className="mt-2.5 flex items-center justify-between text-xs text-text-muted">
                                  <span className="flex items-center gap-1">
                                    <Clock className="h-3 w-3" />
                                    {formatRelativeTime(conv.updated_at)}
                                  </span>
                                  <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-2xs font-medium text-brand-300">
                                    {conv.message_count} msg{conv.message_count === 1 ? "" : "s"}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Right Column: View-Only Conversation Transcript */}
        <div
          className={`flex flex-1 flex-col overflow-hidden bg-dark-900/50 ${isMobileDetailOpen ? "flex" : "hidden md:flex"
            }`}
        >
          {selectedConversation ? (
            <>
              {/* Detail Header Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-dark-950/80 px-6 py-4 backdrop-blur-md">
                <div className="flex items-center gap-3 min-w-0">
                  {/* Mobile Back Button */}
                  <button
                    type="button"
                    onClick={() => setIsMobileDetailOpen(false)}
                    className="flex md:hidden rounded-lg border border-white/10 bg-white/[0.04] p-1.5 text-white hover:bg-white/10"
                    title="Back to conversations list"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>

                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-white truncate sm:text-lg">
                      {selectedConversation.title}
                    </h2>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
                      {selectedConversation.world_id ? (
                        <Link
                          to={`/worlds/${selectedConversation.world_id}`}
                          className="flex items-center gap-1 rounded bg-brand-primary/15 px-2 py-0.5 text-xs font-medium text-brand-300 hover:bg-brand-primary/25"
                        >
                          <Globe className="h-3 w-3" />
                          <span>{selectedConversation.world_title || "World"}</span>
                        </Link>
                      ) : (
                        <span className="flex items-center gap-1 rounded bg-white/[0.06] px-2 py-0.5 text-xs font-medium text-text-primary">
                          <Compass className="h-3 w-3" />
                          <span>General Assistant</span>
                        </span>
                      )}
                      <span>•</span>
                      <span>Updated {formatRelativeTime(selectedConversation.updated_at)}</span>
                      <span>•</span>
                      <span>{selectedConversation.messages.length} message{selectedConversation.messages.length === 1 ? "" : "s"}</span>
                    </div>
                  </div>
                </div>

                {/* Header Controls */}
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    title="Delete this conversation"
                    onClick={() => setDeletingId(selectedConversation.conversation_id)}
                    className="flex items-center gap-1.5 rounded-xl border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-text-muted hover:border-rose-500/30 hover:bg-rose-500/10 hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {/* Transcript Scroll Area */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
                {isLoadingDetail ? (
                  <div className="flex flex-col items-center justify-center py-20 text-text-muted">
                    <LoaderCircle className="h-8 w-8 animate-spin text-brand-primary" />
                    <span className="mt-2 text-sm font-medium">Loading conversation transcript…</span>
                  </div>
                ) : selectedConversation.messages.length === 0 ? (
                  <div className="py-12 text-center text-sm text-text-muted">
                    No messages recorded in this conversation.
                  </div>
                ) : (
                  <>
                    {selectedConversation.messages.map((message) => {
                      const isUser = message.role === "user";

                      return (
                        <div
                          key={message.message_id}
                          className={`flex gap-3 max-w-4xl ${isUser ? "ml-auto justify-end" : "mr-auto"}`}
                        >
                          {!isUser && (
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-primary/20 text-brand-300">
                              <BotMessageSquare className="h-4 w-4" />
                            </div>
                          )}

                          <div className={`flex flex-col ${isUser ? "items-end" : "items-start"} min-w-0 max-w-[85%]`}>
                            {/* Bubble Card */}
                            <div
                              className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${isUser
                                ? "bg-brand-primary text-white shadow-md shadow-brand-glow/10 rounded-tr-md"
                                : "border border-white/10 bg-white/[0.04] text-text-primary shadow-sm backdrop-blur-sm rounded-tl-md"
                                }`}
                            >
                              <div className="mb-1 flex items-center justify-between gap-3 text-xs font-semibold opacity-75">
                                <span>{isUser ? "You" : "OpenWorld AI"}</span>
                                <span className="font-normal">{formatRelativeTime(message.created_at)}</span>
                              </div>

                              {isUser ? (
                                <p className="whitespace-pre-wrap break-words">{message.content}</p>
                              ) : (
                                <MarkdownEditor
                                  content={message.content}
                                  className="min-w-0 break-words [&_p]:text-sm [&_li]:text-sm"
                                  readOnly
                                />
                              )}

                              {/* Proposal Details if Assistant proposed changes */}
                              {message.proposal && (
                                <div className="mt-3 rounded-xl border border-white/10 bg-black/30 p-3">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5 text-xs font-semibold text-brand-300">
                                      <Sparkles className="h-3.5 w-3.5 text-brand-primary" />
                                      <span>
                                        Proposed: {message.proposal.operation} {message.proposal.target}
                                      </span>
                                    </div>

                                    {message.applied ? (
                                      <span
                                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-2xs font-semibold ${message.applied === "accept"
                                          ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
                                          : "bg-purple-500/15 text-purple-300 ring-1 ring-purple-500/30"
                                          }`}
                                      >
                                        {message.applied === "accept" ? (
                                          <>
                                            <CheckCircle2 className="h-3 w-3" />
                                            <span>Accepted</span>
                                          </>
                                        ) : (
                                          <>
                                            <Edit3 className="h-3 w-3" />
                                            <span>{message.applied === "append" ? "Appended" : "Edited"}</span>
                                          </>
                                        )}
                                      </span>
                                    ) : (
                                      <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-2xs font-medium text-text-muted">
                                        Pending
                                      </span>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>

                          {isUser && (
                            <UserAvatar
                              username={user?.username || "You"}
                              className="h-8 w-8"
                            />
                          )}
                        </div>
                      );
                    })}
                    <div className="h-8" />
                  </>
                )}
              </div>

              {/* Bottom Message Input Area: Floating Pill to Continue Chat */}
              <div className="absolute bottom-0 left-0 md:left-96 lg:left-96 right-5 shrink-0 flex items-center justify-center bg-transparent px-4 py-3 sm:py-4">
                <button
                  type="button"
                  onClick={() =>
                    handleJumpToWorld(
                      selectedConversation.world_id,
                      selectedConversation.conversation_id,
                    )
                  }
                  className="group flex h-10 w-full items-center justify-center gap-3 rounded-full border border-white/15 bg-black/20 backdrop-blur-sm px-4 shadow-xl shadow-black/50 transition-all duration-200 hover:border-brand-primary/60 hover:bg-surface-card/20 hover:shadow-brand-glow/20 text-xs text-text-muted hover:text-brand-primary cursor-pointer"
                  aria-label="Continue conversation"
                >
                  <span>Continue conversation</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-text-muted">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white/[0.03] ring-1 ring-white/10">
                <BotMessageSquare className="h-8 w-8 text-text-muted" />
              </div>
              <h3 className="mt-4 text-base font-bold text-white">Select a conversation</h3>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-text-muted">
                Choose an AI conversation from the list on the left to read its transcript or resume it.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {deletingId !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-surface-modal p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-white">Delete conversation?</h3>
            <p className="mt-2 text-sm text-text-muted">
              This conversation and all its messages will be permanently deleted. This action cannot be undone.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={isDeleting}
                onClick={() => setDeletingId(null)}
                className="rounded-xl px-4 py-2 text-sm font-semibold"
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                disabled={isDeleting}
                onClick={() => handleDeleteConversation(deletingId)}
                className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500"
              >
                {isDeleting ? "Deleting…" : "Delete"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
